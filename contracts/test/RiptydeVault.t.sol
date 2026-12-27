// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {CreditToken} from "../src/CreditToken.sol";
import {RiptydeVault} from "../src/RiptydeVault.sol";
import {Base, EightDecimals, MockUsdg} from "./Base.sol";

abstract contract VaultBase is Base {
    MockUsdg usdg;
    RiptydeVault vault;
    address[5] credit;
    address constant VENDOR = address(0x7E8E1);

    function deployVault(uint256 maxMint, uint256 cap) internal {
        usdg = new MockUsdg();
        vault = new RiptydeVault(address(usdg), OWNER, maxMint, cap);
        (RiptydeVault.CreditView[5] memory list,) = vault.snapshot(address(0));
        for (uint256 id = 0; id < 5; ++id) credit[id] = list[id].token;
    }

    function fund(address who) internal {
        usdg.give(who, 1_000e6);
        vm.prank(who);
        usdg.approve(address(vault), type(uint256).max);
    }
}

contract RiptydeVaultTest is VaultBase {
    function setUp() public {
        deployVault(1_000e6, 5_000e6);
        fund(ANA);
        fund(BEN);
        vm.prank(OWNER);
        vault.setVendor(VENDOR, true);
    }

    function testCreditsMatchTheApp() public view {
        (RiptydeVault.CreditView[5] memory list, RiptydeVault.Status memory status) = vault.snapshot(ANA);
        string[5] memory symbols = ["SURGE", "CREST", "SWELL", "EDDY", "DRIFT"];
        uint256[5] memory prices = [uint256(2_460_000), 3_360_000, 5_094_700, 1_320_000, 850_100];
        for (uint256 id = 0; id < 5; ++id) {
            CreditToken token = CreditToken(list[id].token);
            check(keccak256(bytes(token.symbol())) == keccak256(bytes(symbols[id])), "symbol");
            check(token.decimals() == 6 && token.vault() == address(vault), "token");
            check(list[id].startPrice == prices[id], "price");
        }
        check(status.usdg == 1_000e6 && status.feeBps == 25 && !status.mintPaused, "status");
        check(status.maxMintPerTx == 1_000e6 && status.maxVaultUsdgCap == 5_000e6, "limits");
        check(vault.owner() == OWNER, "owner");
    }

    function testRefusesABadUsdgAddress() public {
        vm.expectRevert(RiptydeVault.BadAddress.selector);
        new RiptydeVault(address(0xDEAD), OWNER, 1, 1);
        EightDecimals wrong = new EightDecimals();
        vm.expectRevert(RiptydeVault.WrongDecimals.selector);
        new RiptydeVault(address(wrong), OWNER, 1, 1);
    }

    function testMintMatchesTheFormula() public {
        vm.prank(ANA);
        uint256 out = vault.mint(credit[0], 100e6, 0);
        check(out == uint256(99_750_000) * 1e6 / 2_460_000, "out");
        (RiptydeVault.CreditView[5] memory list, RiptydeVault.Status memory status) = vault.snapshot(ANA);
        check(list[0].reserve == 100e6 && list[0].fees == 250_000, "the fee stays in the reserve");
        check(list[0].balance == out && list[0].supply == out && list[0].buys == 1, "credits");
        check(status.usdg == 900e6 && status.totalReserve == 100e6, "usdg");
    }

    function testRedeemMatchesTheFormula() public {
        vm.startPrank(ANA);
        uint256 bought = vault.mint(credit[3], 500e6, 0);
        uint256 gross = bought * (500e6 + 1_320e6) / (bought + 1_000e6);
        uint256 fee = (gross * 25 + 9_999) / 10_000;
        uint256 out = vault.redeemUsdg(credit[3], bought, 0);
        check(out == gross - fee, "out");
        check(CreditToken(credit[3]).totalSupply() == 0, "supply");
        check(usdg.balanceOf(ANA) == 500e6 + out, "paid to the caller");
        check(usdg.balanceOf(address(vault)) == vault.totalReserve(), "reserve");
    }

    function testMinimumProtectsBothSides() public {
        (uint256 out,) = vault.quoteMint(credit[1], 50e6);
        vm.startPrank(ANA);
        vm.expectRevert(abi.encodeWithSelector(RiptydeVault.BelowMinimum.selector, out));
        vault.mint(credit[1], 50e6, out + 1);
        vault.mint(credit[1], 50e6, out);
        (uint256 back,) = vault.quoteRedeem(credit[1], out);
        vm.expectRevert(abi.encodeWithSelector(RiptydeVault.BelowMinimum.selector, back));
        vault.redeemUsdg(credit[1], out, back + 1);
        vm.expectRevert(abi.encodeWithSelector(RiptydeVault.BelowMinimum.selector, back));
        vault.redeemToVendor(credit[1], out, VENDOR, back + 1);
        vault.redeemUsdg(credit[1], out, back);
    }

    function testAmountTooSmall() public {
        vm.startPrank(ANA);
        vm.expectRevert(RiptydeVault.AmountTooSmall.selector);
        vault.mint(credit[0], 0, 0);
        vm.expectRevert(RiptydeVault.AmountTooSmall.selector);
        vault.mint(credit[0], 1, 0);
        vault.mint(credit[4], 10e6, 0);
        vm.expectRevert(RiptydeVault.AmountTooSmall.selector);
        vault.redeemUsdg(credit[4], 0, 0);
        vm.expectRevert(RiptydeVault.AmountTooSmall.selector);
        vault.redeemUsdg(credit[4], 1, 0);
        vm.expectRevert(RiptydeVault.AmountTooSmall.selector);
        vault.redeemToVendor(credit[4], 1, VENDOR, 0);
    }

    function testRejectsBadOrders() public {
        vm.startPrank(ANA);
        vm.expectRevert(RiptydeVault.UnknownCredit.selector);
        vault.mint(address(usdg), 1e6, 0);
        vm.expectRevert(RiptydeVault.UnknownCredit.selector);
        vault.redeemUsdg(address(0), 1e6, 0);
        vault.mint(credit[0], 10e6, 0);
        vm.stopPrank();
        vm.prank(BEN);
        vm.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, BEN, 0, 1e6));
        vault.redeemUsdg(credit[0], 1e6, 0);
    }

    function testLimits() public {
        vm.prank(OWNER);
        vault.setLimits(600e6, 1_000e6);
        vm.startPrank(ANA);
        vm.expectRevert(RiptydeVault.AboveMintLimit.selector);
        vault.mint(credit[0], 600e6 + 1, 0);
        vault.mint(credit[0], 600e6, 0);
        vm.expectRevert(RiptydeVault.AboveVaultCap.selector);
        vault.mint(credit[1], 400e6 + 1, 0);
        vault.mint(credit[1], 400e6, 0);
        vm.stopPrank();
        // Lowering the cap below what is held stops minting but never redeeming.
        vm.prank(OWNER);
        vault.setLimits(0, 0);
        uint256 held = CreditToken(credit[0]).balanceOf(ANA);
        vm.prank(ANA);
        vault.redeemUsdg(credit[0], held, 0);
    }

    function testPauseStopsOnlyMinting() public {
        vm.prank(ANA);
        uint256 out = vault.mint(credit[0], 100e6, 0);
        vm.prank(OWNER);
        vault.pause();
        vm.startPrank(ANA);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vault.mint(credit[0], 1e6, 0);
        check(vault.redeemUsdg(credit[0], out / 2, 0) > 0, "redeemUsdg");
        check(vault.redeemToVendor(credit[0], out / 2, VENDOR, 0) > 0, "redeemToVendor");
        vm.stopPrank();
        vm.prank(OWNER);
        vault.unpause();
        vm.prank(ANA);
        vault.mint(credit[0], 1e6, 0);
    }

    function testVendorRedeemNeedsAnApprovedVendorAndPaysTheCaller() public {
        vm.startPrank(ANA);
        uint256 out = vault.mint(credit[2], 100e6, 0);
        vm.expectRevert(RiptydeVault.UnknownVendor.selector);
        vault.redeemToVendor(credit[2], out, BEN, 0);
        uint256 before = usdg.balanceOf(ANA);
        uint256 paid = vault.redeemToVendor(credit[2], out, VENDOR, 0);
        check(usdg.balanceOf(ANA) == before + paid, "caller is paid");
        check(usdg.balanceOf(VENDOR) == 0, "nothing is sent where it would be lost");
        vm.stopPrank();
        vm.prank(OWNER);
        vault.setVendor(VENDOR, false);
        vm.prank(ANA);
        vm.expectRevert(RiptydeVault.UnknownVendor.selector);
        vault.redeemToVendor(credit[2], 1e6, VENDOR, 0);
    }

    function testFeeIsCapped() public {
        vm.startPrank(OWNER);
        vm.expectRevert(RiptydeVault.FeeTooHigh.selector);
        vault.setFeeBps(201);
        vault.setFeeBps(200);
        vm.stopPrank();
        (, uint256 fee) = vault.quoteMint(credit[0], 100e6);
        check(fee == 2e6, "fee");
    }

    function testOnlyTheOwnerManages() public {
        bytes memory denied = abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ANA);
        vm.startPrank(ANA);
        vm.expectRevert(denied);
        vault.pause();
        vm.expectRevert(denied);
        vault.unpause();
        vm.expectRevert(denied);
        vault.setFeeBps(0);
        vm.expectRevert(denied);
        vault.setLimits(1, 1);
        vm.expectRevert(denied);
        vault.setVendor(ANA, true);
    }

    function testOwnershipMovesInTwoSteps() public {
        vm.prank(OWNER);
        vault.transferOwnership(ANA);
        check(vault.owner() == OWNER, "not yet");
        vm.prank(ANA);
        vault.acceptOwnership();
        check(vault.owner() == ANA, "accepted");
    }

    function testOnlyTheVaultMintsAndBurns() public {
        vm.expectRevert(CreditToken.OnlyVault.selector);
        CreditToken(credit[0]).mint(ANA, 1);
        vm.expectRevert(CreditToken.OnlyVault.selector);
        CreditToken(credit[0]).burn(ANA, 1);
    }

    function testSendingMoneyToTheVaultDoesNotMoveThePrice() public {
        (uint256 before,) = vault.quoteMint(credit[0], 10e6);
        vm.prank(BEN);
        usdg.transfer(address(vault), 900e6);
        (uint256 afterwards,) = vault.quoteMint(credit[0], 10e6);
        check(before == afterwards, "price moved");
    }

    function testReenteringIsBlocked() public {
        vm.prank(ANA);
        uint256 out = vault.mint(credit[0], 100e6, 0);
        usdg.attack(address(vault), abi.encodeCall(vault.mint, (credit[0], 0, 0)));
        vm.prank(ANA);
        vault.redeemUsdg(credit[0], out / 2, 0);
        check(!usdg.callbackSucceeded(), "re-entered from redeem");
        usdg.attack(address(vault), abi.encodeCall(vault.redeemUsdg, (credit[0], 1e6, 0)));
        vm.prank(ANA);
        vault.mint(credit[0], 1e6, 0);
        check(!usdg.callbackSucceeded(), "re-entered from mint");
    }

    function testFuzzRoundTripNeverProfits(uint256 id, uint256 amount, uint256 other, uint256 fee) public {
        id %= 5;
        amount = 10 + amount % 999e6;
        other = 10 + other % 999e6;
        vm.prank(OWNER);
        vault.setFeeBps(fee % 201);
        vm.prank(BEN);
        vault.mint(credit[id], other, 0);
        vm.startPrank(ANA);
        uint256 bought = vault.mint(credit[id], amount, 0);
        (uint256 back,) = vault.quoteRedeem(credit[id], bought);
        if (back > 0) vault.redeemUsdg(credit[id], bought, 0);
        check(usdg.balanceOf(ANA) <= 1_000e6, "profit");
    }
}

