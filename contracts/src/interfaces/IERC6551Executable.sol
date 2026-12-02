// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice ERC-6551 executable account extension.
interface IERC6551Executable {
    function execute(address to, uint256 value, bytes calldata data, uint8 operation)
        external
        payable
        returns (bytes memory);
}
