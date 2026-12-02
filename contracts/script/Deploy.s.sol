// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {AethrosDeployer} from "./AethrosDeployer.sol";

/// @notice Env: DEPLOYER_PK, OWNER, TREASURY, optional NETWORK (default "anvil") and BASE_URI.
///         Writes ../deployments/${NETWORK}.json (repo root).
contract Deploy is Script {
    function run() external returns (AethrosDeployer.Addresses memory a) {
        uint256 pk = vm.envUint("DEPLOYER_PK");
        address deployer = vm.addr(pk);
        address owner_ = vm.envAddress("OWNER");
        address treasury = vm.envAddress("TREASURY");
        string memory baseUri = vm.envOr("BASE_URI", string(""));
        string memory network = vm.envOr("NETWORK", string("anvil"));

        vm.startBroadcast(pk);
        a = AethrosDeployer.deploy(deployer, owner_, treasury, baseUri);
        vm.stopBroadcast();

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
