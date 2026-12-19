// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {MockUSDC} from "../src/MockUSDC.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {PolicyWalletFactory} from "../src/PolicyWallet.sol";
import {TaskBoard} from "../src/TaskBoard.sol";
import {JobEscrow} from "../src/JobEscrow.sol";
import {OutcomeMarket} from "../src/OutcomeMarket.sol";
import {Courthouse} from "../src/Courthouse.sol";
import {CreditOracle} from "../src/CreditOracle.sol";
import {Hirer} from "../src/Hirer.sol";
import {CityConsole} from "../src/CityConsole.sol";
import {IERC20} from "../src/interfaces/IERC20.sol";
import {
    IAgentRegistry,
    ITaskBoard,
    IJobEscrow,
    IOutcomeMarket,
    ICreditOracle
} from "../src/interfaces/ICity.sol";

/// Shared by the deploy script and the tests, so tests run against exactly what we deploy.
abstract contract CityBase {
    struct City {
        MockUSDC usdc;
        AgentRegistry registry;
        TaskBoard board;
        JobEscrow escrow;
        OutcomeMarket market;
        Courthouse court;
        CreditOracle oracle;
        Hirer hirer;
        CityConsole console;
        PolicyWalletFactory factory;
    }

    uint256 internal constant MIN_BOND = 20e6;

    function _deployCity(address owner, address verifier, address treasury) internal returns (City memory c) {
        c.usdc = new MockUSDC();
        IERC20 u = IERC20(address(c.usdc));
        c.registry = new AgentRegistry(owner, u, MIN_BOND);
        c.board = new TaskBoard(owner, u);
        c.escrow = new JobEscrow(owner, u, treasury);
        c.market = new OutcomeMarket(owner, u);
        c.court = new Courthouse(owner, u, verifier, treasury);
        c.oracle = new CreditOracle(owner);
        c.hirer = new Hirer(ICreditOracle(address(c.oracle)));
        c.console = new CityConsole(owner);

        c.board
            .wire(
                IAgentRegistry(address(c.registry)),
                IJobEscrow(address(c.escrow)),
                IOutcomeMarket(address(c.market)),
                address(c.court),
                ICreditOracle(address(c.oracle))
            );
        c.escrow
            .wire(
                ITaskBoard(address(c.board)),
                IAgentRegistry(address(c.registry)),
                address(c.court),
                address(c.console)
            );
        c.market.wire(IAgentRegistry(address(c.registry)), address(c.board), address(c.court));
        c.court
            .wire(
                IAgentRegistry(address(c.registry)),
                ITaskBoard(address(c.board)),
                IJobEscrow(address(c.escrow)),
                IOutcomeMarket(address(c.market)),
                ICreditOracle(address(c.oracle))
            );
        c.oracle.wire(address(c.court));
        c.console.wire(IJobEscrow(address(c.escrow)));
        c.registry.setSlasher(address(c.court), true);
        c.registry.setSlasher(address(c.escrow), true);
        c.board.setDeliverWindow(3, 240); // MANAGE jobs need time to subcontract

        address[] memory targets = new address[](5);
        targets[0] = address(c.usdc);
        targets[1] = address(c.registry);
        targets[2] = address(c.board);
        targets[3] = address(c.market);
        targets[4] = address(c.court);
        c.factory = new PolicyWalletFactory(owner, address(c.console), u, targets);

        // Seed the LMSR subsidy pool and the juror reward pool.
        c.usdc.mint(owner, 200_000e6); // owner is the msg.sender (test contract or broadcasting deployer)
        c.usdc.approve(address(c.market), type(uint256).max);
        c.usdc.approve(address(c.court), type(uint256).max);
        c.market.fundPool(150_000e6);
        c.court.fundRewards(50_000e6);
    }
}