/// @dev Makes random trades for the invariant test.
contract Trader is Base {
    RiptydeVault vault;
    MockUsdg usdg;
    address[5] credit;

    constructor(RiptydeVault vault_, MockUsdg usdg_, address[5] memory credit_) {
        vault = vault_;
        usdg = usdg_;
        credit = credit_;
        usdg.approve(address(vault), type(uint256).max);
    }

    function mint(uint256 id, uint256 amount) external {
        uint256 balance = usdg.balanceOf(address(this));
        if (balance == 0) return;
        try vault.mint(credit[id % 5], amount % balance + 1, 0) {} catch {}
    }

    function redeem(uint256 id, uint256 amount) external {
        uint256 balance = CreditToken(credit[id % 5]).balanceOf(address(this));
        if (balance == 0) return;
        try vault.redeemUsdg(credit[id % 5], amount % balance + 1, 0) {} catch {}
    }

    function changeFee(uint256 fee) external {
        vm.prank(OWNER);
        vault.setFeeBps(fee % 201);
    }
}

contract RiptydeVaultInvariantTest is VaultBase {
    Trader trader;

    function setUp() public {
        deployVault(10_000e6, 100_000e6);
        trader = new Trader(vault, usdg, credit);
        usdg.give(address(trader), 10_000e6);
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(trader);
    }

    /// @dev The Vault holds exactly its reserves, and every credit can be redeemed at or above its starting price.
    function invariant_everyCreditIsBacked() public view {
        (RiptydeVault.CreditView[5] memory list, RiptydeVault.Status memory status) = vault.snapshot(address(0));
        uint256 owed;
        for (uint256 id = 0; id < 5; ++id) {
            owed += list[id].reserve;
            check(list[id].reserve * 1e6 >= list[id].supply * list[id].startPrice, "under-backed");
            (uint256 out, uint256 fee) = vault.quoteRedeem(list[id].token, list[id].supply);
            check(out + fee <= list[id].reserve, "cannot redeem all");
        }
        check(status.totalReserve == owed && usdg.balanceOf(address(vault)) == owed, "missing money");
    }
}
