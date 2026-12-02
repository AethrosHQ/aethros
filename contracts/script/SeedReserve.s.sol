// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {SummoningUrn} from "../src/SummoningUrn.sol";

/// @notice Env: DEPLOYER_PK (must be the urn owner), SEED_WEI, optional NETWORK (default "anvil").
contract SeedReserve is Script {
    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PK");
        uint256 seed = vm.envUint("SEED_WEI");
        string memory network = vm.envOr("NETWORK", string("anvil"));
        string memory json = vm.readFile(string.concat("../deployments/", network, ".json"));
        address urn = vm.parseJsonAddress(json, ".urn");

        vm.startBroadcast(pk);
        SummoningUrn(urn).seedReserve{value: seed}();
        vm.stopBroadcast();
    }
}
