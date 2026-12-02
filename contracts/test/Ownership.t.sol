// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {SummoningUrn} from "../src/SummoningUrn.sol";
import {ShadeNFT} from "../src/ShadeNFT.sol";
import {ShadeAccount} from "../src/ShadeAccount.sol";
import {HarvestPool} from "../src/HarvestPool.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";

/// @notice Ownership of the NFT, the pool and the urn: two-step transfers, no renounce.
contract OwnershipTest is Test {
    ShadeNFT nft;
    HarvestPool pool;
    SummoningUrn urn;

    address treasury = address(0x7EA5);
    address next = address(0x0E57);
    address stranger = address(0xB0B);

    function setUp() public {
        ERC6551Registry registry = new ERC6551Registry();
        ShadeAccount impl = new ShadeAccount();
        nft = new ShadeNFT(address(registry), address(impl), treasury);
        pool = new HarvestPool(address(nft));
        urn = new SummoningUrn(address(nft), payable(address(pool)), treasury);
    }

    function _all() internal view returns (Ownable2Step[3] memory c) {
        c[0] = Ownable2Step(address(nft));
        c[1] = Ownable2Step(address(pool));
        c[2] = Ownable2Step(address(urn));
    }

    function test_renounceAlwaysReverts() public {
        Ownable2Step[3] memory c = _all();
        for (uint256 i; i < 3; i++) {
            vm.expectRevert(abi.encodeWithSignature("RenounceDisabled()"));
            c[i].renounceOwnership();
            assertEq(c[i].owner(), address(this));

            vm.prank(stranger);
            vm.expectRevert(abi.encodeWithSignature("RenounceDisabled()"));
            c[i].renounceOwnership();
        }
    }

    function test_transferNeedsAccept() public {
        Ownable2Step[3] memory c = _all();
        for (uint256 i; i < 3; i++) {
            c[i].transferOwnership(next);
            // Nothing changes until the new owner accepts.
            assertEq(c[i].owner(), address(this));
            assertEq(c[i].pendingOwner(), next);

            vm.prank(stranger);
            vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
            c[i].acceptOwnership();

            vm.prank(next);
            c[i].acceptOwnership();
            assertEq(c[i].owner(), next);
            assertEq(c[i].pendingOwner(), address(0));
        }
    }

    function test_typoedTransferCanBeReplaced() public {
        Ownable2Step[3] memory c = _all();
        for (uint256 i; i < 3; i++) {
            c[i].transferOwnership(address(0xBAD));
            // A wrong address never takes over; the current owner can point the transfer elsewhere.
            c[i].transferOwnership(next);
            vm.prank(address(0xBAD));
            vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(0xBAD)));
            c[i].acceptOwnership();
            vm.prank(next);
            c[i].acceptOwnership();
            assertEq(c[i].owner(), next);
        }
    }

    function test_onlyOwnerStartsTransfer() public {
        Ownable2Step[3] memory c = _all();
        for (uint256 i; i < 3; i++) {
            vm.prank(stranger);
            vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
            c[i].transferOwnership(stranger);
        }
    }
}
