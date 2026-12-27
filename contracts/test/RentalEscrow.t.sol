// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {RentalEscrow} from "../src/RentalEscrow.sol";
import {Base, MockUsdg} from "./Base.sol";

abstract contract EscrowBase is Base {
    MockUsdg usdg;
    RentalEscrow escrow;
    address constant ARBITER = address(0xA4B1);
    address constant OPERATOR = address(0x09E4);
    bytes32 constant ID = keccak256("rental");

    function deployEscrow() internal {
        vm.warp(1_800_000_000);
        usdg = new MockUsdg();
        escrow = new RentalEscrow(address(usdg), OWNER, ARBITER);
        address[3] memory people = [ANA, BEN, OPERATOR];
        for (uint256 i = 0; i < 3; ++i) {
            usdg.give(people[i], 1_000e6);
            vm.prank(people[i]);
            usdg.approve(address(escrow), type(uint256).max);
        }
        vm.startPrank(OPERATOR);
        escrow.setTerms(true, 5_000);
        escrow.deposit(200e6);
        vm.stopPrank();
    }
}

contract RentalEscrowTest is EscrowBase {
    function setUp() public {
        deployEscrow();
    }

    function reserve() private {
        vm.prank(ANA);
        escrow.createReservation(ID, OPERATOR, 100e6, 50e6, uint64(block.timestamp + 1 hours));
    }

    function start() private {
        reserve();
        vm.prank(ARBITER);
        escrow.confirmStart(ID);
    }

    function state() private view returns (RentalEscrow.State value) {
        (,, value,,,,) = escrow.rentals(ID);
    }

    function testReservationLocksBothSides() public {
        reserve();
        check(state() == RentalEscrow.State.Reserved, "state");
        check(usdg.balanceOf(ANA) == 900e6, "renter paid");
        check(escrow.available(OPERATOR) == 150e6, "bond locked");
        check(usdg.balanceOf(address(escrow)) == 300e6, "held");
    }

    function testReservationWithoutABond() public {
        address other = address(0x0777);
        vm.prank(other);
        escrow.setTerms(true, 0);
        vm.prank(ANA);
        escrow.createReservation(ID, other, 100e6, 0, uint64(block.timestamp + 1 hours));
        check(state() == RentalEscrow.State.Reserved, "state");
    }

    function testRefusesBadReservations() public {
        uint64 soon = uint64(block.timestamp + 1 hours);
        vm.startPrank(ANA);
        vm.expectRevert(RentalEscrow.BadAddress.selector);
        escrow.createReservation(ID, address(0), 100e6, 0, soon);
        vm.expectRevert(RentalEscrow.BadAddress.selector);
        escrow.createReservation(ID, ANA, 100e6, 0, soon);
        vm.expectRevert(RentalEscrow.BadAmount.selector);
        escrow.createReservation(ID, OPERATOR, 0, 0, soon);
        vm.expectRevert(RentalEscrow.BadExpiry.selector);
        escrow.createReservation(ID, OPERATOR, 100e6, 0, uint64(block.timestamp));
        vm.expectRevert(RentalEscrow.BadExpiry.selector);
        escrow.createReservation(ID, OPERATOR, 100e6, 0, uint64(block.timestamp + 7 days + 1));
        vm.expectRevert(RentalEscrow.OperatorNotAccepting.selector);
        escrow.createReservation(ID, BEN, 100e6, 0, soon);
        vm.expectRevert(RentalEscrow.BondTooHigh.selector);
        escrow.createReservation(ID, OPERATOR, 100e6, 50e6 + 1, soon);
        vm.expectRevert(RentalEscrow.NotEnoughBond.selector);
        escrow.createReservation(ID, OPERATOR, 500e6, 200e6 + 1, soon);
        vm.stopPrank();
        reserve();
        vm.prank(BEN);
        vm.expectRevert(RentalEscrow.AlreadyExists.selector);
        escrow.createReservation(ID, OPERATOR, 100e6, 0, soon);
    }

    function testStart() public {
        start();
        (,, RentalEscrow.State value,, uint64 startedAt,,) = escrow.rentals(ID);
        check(value == RentalEscrow.State.Active && startedAt == block.timestamp, "active");
        vm.prank(ARBITER);
        vm.expectRevert(RentalEscrow.WrongState.selector);
        escrow.confirmStart(ID);
    }

    function testOnlyTheArbiterStartsAndOnlyInTime() public {
        reserve();
        vm.prank(OPERATOR);
        vm.expectRevert(RentalEscrow.NotAllowed.selector);
        escrow.confirmStart(ID);
        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(ARBITER);
        vm.expectRevert(RentalEscrow.HoldExpired.selector);
        escrow.confirmStart(ID);
    }

    function testSettleSplitsTheMoney() public {
        start();
        vm.prank(ARBITER);
        escrow.settleRental(ID, 30e6);
        check(usdg.balanceOf(OPERATOR) == 830e6, "operator");
        check(usdg.balanceOf(ANA) == 970e6, "renter");
        check(escrow.available(OPERATOR) == 200e6, "bond is free again");
        check(state() == RentalEscrow.State.Ended, "state");
        vm.prank(ARBITER);
        vm.expectRevert(RentalEscrow.WrongState.selector);
        escrow.settleRental(ID, 30e6);
    }

    function testPayoutIsCappedAtTheLockedAmount() public {
        start();
        vm.prank(ARBITER);
        escrow.settleRental(ID, type(uint256).max);
        check(usdg.balanceOf(OPERATOR) == 900e6 && usdg.balanceOf(ANA) == 900e6, "cap");
        check(usdg.balanceOf(address(escrow)) == 200e6, "only the deposit is left");
    }

    function testWhoCanSettle() public {
        reserve();
        vm.prank(ARBITER);
        vm.expectRevert(RentalEscrow.WrongState.selector);
        escrow.settleRental(ID, 1);
        vm.prank(ARBITER);
        escrow.confirmStart(ID);
        address[3] memory others = [OPERATOR, BEN, OWNER];
        for (uint256 i = 0; i < 3; ++i) {
            vm.prank(others[i]);
            vm.expectRevert(RentalEscrow.NotAllowed.selector);
            escrow.settleRental(ID, 100e6);
        }
        vm.prank(ANA);
        vm.expectRevert(RentalEscrow.NotAllowed.selector);
        escrow.settleRental(ID, 100e6 - 1);
        vm.prank(ANA);
        escrow.settleRental(ID, 100e6);
        check(usdg.balanceOf(OPERATOR) == 900e6, "renter released it all");
    }

    function testCancelBeforeStartReturnsEverything() public {
        address[3] memory allowed = [ANA, OPERATOR, ARBITER];
        for (uint256 i = 0; i < 3; ++i) {
            bytes32 id = bytes32(i + 1);
            vm.prank(ANA);
            escrow.createReservation(id, OPERATOR, 100e6, 50e6, uint64(block.timestamp + 1 hours));
            vm.prank(BEN);
            vm.expectRevert(RentalEscrow.NotAllowed.selector);
            escrow.refundExpiredOrCancelled(id);
            vm.prank(allowed[i]);
            escrow.refundExpiredOrCancelled(id);
            check(usdg.balanceOf(ANA) == 1_000e6 && escrow.available(OPERATOR) == 200e6, "all returned");
            vm.prank(allowed[i]);
            vm.expectRevert(RentalEscrow.WrongState.selector);
            escrow.refundExpiredOrCancelled(id);
        }
    }

    function testExpiredHoldCanBeRefunded() public {
        reserve();
        vm.warp(block.timestamp + 2 hours);
        vm.prank(ANA);
        escrow.refundExpiredOrCancelled(ID);
        check(usdg.balanceOf(ANA) == 1_000e6 && state() == RentalEscrow.State.Refunded, "refund");
    }

    function testAStartedRentalCannotBeCancelledUntilTheTimeout() public {
        start();
        vm.prank(ANA);
        vm.expectRevert(RentalEscrow.WrongState.selector);
        escrow.refundExpiredOrCancelled(ID);
        vm.warp(block.timestamp + 60 days + 1);
        vm.prank(ANA);
        escrow.refundExpiredOrCancelled(ID);
        check(usdg.balanceOf(ANA) == 1_000e6 && escrow.available(OPERATOR) == 200e6, "released");
    }

    function testBadHealthCheckPaysTheRenterTheBond() public {
        reserve();
        vm.prank(OPERATOR);
        vm.expectRevert(RentalEscrow.NotAllowed.selector);
        escrow.slashOnFailedHealthCheck(ID);
        vm.prank(ARBITER);
        escrow.slashOnFailedHealthCheck(ID);
        check(usdg.balanceOf(ANA) == 1_050e6, "price and bond");
        check(escrow.available(OPERATOR) == 150e6 && state() == RentalEscrow.State.Refunded, "slashed");
        vm.prank(ARBITER);
        vm.expectRevert(RentalEscrow.WrongState.selector);
        escrow.slashOnFailedHealthCheck(ID);
    }

    function testAFailureAfterStartCanAlsoBeSlashed() public {
        start();
        vm.prank(ARBITER);
        escrow.slashOnFailedHealthCheck(ID);
        check(usdg.balanceOf(ANA) == 1_050e6, "paid");
    }

    function testAFrozenAccountCannotBlockTheOtherSide() public {
        start();
        usdg.setFrozen(OPERATOR, true);
        vm.prank(ARBITER);
        escrow.settleRental(ID, 40e6);
        check(usdg.balanceOf(ANA) == 960e6, "renter still paid");
        check(escrow.available(OPERATOR) == 240e6, "kept for the operator");
        usdg.setFrozen(OPERATOR, false);
        vm.prank(OPERATOR);
        escrow.withdraw(240e6);
        check(usdg.balanceOf(OPERATOR) == 1_040e6 && usdg.balanceOf(address(escrow)) == 0, "withdrawn");
    }

    function testWithdrawOnlyWhatIsFree() public {
        reserve();
        vm.startPrank(OPERATOR);
        vm.expectRevert(RentalEscrow.BadAmount.selector);
        escrow.withdraw(150e6 + 1);
        vm.expectRevert(RentalEscrow.BadAmount.selector);
        escrow.withdraw(0);
        vm.expectRevert(RentalEscrow.BadAmount.selector);
        escrow.deposit(0);
        vm.expectRevert(RentalEscrow.BadTerms.selector);
        escrow.setTerms(true, 10_001);
        escrow.withdraw(150e6);
        vm.stopPrank();
        check(usdg.balanceOf(address(escrow)) == 150e6, "locked money stays");
    }

    function testPauseStopsOnlyNewReservations() public {
        start();
        vm.prank(OWNER);
        escrow.pause();
        vm.prank(BEN);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.createReservation(bytes32(uint256(9)), OPERATOR, 1e6, 0, uint64(block.timestamp + 1));
        vm.prank(ARBITER);
        escrow.settleRental(ID, 10e6);
        vm.prank(OPERATOR);
        escrow.withdraw(1e6);
        vm.prank(OWNER);
        escrow.unpause();
    }

    function testOwnerPowers() public {
        bytes memory denied = abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ANA);
        vm.startPrank(ANA);
        vm.expectRevert(denied);
        escrow.setArbiter(ANA);
        vm.expectRevert(denied);
        escrow.pause();
        vm.expectRevert(denied);
        escrow.unpause();
        vm.stopPrank();
        vm.startPrank(OWNER);
        vm.expectRevert(RentalEscrow.BadAddress.selector);
        escrow.setArbiter(address(0));
        escrow.setArbiter(BEN);
        check(escrow.arbiter() == BEN, "arbiter");
    }

    function testReenteringIsBlocked() public {
        start();
        usdg.attack(address(escrow), abi.encodeCall(escrow.withdraw, (1)));
        vm.prank(ARBITER);
        escrow.settleRental(ID, 10e6);
        check(!usdg.callbackSucceeded(), "re-entered");
    }

    function testFuzzSettlementAlwaysAddsUp(uint256 price, uint256 bond, uint256 payout) public {
        price = 1 + price % 1_000e6;
        bond = bond % (price / 2 + 1);
        if (bond > 200e6) bond = 200e6;
        vm.prank(ANA);
        escrow.createReservation(ID, OPERATOR, price, bond, uint64(block.timestamp + 1));
        vm.startPrank(ARBITER);
        escrow.confirmStart(ID);
        escrow.settleRental(ID, payout);
        uint256 paid = payout > price ? price : payout;
        check(usdg.balanceOf(OPERATOR) == 800e6 + paid, "operator");
        check(usdg.balanceOf(ANA) == 1_000e6 - paid, "renter");
        check(usdg.balanceOf(address(escrow)) == 200e6 && escrow.available(OPERATOR) == 200e6, "escrow");
    }
}

