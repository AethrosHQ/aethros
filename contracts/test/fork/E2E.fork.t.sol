// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {SummoningUrn} from "../../src/SummoningUrn.sol";
import {ShadeNFT} from "../../src/ShadeNFT.sol";
import {HarvestPool} from "../../src/HarvestPool.sol";
import {MockArbSys} from "../mocks/MockArbSys.sol";
import {AethrosDeployer} from "../../script/AethrosDeployer.sol";

/// @notice End-to-end run on a read-only fork of Elysium, using the canonical ERC-6551 registry.
///         Skipped when ELYSIUM_RPC is not set. Nothing is ever sent to the live network.
contract E2EForkTest is Test {
    address constant CANONICAL_REGISTRY = 0x000000006551c19487814612e58FE06813775758;

    address treasury = address(0x7EA5);
    address owner = address(0x0123);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address keeper = address(0x6EE9E7);

    ShadeNFT nft;
    HarvestPool pool;
    SummoningUrn urn;

    receive() external payable {}

    function test_fullLifecycleOnFork() public {
        string memory rpc = vm.envOr("ELYSIUM_RPC", string(""));
        if (bytes(rpc).length == 0) {
            console.log("ELYSIUM_RPC not set: skipping fork test");
            return;
        }
        vm.createSelectFork(rpc);
        assertEq(block.chainid, 99901);
        assertGt(CANONICAL_REGISTRY.code.length, 0);

        // Local ArbSys stand-in on the fork so the test controls block numbers and hashes.
        vm.etch(address(0x64), address(new MockArbSys()).code);
        MockArbSys arb = MockArbSys(address(0x64));
        arb.setNumber(1000);

        AethrosDeployer.Addresses memory a = AethrosDeployer.deploy(address(this), owner, treasury, "");
        assertEq(a.registry, CANONICAL_REGISTRY, "canonical registry used");
        nft = ShadeNFT(a.nft);
        pool = HarvestPool(payable(a.pool));
        urn = SummoningUrn(a.urn);
        // Two-step ownership: the deployer keeps control until the final owner accepts.
        assertEq(nft.pendingOwner(), owner);
        assertEq(pool.pendingOwner(), owner);
        assertEq(urn.pendingOwner(), owner);
        vm.startPrank(owner);
        nft.acceptOwnership();
        pool.acceptOwnership();
        urn.acceptOwnership();
        vm.stopPrank();
        assertEq(nft.owner(), owner);
        assertEq(pool.owner(), owner);
        assertEq(urn.owner(), owner);

        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);

        // Alice commits one Shade and reveals it.
        uint256 price = urn.price();
        assertEq(price, 0.25 ether);
        vm.prank(alice);
        uint256 id = urn.commit{value: price}(1, 0);
        (,,, uint256 target,,) = urn.commits(id);
        arb.setHash(target, keccak256("elysium-fork"));
        arb.setNumber(target + 1);
        vm.prank(keeper);
        urn.reveal(id);

        assertEq(nft.totalMinted(), 1);
        assertEq(nft.ownerOf(1), alice);
        address wallet = nft.accountOf(1);
        uint256 walletValue = wallet.balance;
        assertGt(walletValue, 0);
        assertGt(wallet.code.length, 0);

        // A second commit by Bob feeds the pool (10% of one price) so there is something to harvest.
        uint256 poolBeforeBob = address(pool).balance;
        vm.prank(bob);
        uint256 id2 = urn.commit{value: price}(1, 0);
        assertEq(address(pool).balance, poolBeforeBob + price / 10);
        (,,, uint256 target2,,) = urn.commits(id2);
        arb.setHash(target2, keccak256("elysium-fork-2"));
        arb.setNumber(target2 + 1);
        vm.prank(keeper);
        urn.reveal(id2);

        // Harvest after a day, settle Alice's share into her wallet.
        vm.warp(block.timestamp + 1 days);
        vm.prank(keeper);
        pool.harvest();
        uint256 reward = pool.pending(1);
        assertGt(reward, 0, "alice earns a reward");
        uint256[] memory ids = new uint256[](1);
        ids[0] = 1;
        pool.settle(ids);
        assertEq(wallet.balance, walletValue + reward);
        assertEq(pool.pending(1), 0);

        _ascendAndCheck(wallet);
    }

    /// @dev Ascend: the holder gets 95% of the wallet, the pool 5%.
    function _ascendAndCheck(address wallet) internal {
        uint256 total = wallet.balance;
        uint256 fee = (total * 500) / 10_000;
        uint256 aliceBefore = alice.balance;
        uint256 poolBefore = address(pool).balance;
        uint256 undistributedBefore = pool.undistributed();

        vm.prank(alice);
        nft.ascend(1);

        assertEq(alice.balance - aliceBefore, total - fee, "holder gets 95%");
        assertEq(address(pool).balance - poolBefore, fee, "pool gets 5%");
        assertEq(pool.undistributed() - undistributedBefore, fee, "fee is added to undistributed");
        assertEq(wallet.balance, 0);
        vm.expectRevert();
        nft.ownerOf(1);
    }
}
