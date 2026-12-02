// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {ShadeAccount} from "../src/ShadeAccount.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {IERC6551Account} from "../src/interfaces/IERC6551Account.sol";
import {IERC6551Executable} from "../src/interfaces/IERC6551Executable.sol";
import {MockERC721} from "./mocks/MockERC721.sol";

contract Rejecter {
    receive() external payable {
        revert("no");
    }
}

contract ShadeAccountTest is Test {
    ERC6551Registry registry;
    ShadeAccount impl;
    MockERC721 nft;
    ShadeAccount acct;

    address holder = address(0xA11CE);
    address to = address(0xB0B);
    address feeTo = address(0xFEE);

    function setUp() public {
        registry = new ERC6551Registry();
        impl = new ShadeAccount();
        nft = new MockERC721();
        nft.mint(holder, 7);
        acct = ShadeAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), 7)));
    }

    // Account whose "NFT contract" is this test contract, so payout can be called directly.
    function _acctFor(uint256 id) internal returns (ShadeAccount) {
        return ShadeAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(this), id)));
    }

    function test_receivesHYPE() public {
        vm.deal(address(this), 3 ether);
        (bool ok,) = address(acct).call{value: 2 ether}("");
        assertTrue(ok);
        assertEq(address(acct).balance, 2 ether);
    }

    function test_tokenAndOwner() public view {
        (uint256 c, address t, uint256 id) = acct.token();
        assertEq(c, block.chainid);
        assertEq(t, address(nft));
        assertEq(id, 7);
        assertEq(acct.owner(), holder);
        assertEq(acct.state(), 0);
    }

    function test_ownerZeroOnOtherChain() public {
        ShadeAccount other =
            ShadeAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid + 1, address(nft), 7)));
        assertEq(other.owner(), address(0));
    }

    function test_executeReverts() public {
        vm.prank(holder);
        vm.expectRevert(ShadeAccount.Locked.selector);
        acct.execute(to, 0, "", 0);
    }

    function test_isValidSignerAlwaysZero() public view {
        assertEq(acct.isValidSigner(holder, ""), bytes4(0));
        assertEq(acct.isValidSigner(address(0), hex"1234"), bytes4(0));
    }

    function test_supportsInterface() public view {
        assertTrue(acct.supportsInterface(type(IERC165).interfaceId));
        assertTrue(acct.supportsInterface(type(IERC6551Account).interfaceId));
        // execute() always reverts, so the account must not advertise itself as executable.
        assertFalse(acct.supportsInterface(type(IERC6551Executable).interfaceId));
        assertFalse(acct.supportsInterface(0xffffffff));
    }

    function test_payoutOnlyNFT() public {
        vm.prank(address(0xDEAD));
        vm.expectRevert(ShadeAccount.NotNFT.selector);
        acct.payout(to, feeTo, 500);

        // even the token holder cannot pay out
        vm.prank(holder);
        vm.expectRevert(ShadeAccount.NotNFT.selector);
        acct.payout(to, feeTo, 500);
    }

    function test_payoutSplits() public {
        ShadeAccount a = _acctFor(1);
        vm.deal(address(a), 1 ether);
        a.payout(to, feeTo, 500);
        assertEq(to.balance, 0.95 ether);
        assertEq(feeTo.balance, 0.05 ether);
        assertEq(address(a).balance, 0);
    }

    function test_payoutFullFee() public {
        ShadeAccount a = _acctFor(2);
        vm.deal(address(a), 1 ether);
        a.payout(to, feeTo, 10000);
        assertEq(to.balance, 0);
        assertEq(feeTo.balance, 1 ether);
    }

    function test_payoutZeroFee() public {
        ShadeAccount a = _acctFor(3);
        vm.deal(address(a), 1 ether);
        a.payout(to, feeTo, 0);
        assertEq(to.balance, 1 ether);
        assertEq(feeTo.balance, 0);
    }

    function test_payoutRevertsAboveMax() public {
        ShadeAccount a = _acctFor(4);
        vm.deal(address(a), 1 ether);
        vm.expectRevert(ShadeAccount.InvalidFee.selector);
        a.payout(to, feeTo, 10001);
    }

    function test_payoutRevertsOnFailedTransfer() public {
        ShadeAccount a = _acctFor(5);
        vm.deal(address(a), 1 ether);
        address bad = address(new Rejecter());
        vm.expectRevert(ShadeAccount.TransferFailed.selector);
        a.payout(bad, feeTo, 500);
        vm.expectRevert(ShadeAccount.TransferFailed.selector);
        a.payout(to, bad, 500);
    }

    function test_payoutEmptyBalanceOk() public {
        ShadeAccount a = _acctFor(6);
        a.payout(to, feeTo, 500);
        assertEq(to.balance, 0);
    }
}
