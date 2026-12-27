// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface Vm {
    function chainId(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert(bytes calldata) external;
    function expectRevert() external;
    function setEnv(string calldata, string calldata) external;
    function toString(address) external pure returns (string memory);
}

/// @dev Stands in for USDG in tests: 6 decimals, an issuer who can freeze accounts, and an optional call back during a
/// transfer, which real USDG does not do but which shows that re-entering is blocked.
contract MockUsdg is ERC20("Mock Dollar", "MUSD") {
    mapping(address => bool) public frozen;
    address private target;
    bytes private data;
    bool public callbackSucceeded;

    error Frozen();

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function give(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setFrozen(address who, bool value) external {
        frozen[who] = value;
    }

    function attack(address target_, bytes calldata data_) external {
        target = target_;
        data = data_;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (frozen[from] || frozen[to]) revert Frozen();
        super._update(from, to, value);
        if (target != address(0)) {
            address once = target;
            target = address(0);
            (callbackSucceeded,) = once.call(data);
        }
    }
}

contract EightDecimals is ERC20("Wrong", "WRONG") {
    function decimals() public pure override returns (uint8) {
        return 8;
    }
}

abstract contract Base {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant OWNER = address(0x0111E);
    address internal constant ANA = address(0xA11A);
    address internal constant BEN = address(0xBE17);

    function check(bool ok, string memory message) internal pure {
        require(ok, message);
    }
}
