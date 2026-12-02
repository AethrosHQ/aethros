// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VmSafe} from "forge-std/Vm.sol";
import {SummoningUrn} from "../src/SummoningUrn.sol";
import {NetworkGuard} from "./NetworkGuard.sol";

/// @notice Env: DEPLOYER_PK (must be the urn owner, after acceptOwnership), SEED_WEI, NETWORK
///         ("anvil" or "elysium", required, no default). NETWORK=elysium also needs
///         CONFIRM_NETWORK=elysium and CONFIRM_SEED_WEI equal to SEED_WEI.
///         Guards: see NetworkGuard; the chain id must match the deployments file, the urn must
///         have code and the broadcaster must own it.
contract SeedReserve is NetworkGuard {
    function run() external {
        string memory network = vm.envString("NETWORK");
        bool isElysium = _checkNetwork(network, vm.isContext(VmSafe.ForgeContext.ScriptBroadcast));
        uint256 pk = vm.envUint("DEPLOYER_PK");
        uint256 seed = vm.envUint("SEED_WEI");

        string memory json = vm.readFile(string.concat("../deployments/", network, ".json"));
        address urn = vm.parseJsonAddress(json, ".urn");

        require(block.chainid == vm.parseJsonUint(json, ".chainId"), "SeedReserve: chain id mismatch");
        require(urn.code.length != 0, "SeedReserve: no code at urn");
        require(SummoningUrn(urn).owner() == vm.addr(pk), "SeedReserve: broadcaster is not urn owner");
        if (isElysium) {
            require(vm.envUint("CONFIRM_SEED_WEI") == seed, "SeedReserve: CONFIRM_SEED_WEI must equal SEED_WEI");
        }

        vm.startBroadcast(pk);
        SummoningUrn(urn).seedReserve{value: seed}();
        vm.stopBroadcast();
    }
}
