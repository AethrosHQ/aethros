// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";

/// @notice Network checks shared by the broadcast scripts.
///         NETWORK must be "anvil" or "elysium".
///         - elysium: the chain id must be 99901, CONFIRM_NETWORK must equal "elysium", and the RPC
///           must not answer `anvil_nodeInfo` (an anvil fork of Elysium has the same chain id).
///         - anvil: when broadcasting, the RPC must answer `anvil_nodeInfo`, so a local run can
///           never spend real HYPE on Elysium.
abstract contract NetworkGuard is Script {
    uint256 internal constant ELYSIUM_CHAIN_ID = 99901;

    function _checkNetwork(string memory network, bool broadcasting) internal returns (bool isElysium) {
        isElysium = _eq(network, "elysium");
        require(isElysium || _eq(network, "anvil"), "NETWORK must be anvil or elysium");

        bool anvilNode = _rpcIsAnvil();
        if (isElysium) {
            require(block.chainid == ELYSIUM_CHAIN_ID, "NETWORK=elysium but the chain id is not 99901");
            require(
                _eq(vm.envOr("CONFIRM_NETWORK", string("")), "elysium"),
                "NETWORK=elysium needs CONFIRM_NETWORK=elysium"
            );
            require(!anvilNode, "NETWORK=elysium but the RPC answers anvil_nodeInfo (a local fork)");
        } else if (broadcasting) {
            require(anvilNode, "NETWORK=anvil but the RPC does not answer anvil_nodeInfo");
        }
    }

    /// @dev True when the script's RPC answers the anvil-only `anvil_nodeInfo` method. Without an
    ///      RPC (a plain in-memory dry run) the call fails and this returns false.
    function _rpcIsAnvil() internal returns (bool) {
        try vm.rpc("anvil_nodeInfo", "[]") returns (bytes memory) {
            return true;
        } catch {
            return false;
        }
    }

    function _eq(string memory a, string memory b) internal pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }
}
