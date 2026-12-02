// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VmSafe} from "forge-std/Vm.sol";
import {console} from "forge-std/console.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {AethrosDeployer} from "./AethrosDeployer.sol";
import {NetworkGuard} from "./NetworkGuard.sol";

/// @notice Env: DEPLOYER_PK, OWNER, TREASURY, optional BASE_URI.
///         NETWORK ("anvil" or "elysium") is required when broadcasting (defaults to "anvil" only
///         for dry runs). NETWORK=elysium also needs CONFIRM_NETWORK=elysium; see NetworkGuard.
///         The deployments file ../deployments/${NETWORK}.json is written only when broadcasting;
///         a dry run just logs the would-be addresses.
///
///         Ownership is two-step: when OWNER differs from the deployer, the deployer stays owner
///         and OWNER becomes pendingOwner. OWNER must call acceptOwnership() on the NFT, the pool
///         and the urn to take over.
contract Deploy is NetworkGuard {
    function run() external returns (AethrosDeployer.Addresses memory a) {
        bool broadcasting = vm.isContext(VmSafe.ForgeContext.ScriptBroadcast);
        string memory network = broadcasting ? vm.envString("NETWORK") : vm.envOr("NETWORK", string("anvil"));
        _checkNetwork(network, broadcasting);

        uint256 pk = vm.envUint("DEPLOYER_PK");
        address deployer = vm.addr(pk);
        address owner_ = vm.envAddress("OWNER");
        address treasury = vm.envAddress("TREASURY");
        string memory baseUri = vm.envOr("BASE_URI", string(""));
        require(owner_ != address(0), "Deploy: OWNER is zero");

        // The RPC head before the deploy, as reported by the RPC (on Elysium: the L2 block number).
        // A safe lower bound for log scans and the keeper's commit discovery.
        uint256 deployBlock = block.number;

        vm.startBroadcast(pk);
        a = AethrosDeployer.deploy(deployer, owner_, treasury, baseUri);
        vm.stopBroadcast();

        _checkOwnership("nft", a.nft, deployer, owner_);
        _checkOwnership("pool", a.pool, deployer, owner_);
        _checkOwnership("urn", a.urn, deployer, owner_);
        if (owner_ != deployer) {
            console.log("Ownership is pending: OWNER must call acceptOwnership() on nft, pool and urn.");
        }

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
        vm.serializeUint(k, "deployBlock", deployBlock);
        vm.serializeAddress(k, "registry", a.registry);
        vm.serializeAddress(k, "accountImpl", a.accountImpl);
        vm.serializeAddress(k, "nft", a.nft);
        vm.serializeAddress(k, "pool", a.pool);
        string memory json = vm.serializeAddress(k, "urn", a.urn);
        vm.writeJson(json, string.concat("../deployments/", network, ".json"));
    }

    /// @dev Logs and asserts the final owner / pendingOwner of one contract.
    function _checkOwnership(string memory name, address c, address deployer, address owner_) internal view {
        address o = Ownable2Step(c).owner();
        address p = Ownable2Step(c).pendingOwner();
        console.log(string.concat(name, " owner"), o);
        console.log(string.concat(name, " pendingOwner"), p);
        require(o == deployer, string.concat("Deploy: unexpected owner on ", name));
        require(
            p == (owner_ == deployer ? address(0) : owner_), string.concat("Deploy: unexpected pendingOwner on ", name)
        );
    }
}
