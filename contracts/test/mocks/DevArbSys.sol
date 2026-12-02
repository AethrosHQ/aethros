// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Local-dev stand-in for the ArbSys precompile, installed at 0x64 on anvil forks with
///         `scripts/dev-arbsys.sh`. Stateless: it mirrors the L1-style block globals and the real
///         arbBlockHash range check, so it can be installed with anvil_setCode.
contract DevArbSys {
    function arbBlockNumber() external view returns (uint256) {
        return block.number;
    }

    function arbBlockHash(uint256 n) external view returns (bytes32) {
        require(n < block.number && block.number <= n + 256, "DevArbSys: invalid block");
        return blockhash(n);
    }
}
