// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IHarvestPool} from "../../src/interfaces/IHarvestPool.sol";

interface IAccountOf {
    function accountOf(uint256 tokenId) external view returns (address);
}

/// @notice Test double for the HarvestPool. Records calls and can push a preset amount of
///         HYPE into a token account on `settle`. Fund it first with `vm.deal`.
contract MockPool is IHarvestPool {
    IAccountOf public nft;
    uint256 public settleAmount;

    mapping(uint256 => uint8) public registeredTier;
    mapping(uint256 => bool) public registered;
    uint256 public registerCalls;
    uint256 public unregisterCalls;
    uint256 public settleCalls;
    uint256[] public lastSettled;
    // Order of calls, for sequencing assertions: 1 = settle, 2 = unregister.
    uint256[] public callLog;

    receive() external payable {}

    function setNft(address nft_) external {
        nft = IAccountOf(nft_);
    }

    function setSettleAmount(uint256 amount) external {
        settleAmount = amount;
    }

    function register(uint256 tokenId, uint8 tier) external {
        registered[tokenId] = true;
        registeredTier[tokenId] = tier;
        registerCalls++;
    }

    function unregister(uint256 tokenId) external {
        registered[tokenId] = false;
        unregisterCalls++;
        callLog.push(2);
    }

    function settle(uint256[] calldata tokenIds) external {
        settleCalls++;
        callLog.push(1);
        delete lastSettled;
        for (uint256 i; i < tokenIds.length; i++) {
            lastSettled.push(tokenIds[i]);
            if (settleAmount != 0) {
                (bool ok,) = nft.accountOf(tokenIds[i]).call{value: settleAmount}("");
                require(ok, "MockPool: push failed");
            }
        }
    }

    function pending(uint256) external pure returns (uint256) {
        return 0;
    }
}
