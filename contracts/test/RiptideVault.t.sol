// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {CreditToken, TestUSDG, Token} from "../src/Token.sol";
import {RiptideVault} from "../src/RiptideVault.sol";

interface Vm {
    function chainId(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert() external;
}

abstract contract Base {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function check(bool ok, string memory message) internal pure {
        require(ok, message);
    }

    function deploy() internal returns (RiptideVault vault) {
        vm.chainId(46_630);
        vault = new RiptideVault();
    }

    function creditToken(RiptideVault vault, uint256 id) internal view returns (CreditToken) {
        (RiptideVault.CreditView[5] memory list,) = vault.snapshot(address(0));
        return CreditToken(list[id].token);
    }
}

contract RiptideVaultTest is Base {
    RiptideVault vault;
    TestUSDG usdg;
    address constant ANA = address(0xA11A);
    address constant BEN = address(0xBE17);

    function setUp() public {
        vault = deploy();
        usdg = vault.usdg();
        fund(ANA);
        fund(BEN);
    }

    function fund(address who) private {
        vm.startPrank(who);
        usdg.claim();
        usdg.approve(address(vault), type(uint256).max);
        vm.stopPrank();
    }

    function testRefusesEveryOtherChain() public {
        vm.chainId(4663);
        vm.expectRevert(RiptideVault.WrongChain.selector);
        new RiptideVault();
    }

    function testBuyMatchesTheFormula() public {
        vm.prank(ANA);
        uint256 out = vault.buy(0, 100e6, 0);
        check(out == uint256(99_750_000) * 1e6 / 2_460_000, "out");
        (RiptideVault.CreditView[5] memory list, RiptideVault.Account memory account) = vault.snapshot(ANA);
        check(list[0].reserve == 99_750_000 && list[0].fees == 250_000, "reserve and fee");
        check(list[0].balance == out && list[0].supply == out && list[0].buys == 1, "credits");
        check(account.usdg == 900e6, "usdg");
    }

    function testSellingEverythingCostsOnlyFees() public {
        vm.startPrank(ANA);
        uint256 bought = vault.buy(3, 500e6, 0);
        uint256 returned = vault.sell(3, bought, 0);
        check(returned <= 497_503_125 && returned >= 497_503_115, "return");
        check(creditToken(vault, 3).totalSupply() == 0, "supply");
    }

    function testMinimumProtectsBothSides() public {
        (uint256 out,) = vault.quoteBuy(1, 50e6);
        vm.startPrank(ANA);
        vm.expectRevert();
        vault.buy(1, 50e6, out + 1);
        vault.buy(1, 50e6, out);
        (uint256 back,) = vault.quoteSell(1, out);
        vm.expectRevert();
        vault.sell(1, out, back + 1);
        vault.sell(1, out, back);
    }

    function testRejectsBadOrders() public {
        vm.startPrank(ANA);
        vm.expectRevert(RiptideVault.UnknownCredit.selector);
        vault.buy(5, 1e6, 0);
        vm.expectRevert(RiptideVault.AmountTooSmall.selector);
        vault.buy(0, 0, 0);
        vm.expectRevert(RiptideVault.AmountTooSmall.selector);
        vault.sell(0, 0, 0);
        vm.expectRevert(Token.NotEnoughBalance.selector);
        vault.buy(0, 1_001e6, 0);
        vault.buy(0, 10e6, 0);
        vm.stopPrank();
        vm.prank(BEN);
        vm.expectRevert(Token.NotEnoughBalance.selector);
        vault.sell(0, 1e6, 0);
    }

    function testNeedsApproval() public {
        address cal = address(0xCA1);
        vm.startPrank(cal);
        usdg.claim();
        vm.expectRevert(Token.NotEnoughAllowance.selector);
        vault.buy(0, 1e6, 0);
        usdg.approve(address(vault), 1e6);
        vault.buy(0, 1e6, 0);
        check(usdg.allowance(cal, address(vault)) == 0, "allowance is used up");
    }

    function testOnlyTheVaultMintsAndBurns() public {
        CreditToken token = creditToken(vault, 0);
        vm.expectRevert(CreditToken.OnlyVault.selector);
        token.mint(ANA, 1);
        vm.expectRevert(CreditToken.OnlyVault.selector);
        token.burn(ANA, 1);
    }

    function testTestMoneyIsLimitedToOncePerDay() public {
        vm.startPrank(ANA);
        vm.expectRevert(TestUSDG.ClaimTooSoon.selector);
        usdg.claim();
        vm.warp(block.timestamp + 1 days);
        usdg.claim();
        check(usdg.balanceOf(ANA) == 2_000e6, "balance");
    }

    function testSendingMoneyToTheVaultDoesNotMoveThePrice() public {
        (uint256 before,) = vault.quoteBuy(0, 10e6);
        vm.prank(BEN);
        usdg.transfer(address(vault), 900e6);
        (uint256 afterwards,) = vault.quoteBuy(0, 10e6);
        check(before == afterwards, "price moved");
    }

    function testFuzzRoundTripNeverProfits(uint256 id, uint256 amount, uint256 other) public {
        id %= 5;
        amount = 10 + amount % 1_000e6;
        other = 10 + other % 1_000e6;
        if (amount > 1_000e6) amount = 1_000e6;
        if (other > 1_000e6) other = 1_000e6;
        vm.prank(BEN);
        vault.buy(id, other, 0);
        vm.startPrank(ANA);
        uint256 bought = vault.buy(id, amount, 0);
        (uint256 back,) = vault.quoteSell(id, bought);
        if (back > 0) vault.sell(id, bought, 0);
        check(usdg.balanceOf(ANA) <= 1_000e6, "profit");
    }
}

/// @dev Makes random trades for the invariant test.
contract Trader is Base {
    RiptideVault public vault;
    TestUSDG usdg;

    constructor(RiptideVault vault_) {
        vault = vault_;
        usdg = vault.usdg();
        usdg.claim();
        usdg.approve(address(vault), type(uint256).max);
    }

    function buy(uint256 id, uint256 amount) external {
        uint256 balance = usdg.balanceOf(address(this));
        if (balance == 0) return;
        try vault.buy(id % 5, amount % balance + 1, 0) {} catch {}
    }

    function sell(uint256 id, uint256 amount) external {
        uint256 balance = creditToken(vault, id % 5).balanceOf(address(this));
        if (balance == 0) return;
        try vault.sell(id % 5, amount % balance + 1, 0) {} catch {}
    }
}

contract RiptideVaultInvariantTest is Base {
    RiptideVault vault;
    Trader trader;

    function setUp() public {
        vault = deploy();
        trader = new Trader(vault);
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(trader);
    }

    /// @dev The Vault always holds its reserves and fees, and every credit can be redeemed at or above its starting price.
    function invariant_everyCreditIsBacked() public view {
        (RiptideVault.CreditView[5] memory list,) = vault.snapshot(address(0));
        uint256 owed;
        for (uint256 id = 0; id < 5; ++id) {
            owed += list[id].reserve + list[id].fees;
            check(list[id].reserve * 1e6 >= list[id].supply * list[id].startPrice, "under-backed");
            (uint256 out, uint256 fee) = vault.quoteSell(id, list[id].supply);
            check(out + fee <= list[id].reserve, "cannot redeem all");
        }
        check(vault.usdg().balanceOf(address(vault)) == owed, "missing money");
    }
}
