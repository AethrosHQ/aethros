// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IHarvestPool {
    function register(uint256 tokenId, uint8 tier) external;
    function unregister(uint256 tokenId) external;
    function settle(uint256[] calldata tokenIds) external;
    function pending(uint256 tokenId) external view returns (uint256);
}
