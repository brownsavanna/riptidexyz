// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Riptyde rental escrow
/// @notice Holds a renter's USDG and the operator's bond until a GPU rental has an outcome. Not audited.
///
/// For operators that agree to be paid from this contract. Texel and LATENS take payment on their own terms instead.
/// The arbiter decides whether a GPU started, how long it worked and whether it failed. The owner can replace the
/// arbiter and pause new reservations. Neither can send locked money to anyone but the renter and operator of a rental.
contract RentalEscrow is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice The longest a GPU can be held before it starts.
    uint256 public constant MAX_HOLD = 7 days;
    /// @notice If a started rental is still not settled after this long, the renter or operator can release it.
    uint256 public constant SETTLE_TIMEOUT = 60 days;
    uint256 private constant BPS = 10_000;

    enum State {
        None,
        Reserved,
        Active,
        Ended,
        Refunded
    }

    enum RefundReason {
        Cancelled,
        Expired,
        HealthCheckFailed
    }

    struct Rental {
        address renter;
        uint64 holdExpiry;
        State state;
        address operator;
        uint64 startedAt;
        uint256 usdgAmount;
        uint256 operatorBond;
    }

    /// @notice What an operator has agreed to. Without this, a stranger could lock up any operator's money.
    struct Terms {
        bool accepting;
        uint16 maxBondBps;
    }

    IERC20 public immutable usdg;
    address public arbiter;
    mapping(bytes32 => Rental) public rentals;
    mapping(address => Terms) public terms;
    /// @notice USDG each account can withdraw: an operator's free bond money, or a payment that could not be delivered.
    mapping(address => uint256) public available;

    event ReservationCreated(bytes32 indexed rentalId, address indexed renter, address indexed operator, uint256 usdgAmount, uint256 operatorBond, uint64 holdExpiry);
    event RentalStarted(bytes32 indexed rentalId, address indexed renter, address indexed operator, uint64 startedAt);
    event RentalSettled(bytes32 indexed rentalId, address indexed renter, address indexed operator, uint256 operatorPayout, uint256 renterRefund);
    event RentalRefunded(bytes32 indexed rentalId, address indexed renter, address indexed operator, RefundReason reason, uint256 renterAmount);
    event ArbiterChanged(address indexed arbiter);
    event TermsChanged(address indexed operator, bool accepting, uint16 maxBondBps);
    event Deposited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    error BadAddress();
    error BadAmount();
    error BadExpiry();
    error BadTerms();
    error AlreadyExists();
    error WrongState();
    error NotAllowed();
    error OperatorNotAccepting();
    error BondTooHigh();
    error NotEnoughBond();
    error HoldExpired();

    constructor(address usdg_, address owner_, address arbiter_) Ownable(owner_) {
        if (usdg_.code.length == 0 || arbiter_ == address(0)) revert BadAddress();
        usdg = IERC20(usdg_);
        arbiter = arbiter_;
        emit ArbiterChanged(arbiter_);
    }

    modifier onlyArbiter() {
        if (msg.sender != arbiter) revert NotAllowed();
        _;
    }

    // --- Operators -----------------------------------------------------------------------------------------------

    /// @notice Agree to be paid from this contract. A rental can lock at most `maxBondBps` of its price from your bond.
    function setTerms(bool accepting, uint16 maxBondBps) external {
        if (maxBondBps > BPS) revert BadTerms();
        terms[msg.sender] = Terms(accepting, maxBondBps);
        emit TermsChanged(msg.sender, accepting, maxBondBps);
    }

    function deposit(uint256 amount) external nonReentrant {
        if (amount == 0) revert BadAmount();
        available[msg.sender] += amount;
        usdg.safeTransferFrom(msg.sender, address(this), amount);
        emit Deposited(msg.sender, amount);
    }

    /// @notice Take out money that is not locked in a rental. Always open.
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0 || amount > available[msg.sender]) revert BadAmount();
        available[msg.sender] -= amount;
        usdg.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    // --- Rentals -------------------------------------------------------------------------------------------------

    /// @notice Lock the full price of a rental, and the operator's bond from the money it deposited here.
    function createReservation(bytes32 rentalId, address operator, uint256 usdgAmount, uint256 operatorBond, uint64 holdExpiry) external nonReentrant whenNotPaused {
        if (rentals[rentalId].state != State.None) revert AlreadyExists();
        if (operator == address(0) || operator == msg.sender) revert BadAddress();
        if (usdgAmount == 0) revert BadAmount();
        if (holdExpiry <= block.timestamp || holdExpiry > block.timestamp + MAX_HOLD) revert BadExpiry();
        Terms memory agreed = terms[operator];
        if (!agreed.accepting) revert OperatorNotAccepting();
        if (operatorBond > (usdgAmount * agreed.maxBondBps) / BPS) revert BondTooHigh();
        if (operatorBond > available[operator]) revert NotEnoughBond();

        available[operator] -= operatorBond;
        rentals[rentalId] = Rental(msg.sender, holdExpiry, State.Reserved, operator, 0, usdgAmount, operatorBond);
        usdg.safeTransferFrom(msg.sender, address(this), usdgAmount);
        emit ReservationCreated(rentalId, msg.sender, operator, usdgAmount, operatorBond, holdExpiry);
    }

    /// @notice The arbiter confirms that the GPU passed its health check and was handed over.
    function confirmStart(bytes32 rentalId) external onlyArbiter {
        Rental storage rental = rentals[rentalId];
        if (rental.state != State.Reserved) revert WrongState();
        if (block.timestamp > rental.holdExpiry) revert HoldExpired();
        rental.state = State.Active;
        rental.startedAt = uint64(block.timestamp);
        emit RentalStarted(rentalId, rental.renter, rental.operator, rental.startedAt);
    }

    /// @notice Pay the operator for the time that was used and return the rest to the renter. A payout above the locked
    /// amount is cut down to it. The arbiter can set any payout. The renter can only release the full amount.
    function settleRental(bytes32 rentalId, uint256 operatorPayoutUsdg) external nonReentrant {
        Rental storage rental = rentals[rentalId];
        if (rental.state != State.Active) revert WrongState();
        uint256 locked = rental.usdgAmount;
        uint256 payout = operatorPayoutUsdg > locked ? locked : operatorPayoutUsdg;
        if (msg.sender != arbiter && !(msg.sender == rental.renter && payout == locked)) revert NotAllowed();

        rental.state = State.Ended;
        available[rental.operator] += rental.operatorBond;
        _pay(rental.operator, payout);
        _pay(rental.renter, locked - payout);
        emit RentalSettled(rentalId, rental.renter, rental.operator, payout, locked - payout);
    }

    /// @notice Return everything when a rental never started: the full price to the renter and the bond to the operator.
    /// Open to the renter, the operator and the arbiter. Also releases a started rental that nobody settled in time.
    function refundExpiredOrCancelled(bytes32 rentalId) external nonReentrant {
        Rental storage rental = rentals[rentalId];
        if (msg.sender != rental.renter && msg.sender != rental.operator && msg.sender != arbiter) revert NotAllowed();
        bool forgotten = rental.state == State.Active && block.timestamp > rental.startedAt + SETTLE_TIMEOUT;
        if (rental.state != State.Reserved && !forgotten) revert WrongState();

        RefundReason reason = forgotten || block.timestamp > rental.holdExpiry ? RefundReason.Expired : RefundReason.Cancelled;
        rental.state = State.Refunded;
        available[rental.operator] += rental.operatorBond;
        _pay(rental.renter, rental.usdgAmount);
        emit RentalRefunded(rentalId, rental.renter, rental.operator, reason, rental.usdgAmount);
    }

    /// @notice The arbiter reports a failed GPU. The renter gets the full price back and the operator's bond.
    function slashOnFailedHealthCheck(bytes32 rentalId) external nonReentrant onlyArbiter {
        Rental storage rental = rentals[rentalId];
        if (rental.state != State.Reserved && rental.state != State.Active) revert WrongState();
        uint256 amount = rental.usdgAmount + rental.operatorBond;
        rental.state = State.Refunded;
        _pay(rental.renter, amount);
        emit RentalRefunded(rentalId, rental.renter, rental.operator, RefundReason.HealthCheckFailed, amount);
    }

    /// @dev USDG can freeze an account. The money is then kept for that account to withdraw, so one frozen side can never
    /// block the other side's payment.
    function _pay(address to, uint256 amount) private {
        if (amount > 0 && !usdg.trySafeTransfer(to, amount)) available[to] += amount;
    }

    // --- Owner ---------------------------------------------------------------------------------------------------

    function setArbiter(address newArbiter) external onlyOwner {
        if (newArbiter == address(0)) revert BadAddress();
        arbiter = newArbiter;
        emit ArbiterChanged(newArbiter);
    }

    /// @notice Stops new reservations. Existing ones can always be settled, refunded and withdrawn.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
