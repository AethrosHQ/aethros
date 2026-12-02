// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC2981} from "@openzeppelin/contracts/interfaces/IERC2981.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ShadeNFT} from "../src/ShadeNFT.sol";
import {ShadeAccount} from "../src/ShadeAccount.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {MockPool} from "./mocks/MockPool.sol";

contract ShadeNFTTest is Test {
    ERC6551Registry registry;
    ShadeAccount impl;
    ShadeNFT nft;
    MockPool pool;

    address treasury = address(0x7EA5);
    address urn = address(0x0123);
    address holder = address(0xA11CE);
    address other = address(0xB0B);

    function setUp() public {
        registry = new ERC6551Registry();
        impl = new ShadeAccount();
        nft = new ShadeNFT(address(registry), address(impl), treasury);
        pool = new MockPool();
        pool.setNft(address(nft));
        nft.setUrn(urn);
        nft.setPool(address(pool));
        vm.deal(urn, 100 ether);
    }

    function _mint(address to, uint8 tier) internal returns (uint256 id, address acct) {
        vm.prank(urn);
        (id, acct) = nft.mint{value: 1 ether}(to, tier, keccak256("seed"));
    }

    function test_mintOnlyUrn() public {
        vm.expectRevert(ShadeNFT.NotUrn.selector);
        nft.mint(holder, 0, bytes32(0));
    }

    function test_mintFundsAccount() public {
        (uint256 id, address acct) = _mint(holder, 2);
        assertEq(id, 1);
        assertEq(acct, nft.accountOf(1));
        assertEq(acct.balance, 1 ether);
        assertEq(nft.ownerOf(1), holder);
        assertEq(nft.tierOf(1), 2);
        assertEq(nft.seedOf(1), keccak256("seed"));
        assertEq(nft.totalMinted(), 1);
    }

    function test_mintRegistersTier() public {
        _mint(holder, 3);
        assertTrue(pool.registered(1));
        assertEq(pool.registeredTier(1), 3);
        assertEq(pool.registerCalls(), 1);
    }

    function test_mintRejectsBadTierAndZeroTo() public {
        vm.startPrank(urn);
        vm.expectRevert(ShadeNFT.InvalidTier.selector);
        nft.mint(holder, 5, bytes32(0));
        vm.expectRevert(ShadeNFT.ZeroAddress.selector);
        nft.mint(address(0), 0, bytes32(0));
        vm.stopPrank();
    }

    function test_mintToContractWithoutReceiverDoesNotRevert() public {
        _mint(address(pool), 0); // MockPool has no onERC721Received
        assertEq(nft.ownerOf(1), address(pool));
    }

    function test_capAt3333() public {
        assertEq(nft.MAX_SUPPLY(), 3333);
        vm.startPrank(urn);
        for (uint256 i; i < 3333; i++) {
            nft.mint(holder, 0, bytes32(i));
        }
        assertEq(nft.totalMinted(), 3333);
        vm.expectRevert(ShadeNFT.MaxSupplyReached.selector);
        nft.mint(holder, 0, bytes32(0));
        vm.stopPrank();
    }

    function test_ascendOnlyOwner() public {
        _mint(holder, 0);
        vm.prank(other);
        vm.expectRevert(ShadeNFT.NotTokenOwner.selector);
        nft.ascend(1);
    }

    function test_ascendSettlesThenPays95() public {
        _mint(holder, 1);
        vm.deal(address(pool), 0.2 ether);
        pool.setSettleAmount(0.2 ether);

        uint256 holderBefore = holder.balance;
        vm.prank(holder);
        nft.ascend(1);

        assertEq(holder.balance - holderBefore, 1.14 ether);
        assertEq(address(pool).balance, 0.06 ether);
        assertEq(pool.callLog(0), 1); // settle first
        assertEq(pool.callLog(1), 2); // then unregister
        assertEq(pool.lastSettled(0), 1);
        assertEq(nft.accountOf(1).balance, 0);
    }

    function test_ascendBurns() public {
        _mint(holder, 0);
        vm.prank(holder);
        nft.ascend(1);
        vm.expectRevert();
        nft.ownerOf(1);
        assertEq(nft.totalMinted(), 1);
        assertEq(pool.unregisterCalls(), 1);
        // ids are never reused
        (uint256 id2,) = _mint(holder, 0);
        assertEq(id2, 2);
    }

    function test_royaltyInfo() public view {
        (address r, uint256 amt) = nft.royaltyInfo(1, 1 ether);
        assertEq(r, treasury);
        assertEq(amt, 0.05 ether);
    }

    function test_setOnce() public {
        vm.expectRevert(ShadeNFT.AlreadySet.selector);
        nft.setUrn(address(1));
        vm.expectRevert(ShadeNFT.AlreadySet.selector);
        nft.setPool(address(1));

        ShadeNFT n2 = new ShadeNFT(address(registry), address(impl), treasury);
        vm.expectRevert(ShadeNFT.ZeroAddress.selector);
        n2.setUrn(address(0));
        vm.expectRevert(ShadeNFT.ZeroAddress.selector);
        n2.setPool(address(0));
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, other));
        n2.setUrn(address(1));
    }

    function test_baseURIAndInterfaces() public {
        _mint(holder, 0);
        nft.setBaseURI("ipfs://x/");
        assertEq(nft.tokenURI(1), "ipfs://x/1");
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, other));
        nft.setBaseURI("bad");
        assertTrue(nft.supportsInterface(type(IERC721).interfaceId));
        assertTrue(nft.supportsInterface(type(IERC2981).interfaceId));
        assertTrue(nft.supportsInterface(type(IERC165).interfaceId));
    }
}
