// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {SummoningUrn} from "../src/SummoningUrn.sol";

/// @notice Env: DEPLOYER_PK (must be the urn owner), SEED_WEI, NETWORK (required, no default).
///         For any NETWORK other than "anvil", CONFIRM_SEED_WEI must be set and equal SEED_WEI.
///         Guards: the chain id must match the deployments file, the urn must have code and the
///         broadcaster must own it.
contract SeedReserve is Script {
    function run() external {
        string memory network = vm.envString("NETWORK");
        uint256 pk = vm.envUint("DEPLOYER_PK");
        uint256 seed = vm.envUint("SEED_WEI");

        string memory json = vm.readFile(string.concat("../deployments/", network, ".json"));
        address urn = vm.parseJsonAddress(json, ".urn");

        require(block.chainid == vm.parseJsonUint(json, ".chainId"), "SeedReserve: chain id mismatch");
        require(urn.code.length != 0, "SeedReserve: no code at urn");
        require(SummoningUrn(urn).owner() == vm.addr(pk), "SeedReserve: broadcaster is not urn owner");
        if (keccak256(bytes(network)) != keccak256("anvil")) {
            require(vm.envUint("CONFIRM_SEED_WEI") == seed, "SeedReserve: CONFIRM_SEED_WEI must equal SEED_WEI");
        }

        vm.startBroadcast(pk);
        SummoningUrn(urn).seedReserve{value: seed}();
        vm.stopBroadcast();
    }
}
