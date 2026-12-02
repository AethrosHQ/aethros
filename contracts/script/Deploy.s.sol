// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {console} from "forge-std/console.sol";
import {AethrosDeployer} from "./AethrosDeployer.sol";

/// @notice Env: DEPLOYER_PK, OWNER, TREASURY, optional BASE_URI.
///         NETWORK is required when broadcasting (defaults to "anvil" only for dry runs).
///         The deployments file ../deployments/${NETWORK}.json is written only when broadcasting;
///         a dry run just logs the would-be addresses.
contract Deploy is Script {
    function run() external returns (AethrosDeployer.Addresses memory a) {
        bool broadcasting = vm.isContext(VmSafe.ForgeContext.ScriptBroadcast);
        string memory network = broadcasting ? vm.envString("NETWORK") : vm.envOr("NETWORK", string("anvil"));

        uint256 pk = vm.envUint("DEPLOYER_PK");
        address deployer = vm.addr(pk);
        address owner_ = vm.envAddress("OWNER");
        address treasury = vm.envAddress("TREASURY");
        string memory baseUri = vm.envOr("BASE_URI", string(""));

        vm.startBroadcast(pk);
        a = AethrosDeployer.deploy(deployer, owner_, treasury, baseUri);
        vm.stopBroadcast();

        if (!broadcasting) {
            console.log("Dry run: deployments file not written. Would-be addresses:");
            console.log("registry", a.registry);
            console.log("accountImpl", a.accountImpl);
            console.log("nft", a.nft);
            console.log("pool", a.pool);
            console.log("urn", a.urn);
            return a;
        }

        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeAddress(k, "registry", a.registry);
        vm.serializeAddress(k, "accountImpl", a.accountImpl);
        vm.serializeAddress(k, "nft", a.nft);
        vm.serializeAddress(k, "pool", a.pool);
        string memory json = vm.serializeAddress(k, "urn", a.urn);
        vm.writeJson(json, string.concat("../deployments/", network, ".json"));
    }
}
