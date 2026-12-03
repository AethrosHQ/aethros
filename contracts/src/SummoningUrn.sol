// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IArbSys} from "./interfaces/IArbSys.sol";
import {ShadeNFT} from "./ShadeNFT.sol";
import {ExpiringPause} from "./utils/ExpiringPause.sol";

/// @notice Commit-reveal summoning of Shades.
///
///         A commit pays `count * price`: 85% joins the Reserve, 10% goes straight to the
///         HarvestPool and 5% (plus rounding dust) to the treasury balance. The commit then
///         escrows the Common payout for every Shade plus the extra needed for the highest
///         tier the free Reserve can still cover for the whole batch, and records that tier as
///         the commit's `maxTier`. Outcomes are therefore fixed at commit time and cannot be
///         changed by the order or timing of other reveals.
///
///         After the target L2 block, anyone may reveal. The tier of each Shade is rolled from
///         the target block hash and capped at `maxTier`; its locked ERC-6551 wallet is funded
///         from the Reserve. If the reveal comes more than 256 blocks late, the hash is gone and
///         every Shade is Common. There is no refund path.
///
///         The Reserve only ever leaves through reveals and `closeSale`, both of which pay
///         Shades or the HarvestPool. `treasuryBalance` can only be paid to the fixed `treasury`.
///         No fund path depends on the owner: closing, treasury payout and the end of a pause
///         all work without it, ownership moves in two steps and cannot be renounced.
contract SummoningUrn is Ownable2Step, ExpiringPause, ReentrancyGuard {
    IArbSys internal constant ARB_SYS = IArbSys(address(0x64));

    uint256 internal constant BPS = 10_000;
    uint256 internal constant MAX_SUPPLY = 3333;
    uint16 internal constant GENESIS_WAVE = 333;
    uint8 internal constant MAX_TIER = 4;
    uint256 internal constant REVEAL_DELAY = 2;
    uint256 internal constant HASH_WINDOW = 256;
    uint256 internal constant SALE_TIMEOUT = 30 days;
    uint256 internal constant FULL_WAVE_TIMEOUT = 90 days;
    /// @notice Smallest allowed wave increase, unless the new cap is MAX_SUPPLY.
    uint16 public constant MIN_WAVE_STEP = 333;

    struct Commit {
        address user;
        uint8 count;
        uint8 maxTier;
        uint256 target;
        uint256 locked;
        bool revealed;
    }

    ShadeNFT public immutable nft;
    address payable public immutable pool;
    address public immutable treasury;

    /// @notice Price of one Shade in HYPE wei. Defaults to 0.25 HYPE; the owner may change it once, before the first commit.
    uint256 public price = 0.25 ether;
    uint16 public waveCap = GENESIS_WAVE;

    /// @notice HYPE held for Shade payouts, including escrow.
    uint256 public reserve;
    /// @notice Part of `reserve` locked by unrevealed commits.
    uint256 public escrowed;
    /// @notice HYPE the owner may withdraw. Never part of `reserve`.
    uint256 public treasuryBalance;

    /// @notice Shades committed so far (revealed or not).
    uint256 public reserved;
    /// @notice Start of the idle timers: the last commit, or the moment a new wave was opened
    ///         after the first commit. 0 until the first commit.
    uint256 public lastCommitAt;
    bool public closed;

    uint256 public commitCount;
    mapping(uint256 => Commit) public commits;

    event Committed(uint256 indexed id, address indexed user, uint8 count, uint8 maxTier, uint256 target);
    event Revealed(uint256 indexed id, uint256[] tokenIds, uint8[] tiers);
    event SaleClosed(uint256 amount);
    event ReserveSeeded(uint256 amount);

    error ZeroAddress();
    error InvalidPrice();
    error AlreadyStarted();
    error InvalidWaveCap();
    error WaveStepTooSmall();
    error InvalidCount();
    error WrongPayment();
    error WaveCapExceeded();
    error SaleIsClosed();
    error UnknownCommit();
    error AlreadyRevealed();
    error TooEarly();
    error EscrowExceeded();
    error CloseNotAllowed();
    error AlreadyClosed();
    error TransferFailed();
    error MaxTierBelowMinimum(uint8 maxTier, uint8 minMaxTier);
    error RenounceDisabled();

    constructor(address nft_, address payable pool_, address treasury_) Ownable(msg.sender) {
        if (nft_ == address(0) || pool_ == address(0) || treasury_ == address(0)) revert ZeroAddress();
        nft = ShadeNFT(nft_);
        pool = pool_;
        treasury = treasury_;
    }

    // ---------------------------------------------------------------- views

    function freeReserve() public view returns (uint256) {
        return reserve - escrowed;
    }

    function maxPerTx() public view returns (uint8) {
        return waveCap <= GENESIS_WAVE ? 5 : 10;
    }

    /// @notice The `maxTier` a commit of `count` Shades would get if it were made now.
    ///         Reverts with `InvalidCount` for a count `commit` would reject (0 or above `maxPerTx`).
    function currentMaxTier(uint8 count) external view returns (uint8 maxTier) {
        if (count == 0 || count > maxPerTx()) revert InvalidCount();
        uint256 amount = uint256(count) * price;
        uint256 free = freeReserve() + (amount * 85) / 100 - uint256(count) * _value(0);
        (maxTier,) = _pickTier(count, free);
    }

    // --------------------------------------------------------------- commit

    /// @param minMaxTier The lowest `maxTier` the caller accepts, normally the tier it was shown.
    ///        Protects against commits landing first and using up the free Reserve.
    function commit(uint8 count, uint8 minMaxTier) external payable whenNotPaused nonReentrant returns (uint256 id) {
        if (closed) revert SaleIsClosed();
        if (count == 0 || count > maxPerTx()) revert InvalidCount();
        if (msg.value != uint256(count) * price) revert WrongPayment();
        if (reserved + count > waveCap) revert WaveCapExceeded();

        uint256 amount = msg.value;
        uint256 poolShare = (amount * 10) / 100;
        uint256 reserveShare = (amount * 85) / 100;
        reserve += reserveShare;
        treasuryBalance += amount - reserveShare - poolShare;

        // Common payout for every Shade is always escrowed (0.5x < 0.85x share).
        uint256 base = uint256(count) * _value(0);
        escrowed += base;

        (uint8 maxTier, uint256 extra) = _pickTier(count, freeReserve());
        if (maxTier < minMaxTier) revert MaxTierBelowMinimum(maxTier, minMaxTier);
        escrowed += extra;

        uint256 target = ARB_SYS.arbBlockNumber() + REVEAL_DELAY;
        id = ++commitCount;
        commits[id] = Commit({
            user: msg.sender, count: count, maxTier: maxTier, target: target, locked: base + extra, revealed: false
        });
        reserved += count;
        lastCommitAt = block.timestamp;

        emit Committed(id, msg.sender, count, maxTier, target);

        _send(pool, poolShare);
    }

    // --------------------------------------------------------------- reveal

    function reveal(uint256 id) external nonReentrant {
        Commit storage c = commits[id];
        address user = c.user;
        if (user == address(0)) revert UnknownCommit();
        if (c.revealed) revert AlreadyRevealed();
        (bytes32 blockHash, uint8 cap) = _entropy(c.target, c.maxTier);

        c.revealed = true;

        uint256 locked = c.locked;
        uint256[] memory tokenIds = new uint256[](c.count);
        uint8[] memory tiers = new uint8[](tokenIds.length);
        uint256 paid;

        for (uint256 i; i < tokenIds.length; i++) {
            paid += _summon(tokenIds, tiers, i, keccak256(abi.encode(blockHash, id, user, i)), user, cap);
        }

        if (paid > locked) revert EscrowExceeded();
        escrowed -= locked;

        emit Revealed(id, tokenIds, tiers);

        // After close the free Reserve has already been swept; unused escrow follows it.
        if (closed) {
            uint256 surplus = locked - paid;
            if (surplus != 0) {
                reserve -= surplus;
                _send(pool, surplus);
            }
        }
    }

    // ----------------------------------------------------------- close sale

    /// @notice Ends the sale and moves the free Reserve to the HarvestPool. Anyone may call it:
    ///         - once every Shade is minted (sold out);
    ///         - once the current wave still has room but nobody has committed for 30 days (idle);
    ///         - once the current wave is full and nobody has committed for 90 days, so a sale whose
    ///           next wave is never opened (for example because the owner is gone) still ends.
    ///         Opening a new wave (`setWaveCap`) restarts both timers; waves grow by at least 333 (or jump to
    ///         3,333), so this can happen only a handful of times. Nothing can close the sale before
    ///         the first commit.
    ///         Escrow stays so pending commits can still be revealed.
    function closeSale() external nonReentrant {
        if (closed) revert AlreadyClosed();
        bool soldOut = nft.totalMinted() == MAX_SUPPLY;
        bool started = lastCommitAt != 0;
        bool idle = started && reserved < waveCap && block.timestamp >= lastCommitAt + SALE_TIMEOUT;
        bool fullWaveStale = started && reserved == waveCap && block.timestamp >= lastCommitAt + FULL_WAVE_TIMEOUT;
        if (!soldOut && !idle && !fullWaveStale) revert CloseNotAllowed();

        closed = true;
        uint256 amount = freeReserve();
        reserve -= amount;

        emit SaleClosed(amount);

        _send(pool, amount);
    }

    // ---------------------------------------------------------------- admin

    function seedReserve() external payable onlyOwner {
        if (closed) revert SaleIsClosed();
        reserve += msg.value;
        emit ReserveSeeded(msg.value);
    }

    /// @notice Pays the accumulated treasury share to the fixed `treasury`. Never touches the Reserve.
    ///         Permissionless: the payee is immutable, so the caller cannot redirect anything.
    function withdrawTreasury() external nonReentrant {
        uint256 amount = treasuryBalance;
        treasuryBalance = 0;
        _send(payable(treasury), amount);
    }

    function setPrice(uint256 newPrice) external onlyOwner {
        if (newPrice == 0) revert InvalidPrice();
        if (commitCount != 0) revert AlreadyStarted();
        price = newPrice;
    }

    /// @notice Raises the wave cap. It must grow, stay within 3,333, and either jump by at least
    ///         `MIN_WAVE_STEP` (333) or go straight to 3,333. Every raise restarts the idle timers, so
    ///         the minimum step bounds how often an owner can keep a quiet sale open (at most 10 times).
    function setWaveCap(uint16 cap) external onlyOwner {
        if (cap <= waveCap || cap > MAX_SUPPLY) revert InvalidWaveCap();
        if (cap != MAX_SUPPLY && cap < uint256(waveCap) + MIN_WAVE_STEP) revert WaveStepTooSmall();
        waveCap = cap;
        // A new wave restarts the idle timers, so it cannot be closed the moment it opens. Before the
        // first commit the timer stays 0, which keeps every close path shut.
        if (lastCommitAt != 0) lastCommitAt = block.timestamp;
    }

    /// @notice Pauses `commit` for at most 7 days (see ExpiringPause). Reveals are never paused.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Disabled: the urn must always have an owner able to open waves.
    function renounceOwnership() public pure override {
        revert RenounceDisabled();
    }

    // ------------------------------------------------------------- internal

    /// @dev Reverts until the target block has passed. Returns the target block hash and the tier cap.
    ///      More than 256 blocks late the hash is no longer readable: the commit is expired,
    ///      the hash is taken as zero and every Shade is Common (cap 0).
    function _entropy(uint256 target, uint8 maxTier) internal view returns (bytes32 blockHash, uint8 cap) {
        uint256 current = ARB_SYS.arbBlockNumber();
        if (current <= target) revert TooEarly();
        if (current > target + HASH_WINDOW) return (bytes32(0), 0);
        return (ARB_SYS.arbBlockHash(target), maxTier);
    }

    /// @dev Rolls Shade `i` from `seed`, caps it at `cap`, mints it with its wallet funded from the
    ///      Reserve, and records the result. Returns the value paid.
    function _summon(uint256[] memory tokenIds, uint8[] memory tiers, uint256 i, bytes32 seed, address user, uint8 cap)
        internal
        returns (uint256 value)
    {
        uint8 tier = _rollTier(seed);
        if (tier > cap) tier = cap;
        value = _value(tier);
        reserve -= value;
        tiers[i] = tier;
        (tokenIds[i],) = nft.mint{value: value}(user, tier, seed);
    }

    /// @dev Wallet value of one Shade of `tier`.
    function _value(uint8 tier) internal view returns (uint256) {
        return (price * _multBps(tier)) / BPS;
    }

    /// @dev Highest tier whose extra payout over Common, for the whole batch, fits in `free`.
    ///      Computed per Shade so the sum of actual payouts can never exceed what is escrowed.
    function _pickTier(uint8 count, uint256 free) internal view returns (uint8 tier, uint256 extra) {
        uint256 common = _value(0);
        for (tier = MAX_TIER; tier > 0; tier--) {
            extra = uint256(count) * (_value(tier) - common);
            if (extra <= free) return (tier, extra);
        }
        return (0, 0);
    }

    function _rollTier(bytes32 seed) internal pure returns (uint8) {
        uint256 roll = uint256(seed) % BPS;
        if (roll < 6000) return 0;
        if (roll < 8500) return 1;
        if (roll < 9500) return 2;
        if (roll < 9900) return 3;
        return 4;
    }

    function _multBps(uint8 tier) internal pure returns (uint256) {
        if (tier == 0) return 5000;
        if (tier == 1) return 8000;
        if (tier == 2) return 15000;
        if (tier == 3) return 30000;
        return 80000;
    }

    function _send(address payable to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
