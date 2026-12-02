// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {ShadeAccount} from "../src/ShadeAccount.sol";
import {ShadeNFT} from "../src/ShadeNFT.sol";
import {HarvestPool} from "../src/HarvestPool.sol";
import {SummoningUrn} from "../src/SummoningUrn.sol";

/// @notice Shared deployment logic used by the deploy script and the fork test.
///         All functions are internal, so every deployment is made by the calling context
///         (the broadcaster in a script, the test contract in a test).
library AethrosDeployer {
    address internal constant CANONICAL_REGISTRY = 0x000000006551c19487814612e58FE06813775758;

    struct Addresses {
        address registry;
        address accountImpl;
        address nft;
        address pool;
        address urn;
    }

    /// @param deployer The account making the deployments (owner of everything until transferred).
    /// @param owner_   Final owner of the NFT, pool and urn. Ownership is only transferred when it differs from `deployer`.
    function deploy(address deployer, address owner_, address treasury, string memory baseUri)
        internal
        returns (Addresses memory a)
    {
        a.registry = CANONICAL_REGISTRY.code.length != 0 ? CANONICAL_REGISTRY : address(new ERC6551Registry());
        a.accountImpl = address(new ShadeAccount());

        ShadeNFT nft = new ShadeNFT(a.registry, a.accountImpl, treasury);
        HarvestPool pool = new HarvestPool(address(nft));
        SummoningUrn urn = new SummoningUrn(address(nft), payable(address(pool)), treasury);
        a.nft = address(nft);
        a.pool = address(pool);
        a.urn = address(urn);

        nft.setUrn(a.urn);
        nft.setPool(a.pool);
        require(address(urn.nft()) == a.nft && urn.pool() == address(nft.pool()), "Deploy: wiring mismatch");

        if (bytes(baseUri).length != 0) nft.setBaseURI(baseUri);

        if (owner_ != deployer) {
            nft.transferOwnership(owner_);
            pool.transferOwnership(owner_);
            urn.transferOwnership(owner_);
        }
    }
}
