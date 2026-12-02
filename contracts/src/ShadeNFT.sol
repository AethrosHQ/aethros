// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC6551Registry} from "./interfaces/IERC6551Registry.sol";
import {IHarvestPool} from "./interfaces/IHarvestPool.sol";
import {ShadeAccount} from "./ShadeAccount.sol";

/// @notice Shade NFTs. Each token owns a locked ERC-6551 account holding native HYPE.
///         Minting is reserved for the SummoningUrn. `ascend` burns the token and pays the
///         account balance out: 95% to the holder, 5% to the HarvestPool.
///         Ownership moves in two steps and cannot be renounced.
contract ShadeNFT is ERC721, ERC2981, Ownable2Step, ReentrancyGuard {
    uint256 public constant MAX_SUPPLY = 3333;
    uint8 public constant MAX_TIER = 4;
    uint96 public constant ROYALTY_BPS = 500;
    uint256 public constant ASCEND_FEE_BPS = 500;

    error NotUrn();
    error NotTokenOwner();
    error MaxSupplyReached();
    error InvalidTier();
    error ZeroAddress();
    error AlreadySet();
    error TransferFailed();
    error RenounceDisabled();

    IERC6551Registry public immutable registry;
    address public immutable accountImpl;

    address public urn;
    IHarvestPool public pool;

    uint256 private _minted;
    string private _baseTokenURI;
    mapping(uint256 => uint8) private _tier;
    mapping(uint256 => bytes32) private _seed;

    constructor(address registry_, address accountImpl_, address treasury) ERC721("Aethros Shade", "SHADE") Ownable(msg.sender) {
        if (registry_ == address(0) || accountImpl_ == address(0) || treasury == address(0)) revert ZeroAddress();
        registry = IERC6551Registry(registry_);
        accountImpl = accountImpl_;
        _setDefaultRoyalty(treasury, ROYALTY_BPS);
    }

    modifier onlyUrn() {
        if (msg.sender != urn) revert NotUrn();
        _;
    }

    function setUrn(address urn_) external onlyOwner {
        if (urn_ == address(0)) revert ZeroAddress();
        if (urn != address(0)) revert AlreadySet();
        urn = urn_;
    }

    function setPool(address pool_) external onlyOwner {
        if (pool_ == address(0)) revert ZeroAddress();
        if (address(pool) != address(0)) revert AlreadySet();
        pool = IHarvestPool(pool_);
    }

    function setBaseURI(string calldata uri) external onlyOwner {
        _baseTokenURI = uri;
    }

    function mint(address to, uint8 tier, bytes32 seed)
        external
        payable
        onlyUrn
        returns (uint256 tokenId, address account)
    {
        if (to == address(0)) revert ZeroAddress();
        if (tier > MAX_TIER) revert InvalidTier();
        if (_minted >= MAX_SUPPLY) revert MaxSupplyReached();

        tokenId = ++_minted;
        _tier[tokenId] = tier;
        _seed[tokenId] = seed;

        // _mint (not _safeMint): a recipient without onERC721Received must not block reveals.
        _mint(to, tokenId);

        account = registry.createAccount(accountImpl, bytes32(0), block.chainid, address(this), tokenId);

        if (msg.value != 0) {
            (bool ok,) = account.call{value: msg.value}("");
            if (!ok) revert TransferFailed();
        }

        pool.register(tokenId, tier);
    }

    /// @notice Burn the token and release its HYPE: 95% to the holder, 5% to the pool.
    function ascend(uint256 tokenId) external nonReentrant {
        if (_ownerOf(tokenId) != msg.sender) revert NotTokenOwner();

        uint256[] memory ids = new uint256[](1);
        ids[0] = tokenId;
        pool.settle(ids);
        pool.unregister(tokenId);

        _burn(tokenId);

        ShadeAccount(payable(accountOf(tokenId))).payout(msg.sender, address(pool), ASCEND_FEE_BPS);
    }

    function accountOf(uint256 tokenId) public view returns (address) {
        return registry.account(accountImpl, bytes32(0), block.chainid, address(this), tokenId);
    }

    function tierOf(uint256 tokenId) external view returns (uint8) {
        return _tier[tokenId];
    }

    function seedOf(uint256 tokenId) external view returns (bytes32) {
        return _seed[tokenId];
    }

    function totalMinted() external view returns (uint256) {
        return _minted;
    }

    /// @notice Disabled: the base URI must stay maintainable by an owner.
    function renounceOwnership() public pure override {
        revert RenounceDisabled();
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC2981) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    function _baseURI() internal view override returns (string memory) {
        return _baseTokenURI;
    }
}
