// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ExpiringPause} from "../src/utils/ExpiringPause.sol";
import {SummoningUrn} from "../src/SummoningUrn.sol";
import {ShadeNFT} from "../src/ShadeNFT.sol";
import {ShadeAccount} from "../src/ShadeAccount.sol";
import {HarvestPool} from "../src/HarvestPool.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {MockArbSys} from "./mocks/MockArbSys.sol";

/// @notice Commits from a contract with no receive() and no onERC721Received.
contract RejectingCommitter {
    function commit(SummoningUrn urn, uint8 count) external payable returns (uint256) {
        return urn.commit{value: msg.value}(count, 0);
    }
}

contract SummoningUrnTest is Test {
    ERC6551Registry registry;
    ShadeAccount impl;
    ShadeNFT nft;
    HarvestPool pool;
    SummoningUrn urn;
    MockArbSys arb;

    address treasury = address(0x7EA5);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address keeper = address(0x6EE9E7);

    uint8 constant COMMON = 0;
    uint8 constant RARE = 1;
    uint8 constant EPIC = 2;
    uint8 constant LEGENDARY = 3;
    uint8 constant MYTHIC = 4;

    receive() external payable {}

    function setUp() public {
        vm.warp(100 days);
        vm.etch(address(0x64), address(new MockArbSys()).code);
        arb = MockArbSys(address(0x64));
        arb.setNumber(1000);

        registry = new ERC6551Registry();
        impl = new ShadeAccount();
        nft = new ShadeNFT(address(registry), address(impl), treasury);
        pool = new HarvestPool(address(nft));
        urn = new SummoningUrn(address(nft), payable(address(pool)), treasury);
        nft.setUrn(address(urn));
        nft.setPool(address(pool));

        vm.deal(address(this), 10_000 ether);
        vm.deal(alice, 10_000 ether);
        vm.deal(bob, 10_000 ether);
    }

    // ------------------------------------------------------------- helpers

    function _commit(address user, uint8 count) internal returns (uint256 id) {
        uint256 value = uint256(count) * urn.price(); // read before prank: prank applies to the next call
        vm.prank(user);
        id = urn.commit{value: value}(count, 0);
    }

    function _target(uint256 id) internal view returns (uint256 target) {
        (,,, target,,) = urn.commits(id);
    }

    function _maxTier(uint256 id) internal view returns (uint8 maxTier) {
        (,, maxTier,,,) = urn.commits(id);
    }

    /// @dev Moves the L2 chain past the target and sets its hash.
    function _mineTarget(uint256 id, bytes32 h) internal {
        uint256 target = _target(id);
        arb.setHash(target, h);
        arb.setNumber(target + 1);
    }

    function _reveal(uint256 id) internal returns (uint256[] memory ids, uint8[] memory tiers) {
        uint256 first = nft.totalMinted() + 1;
        vm.prank(keeper);
        urn.reveal(id);
        uint256 last = nft.totalMinted();
        ids = new uint256[](last + 1 - first);
        tiers = new uint8[](ids.length);
        for (uint256 i; i < ids.length; i++) {
            ids[i] = first + i;
            tiers[i] = nft.tierOf(first + i);
        }
    }

    function _assertBalanceInvariant() internal view {
        assertEq(address(urn).balance, urn.reserve() + urn.treasuryBalance(), "balance != reserve + treasury");
        assertGe(urn.reserve(), urn.escrowed(), "reserve < escrowed");
    }

    function _mult(uint8 t) internal pure returns (uint256) {
        if (t == 0) return 5000;
        if (t == 1) return 8000;
        if (t == 2) return 15000;
        if (t == 3) return 30000;
        return 80000;
    }

    // --------------------------------------------------------------- commit

    function test_commitSplits() public {
        uint256 poolBefore = address(pool).balance;
        uint256 id = _commit(alice, 1);

        assertEq(id, 1);
        uint256 p = urn.price();
        assertEq(address(pool).balance - poolBefore, p / 10, "pool share");
        assertEq(pool.undistributed(), p / 10, "pool accounted");
        assertEq(urn.treasuryBalance(), p / 20, "treasury share");
        assertEq(urn.reserve(), (p * 85) / 100, "reserve share");
        assertEq(urn.reserved(), 1);
        assertEq(urn.lastCommitAt(), block.timestamp);
        _assertBalanceInvariant();

        (address user, uint8 count, uint8 maxTier, uint256 target, uint256 locked, bool revealed) = urn.commits(id);
        assertEq(user, alice);
        assertEq(count, 1);
        assertEq(maxTier, RARE);
        assertEq(target, 1002);
        assertEq(locked, p * 8 / 10); // Rare payout (0.8x)
        assertFalse(revealed);
        assertEq(urn.escrowed(), p * 8 / 10);
    }

    function test_defaultPriceIsQuarterHype() public view {
        assertEq(urn.price(), 0.25 ether);
        assertEq(urn.price(), 250000000000000000);
    }

    /// @dev 0.25 ether divides exactly through the 85/10/5 split and every tier multiplier.
    function test_defaultPriceHasNoDust() public {
        uint256 p = urn.price();
        assertEq((p * 85) % 100, 0);
        assertEq((p * 10) % 100, 0);
        assertEq((p * 5) % 100, 0);
        uint256[5] memory mults = [uint256(5000), 8000, 15000, 30000, 80000];
        for (uint256 i; i < 5; i++) {
            assertEq((p * mults[i]) % 10000, 0, "multiplier divides exactly");
        }
        _commit(alice, 5);
        assertEq(urn.treasuryBalance(), (p * 5 * 5) / 100, "no rounding dust in treasury");
    }

    function test_commitDustGoesToTreasury() public {
        urn.setPrice(1 ether + 7);
        _commit(alice, 3);
        uint256 amount = 3 * (1 ether + 7);
        uint256 poolShare = (amount * 10) / 100;
        uint256 reserveShare = (amount * 85) / 100;
        assertEq(urn.reserve(), reserveShare);
        assertEq(urn.treasuryBalance(), amount - reserveShare - poolShare);
        _assertBalanceInvariant();
    }

    function test_commitEmits() public {
        vm.expectEmit(true, true, false, true);
        emit SummoningUrn.Committed(1, alice, 2, RARE, 1002);
        _commit(alice, 2);
    }

    function test_commitWrongValueReverts() public {
        vm.prank(alice);
        vm.expectRevert(SummoningUrn.WrongPayment.selector);
        urn.commit{value: 1 ether}(2, 0);
    }

    function test_commitZeroCountReverts() public {
        vm.prank(alice);
        vm.expectRevert(SummoningUrn.InvalidCount.selector);
        urn.commit{value: 0}(0, 0);
    }

    function test_priceLockedAfterFirstCommit() public {
        urn.setPrice(2 ether);
        assertEq(urn.price(), 2 ether);

        vm.expectRevert(SummoningUrn.InvalidPrice.selector);
        urn.setPrice(0);

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        urn.setPrice(3 ether);

        _commit(alice, 1);
        vm.expectRevert(SummoningUrn.AlreadyStarted.selector);
        urn.setPrice(3 ether);
        assertEq(urn.price(), 2 ether);
    }

    function test_maxPerTxGenesis() public {
        assertEq(urn.waveCap(), 333);
        assertEq(urn.maxPerTx(), 5);

        vm.prank(alice);
        vm.expectRevert(SummoningUrn.InvalidCount.selector);
        urn.commit{value: 6 ether}(6, 0);

        _commit(alice, 5);
        assertEq(urn.reserved(), 5);

        urn.setWaveCap(666);
        assertEq(urn.maxPerTx(), 10);
        _commit(alice, 10);

        vm.prank(alice);
        vm.expectRevert(SummoningUrn.InvalidCount.selector);
        urn.commit{value: 11 ether}(11, 0);
    }

    function test_waveCapEnforced() public {
        // 66 * 5 = 330 reserved, then 3 more fit exactly.
        for (uint256 i; i < 66; i++) {
            _commit(alice, 5);
        }
        assertEq(urn.reserved(), 330);

        uint256 pay = 4 * urn.price();
        vm.prank(alice);
        vm.expectRevert(SummoningUrn.WaveCapExceeded.selector);
        urn.commit{value: pay}(4, 0);

        _commit(alice, 3);
        assertEq(urn.reserved(), 333);

        pay = urn.price();
        vm.prank(alice);
        vm.expectRevert(SummoningUrn.WaveCapExceeded.selector);
        urn.commit{value: pay}(1, 0);

        urn.setWaveCap(666);
        _commit(alice, 1);
        assertEq(urn.reserved(), 334);
    }

    function test_waveCapOnlyUp() public {
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(332);
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(333);
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(3334);

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        urn.setWaveCap(1000);

        urn.setWaveCap(1000);
        assertEq(urn.waveCap(), 1000);
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(999);
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(1000);
        urn.setWaveCap(3333);
        assertEq(urn.waveCap(), 3333);
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(3333);
    }

    function test_waveStepTooSmallReverts() public {
        vm.expectRevert(SummoningUrn.WaveStepTooSmall.selector);
        urn.setWaveCap(334);
        vm.expectRevert(SummoningUrn.WaveStepTooSmall.selector);
        urn.setWaveCap(333 + 332);
        assertEq(urn.waveCap(), 333);
    }

    function test_waveStepExactMinimumWorks() public {
        assertEq(urn.MIN_WAVE_STEP(), 333);
        urn.setWaveCap(333 + 333);
        assertEq(urn.waveCap(), 666);
        vm.expectRevert(SummoningUrn.WaveStepTooSmall.selector);
        urn.setWaveCap(666 + 332);
        urn.setWaveCap(666 + 333);
        assertEq(urn.waveCap(), 999);
    }

    function test_waveJumpToMaxWithSmallGap() public {
        urn.setWaveCap(3001);
        // Only 332 below the maximum, still allowed because it is MAX_SUPPLY.
        vm.expectRevert(SummoningUrn.InvalidWaveCap.selector);
        urn.setWaveCap(3001);
        urn.setWaveCap(3333);
        assertEq(urn.waveCap(), 3333);
    }

    function testFuzz_waveJumpToMaxFromAnyCap(uint16 start) public {
        start = uint16(bound(start, 333, 3332));
        if (start != 333) {
            if (start < 666) start = 666;
            urn.setWaveCap(start);
        }
        urn.setWaveCap(3333);
        assertEq(urn.waveCap(), 3333);
    }

    function test_waveJumpToMaxFromGenesis() public {
        urn.setWaveCap(3333);
        assertEq(urn.waveCap(), 3333);
    }

    // --------------------------------------------------------------- reveal

    function test_revealTooEarlyReverts() public {
        uint256 id = _commit(alice, 1);
        uint256 target = _target(id);

        arb.setNumber(target - 1);
        vm.expectRevert(SummoningUrn.TooEarly.selector);
        urn.reveal(id);

        arb.setNumber(target);
        vm.expectRevert(SummoningUrn.TooEarly.selector);
        urn.reveal(id);

        _mineTarget(id, keccak256("h"));
        urn.reveal(id);
        assertEq(nft.totalMinted(), 1);

        vm.expectRevert(SummoningUrn.AlreadyRevealed.selector);
        urn.reveal(id);

        vm.expectRevert(SummoningUrn.UnknownCommit.selector);
        urn.reveal(99);
    }

    function test_revealMintsToUserWithSeedAndValue() public {
        urn.seedReserve{value: 100 ether}();
        uint256 id = _commit(alice, 3);
        bytes32 h = keccak256("block");
        _mineTarget(id, h);

        uint256 reserveBefore = urn.reserve();
        (uint256[] memory ids, uint8[] memory tiers) = _reveal(id);
        assertEq(ids.length, 3);

        uint256 paid;
        for (uint256 i; i < 3; i++) {
            bytes32 seed = keccak256(abi.encode(h, id, alice, i));
            uint256 roll = uint256(seed) % 10000;
            uint8 expected = roll < 6000 ? 0 : roll < 8500 ? 1 : roll < 9500 ? 2 : roll < 9900 ? 3 : 4;
            assertEq(tiers[i], expected, "tier from roll");
            assertEq(nft.seedOf(ids[i]), seed, "seed stored");
            assertEq(nft.ownerOf(ids[i]), alice);
            uint256 value = (urn.price() * _mult(tiers[i])) / 10000;
            assertEq(nft.accountOf(ids[i]).balance, value, "wallet funded");
            paid += value;
        }
        assertEq(reserveBefore - urn.reserve(), paid);
        _assertBalanceInvariant();
    }

    function test_revealDistributionApprox() public {
        urn.setWaveCap(3333);
        urn.seedReserve{value: 2000 ether}();
        assertEq(urn.maxPerTx(), 10);

        uint256[5] memory counts;
        uint256 n = 1000;
        for (uint256 b; b < 200; b++) {
            arb.setNumber(n);
            uint256 id = _commit(alice, 10);
            assertEq(_maxTier(id), MYTHIC, "reserve must keep Mythic open");
            arb.setHash(n + 2, keccak256(abi.encode("aethros-test-hash", b)));
            arb.setNumber(n + 3);
            vm.prank(keeper);
            urn.reveal(id);
            n += 5;
        }
        uint256 total = nft.totalMinted();
        assertEq(total, 2000);
        for (uint256 t = 1; t <= total; t++) {
            counts[nft.tierOf(t)]++;
        }
        emit log_named_uint("common", counts[0]);
        emit log_named_uint("rare", counts[1]);
        emit log_named_uint("epic", counts[2]);
        emit log_named_uint("legendary", counts[3]);
        emit log_named_uint("mythic", counts[4]);

        // Common at 6000 +/- 300 bps of 2000.
        assertGe(counts[0], 1140);
        assertLe(counts[0], 1260);
        assertGt(counts[4], 0);
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();
    }

    function test_maxTierLimitedByFreeReserve() public {
        // With P = price. Zero seed. Commit of 1: reserve 0.85P, base 0.5P escrowed, free 0.35P.
        // Rare extra 0.3P fits, Epic extra 1.0P does not.
        uint256 p = urn.price();
        assertEq(urn.currentMaxTier(1), RARE);
        uint256 id = _commit(alice, 1);
        assertEq(_maxTier(id), RARE);
        assertEq(urn.escrowed(), p * 8 / 10);
        assertEq(urn.freeReserve(), p / 20);

        // Commit of 2: free 0.05P + 1.7P - 1.0P = 0.75P; Rare extra 0.6P fits, Epic 2.0P does not.
        assertEq(urn.currentMaxTier(2), RARE);
        // Commit of 5: free 0.05P + 4.25P - 2.5P = 1.8P; Rare extra 1.5P fits.
        assertEq(urn.currentMaxTier(5), RARE);

        // Seeding raises the cap; currentMaxTier must match the commit.
        urn.seedReserve{value: p}();
        uint8 predicted = urn.currentMaxTier(1);
        assertEq(predicted, EPIC);
        id = _commit(bob, 1);
        assertEq(_maxTier(id), predicted);
        _assertBalanceInvariant();
    }

    function test_revealCappedAtMaxTier() public {
        uint256 id = _commit(alice, 5);
        uint8 maxTier = _maxTier(id);
        assertEq(maxTier, RARE);
        // Find a hash where some Shade would roll above Rare.
        bytes32 h;
        for (uint256 k;; k++) {
            h = keccak256(abi.encode(k));
            bool above;
            for (uint256 i; i < 5; i++) {
                if (uint256(keccak256(abi.encode(h, id, alice, i))) % 10000 >= 8500) above = true;
            }
            if (above) break;
        }
        _mineTarget(id, h);
        (, uint8[] memory tiers) = _reveal(id);
        for (uint256 i; i < tiers.length; i++) {
            assertLe(tiers[i], maxTier);
        }
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();
    }

    function test_backToBackBatchesIndependent() public {
        urn.seedReserve{value: 8 * urn.price()}();

        uint256 a = _commit(alice, 1);
        uint256 b = _commit(bob, 1);
        // With P = price. First commit: free after base = 8.35P >= Mythic extra 7.5P.
        assertEq(_maxTier(a), MYTHIC);
        // Second: free = 0.85P + 0.85P - 0.5P = 1.2P, so Epic (extra 1.0P) is the best it gets.
        assertEq(_maxTier(b), EPIC);

        // Pick a hash that rolls Mythic for alice's Shade, so the escrow matters.
        uint256 target = _target(a);
        assertEq(_target(b), target);
        bytes32 h;
        for (uint256 k;; k++) {
            h = keccak256(abi.encode("b2b", k));
            if (uint256(keccak256(abi.encode(h, a, alice, uint256(0)))) % 10000 >= 9900) break;
        }
        arb.setHash(target, h);
        arb.setNumber(target + 1);

        uint256 snap = vm.snapshotState();

        // Forward order.
        vm.prank(keeper);
        urn.reveal(a);
        vm.prank(keeper);
        urn.reveal(b);
        uint8 fwdA = nft.tierOf(1);
        uint8 fwdB = nft.tierOf(2);
        assertEq(fwdA, MYTHIC);
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();

        vm.revertToState(snap);

        // Reverse order: b first must not eat into a's escrow.
        vm.prank(keeper);
        urn.reveal(b);
        vm.prank(keeper);
        urn.reveal(a);
        // Token ids swap, tiers per commit must not.
        assertEq(nft.tierOf(2), fwdA, "commit a tier changed by order");
        assertEq(nft.tierOf(1), fwdB, "commit b tier changed by order");
        assertEq(nft.ownerOf(2), alice);
        assertEq(nft.ownerOf(1), bob);
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();
    }

    function test_expiredAllCommon() public {
        urn.seedReserve{value: 100 ether}();
        uint256 id = _commit(alice, 5);
        assertEq(_maxTier(id), MYTHIC);
        uint256 target = _target(id);
        arb.setHash(target, keccak256("would-be-hash"));

        // target + 257: the hash is gone, so the commit is expired.
        arb.setNumber(target + 257);
        uint256 reserveBefore = urn.reserve();
        uint256 aliceBefore = alice.balance;
        (uint256[] memory ids, uint8[] memory tiers) = _reveal(id);
        assertEq(ids.length, 5);
        for (uint256 i; i < 5; i++) {
            assertEq(tiers[i], COMMON);
            assertEq(nft.seedOf(ids[i]), keccak256(abi.encode(bytes32(0), id, alice, i)));
            assertEq(nft.accountOf(ids[i]).balance, urn.price() / 2);
            assertEq(nft.ownerOf(ids[i]), alice);
        }
        assertEq(reserveBefore - urn.reserve(), 5 * urn.price() / 2);
        assertEq(alice.balance, aliceBefore, "no refund");
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();
    }

    function test_revealAtLastValidBlockUsesHash() public {
        urn.seedReserve{value: 100 ether}();
        uint256 id = _commit(alice, 1);
        uint256 target = _target(id);
        bytes32 h = keccak256("late");
        arb.setHash(target, h);
        arb.setNumber(target + 256);
        (uint256[] memory ids,) = _reveal(id);
        assertEq(nft.seedOf(ids[0]), keccak256(abi.encode(h, id, alice, uint256(0))));
    }

    function test_revealToRejectingContract() public {
        RejectingCommitter c = new RejectingCommitter();
        uint256 id = c.commit{value: 2 * urn.price()}(urn, 2);
        (address user,,,,,) = urn.commits(id);
        assertEq(user, address(c));

        _mineTarget(id, keccak256("rejector"));
        (uint256[] memory ids, uint8[] memory tiers) = _reveal(id);
        assertEq(ids.length, 2);
        for (uint256 i; i < 2; i++) {
            assertEq(nft.ownerOf(ids[i]), address(c));
            assertEq(nft.accountOf(ids[i]).balance, (urn.price() * _mult(tiers[i])) / 10000);
        }
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();
    }

    function test_escrowReleased() public {
        urn.seedReserve{value: 30 ether}();
        uint256 a = _commit(alice, 3);
        uint256 b = _commit(bob, 2);
        assertGt(urn.escrowed(), 0);
        _mineTarget(a, keccak256("x"));
        _reveal(a);
        _reveal(b);
        assertEq(urn.escrowed(), 0);
        assertEq(urn.freeReserve(), urn.reserve());
        assertGe(urn.reserve(), 0);
        _assertBalanceInvariant();
    }

    // ----------------------------------------------------------- close sale

    function test_closeSaleRules() public {
        // Nobody can close before the first commit, even long after deploy.
        vm.warp(block.timestamp + 365 days);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
        vm.prank(alice);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        urn.seedReserve{value: 20 ether}();
        uint256 id = _commit(alice, 2);
        uint256 t0 = block.timestamp;

        // Owner before sellout and before the timeout: reverts.
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
        // Anyone just before 30 days: reverts.
        vm.warp(t0 + 30 days - 1);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        vm.warp(t0 + 30 days);
        uint256 free = urn.freeReserve();
        uint256 escrow = urn.escrowed();
        uint256 poolBefore = address(pool).balance;
        assertGt(free, 0);

        vm.expectEmit(false, false, false, true);
        emit SummoningUrn.SaleClosed(free);
        vm.prank(bob);
        urn.closeSale();

        assertTrue(urn.closed());
        assertEq(address(pool).balance - poolBefore, free, "free reserve to pool");
        assertEq(urn.escrowed(), escrow, "escrow stays");
        assertEq(urn.reserve(), escrow);
        assertEq(urn.freeReserve(), 0);
        _assertBalanceInvariant();

        uint256 pay = urn.price();
        vm.prank(alice);
        vm.expectRevert(SummoningUrn.SaleIsClosed.selector);
        urn.commit{value: pay}(1, 0);

        vm.expectRevert(SummoningUrn.SaleIsClosed.selector);
        urn.seedReserve{value: 1 ether}();

        vm.prank(bob);
        vm.expectRevert(SummoningUrn.AlreadyClosed.selector);
        urn.closeSale();

        // The pending commit still reveals; unused escrow also goes to the pool.
        _mineTarget(id, keccak256("after-close"));
        poolBefore = address(pool).balance;
        (uint256[] memory ids, uint8[] memory tiers) = _reveal(id);
        uint256 paid;
        for (uint256 i; i < ids.length; i++) {
            paid += (urn.price() * _mult(tiers[i])) / 10000;
        }
        assertEq(address(pool).balance - poolBefore, escrow - paid, "unused escrow to pool");
        assertEq(urn.reserve(), 0);
        assertEq(urn.escrowed(), 0);
        _assertBalanceInvariant();
    }

    function _fillGenesisWave() internal {
        // 66 * 5 + 3 = 333.
        for (uint256 i; i < 66; i++) {
            _commit(alice, 5);
        }
        _commit(alice, 3);
        assertEq(urn.reserved(), urn.waveCap());
    }

    /// @dev Simulates a lost owner key: ownership moves to an address nobody controls.
    function _loseOwnership() internal {
        address lost = address(0xDEAD);
        urn.transferOwnership(lost);
        vm.prank(lost);
        urn.acceptOwnership();
        assertEq(urn.owner(), lost);
    }

    function test_staleCloseOnlyWhileWaveOpen() public {
        _fillGenesisWave();

        // Between waves the sale is full, not idle: the 30-day path does not apply.
        vm.warp(block.timestamp + 31 days);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        // The next wave opens: the idle timer restarts, so it is not closable right away.
        urn.setWaveCap(1000);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
        vm.warp(block.timestamp + 30 days - 1);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        // 30 days with no commit in the new wave make the sale idle.
        vm.warp(block.timestamp + 1);
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
        _assertBalanceInvariant();
    }

    function test_setWaveCapRefreshesIdleTimer() public {
        _commit(alice, 1);
        vm.warp(block.timestamp + 60 days);

        // Idle for 60 days, the owner opens the next wave: the sale must not be closable at once.
        urn.setWaveCap(1000);
        assertEq(urn.lastCommitAt(), block.timestamp);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        vm.warp(block.timestamp + 30 days - 1);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        vm.warp(block.timestamp + 1);
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
    }

    function test_setWaveCapBeforeFirstCommitEnablesNoClose() public {
        urn.setWaveCap(1000);
        assertEq(urn.lastCommitAt(), 0);
        vm.warp(block.timestamp + 365 days);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
    }

    function test_fullWaveCloseAfter90Days() public {
        _fillGenesisWave();
        uint256 t0 = urn.lastCommitAt();

        vm.warp(t0 + 90 days - 1);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();

        vm.warp(t0 + 90 days);
        uint256 free = urn.freeReserve();
        uint256 poolBefore = address(pool).balance;
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
        assertEq(address(pool).balance - poolBefore, free);
        _assertBalanceInvariant();
    }

    function test_closeSaleSoldOutAnyone() public {
        _commit(alice, 1);
        vm.mockCall(address(nft), abi.encodeWithSelector(ShadeNFT.totalMinted.selector), abi.encode(uint256(3333)));

        // Sold out: anyone may close immediately, no owner needed.
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
        vm.clearMockedCalls();
    }

    function test_closeSaleNotSoldOutBeforeTimeouts() public {
        _commit(alice, 1);
        vm.mockCall(address(nft), abi.encodeWithSelector(ShadeNFT.totalMinted.selector), abi.encode(uint256(3332)));
        // The owner has no special close right either.
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
        vm.clearMockedCalls();
    }

    function test_closeSaleIdleWithoutOwner() public {
        urn.seedReserve{value: 10 ether}();
        _commit(alice, 2);
        _loseOwnership();
        vm.warp(block.timestamp + 30 days);
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
        assertEq(urn.freeReserve(), 0);
        _assertBalanceInvariant();
    }

    function test_closeSaleFullWaveWithoutOwner() public {
        _fillGenesisWave();
        _loseOwnership();
        vm.warp(block.timestamp + 90 days);
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
        _assertBalanceInvariant();
    }

    function test_closeSaleSoldOutWithoutOwner() public {
        _commit(alice, 1);
        _loseOwnership();
        vm.mockCall(address(nft), abi.encodeWithSelector(ShadeNFT.totalMinted.selector), abi.encode(uint256(3333)));
        vm.prank(bob);
        urn.closeSale();
        assertTrue(urn.closed());
        vm.clearMockedCalls();
    }

    function test_noCloseBeforeFirstCommitEvenAfterLongWait() public {
        vm.warp(block.timestamp + 1000 days);
        vm.prank(bob);
        vm.expectRevert(SummoningUrn.CloseNotAllowed.selector);
        urn.closeSale();
    }

    // ---------------------------------------------------------------- pause

    function test_pauseBlocksCommitNotReveal() public {
        uint256 id = _commit(alice, 1);

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        urn.pause();

        urn.pause();
        vm.prank(alice);
        vm.expectRevert(ExpiringPause.EnforcedPause.selector);
        urn.commit{value: 1 ether}(1, 0);

        _mineTarget(id, keccak256("paused"));
        _reveal(id);
        assertEq(nft.totalMinted(), 1);

        urn.unpause();
        assertEq(urn.pausedUntil(), 0);
        _commit(alice, 1);
    }

    function test_pauseExpiresAfter7Days() public {
        uint256 t0 = block.timestamp;
        urn.pause();
        assertTrue(urn.paused());
        assertEq(urn.pausedUntil(), t0 + 7 days);

        // Pausing again while paused cannot extend the pause.
        vm.expectRevert(ExpiringPause.EnforcedPause.selector);
        urn.pause();

        vm.warp(t0 + 7 days - 1);
        assertTrue(urn.paused());
        vm.prank(alice);
        vm.expectRevert(ExpiringPause.EnforcedPause.selector);
        urn.commit{value: 1 ether}(1, 0);

        // Expired without anyone acting: commits work again.
        vm.warp(t0 + 7 days);
        assertFalse(urn.paused());
        _commit(alice, 1);

        // A new pause is allowed once the 8-day cooldown has passed and again lasts at most 7 days.
        vm.warp(t0 + 8 days);
        urn.pause();
        assertEq(urn.pausedUntil(), t0 + 15 days);
        vm.warp(t0 + 15 days);
        assertFalse(urn.paused());
        _commit(alice, 1);
    }

    function test_repauseAtExpiryReverts() public {
        uint256 t0 = block.timestamp;
        urn.pause();
        vm.warp(t0 + 7 days);
        assertFalse(urn.paused());
        vm.expectRevert(ExpiringPause.PauseCooldown.selector);
        urn.pause();

        // The unpaused window lasts a full day.
        vm.warp(t0 + 8 days - 1);
        vm.expectRevert(ExpiringPause.PauseCooldown.selector);
        urn.pause();
        _commit(alice, 1);
    }

    function test_unpauseThenPauseSameBlockReverts() public {
        urn.pause();
        urn.unpause();
        vm.expectRevert(ExpiringPause.PauseCooldown.selector);
        urn.pause();
        assertFalse(urn.paused());
        _commit(alice, 1);
    }

    function test_pauseAfterCooldownWorks() public {
        uint256 t0 = block.timestamp;
        urn.pause();
        urn.unpause();
        vm.warp(t0 + 8 days);
        urn.pause();
        assertEq(urn.lastPauseStart(), t0 + 8 days);
        assertEq(urn.pausedUntil(), t0 + 15 days);
    }

    function test_pauseExpiresWithoutOwner() public {
        urn.pause();
        _loseOwnership();
        vm.warp(block.timestamp + 7 days);
        _commit(alice, 1);
    }

    function test_unpauseWhenNotPausedReverts() public {
        vm.expectRevert(ExpiringPause.ExpectedPause.selector);
        urn.unpause();
    }

    // -------------------------------------------------------------- treasury

    function test_withdrawTreasury() public {
        urn.seedReserve{value: 5 ether}();
        _commit(alice, 4);
        uint256 reserveBefore = urn.reserve();
        uint256 escrowBefore = urn.escrowed();

        assertEq(urn.treasury(), treasury);

        // Anyone may trigger it; the payee is always the fixed treasury.
        uint256 before_ = treasury.balance;
        uint256 aliceBefore = alice.balance;
        uint256 ownerBefore = address(this).balance;
        vm.prank(alice);
        urn.withdrawTreasury();
        assertEq(alice.balance, aliceBefore, "caller receives nothing");
        assertEq(address(this).balance, ownerBefore, "owner receives nothing");
        assertEq(treasury.balance - before_, (4 * urn.price() * 5) / 100);
        assertEq(urn.treasuryBalance(), 0);
        assertEq(urn.reserve(), reserveBefore);
        assertEq(urn.escrowed(), escrowBefore);
        assertEq(address(urn).balance, reserveBefore);
        _assertBalanceInvariant();

        // Nothing more to take: a second call moves zero.
        urn.withdrawTreasury();
        assertEq(treasury.balance - before_, (4 * urn.price() * 5) / 100);
        assertEq(address(urn).balance, reserveBefore);
    }

    function test_withdrawTreasuryWithoutOwner() public {
        _commit(alice, 2);
        _loseOwnership();
        uint256 before_ = treasury.balance;
        vm.prank(bob);
        urn.withdrawTreasury();
        assertEq(treasury.balance - before_, (2 * urn.price() * 5) / 100);
        _assertBalanceInvariant();
    }

    // ------------------------------------------------------ min max tier, views

    function test_commitRevertsBelowMinMaxTier() public {
        // Zero seed: a commit of 1 gets Rare.
        assertEq(urn.currentMaxTier(1), RARE);
        uint256 pay = urn.price();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SummoningUrn.MaxTierBelowMinimum.selector, RARE, EPIC));
        urn.commit{value: pay}(1, EPIC);
        assertEq(urn.commitCount(), 0);
    }

    function test_commitPassesAtMinMaxTierEquality() public {
        urn.seedReserve{value: urn.price()}();
        uint8 predicted = urn.currentMaxTier(1);
        assertEq(predicted, EPIC);
        vm.prank(alice);
        uint256 id = urn.commit{value: urn.price()}(1, predicted);
        assertEq(_maxTier(id), EPIC);
    }

    function test_commitMinMaxTierFrontRun() public {
        urn.seedReserve{value: 8 * urn.price()}();
        // Alice sees Mythic for one Shade, but Bob's commit lands first and takes the room.
        uint8 seen = urn.currentMaxTier(1);
        assertEq(seen, MYTHIC);
        _commit(bob, 1);
        uint8 now_ = urn.currentMaxTier(1);
        assertLt(now_, seen);
        uint256 pay = urn.price();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SummoningUrn.MaxTierBelowMinimum.selector, now_, seen));
        urn.commit{value: pay}(1, seen);
    }

    function test_currentMaxTierRejectsBadCount() public {
        vm.expectRevert(SummoningUrn.InvalidCount.selector);
        urn.currentMaxTier(0);
        vm.expectRevert(SummoningUrn.InvalidCount.selector);
        urn.currentMaxTier(6);
        assertEq(urn.currentMaxTier(5), RARE);

        urn.setWaveCap(666);
        assertEq(urn.currentMaxTier(10), RARE);
        vm.expectRevert(SummoningUrn.InvalidCount.selector);
        urn.currentMaxTier(11);
    }

    function test_constructorRejectsZeroTreasury() public {
        vm.expectRevert(SummoningUrn.ZeroAddress.selector);
        new SummoningUrn(address(nft), payable(address(pool)), address(0));
    }

    function test_seedReserveOnlyOwner() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        urn.seedReserve{value: 1 ether}();

        vm.expectEmit(false, false, false, true);
        emit SummoningUrn.ReserveSeeded(3 ether);
        urn.seedReserve{value: 3 ether}();
        assertEq(urn.reserve(), 3 ether);
        assertEq(urn.freeReserve(), 3 ether);
        _assertBalanceInvariant();
    }

    function test_noPlainTransfers() public {
        (bool ok,) = address(urn).call{value: 1 ether}("");
        assertFalse(ok);
    }

    function _has(string[] memory keys, string memory s) internal pure returns (bool) {
        for (uint256 i; i < keys.length; i++) {
            if (keccak256(bytes(keys[i])) == keccak256(bytes(s))) return true;
        }
        return false;
    }

    /// @notice The owner's only value-moving function is withdrawTreasury, which moves treasuryBalance alone
    ///         (covered by test_withdrawTreasury). Reserve leaves only through reveal and closeSale.
    function test_ownerCannotTouchReserve() public view {
        string memory json = vm.readFile("out/SummoningUrn.sol/SummoningUrn.json");
        string[] memory keys = vm.parseJsonKeys(json, ".methodIdentifiers");

        // Every state-changing external.
        string[12] memory mutating = [
            "commit(uint8,uint8)",
            "reveal(uint256)",
            "closeSale()",
            "seedReserve()",
            "withdrawTreasury()",
            "setPrice(uint256)",
            "setWaveCap(uint16)",
            "pause()",
            "unpause()",
            "renounceOwnership()",
            "transferOwnership(address)",
            "acceptOwnership()"
        ];
        // Read-only externals.
        string[22] memory views = [
            "nft()",
            "pool()",
            "treasury()",
            "price()",
            "waveCap()",
            "maxPerTx()",
            "reserve()",
            "escrowed()",
            "freeReserve()",
            "treasuryBalance()",
            "reserved()",
            "lastCommitAt()",
            "closed()",
            "commitCount()",
            "commits(uint256)",
            "currentMaxTier(uint8)",
            "owner()",
            "pendingOwner()",
            "paused()",
            "pausedUntil()",
            "lastPauseStart()",
            "MIN_WAVE_STEP()"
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
