// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {DeployMainnet} from "../script/DeployMainnet.s.sol";
import {RentalEscrow} from "../src/RentalEscrow.sol";
import {RiptydeVault} from "../src/RiptydeVault.sol";
import {Base, MockUsdg} from "./Base.sol";

contract DeployMainnetTest is Base {
    function testDeploysOnlyOnRobinhoodChain() public {
        address usdg = address(new MockUsdg());
        address texel = address(new MockUsdg());
        address latens = address(new MockUsdg());
        vm.setEnv("USDG_ADDRESS", vm.toString(usdg));
        vm.setEnv("TEXEL_VENDOR", vm.toString(texel));
        vm.setEnv("LATENS_VENDOR", vm.toString(latens));
        vm.setEnv("ARBITER_ADDRESS", vm.toString(BEN));
        DeployMainnet script = new DeployMainnet();

        vm.chainId(46_630);
        vm.expectRevert(abi.encodeWithSelector(DeployMainnet.WrongChain.selector, 46_630));
        script.run();

        vm.chainId(4663);
        (RiptydeVault vault, RentalEscrow escrow) = script.run();
        check(address(vault.usdg()) == usdg && address(escrow.usdg()) == usdg, "usdg");
        check(vault.isVendor(texel) && vault.isVendor(latens), "vendors");
        check(vault.maxMintPerTx() == 500e6 && vault.maxVaultUsdgCap() == 10_000e6, "limits");
        check(escrow.arbiter() == BEN && escrow.owner() == vault.owner(), "roles");
    }
}
