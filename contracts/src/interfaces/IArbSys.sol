// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal view of the ArbOS ArbSys precompile, deployed at address 0x64.
/// @dev On Arbitrum Orbit chains `block.number` and `blockhash` refer to the
///      parent chain, so L2 block data must be read through this precompile.
interface IArbSys {
    /// @notice Current L2 block number.
    function arbBlockNumber() external view returns (uint256);

    /// @notice Hash of an L2 block. Reverts if the block is older than 256 blocks or in the future.
    function arbBlockHash(uint256 arbBlockNum) external view returns (bytes32);
}