/// @dev Runs random rentals for the invariant test.
contract Rentals is EscrowBase {
    uint256 public count;

    constructor() {
        deployEscrow();
    }

    function create(uint256 price, uint256 bond) external {
        vm.prank(ANA);
        try escrow.createReservation(bytes32(count), OPERATOR, 1 + price % 100e6, bond % 50e6, uint64(block.timestamp + 1 days)) {
            count++;
        } catch {}
    }

    function act(uint256 which, uint256 action, uint256 amount) external {
        if (count == 0) return;
        bytes32 id = bytes32(which % count);
        vm.startPrank(ARBITER);
        if (action % 5 == 0) try escrow.confirmStart(id) {} catch {}
        if (action % 5 == 1) try escrow.settleRental(id, amount % 120e6) {} catch {}
        if (action % 5 == 2) try escrow.refundExpiredOrCancelled(id) {} catch {}
        if (action % 5 == 3) try escrow.slashOnFailedHealthCheck(id) {} catch {}
        vm.stopPrank();
        if (action % 5 == 4) usdg.setFrozen(OPERATOR, amount % 2 == 0);
    }

    /// @dev What the escrow holds, less everything it owes.
    function surplus() external view returns (uint256) {
        uint256 owed = escrow.available(OPERATOR) + escrow.available(ANA);
        for (uint256 i = 0; i < count; ++i) {
            (,, RentalEscrow.State value,,, uint256 price, uint256 bond) = escrow.rentals(bytes32(i));
            if (value == RentalEscrow.State.Reserved || value == RentalEscrow.State.Active) owed += price + bond;
        }
        return usdg.balanceOf(address(escrow)) - owed;
    }
}

contract RentalEscrowInvariantTest is Base {
    Rentals rentals;

    function setUp() public {
        rentals = new Rentals();
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(rentals);
    }

    function invariant_holdsExactlyWhatItOwes() public view {
        check(rentals.surplus() == 0, "money does not add up");
    }
}
