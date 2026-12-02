// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {SummoningUrn} from "../../src/SummoningUrn.sol";
import {ShadeNFT} from "../../src/ShadeNFT.sol";
import {ShadeAccount} from "../../src/ShadeAccount.sol";
import {HarvestPool} from "../../src/HarvestPool.sol";
import {ERC6551Registry} from "../../src/ERC6551Registry.sol";
import {MockArbSys} from "../mocks/MockArbSys.sol";
import {Handler, BoosterStub} from "./Handler.sol";

/// forge-config: default.invariant.runs = 256
contract AethrosInvariantTest is Test {
    SummoningUrn urn;
    ShadeNFT nft;
    HarvestPool pool;
    Handler handler;

    function setUp() public {
        vm.warp(100 days);
        vm.etch(address(0x64), address(new MockArbSys()).code);
        MockArbSys arb = MockArbSys(address(0x64));
        arb.setNumber(1000);

        address treasury = address(0x7EA5);
        ERC6551Registry registry = new ERC6551Registry();
        ShadeAccount impl = new ShadeAccount();
        nft = new ShadeNFT(address(registry), address(impl), treasury);
        pool = new HarvestPool(address(nft));
        urn = new SummoningUrn(address(nft), payable(address(pool)), treasury);
        nft.setUrn(address(urn));
        nft.setPool(address(pool));

        BoosterStub booster = new BoosterStub();
        pool.setBooster(address(booster));
        vm.warp(block.timestamp + 48 hours);

        handler = new Handler(urn, nft, pool, arb, booster, address(this));
        targetContract(address(handler));
        bytes4[] memory sels = new bytes4[](13);
        sels[0] = Handler.commit.selector;
        sels[1] = Handler.advance.selector;
        sels[2] = Handler.reveal.selector;
        sels[3] = Handler.harvest.selector;
        sels[4] = Handler.settle.selector;
        sels[5] = Handler.ascend.selector;
        sels[6] = Handler.transfer.selector;
        sels[7] = Handler.withdrawTreasury.selector;
        sels[8] = Handler.closeSale.selector;
        sels[9] = Handler.seedReserve.selector;
        sels[10] = Handler.boost.selector;
        sels[11] = Handler.pause.selector;
        sels[12] = Handler.loseOwnership.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: sels}));
    }

    /// The urn holds exactly the Reserve plus the treasury balance.
    function invariant_urnBalanceMatchesBooks() public view {
        assertEq(address(urn).balance, urn.reserve() + urn.treasuryBalance());
    }

    function invariant_escrowWithinReserve() public view {
        assertLe(urn.escrowed(), urn.reserve());
    }

    /// Review Focus 4: rounding may leave the pool owing at most 1 wei per live Shade more than it holds.
    function invariant_poolSolvent() public view {
        uint256 sum = pool.undistributed();
        uint256 live;
        for (uint256 i; i < handler.tokenCount(); i++) {
            uint256 id = handler.tokenAt(i);
            if (handler.burned(id)) continue;
            sum += pool.pending(id);
            live++;
        }
        assertLe(sum, address(pool).balance + live);
    }

    /// The urn balance equals what went in minus what left via commit, reveal, closeSale and withdrawTreasury.
    function invariant_urnFlowsOnlyThroughAllowedPaths() public view {
        uint256 out = handler.ghostOutPoolOnCommit() + handler.ghostOutReveal() + handler.ghostOutClose()
            + handler.ghostOutTreasury();
        assertEq(address(urn).balance, handler.ghostIn() - out);
        assertFalse(handler.unexpectedUrnChange());
        assertFalse(handler.accountingMismatch());
    }

    function invariant_supplyBooksMatch() public view {
        assertEq(nft.totalMinted(), handler.tokenCount());
    }

    /// totalWeight is the sum of live weights, and a boost never cuts a Shade below its tier weight.
    function invariant_weightsBooked() public view {
        uint256 sum;
        for (uint256 i; i < handler.tokenCount(); i++) {
            uint256 id = handler.tokenAt(i);
            uint256 w = pool.weightOf(id);
            if (handler.burned(id)) {
                assertEq(w, 0);
                continue;
            }
            uint256 base = _tierWeight(nft.tierOf(id));
            assertGe(w, base);
            assertLe(w, base * 3);
            sum += w;
        }
        assertEq(sum, pool.totalWeight());
    }

    function _tierWeight(uint8 tier) internal pure returns (uint256) {
        if (tier == 0) return 1;
        if (tier == 1) return 2;
        if (tier == 2) return 4;
        if (tier == 3) return 10;
        return 30;
    }
}
