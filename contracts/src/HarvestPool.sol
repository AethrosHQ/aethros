// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IHarvestPool} from "./interfaces/IHarvestPool.sol";
import {ExpiringPause} from "./utils/ExpiringPause.sol";

interface IShadeAccountOf {
    function accountOf(uint256 tokenId) external view returns (address);
}

/// @notice Collects HYPE and, at most once per 24h, distributes it to all live Shades weighted by tier.
/// There is no owner withdrawal: HYPE only leaves via harvest bounty and settle.
/// A harvest pause lifts itself after at most 7 days; ownership moves in two steps and cannot be renounced.
contract HarvestPool is IHarvestPool, Ownable2Step, ExpiringPause, ReentrancyGuard {
    uint256 internal constant PRECISION = 1e18;
    uint256 public constant HARVEST_INTERVAL = 1 days;
    uint256 public constant BOUNTY_CAP = 0.1 ether;
    uint256 internal constant BOOSTER_DELAY = 48 hours;
    uint16 internal constant BASE_BOOST = 10000;
    uint16 internal constant MAX_BOOST = 30000;

    address public immutable nft;

    uint256 public accPerWeight;
    uint256 public totalWeight;
    uint256 public undistributed;
    uint256 public lastHarvest;
    uint256 public harvestCount;

    address public booster;
    uint256 public boosterActiveAt;

    mapping(uint256 => uint256) private _weight;
    mapping(uint256 => uint256) private _debt;
    mapping(uint256 => uint16) private _boost;
    mapping(uint256 => uint256) private _baseWeight;
    mapping(uint256 => uint256) private _registeredAt;

    event Harvested(uint256 amount, uint256 bounty, address caller);
    event BoosterSet(address booster, uint256 activeAt);
    event Settled(uint256 indexed id, uint256 amount);

    error NotNFT();
    error NotBooster();
    error TooSoon();
    error NothingToHarvest();
    error InvalidTier();
    error InvalidBoost();
    error NotRegistered();
    error NotContract();
    error BoosterAlreadySet();
    error BoosterNotActive();
    error TransferFailed();
    error RenounceDisabled();

    modifier onlyNFT() {
        if (msg.sender != nft) revert NotNFT();
        _;
    }

    constructor(address nft_) Ownable(msg.sender) {
        nft = nft_;
    }

    receive() external payable {
        undistributed += msg.value;
    }

    // ---------------------------------------------------------------- views

    function weightOf(uint256 id) public view returns (uint256) {
        return _weight[id];
    }

    function pending(uint256 id) public view returns (uint256) {
        uint256 w = _weight[id];
        if (w == 0) return 0;
        return (w * accPerWeight) / PRECISION - _debt[id];
    }

    function registeredAt(uint256 id) external view returns (uint256) {
        return _registeredAt[id];
    }

    /// @notice Number of harvests since this Shade was registered; 0 for unregistered ids.
    function harvestsSince(uint256 id) external view returns (uint256) {
        if (_weight[id] == 0) return 0;
        return harvestCount - _registeredAt[id];
    }

    // -------------------------------------------------------------- harvest

    function harvest() external whenNotPaused nonReentrant {
        if (lastHarvest != 0 && block.timestamp < lastHarvest + HARVEST_INTERVAL) revert TooSoon();
        uint256 w = totalWeight;
        if (w == 0) return; // funds stay undistributed

        uint256 amount = undistributed;
        if (amount == 0) revert NothingToHarvest();

        uint256 bounty = amount / 100;
        if (bounty > BOUNTY_CAP) bounty = BOUNTY_CAP;
        uint256 distributed = amount - bounty;

        undistributed = 0;
        lastHarvest = block.timestamp;
        harvestCount += 1;
        accPerWeight += (distributed * PRECISION) / w;

        emit Harvested(distributed, bounty, msg.sender);

        if (bounty != 0) {
            (bool ok,) = msg.sender.call{value: bounty}("");
            if (!ok) revert TransferFailed();
        }
    }

    // --------------------------------------------------------------- settle

    function settle(uint256[] calldata ids) external nonReentrant {
        for (uint256 i; i < ids.length; i++) {
            _settle(ids[i]);
        }
    }

    function _settle(uint256 id) internal {
        uint256 amount = pending(id);
        if (amount == 0) return;
        // Rounding dust can never make the pool owe more than it holds; cap defensively.
        uint256 available = address(this).balance - undistributed;
        if (amount > available) amount = available;
        if (amount == 0) return;

        _debt[id] = (_weight[id] * accPerWeight) / PRECISION;
        emit Settled(id, amount);

        (bool ok,) = IShadeAccountOf(nft).accountOf(id).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ------------------------------------------------------ NFT registration

    function register(uint256 id, uint8 tier) external onlyNFT {
        if (tier > 4) revert InvalidTier();
        uint256 w = _tierWeight(tier);
        _boost[id] = BASE_BOOST;
        _baseWeight[id] = w;
        _weight[id] = w;
        totalWeight += w;
        _debt[id] = (w * accPerWeight) / PRECISION;
        _registeredAt[id] = harvestCount;
    }

    /// @dev ShadeNFT always settles first; any remaining pending is forfeited.
    function unregister(uint256 id) external onlyNFT {
        uint256 w = _weight[id];
        if (w == 0) return;
        totalWeight -= w;
        delete _weight[id];
        delete _debt[id];
        delete _boost[id];
        delete _baseWeight[id];
        delete _registeredAt[id];
    }

    function _tierWeight(uint8 tier) internal pure returns (uint256) {
        if (tier == 0) return 1;
        if (tier == 1) return 2;
        if (tier == 2) return 4;
        if (tier == 3) return 10;
        return 30;
    }

    // -------------------------------------------------------------- booster

    function setBooster(address b) external onlyOwner {
        if (booster != address(0)) revert BoosterAlreadySet();
        if (b.code.length == 0) revert NotContract();
        booster = b;
        uint256 activeAt = block.timestamp + BOOSTER_DELAY;
        boosterActiveAt = activeAt;
        emit BoosterSet(b, activeAt);
    }

    /// @notice Boost only: `bps` is between 10000 (the tier weight) and 30000 (3x), so the booster
    ///         can never cut a Shade's weight and thereby shift rewards away from its holder.
    function setBoost(uint256 id, uint16 bps) external nonReentrant {
        if (msg.sender != booster) revert NotBooster();
        if (block.timestamp < boosterActiveAt) revert BoosterNotActive();
        if (bps < BASE_BOOST || bps > MAX_BOOST) revert InvalidBoost();
        uint256 oldW = _weight[id];
        if (oldW == 0) revert NotRegistered();

        _settle(id);

        uint256 newW = (_baseWeight[id] * bps) / BASE_BOOST;
        _boost[id] = bps;
        _weight[id] = newW;
        totalWeight = totalWeight - oldW + newW;
        _debt[id] = (newW * accPerWeight) / PRECISION;
    }

    // ---------------------------------------------------------------- admin

    /// @notice Pauses `harvest` for at most 7 days (see ExpiringPause). Settle and ascend are never paused.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Disabled: the booster socket must stay settable by an owner.
    function renounceOwnership() public pure override {
        revert RenounceDisabled();
    }
}
