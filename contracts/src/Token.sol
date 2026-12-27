// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @notice A small ERC-20 token with six decimals.
abstract contract Token {
    string public name;
    string public symbol;
    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error NotEnoughBalance();
    error NotEnoughAllowance();
    error BadRecipient();

    constructor(string memory name_, string memory symbol_) {
        name = name_;
        symbol = symbol_;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < value) revert NotEnoughAllowance();
            allowance[from][msg.sender] = allowed - value;
        }
        _transfer(from, to, value);
        return true;
    }

    function _transfer(address from, address to, uint256 value) private {
        if (to == address(0)) revert BadRecipient();
        uint256 balance = balanceOf[from];
        if (balance < value) revert NotEnoughBalance();
        balanceOf[from] = balance - value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    function _mint(address to, uint256 value) internal {
        totalSupply += value;
        balanceOf[to] += value;
        emit Transfer(address(0), to, value);
    }

    function _burn(address from, uint256 value) internal {
        uint256 balance = balanceOf[from];
        if (balance < value) revert NotEnoughBalance();
        balanceOf[from] = balance - value;
        totalSupply -= value;
        emit Transfer(from, address(0), value);
    }
}

/// @notice Free test money for Robinhood Chain Testnet. It has no value and is not the real USDG.
contract TestUSDG is Token {
    uint256 public constant CLAIM_AMOUNT = 1_000e6;
    uint256 public constant CLAIM_WAIT = 1 days;
    mapping(address => uint256) public nextClaimAt;

    error ClaimTooSoon();

    constructor() Token("RIPTIDExyz Test USDG", "tUSDG") {}

    function claim() external {
        if (block.timestamp < nextClaimAt[msg.sender]) revert ClaimTooSoon();
        nextClaimAt[msg.sender] = block.timestamp + CLAIM_WAIT;
        _mint(msg.sender, CLAIM_AMOUNT);
    }
}

/// @notice One GPU credit. Only the Vault that created it can mint or burn.
contract CreditToken is Token {
    address public immutable vault = msg.sender;

    error OnlyVault();

    constructor(string memory name_, string memory symbol_) Token(name_, symbol_) {}

    modifier onlyVault() {
        if (msg.sender != vault) revert OnlyVault();
        _;
    }

    function mint(address to, uint256 value) external onlyVault {
        _mint(to, value);
    }

    function burn(address from, uint256 value) external onlyVault {
        _burn(from, value);
    }
}
