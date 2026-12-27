// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {RentalEscrow} from "../src/RentalEscrow.sol";
import {RiptydeVault} from "../src/RiptydeVault.sol";

interface ScriptVm {
    function envAddress(string calldata name) external view returns (address);
    function envOr(string calldata name, uint256 fallbackValue) external view returns (uint256);
    function startBroadcast() external;
    function stopBroadcast() external;
    function toString(address value) external pure returns (string memory);
    function toString(uint256 value) external pure returns (string memory);
}

/// @notice Deploys both contracts to Robinhood Chain. Run it without --broadcast first: that only rehearses it.
/// It never reads a private key. The signer comes from the forge command, such as --account or --ledger.
contract DeployMainnet {
    ScriptVm private constant vm = ScriptVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant CONSOLE = 0x000000000000000000636F6e736F6c652e6c6f67;

    error WrongChain(uint256 chainId);
    error NotAContract(string name);

    function run() external returns (RiptydeVault vault, RentalEscrow escrow) {
        if (block.chainid != 4663) revert WrongChain(block.chainid);
        address usdg = _contractFromEnv("USDG_ADDRESS");
        address texel = _contractFromEnv("TEXEL_VENDOR");
        address latens = _contractFromEnv("LATENS_VENDOR");
        address arbiter = vm.envAddress("ARBITER_ADDRESS");
        // Small on purpose. Raise them with setLimits once the contracts have been audited.
        uint256 maxMint = vm.envOr("MAX_MINT_USDG", 500) * 1e6;
        uint256 cap = vm.envOr("MAX_VAULT_USDG", 10_000) * 1e6;

        vm.startBroadcast();
        (, address signer,) = _callers();
        vault = new RiptydeVault(usdg, signer, maxMint, cap);
        vault.setVendor(texel, true);
        vault.setVendor(latens, true);
        escrow = new RentalEscrow(usdg, signer, arbiter);
        vm.stopBroadcast();

        _log("Copy these into Vercel:");
        _log(string.concat("NEXT_PUBLIC_VAULT_ADDRESS=", vm.toString(address(vault))));
        _log(string.concat("NEXT_PUBLIC_ESCROW_ADDRESS=", vm.toString(address(escrow))));
        _log(string.concat("NEXT_PUBLIC_USDG_ADDRESS=", vm.toString(usdg)));
        _log(string.concat("Owner of both contracts: ", vm.toString(signer)));
    }

    function _contractFromEnv(string memory name) private view returns (address value) {
        value = vm.envAddress(name);
        if (value.code.length == 0) revert NotAContract(name);
    }

    /// @dev Who signs, as forge sees it during a broadcast.
    function _callers() private returns (uint8 mode, address sender, address origin) {
        (bool ok, bytes memory data) = address(vm).call(abi.encodeWithSignature("readCallers()"));
        require(ok, "readCallers failed");
        (mode, sender, origin) = abi.decode(data, (uint8, address, address));
    }

    function _log(string memory line) private view {
        (bool ok,) = CONSOLE.staticcall(abi.encodeWithSignature("log(string)", line));
        ok;
    }
}
