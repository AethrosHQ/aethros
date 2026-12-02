// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {HarvestPool} from "../src/HarvestPool.sol";
import {ExpiringPause} from "../src/utils/ExpiringPause.sol";
import {ShadeNFT} from "../src/ShadeNFT.sol";
import {ShadeAccount} from "../src/ShadeAccount.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";

contract BoosterStub {
    function boost(HarvestPool pool, uint256 id, uint16 bps) external {
        pool.setBoost(id, bps);
    }
}

contract HarvestPoolTest is Test {
    ERC6551Registry registry;
    ShadeAccount impl;
    ShadeNFT nft;
    HarvestPool pool;
    BoosterStub booster;

    address treasury = address(0x7EA5);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    receive() external payable {}

    function setUp() public {
        vm.warp(100 days);
        registry = new ERC6551Registry();
        impl = new ShadeAccount();
        nft = new ShadeNFT(address(registry), address(impl), treasury);
        pool = new HarvestPool(address(nft));
        booster = new BoosterStub();
        nft.setUrn(address(this));
        nft.setPool(address(pool));
        vm.deal(address(this), 1000 ether);
    }

    function _mint(address to, uint8 tier) internal returns (uint256 id) {
        (id,) = nft.mint(to, tier, keccak256("seed"));
    }

    function _fund(uint256 amt) internal {
        (bool ok,) = address(pool).call{value: amt}("");
        require(ok);
    }

    function _ids(uint256 a) internal pure returns (uint256[] memory ids) {
        ids = new uint256[](1);
        ids[0] = a;
    }

    function test_weightedSplit() public {
        uint256 c = _mint(alice, 0);
        uint256 m = _mint(bob, 4);
        _fund(31 ether);
        pool.harvest();
        uint256 pc = pool.pending(c);
        uint256 pm = pool.pending(m);
        assertGt(pc, 0);
        assertApproxEqAbs(pm, 30 * pc, 30);
        assertApproxEqAbs(pc + pm, 31 ether - 0.1 ether, 31);
    }

    function test_bountyCapped() public {
        _mint(alice, 0);
        _fund(50 ether);
        uint256 before_ = address(this).balance;
        vm.expectEmit(false, false, false, true);
        emit HarvestPool.Harvested(49.9 ether, 0.1 ether, address(this));
        pool.harvest();
        assertEq(address(this).balance - before_, 0.1 ether);
        assertEq(pool.undistributed(), 0);
    }

    function test_bountySmallIsOnePercent() public {
        _mint(alice, 0);
        _fund(1 ether);
        uint256 before_ = address(this).balance;
        pool.harvest();
        assertEq(address(this).balance - before_, 0.01 ether);
    }

    function test_harvestTooSoon() public {
        _mint(alice, 0);
        _fund(1 ether);
        pool.harvest();
        _fund(1 ether);
        vm.expectRevert(HarvestPool.TooSoon.selector);
        pool.harvest();
        vm.warp(block.timestamp + 1 days - 1);
        vm.expectRevert(HarvestPool.TooSoon.selector);
        pool.harvest();
        vm.warp(block.timestamp + 1);
        pool.harvest();
        assertEq(pool.harvestCount(), 2);
    }

    function test_noWeightKeepsFunds() public {
        _fund(5 ether);
        pool.harvest();
        assertEq(pool.undistributed(), 5 ether);
        assertEq(pool.harvestCount(), 0);
        assertEq(pool.lastHarvest(), 0);
        assertEq(address(pool).balance, 5 ether);
        // once a Shade exists the funds are distributable immediately
        uint256 id = _mint(alice, 1);
        pool.harvest();
        assertGt(pool.pending(id), 4.9 ether);
    }

    function test_nothingToHarvestReverts() public {
        _mint(alice, 0);
        vm.expectRevert(HarvestPool.NothingToHarvest.selector);
        pool.harvest();
    }

    function test_settlePaysAccount() public {
        uint256 id = _mint(alice, 2);
        address acct = nft.accountOf(id);
        _fund(10 ether);
        pool.harvest();
        uint256 p = pool.pending(id);
        assertEq(p, 9.9 ether);
        uint256 bal = acct.balance;
        vm.prank(bob); // anyone may settle
        pool.settle(_ids(id));
        assertEq(acct.balance - bal, p);
        assertEq(pool.pending(id), 0);
        // second settle is a no-op
        pool.settle(_ids(id));
        assertEq(acct.balance - bal, p);
    }

    function test_settleUnregisteredIsNoop() public {
        pool.settle(_ids(999));
        assertEq(pool.pending(999), 0);
    }

    function test_transferKeepsPendingWithToken() public {
        uint256 id = _mint(alice, 3);
        address acct = nft.accountOf(id);
        _fund(10 ether);
        pool.harvest();
        uint256 p = pool.pending(id);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertEq(pool.pending(id), p);
        pool.settle(_ids(id));
        assertEq(acct.balance, p);
        assertEq(alice.balance, 0);
        assertEq(bob.balance, 0);
    }

    function test_unregisterStopsAccrual() public {
        uint256 a = _mint(alice, 0);
        uint256 b = _mint(bob, 0);
        vm.prank(address(nft));
        pool.unregister(a);
        assertEq(pool.totalWeight(), 1);
        assertEq(pool.weightOf(a), 0);
        _fund(10 ether);
        pool.harvest();
        assertEq(pool.pending(a), 0);
        assertEq(pool.pending(b), 9.9 ether);
        pool.settle(_ids(a)); // no-op
    }

    function test_lateRegistrantGetsNothingFromPastHarvest() public {
        uint256 a = _mint(alice, 0);
        _fund(10 ether);
        pool.harvest();
        uint256 b = _mint(bob, 4);
        assertEq(pool.pending(b), 0);
        assertEq(pool.pending(a), 9.9 ether);
        assertEq(pool.harvestsSince(a), 1);
        assertEq(pool.harvestsSince(b), 0);
        vm.warp(block.timestamp + 1 days);
        _fund(1 ether);
        pool.harvest();
        assertEq(pool.harvestsSince(a), 2);
        assertEq(pool.harvestsSince(b), 1);
        assertEq(pool.harvestsSince(12345), 0);
    }

    function test_onlyNftRegisters() public {
        vm.expectRevert(HarvestPool.NotNFT.selector);
        pool.register(1, 0);
        vm.expectRevert(HarvestPool.NotNFT.selector);
        pool.unregister(1);
        vm.prank(address(nft));
        vm.expectRevert(HarvestPool.InvalidTier.selector);
        pool.register(1, 5);
    }

    function test_pauseOnlyBlocksHarvest() public {
        uint256 id = _mint(alice, 0);
        _fund(1 ether);
        pool.pause();
        vm.expectRevert();
        pool.harvest();
        _mint(bob, 1); // register still works
        pool.settle(_ids(id)); // settle still works
        pool.unpause();
        assertEq(pool.pausedUntil(), 0);
        pool.harvest();
    }

    function test_pauseExpiresAfter7Days() public {
        _mint(alice, 0);
        _fund(1 ether);
        uint256 t0 = block.timestamp;
        pool.pause();
        assertEq(pool.pausedUntil(), t0 + 7 days);

        vm.expectRevert(ExpiringPause.EnforcedPause.selector);
        pool.pause(); // cannot extend a running pause

        vm.warp(t0 + 7 days - 1);
        vm.expectRevert(ExpiringPause.EnforcedPause.selector);
        pool.harvest();

        vm.warp(t0 + 7 days);
        assertFalse(pool.paused());
        pool.harvest();
        assertEq(pool.harvestCount(), 1);

        // Re-pausing after the 8-day cooldown is allowed, again for at most 7 days.
        vm.warp(t0 + 8 days);
        pool.pause();
        assertEq(pool.pausedUntil(), t0 + 15 days);
    }

    function test_repauseAtExpiryReverts() public {
        uint256 t0 = block.timestamp;
        pool.pause();
        vm.warp(t0 + 7 days);
        assertFalse(pool.paused());
        vm.expectRevert(ExpiringPause.PauseCooldown.selector);
        pool.pause();
    }

    function test_unpauseThenPauseSameBlockReverts() public {
        pool.pause();
        pool.unpause();
        vm.expectRevert(ExpiringPause.PauseCooldown.selector);
        pool.pause();
    }

    function test_pauseAfterCooldownWorks() public {
        uint256 t0 = block.timestamp;
        pool.pause();
        vm.warp(t0 + 8 days);
        pool.pause();
        assertEq(pool.pausedUntil(), t0 + 15 days);
    }

    function test_harvestPossibleInGuaranteedWindow() public {
        _mint(alice, 0);
        _fund(1 ether);
        uint256 t0 = block.timestamp;
        pool.pause();
        vm.warp(t0 + 7 days);
        // Pause expired and the cooldown still blocks a new one: harvest goes through.
        vm.expectRevert(ExpiringPause.PauseCooldown.selector);
        pool.pause();
        pool.harvest();
        assertEq(pool.harvestCount(), 1);
    }

    function test_pauseExpiresWithoutOwner() public {
        _mint(alice, 0);
        _fund(1 ether);
        pool.pause();
        pool.transferOwnership(address(0xDEAD));
        vm.prank(address(0xDEAD));
        pool.acceptOwnership();
        vm.warp(block.timestamp + 7 days);
        pool.harvest();
        assertEq(pool.harvestCount(), 1);
    }

    function test_unpauseWhenNotPausedReverts() public {
        vm.expectRevert(ExpiringPause.ExpectedPause.selector);
        pool.unpause();
    }

    function test_receiveAcceptsHypeFromAnyone() public {
        vm.deal(bob, 1 ether);
        vm.prank(bob);
        (bool ok,) = address(pool).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(pool.undistributed(), 1 ether);
    }

    function test_ascendFlowWithRealNft() public {
        uint256 id = _mint(alice, 4);
        _fund(10 ether);
        pool.harvest();
        address acct = nft.accountOf(id);
        assertEq(pool.pending(id), 9.9 ether);
        vm.prank(alice);
        nft.ascend(id);
        // pending was settled into the wallet, then 95% went to the holder and 5% back to the pool
        assertEq(alice.balance, 9.9 ether * 95 / 100);
        assertEq(pool.undistributed(), 9.9 ether * 5 / 100);
        assertEq(acct.balance, 0);
        assertEq(pool.totalWeight(), 0);
        assertEq(pool.pending(id), 0);
    }

    // ---- booster ----

    function _setBooster() internal {
        pool.setBooster(address(booster));
        vm.warp(block.timestamp + 48 hours);
    }

    function test_boosterMustBeContract() public {
        vm.expectRevert(HarvestPool.NotContract.selector);
        pool.setBooster(address(0xBEEF));
    }

    function test_boosterOnlyOwner() public {
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, bob));
        pool.setBooster(address(booster));
    }

    function test_boosterOnce() public {
        vm.expectEmit(false, false, false, true);
        emit HarvestPool.BoosterSet(address(booster), block.timestamp + 48 hours);
        pool.setBooster(address(booster));
        assertEq(pool.boosterActiveAt(), block.timestamp + 48 hours);
        vm.expectRevert(HarvestPool.BoosterAlreadySet.selector);
        pool.setBooster(address(booster));
    }

    function test_boostBefore48hReverts() public {
        uint256 id = _mint(alice, 0);
        pool.setBooster(address(booster));
        vm.warp(block.timestamp + 48 hours - 1);
        vm.expectRevert(HarvestPool.BoosterNotActive.selector);
        booster.boost(pool, id, 20000);
    }

    function test_boostOnlyBooster() public {
        uint256 id = _mint(alice, 0);
        _setBooster();
        vm.expectRevert(HarvestPool.NotBooster.selector);
        pool.setBoost(id, 20000);
    }

    function test_boostAbove30000Reverts() public {
        uint256 id = _mint(alice, 0);
        _setBooster();
        vm.expectRevert(HarvestPool.InvalidBoost.selector);
        booster.boost(pool, id, 30001);
        vm.expectRevert(HarvestPool.InvalidBoost.selector);
        booster.boost(pool, id, 0);
        booster.boost(pool, id, 30000);
        assertEq(pool.weightOf(id), 3);
    }

    /// The booster can only raise a Shade's weight, never cut it below the tier weight.
    function test_boostBelow10000Reverts() public {
        uint256 id = _mint(alice, 4); // weight 30
        uint256 other = _mint(bob, 0);
        _setBooster();
        vm.expectRevert(HarvestPool.InvalidBoost.selector);
        booster.boost(pool, id, 9999);
        vm.expectRevert(HarvestPool.InvalidBoost.selector);
        booster.boost(pool, other, 1);
        assertEq(pool.weightOf(id), 30);

        booster.boost(pool, id, 10000);
        assertEq(pool.weightOf(id), 30);
        booster.boost(pool, id, 15000);
        assertEq(pool.weightOf(id), 45);
        // Back down to the base is allowed; below it is not.
        booster.boost(pool, id, 10000);
        assertEq(pool.weightOf(id), 30);
        assertEq(pool.totalWeight(), 31);
    }

    function test_boostUnregisteredReverts() public {
        _setBooster();
        vm.expectRevert(HarvestPool.NotRegistered.selector);
        booster.boost(pool, 77, 20000);
    }

    function test_boostSettlesFirst() public {
        uint256 id = _mint(alice, 2); // weight 4
        uint256 other = _mint(bob, 2); // weight 4
        _setBooster();
        address acct = nft.accountOf(id);
        _fund(10 ether);
        pool.harvest();
        uint256 p = pool.pending(id);
        assertGt(p, 0);
        booster.boost(pool, id, 20000);
        assertEq(acct.balance, p); // paid out first
        assertEq(pool.pending(id), 0); // debt re-based: no double count
        assertEq(pool.weightOf(id), 8);
        assertEq(pool.totalWeight(), 12);
        assertEq(pool.pending(other), p);
        pool.settle(_ids(other));
        // next harvest splits 8:4
        vm.warp(block.timestamp + 1 days);
        _fund(12 ether);
        pool.harvest();
        assertApproxEqAbs(pool.pending(id), 2 * pool.pending(other), 2);
    }

    // ---- surface ----

    function _has(string[] memory keys, string memory s) internal pure returns (bool) {
        for (uint256 i; i < keys.length; i++) {
            if (keccak256(bytes(keys[i])) == keccak256(bytes(s))) return true;
        }
        return false;
    }

    function test_ownerHasNoWithdraw() public {
        string memory json = vm.readFile("out/HarvestPool.sol/HarvestPool.json");
        string[] memory keys = vm.parseJsonKeys(json, ".methodIdentifiers");

        // Every state-changing external (receive is not a selector).
        string[11] memory mutating = [
            "harvest()",
            "settle(uint256[])",
            "register(uint256,uint8)",
            "unregister(uint256)",
            "setBooster(address)",
            "setBoost(uint256,uint16)",
            "pause()",
            "unpause()",
            "renounceOwnership()",
            "transferOwnership(address)",
            "acceptOwnership()"
        ];
        // Read-only externals.
        string[19] memory views = [
            "pending(uint256)",
            "weightOf(uint256)",
            "harvestsSince(uint256)",
            "owner()",
            "pendingOwner()",
            "paused()",
            "pausedUntil()",
            "lastPauseStart()",
            "nft()",
            "totalWeight()",
            "accPerWeight()",
            "undistributed()",
            "lastHarvest()",
            "harvestCount()",
            "boosterActiveAt()",
            "booster()",
            "registeredAt(uint256)",
            "BOUNTY_CAP()",
            "HARVEST_INTERVAL()"
        ];

        assertEq(keys.length, mutating.length + views.length, "unexpected selector count");
        for (uint256 i; i < mutating.length; i++) {
            assertTrue(_has(keys, mutating[i]), mutating[i]);
        }
        for (uint256 i; i < views.length; i++) {
            assertTrue(_has(keys, views[i]), views[i]);
        }
    }
}
