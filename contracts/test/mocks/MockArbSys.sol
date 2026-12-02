// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IArbSys} from "../../src/interfaces/IArbSys.sol";

/// @notice Test double for the ArbSys precompile. Etch it at 0x64 with `vm.etch`.
/// @dev Storage is read from the etched address, so set values through the etched instance.
contract MockArbSys is IArbSys {
    uint256 public number;
    mapping(uint256 => bytes32) private _hashes;

    function setNumber(uint256 n) external {
        number = n;
    }

    function setHash(uint256 blockNum, bytes32 h) external {
        _hashes[blockNum] = h;
    }

    function arbBlockNumber() external view returns (uint256) {
        return number;
    }

    function arbBlockHash(uint256 blockNum) external view returns (bytes32) {
        require(blockNum < number && blockNum + 256 >= number, "MockArbSys: invalid block");
        return _hashes[blockNum];
    }
}
