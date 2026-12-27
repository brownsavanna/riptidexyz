// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice One GPU credit, with 6 decimals like USDG. Only the Vault that created it can mint or burn.
contract CreditToken is ERC20 {
    address public immutable vault = msg.sender;

    error OnlyVault();

    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}

    modifier onlyVault() {
        if (msg.sender != vault) revert OnlyVault();
        _;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 value) external onlyVault {
        _mint(to, value);
    }

    function burn(address from, uint256 value) external onlyVault {
        _burn(from, value);
    }
}
