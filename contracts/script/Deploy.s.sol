// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {CityBase} from "./CityBase.sol";

/// forge script script/Deploy.s.sol --rpc-url $RPC_URL --broadcast
/// Env: DEPLOYER_KEY, VERIFIER, TREASURY, optional window overrides.
contract Deploy is Script, CityBase {
    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_KEY");
        address deployer = vm.addr(pk);
        address verifier = vm.envOr("VERIFIER", deployer);
        address treasury = vm.envOr("TREASURY", deployer);
        uint256 startBlock = block.number;

        vm.startBroadcast(pk);
        City memory c = _deployCity(deployer, verifier, treasury);
        c.board.setParams(1e6, uint64(vm.envOr("REVEAL_WINDOW", uint256(4))), 90);
        c.court
            .setWindows(
                uint64(vm.envOr("CHALLENGE_WINDOW", uint256(8))),
                uint64(vm.envOr("JURY_COMMIT_WINDOW", uint256(15))),
                uint64(vm.envOr("JURY_REVEAL_WINDOW", uint256(8)))
            );
        address human = vm.envOr("HUMAN", deployer);
        if (human != deployer) c.console.setHuman(human, true);
        vm.stopBroadcast();

        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "startBlock", startBlock);
        vm.serializeAddress(k, "deployer", deployer);
        vm.serializeAddress(k, "verifier", verifier);
        vm.serializeAddress(k, "treasury", treasury);
        vm.serializeAddress(k, "human", vm.envOr("HUMAN", deployer));
        vm.serializeAddress(k, "MockUSDC", address(c.usdc));
        vm.serializeAddress(k, "AgentRegistry", address(c.registry));
        vm.serializeAddress(k, "TaskBoard", address(c.board));
        vm.serializeAddress(k, "JobEscrow", address(c.escrow));
        vm.serializeAddress(k, "OutcomeMarket", address(c.market));
        vm.serializeAddress(k, "Courthouse", address(c.court));
        vm.serializeAddress(k, "CreditOracle", address(c.oracle));
        vm.serializeAddress(k, "Hirer", address(c.hirer));
        vm.serializeAddress(k, "CityConsole", address(c.console));
        string memory json = vm.serializeAddress(k, "PolicyWalletFactory", address(c.factory));
        string memory path = string.concat("../shared/deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, path);
        console2.log("City deployed. Addresses written to", path);
    }
}
