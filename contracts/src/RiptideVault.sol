// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {CreditToken, TestUSDG} from "./Token.sol";

/// @title RIPTIDExyz testnet Vault
/// @notice Creates and buys back five GPU credits at their USDG backing. For Robinhood Chain Testnet only. Not audited.
/// There is no owner: nobody can change prices, pause trading or withdraw reserves.
contract RiptideVault {
    uint256 public constant CREDIT_COUNT = 5;
    uint256 public constant FEE_BPS = 25;
    uint256 private constant BPS = 10_000;
    uint256 private constant ONE = 1e6;
    /// @dev Credits that exist only in the price formula, at the starting price. They make rounding tricks on a
    /// nearly empty reserve worthless. Nobody can redeem them.
    uint256 private constant VIRTUAL_CREDITS = 1_000e6;

    struct Credit {
        CreditToken token;
        uint256 startPrice;
        uint256 reserve;
        uint256 fees;
        uint256 buys;
        uint256 sells;
        uint256 usdgIn;
        uint256 usdgOut;
    }

    struct CreditView {
        address token;
        uint256 startPrice;
        uint256 reserve;
        uint256 supply;
        uint256 fees;
        uint256 buys;
        uint256 sells;
        uint256 usdgIn;
        uint256 usdgOut;
        uint256 balance;
    }

    struct Account {
        uint256 usdg;
        uint256 allowance;
        uint256 nextClaimAt;
    }

    TestUSDG public immutable usdg;
    Credit[CREDIT_COUNT] private credits;

    event Bought(address indexed account, uint256 indexed creditId, uint256 usdgIn, uint256 creditsOut, uint256 fee);
    event Sold(address indexed account, uint256 indexed creditId, uint256 creditsIn, uint256 usdgOut, uint256 fee);

    error WrongChain();
    error UnknownCredit();
    error AmountTooSmall();
    error BelowMinimum(uint256 out);

    constructor() {
        if (block.chainid != 46_630) revert WrongChain();
        usdg = new TestUSDG();
        _add(0, "RIPTIDExyz H100 Credit", "SURGE", 2_460_000);
        _add(1, "RIPTIDExyz H200 Credit", "CREST", 3_360_000);
        _add(2, "RIPTIDExyz B200 Credit", "SWELL", 5_094_700);
        _add(3, "RIPTIDExyz A100 Credit", "EDDY", 1_320_000);
        _add(4, "RIPTIDExyz L40S Credit", "DRIFT", 850_100);
    }

    function _add(uint256 id, string memory name, string memory symbol, uint256 startPrice) private {
        credits[id].token = new CreditToken(name, symbol);
        credits[id].startPrice = startPrice;
    }

    /// @notice Spend USDG on new credits. Fails if fewer than `minimumOut` credits would be received.
    function buy(uint256 creditId, uint256 usdgIn, uint256 minimumOut) external returns (uint256 out) {
        uint256 fee;
        (out, fee) = quoteBuy(creditId, usdgIn);
        if (out == 0) revert AmountTooSmall();
        if (out < minimumOut) revert BelowMinimum(out);
        Credit storage credit = credits[creditId];
        credit.reserve += usdgIn - fee;
        credit.fees += fee;
        credit.buys += 1;
        credit.usdgIn += usdgIn;
        emit Bought(msg.sender, creditId, usdgIn, out, fee);
        usdg.transferFrom(msg.sender, address(this), usdgIn);
        credit.token.mint(msg.sender, out);
    }

    /// @notice Return credits for USDG. Fails if less than `minimumOut` USDG would be received.
    function sell(uint256 creditId, uint256 creditsIn, uint256 minimumOut) external returns (uint256 out) {
        uint256 fee;
        (out, fee) = quoteSell(creditId, creditsIn);
        if (out == 0) revert AmountTooSmall();
        if (out < minimumOut) revert BelowMinimum(out);
        Credit storage credit = credits[creditId];
        credit.reserve -= out + fee;
        credit.fees += fee;
        credit.sells += 1;
        credit.usdgOut += out;
        emit Sold(msg.sender, creditId, creditsIn, out, fee);
        credit.token.burn(msg.sender, creditsIn);
        usdg.transfer(msg.sender, out);
    }

    function quoteBuy(uint256 creditId, uint256 usdgIn) public view returns (uint256 out, uint256 fee) {
        (uint256 dollars, uint256 supply) = _pricing(creditId);
        fee = _fee(usdgIn);
        out = ((usdgIn - fee) * supply) / dollars;
    }

    function quoteSell(uint256 creditId, uint256 creditsIn) public view returns (uint256 out, uint256 fee) {
        (uint256 dollars, uint256 supply) = _pricing(creditId);
        uint256 gross = (creditsIn * dollars) / supply;
        fee = _fee(gross);
        out = gross - fee;
    }

    /// @notice Everything the website needs, in one read.
    function snapshot(address user) external view returns (CreditView[CREDIT_COUNT] memory list, Account memory account) {
        for (uint256 id = 0; id < CREDIT_COUNT; ++id) {
            Credit storage credit = credits[id];
            list[id] = CreditView({
                token: address(credit.token),
                startPrice: credit.startPrice,
                reserve: credit.reserve,
                supply: credit.token.totalSupply(),
                fees: credit.fees,
                buys: credit.buys,
                sells: credit.sells,
                usdgIn: credit.usdgIn,
                usdgOut: credit.usdgOut,
                balance: credit.token.balanceOf(user)
            });
        }
        account = Account(usdg.balanceOf(user), usdg.allowance(user, address(this)), usdg.nextClaimAt(user));
    }

    function _pricing(uint256 creditId) private view returns (uint256 dollars, uint256 supply) {
        if (creditId >= CREDIT_COUNT) revert UnknownCredit();
        Credit storage credit = credits[creditId];
        dollars = credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE;
        supply = credit.token.totalSupply() + VIRTUAL_CREDITS;
    }

    /// @dev Fees round up, so rounding never favours the trader.
    function _fee(uint256 amount) private pure returns (uint256) {
        return (amount * FEE_BPS + BPS - 1) / BPS;
    }
}
