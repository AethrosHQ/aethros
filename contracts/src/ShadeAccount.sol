// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC6551Account} from "./interfaces/IERC6551Account.sol";
import {IERC6551Executable} from "./interfaces/IERC6551Executable.sol";

/// @notice Locked ERC-6551 token bound account. It holds native HYPE for one Shade NFT and
///         can only be emptied by the NFT contract itself through `payout`. Nobody else,
///         including the token holder, can move funds out.
contract ShadeAccount is IERC165, IERC6551Account, IERC6551Executable {
    uint256 internal constant BPS = 10_000;

    error Locked();
    error NotNFT();
    error InvalidFee();
    error TransferFailed();

    receive() external payable {}

    /// @notice Token data read from the standard ERC-6551 footer (bytes 0x4d..0xad of the proxy code).
    function token() public view returns (uint256 chainId, address tokenContract, uint256 tokenId) {
        bytes memory footer = new bytes(0x60);
        assembly {
            extcodecopy(address(), add(footer, 0x20), 0x4d, 0x60)
        }
        return abi.decode(footer, (uint256, address, uint256));
    }

    /// @notice Current ERC-721 owner of the bound token, or address(0) when the token lives on another chain.
    function owner() public view returns (address) {
        (uint256 chainId, address tokenContract, uint256 tokenId) = token();
        if (chainId != block.chainid) return address(0);
        return IERC721(tokenContract).ownerOf(tokenId);
    }

    function state() external pure returns (uint256) {
        return 0;
    }

    /// @notice No signer is ever valid: the account cannot act on its own.
    function isValidSigner(address, bytes calldata) external pure returns (bytes4) {
        return bytes4(0);
    }

    /// @notice Always reverts. Present only to satisfy the executable account interface.
    function execute(address, uint256, bytes calldata, uint8) external payable returns (bytes memory) {
        revert Locked();
    }

    /// @notice Sends `balance * feeBps / 10000` to `feeTo` and the remainder to `to`.
    ///         Callable only by the bound NFT contract.
    function payout(address to, address feeTo, uint256 feeBps) external {
        (, address tokenContract,) = token();
        if (msg.sender != tokenContract) revert NotNFT();
        if (feeBps > BPS) revert InvalidFee();

        uint256 balance = address(this).balance;
        uint256 fee = (balance * feeBps) / BPS;
        uint256 rest = balance - fee;

        if (fee != 0) _send(feeTo, fee);
        if (rest != 0) _send(to, rest);
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == type(IERC165).interfaceId || interfaceId == type(IERC6551Account).interfaceId
            || interfaceId == type(IERC6551Executable).interfaceId;
    }

    function _send(address recipient, uint256 amount) internal {
        (bool ok,) = recipient.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
