// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {SummoningUrn} from "../../src/SummoningUrn.sol";
import {ShadeNFT} from "../../src/ShadeNFT.sol";
import {HarvestPool} from "../../src/HarvestPool.sol";
import {MockArbSys} from "../mocks/MockArbSys.sol";

/// @notice Stand-in for a future token booster: forwards setBoost calls.
contract BoosterStub {
    function boost(HarvestPool pool, uint256 id, uint16 bps) external {
        pool.setBoost(id, bps);
    }
}

/// @notice Bounded random actions against the full system. Tracks the urn's expected balance
///         through ghost variables and flags any urn balance change outside the allowed paths.
contract Handler is Test {
    SummoningUrn public urn;
    ShadeNFT public nft;
    HarvestPool public pool;
    MockArbSys public arb;
    BoosterStub public booster;
    address public urnOwner;
    bool public ownerLost;

    address[] public actors;
    uint256[] public tokenIds;
    mapping(uint256 => bool) public burned;

    // Ghosts.
    uint256 public ghostIn; // value that entered the urn (commits, seeds)
    uint256 public ghostOutPoolOnCommit; // 10% forwarded to the pool inside commit
    uint256 public ghostOutReveal; // value that left through reveals (wallets + post-close surplus)
    uint256 public ghostOutClose; // value swept to the pool by closeSale
    uint256 public ghostOutTreasury; // value withdrawn by the owner
    bool public unexpectedUrnChange; // urn balance moved in a non-allowed action
    bool public accountingMismatch; // measured outflow differs from what recipients received

    // Action counters, to confirm the run actually exercises each path.
    uint256 public nCommit;
    uint256 public nReveal;
    uint256 public nRevealExpired;
    uint256 public nHarvest;
    uint256 public nSettle;
    uint256 public nAscend;
    uint256 public nTransfer;
    uint256 public nClose;
    uint256 public nBoost;
    uint256 public nPause;
    uint256 public nOwnerLost;

    constructor(
        SummoningUrn urn_,
        ShadeNFT nft_,
        HarvestPool pool_,
        MockArbSys arb_,
        BoosterStub booster_,
        address urnOwner_
    ) {
        urn = urn_;
        nft = nft_;
        pool = pool_;
        arb = arb_;
        booster = booster_;
        urnOwner = urnOwner_;
        for (uint256 i; i < 4; i++) {
            address a = address(uint160(0xAC700 + i));
            actors.push(a);
            vm.deal(a, 1_000_000 ether);
        }
        vm.deal(urnOwner_, 1_000_000 ether);
    }

    function tokenCount() external view returns (uint256) {
        return tokenIds.length;
    }

    function tokenAt(uint256 i) external view returns (uint256) {
        return tokenIds[i];
    }

    // ------------------------------------------------------------- actions

    function commit(uint256 actorSeed, uint8 countSeed) external {
        address actor = actors[actorSeed % actors.length];
        uint8 count = uint8(bound(countSeed, 1, urn.maxPerTx()));
        uint256 value = uint256(count) * urn.price();
        if (urn.closed() || urn.paused() || urn.reserved() + count > urn.waveCap()) return;
        // Half the time the caller insists on the tier it was shown, which must always hold in the same block.
        uint8 minMaxTier = actorSeed % 2 == 0 ? urn.currentMaxTier(count) : 0;

        uint256 before = address(urn).balance;
        vm.prank(actor);
        urn.commit{value: value}(count, minMaxTier);
        nCommit++;

        uint256 poolShare = (value * 10) / 100;
        ghostIn += value;
        ghostOutPoolOnCommit += poolShare;
        if (address(urn).balance != before + value - poolShare) unexpectedUrnChange = true;
    }

    function advance(uint16 blocks_) external {
        arb.setNumber(arb.number() + bound(blocks_, 1, 300));
    }

    /// @param mode 0: reveal expired (hash window passed), otherwise reveal on time when still possible.
    function reveal(uint256 idSeed, uint8 mode) external {
        uint256 total = urn.commitCount();
        if (total == 0) return;
        uint256 id = (idSeed % total) + 1;
        (address user,,, uint256 target,, bool revealed) = urn.commits(id);
        if (revealed) return;

        uint256 num = arb.number();
        bool expired;
        if (mode % 4 == 0) {
            if (num < target + 257) num = target + 257;
            expired = true;
        } else {
            if (num <= target) num = target + 1;
            if (num > target + 256) expired = true;
        }
        arb.setNumber(num);
        if (!expired) arb.setHash(target, keccak256(abi.encode("hash", target, idSeed)));

        uint256 before = address(urn).balance;
        uint256 poolBefore = address(pool).balance;
        uint256 first = nft.totalMinted() + 1;

        urn.reveal(id);
        nReveal++;
        if (expired) nRevealExpired++;

        uint256 last = nft.totalMinted();
        uint256 wallets;
        for (uint256 t = first; t <= last; t++) {
            tokenIds.push(t);
            wallets += nft.accountOf(t).balance;
            assertEq(nft.ownerOf(t), user);
        }
        uint256 out = before - address(urn).balance;
        ghostOutReveal += out;
        // Everything that left the urn went to the new wallets or (post-close surplus) the pool.
        if (out != wallets + (address(pool).balance - poolBefore)) accountingMismatch = true;
    }

    function harvest(uint256 actorSeed, uint32 extraTime) external {
        vm.warp(block.timestamp + 1 days + bound(extraTime, 0, 3 days));
        uint256 before = address(urn).balance;
        vm.prank(actors[actorSeed % actors.length]);
        try pool.harvest() {
            nHarvest++;
        } catch {}
        if (address(urn).balance != before) unexpectedUrnChange = true;
    }

    function settle(uint256 seed, uint8 n) external {
        if (tokenIds.length == 0) return;
        uint256 len = bound(n, 1, 5);
        uint256[] memory ids = new uint256[](len);
        uint256 live;
        for (uint256 i; i < len; i++) {
            uint256 id = tokenIds[uint256(keccak256(abi.encode(seed, i))) % tokenIds.length];
            if (!burned[id]) ids[live++] = id;
        }
        assembly {
            mstore(ids, live)
        }
        uint256 before = address(urn).balance;
        pool.settle(ids);
        nSettle++;
        if (address(urn).balance != before) unexpectedUrnChange = true;
    }

    function ascend(uint256 seed) external {
        if (tokenIds.length == 0) return;
        uint256 id = tokenIds[seed % tokenIds.length];
        if (burned[id]) return;
        address holder = nft.ownerOf(id);
        uint256 walletBefore = nft.accountOf(id).balance;
        uint256 pend = pool.pending(id);
        uint256 holderBefore = holder.balance;
        uint256 urnBefore = address(urn).balance;

        vm.prank(holder);
        nft.ascend(id);
        burned[id] = true;
        nAscend++;

        if (address(urn).balance != urnBefore) unexpectedUrnChange = true;
        // Holder receives 95% of (wallet + settled reward); pending may be capped by pool balance.
        uint256 gain = holder.balance - holderBefore;
        if (gain < (walletBefore * 9500) / 10_000) accountingMismatch = true;
        if (gain > ((walletBefore + pend) * 9500) / 10_000 + 1) accountingMismatch = true;
    }

    function transfer(uint256 seed, uint256 toSeed) external {
        if (tokenIds.length == 0) return;
        uint256 id = tokenIds[seed % tokenIds.length];
        if (burned[id]) return;
        address holder = nft.ownerOf(id);
        address to = actors[toSeed % actors.length];
        uint256 before = address(urn).balance;
        vm.prank(holder);
        nft.transferFrom(holder, to, id);
        nTransfer++;
        if (address(urn).balance != before) unexpectedUrnChange = true;
    }

    /// @dev Permissionless: any actor may push the treasury share to the fixed treasury.
    function withdrawTreasury(uint256 actorSeed) external {
        uint256 amount = urn.treasuryBalance();
        uint256 before = address(urn).balance;
        vm.prank(actors[actorSeed % actors.length]);
        urn.withdrawTreasury();
        ghostOutTreasury += amount;
        if (before - address(urn).balance != amount) unexpectedUrnChange = true;
    }

    function seedReserve(uint96 amount) external {
        if (urn.closed() || ownerLost) return;
        uint256 value = bound(amount, 0, 50 ether);
        vm.prank(urnOwner);
        urn.seedReserve{value: value}();
        ghostIn += value;
    }

    /// @dev Rare: let the sale go stale and close it, to cover the post-close reveal path.
    function closeSale(uint256 seed) external {
        if (seed % 8 != 0 || urn.closed() || urn.lastCommitAt() == 0) return;
        // A full wave only closes through the 90-day fallback; an open one after 30 idle days.
        vm.warp(block.timestamp + (urn.reserved() == urn.waveCap() ? 91 days : 31 days));
        uint256 before = address(urn).balance;
        uint256 free = urn.freeReserve();
        try urn.closeSale() {
            nClose++;
            ghostOutClose += free;
            if (before - address(urn).balance != free) unexpectedUrnChange = true;
        } catch {}
    }

    /// @dev The booster may only raise a live Shade's weight, up to 3x.
    function boost(uint256 seed, uint16 bps) external {
        if (tokenIds.length == 0) return;
        uint256 id = tokenIds[seed % tokenIds.length];
        if (burned[id]) return;
        uint16 b = uint16(bound(bps, 10_000, 30_000));
        uint256 urnBefore = address(urn).balance;
        booster.boost(pool, id, b);
        nBoost++;
        if (address(urn).balance != urnBefore) unexpectedUrnChange = true;
    }

    /// @dev Owner pauses summon and harvest. Pauses expire on their own after 7 days.
    function pause(uint8 which) external {
        if (ownerLost) return;
        vm.startPrank(urnOwner);
        if (which % 2 == 0 && !urn.paused() && _canPause(urn.lastPauseStart())) urn.pause();
        if (which % 3 == 0 && !pool.paused() && _canPause(pool.lastPauseStart())) pool.pause();
        vm.stopPrank();
        nPause++;
    }

    /// @dev Mirrors the 8-day pause cooldown so the handler never triggers a revert.
    function _canPause(uint256 lastStart) internal view returns (bool) {
        return lastStart == 0 || block.timestamp >= lastStart + 8 days;
    }

    /// @dev Rare: the owner key is lost (ownership moved to an address nobody controls). Every
    ///      fund path must keep working without it.
    function loseOwnership(uint256 seed) external {
        if (ownerLost || seed % 16 != 0) return;
        address lost = address(0xDEAD);
        vm.startPrank(urnOwner);
        urn.transferOwnership(lost);
        pool.transferOwnership(lost);
        nft.transferOwnership(lost);
        vm.stopPrank();
        vm.startPrank(lost);
        urn.acceptOwnership();
        pool.acceptOwnership();
        nft.acceptOwnership();
        vm.stopPrank();
        ownerLost = true;
        nOwnerLost++;
    }
}
