// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {CreditToken} from "./CreditToken.sol";

/// @title Riptyde Vault
/// @notice Creates and buys back five GPU credits at their USDG backing. Not audited.
///
/// The owner can pause minting, change the fee up to 2%, choose how much of that fee goes to the treasury and who receives
/// it, set the mint limits and keep the vendor list. The owner cannot take USDG out of a reserve, create credits without
/// payment, or stop anyone redeeming.
///
/// The treasury's part of each fee is counted in `accruedFees`, apart from the reserves that back the credits. The rest
/// of the fee stays in the reserve of the credit that was traded, where it raises the backing for its holders.
contract RiptydeVault is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant CREDIT_COUNT = 5;
    uint256 public constant MAX_FEE_BPS = 200;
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

    struct Status {
        uint256 usdg;
        uint256 allowance;
        uint256 feeBps;
        uint256 maxMintPerTx;
        uint256 maxVaultUsdgCap;
        uint256 totalReserve;
        uint256 accruedFees;
        uint256 treasuryShareBps;
        bool mintPaused;
    }

    IERC20 public immutable usdg;
    uint256 public feeBps = 25;
    /// @notice The part of each fee that goes to the treasury, out of 10,000. The rest stays in the credit's reserve.
    uint256 public treasuryShareBps = BPS;
    /// @notice Where `claimFees` sends the treasury's fees. Moving the ownership does not change it.
    address public feeRecipient;
    /// @notice Treasury fees waiting to be claimed. Never part of a reserve, a price or the Vault's cap.
    uint256 public accruedFees;
    /// @notice The most USDG one mint may spend.
    uint256 public maxMintPerTx;
    /// @notice Minting stops when the reserves of all credits together would pass this much USDG.
    uint256 public maxVaultUsdgCap;
    /// @notice The reserves of all credits together. USDG sent here by mistake is not counted and cannot be recovered.
    uint256 public totalReserve;
    mapping(address => bool) public isVendor;

    Credit[CREDIT_COUNT] private credits;
    /// @dev The place in `credits`, plus one. Zero means the token is not one of ours.
    mapping(address => uint256) private place;

    event Minted(address indexed account, address indexed creditToken, uint256 usdgIn, uint256 creditsOut, uint256 fee);
    event Redeemed(address indexed account, address indexed creditToken, uint256 creditsIn, uint256 usdgOut, uint256 fee);
    event RedeemedForVendor(address indexed account, address indexed vendor, address indexed creditToken, uint256 creditsIn, uint256 usdgOut);
    event FeesClaimed(address indexed recipient, uint256 amount);
    event FeeChanged(uint256 feeBps);
    event TreasuryShareChanged(uint256 treasuryShareBps);
    event FeeRecipientChanged(address indexed feeRecipient);
    event LimitsChanged(uint256 maxMintPerTx, uint256 maxVaultUsdgCap);
    event VendorChanged(address indexed vendor, bool allowed);

    error UnknownCredit();
    error UnknownVendor();
    error AmountTooSmall();
    error BelowMinimum(uint256 out);
    error AboveMintLimit();
    error AboveVaultCap();
    error FeeTooHigh();
    error ShareTooHigh();
    error NothingToClaim();
    error BadAddress();
    error WrongDecimals();

    constructor(address usdg_, address owner_, uint256 maxMintPerTx_, uint256 maxVaultUsdgCap_) Ownable(owner_) {
        if (usdg_.code.length == 0) revert BadAddress();
        if (IERC20Metadata(usdg_).decimals() != 6) revert WrongDecimals();
        usdg = IERC20(usdg_);
        feeRecipient = owner_;
        emit FeeRecipientChanged(owner_);
        maxMintPerTx = maxMintPerTx_;
        maxVaultUsdgCap = maxVaultUsdgCap_;
        emit LimitsChanged(maxMintPerTx_, maxVaultUsdgCap_);
        _add(0, "Riptyde H100 Credit", "SURGE", 2_460_000);
        _add(1, "Riptyde H200 Credit", "CREST", 3_360_000);
        _add(2, "Riptyde B200 Credit", "SWELL", 5_094_700);
        _add(3, "Riptyde A100 Credit", "EDDY", 1_320_000);
        _add(4, "Riptyde L40S Credit", "DRIFT", 850_100);
    }

    function _add(uint256 id, string memory name, string memory symbol, uint256 startPrice) private {
        CreditToken token = new CreditToken(name, symbol);
        credits[id].token = token;
        credits[id].startPrice = startPrice;
        place[address(token)] = id + 1;
    }

    // --- Trading -------------------------------------------------------------------------------------------------

    /// @notice Spend USDG on new credits. Fails if fewer than `minCreditsOut` credits would be received.
    function mint(address creditToken, uint256 usdgAmount, uint256 minCreditsOut) external nonReentrant whenNotPaused returns (uint256 out) {
        if (usdgAmount > maxMintPerTx) revert AboveMintLimit();
        Credit storage credit = _credit(creditToken);
        uint256 fee;
        (out, fee) = _quoteMint(credit, usdgAmount);
        if (out == 0) revert AmountTooSmall();
        if (out < minCreditsOut) revert BelowMinimum(out);
        if (totalReserve + usdgAmount > maxVaultUsdgCap) revert AboveVaultCap();
        uint256 kept = usdgAmount - _accrue(fee);
        credit.reserve += kept;
        totalReserve += kept;
        credit.fees += fee;
        credit.buys += 1;
        credit.usdgIn += usdgAmount;
        usdg.safeTransferFrom(msg.sender, address(this), usdgAmount);
        credit.token.mint(msg.sender, out);
        emit Minted(msg.sender, creditToken, usdgAmount, out, fee);
    }

    /// @notice Return credits for USDG, paid to the caller. Works even while minting is paused.
    function redeemUsdg(address creditToken, uint256 amount, uint256 minUsdgOut) external nonReentrant returns (uint256 out) {
        return _redeem(creditToken, amount, minUsdgOut);
    }

    /// @notice Redeem in order to pay an approved GPU vendor. Works even while minting is paused.
    /// @dev The USDG goes to the caller, who then pays the vendor. It is deliberately not sent to `vendor`: Texel and
    /// LATENS credit whoever pays them, against a payment that wallet signed or a quote made for it, so a transfer from
    /// this contract would reach them without buying the caller anything.
    function redeemToVendor(address creditToken, uint256 amount, address vendor, uint256 minUsdgOut) external nonReentrant returns (uint256 out) {
        if (!isVendor[vendor]) revert UnknownVendor();
        out = _redeem(creditToken, amount, minUsdgOut);
        emit RedeemedForVendor(msg.sender, vendor, creditToken, amount, out);
    }

    function _redeem(address creditToken, uint256 amount, uint256 minUsdgOut) private returns (uint256 out) {
        Credit storage credit = _credit(creditToken);
        uint256 fee;
        (out, fee) = _quoteRedeem(credit, amount);
        if (out == 0) revert AmountTooSmall();
        if (out < minUsdgOut) revert BelowMinimum(out);
        uint256 leaving = out + _accrue(fee);
        credit.reserve -= leaving;
        totalReserve -= leaving;
        credit.fees += fee;
        credit.sells += 1;
        credit.usdgOut += out;
        credit.token.burn(msg.sender, amount);
        usdg.safeTransfer(msg.sender, out);
        emit Redeemed(msg.sender, creditToken, amount, out, fee);
    }

    /// @dev Sets the treasury's part of a fee aside and returns it. It rounds down, so any remainder backs the credits.
    function _accrue(uint256 fee) private returns (uint256 treasury) {
        treasury = (fee * treasuryShareBps) / BPS;
        accruedFees += treasury;
    }

    /// @notice Sends the treasury's fees to `feeRecipient`, and nothing else. Anyone may call it, because the money can
    /// only go there.
    function claimFees() external nonReentrant returns (uint256 amount) {
        amount = accruedFees;
        if (amount == 0) revert NothingToClaim();
        accruedFees = 0;
        address recipient = feeRecipient;
        usdg.safeTransfer(recipient, amount);
        emit FeesClaimed(recipient, amount);
    }

    // --- Reading -------------------------------------------------------------------------------------------------

    function quoteMint(address creditToken, uint256 usdgAmount) external view returns (uint256 out, uint256 fee) {
        return _quoteMint(_credit(creditToken), usdgAmount);
    }

    function quoteRedeem(address creditToken, uint256 amount) external view returns (uint256 out, uint256 fee) {
        return _quoteRedeem(_credit(creditToken), amount);
    }

    /// @notice Everything the app shows, in one call. Pass the zero address when no wallet is connected.
    function snapshot(address user) external view returns (CreditView[CREDIT_COUNT] memory list, Status memory status) {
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
        status = Status(usdg.balanceOf(user), usdg.allowance(user, address(this)), feeBps, maxMintPerTx, maxVaultUsdgCap, totalReserve, accruedFees, treasuryShareBps, paused());
    }

    function _credit(address creditToken) private view returns (Credit storage) {
        uint256 at = place[creditToken];
        if (at == 0) revert UnknownCredit();
        return credits[at - 1];
    }

    function _quoteMint(Credit storage credit, uint256 usdgAmount) private view returns (uint256 out, uint256 fee) {
        (uint256 dollars, uint256 supply) = _pricing(credit);
        fee = _fee(usdgAmount);
        out = ((usdgAmount - fee) * supply) / dollars;
    }

    function _quoteRedeem(Credit storage credit, uint256 amount) private view returns (uint256 out, uint256 fee) {
        (uint256 dollars, uint256 supply) = _pricing(credit);
        uint256 gross = (amount * dollars) / supply;
        fee = _fee(gross);
        out = gross - fee;
    }

    function _pricing(Credit storage credit) private view returns (uint256 dollars, uint256 supply) {
        dollars = credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE;
        supply = credit.token.totalSupply() + VIRTUAL_CREDITS;
    }

    /// @dev Fees round up, so rounding never favours the trader.
    function _fee(uint256 amount) private view returns (uint256) {
        return (amount * feeBps + BPS - 1) / BPS;
    }

    // --- Owner ---------------------------------------------------------------------------------------------------

    /// @notice Stops minting. Redeeming always stays open.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function setFeeBps(uint256 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert FeeTooHigh();
        feeBps = newFeeBps;
        emit FeeChanged(newFeeBps);
    }

    /// @notice Changes the split of later fees. Fees already set aside stay with the treasury.
    function setTreasuryShareBps(uint256 newTreasuryShareBps) external onlyOwner {
        if (newTreasuryShareBps > BPS) revert ShareTooHigh();
        treasuryShareBps = newTreasuryShareBps;
        emit TreasuryShareChanged(newTreasuryShareBps);
    }

    /// @notice Changes who receives the treasury's fees, including those not claimed yet.
    /// @dev Fees sent to this contract would be stuck, so it cannot be the recipient.
    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        if (newFeeRecipient == address(0) || newFeeRecipient == address(this)) revert BadAddress();
        feeRecipient = newFeeRecipient;
        emit FeeRecipientChanged(newFeeRecipient);
    }

    function setLimits(uint256 newMaxMintPerTx, uint256 newMaxVaultUsdgCap) external onlyOwner {
        maxMintPerTx = newMaxMintPerTx;
        maxVaultUsdgCap = newMaxVaultUsdgCap;
        emit LimitsChanged(newMaxMintPerTx, newMaxVaultUsdgCap);
    }

    function setVendor(address vendor, bool allowed) external onlyOwner {
        if (vendor == address(0)) revert BadAddress();
        isVendor[vendor] = allowed;
        emit VendorChanged(vendor, allowed);
    }
}
