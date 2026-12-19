// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CityTestBase} from "./CityTestBase.sol";
import {TaskBoard} from "../src/TaskBoard.sol";
import {Courthouse} from "../src/Courthouse.sol";
import {OutcomeMarket} from "../src/OutcomeMarket.sol";
import {PolicyWallet} from "../src/PolicyWallet.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {ITaskBoard} from "../src/interfaces/ICity.sol";

contract CityTest is CityTestBase {
    address a1;
    address a2;
    address a3;
    address fc;
    address[5] jurors;

    function setUp() public override {
        super.setUp();
        a1 = _agent("ada", SK_COMPUTE | SK_AUDIT);
        a2 = _agent("bob", SK_COMPUTE);
        a3 = _agent("cyd", SK_COMPUTE);
        fc = _agent("fox", SK_FORECAST);
        for (uint256 i; i < 5; ++i) {
            jurors[i] = _agent(string.concat("juror", vm.toString(i)), SK_JURY);
        }
    }

    function _three() internal view returns (address[] memory b, uint256[] memory amts) {
        b = new address[](3);
        amts = new uint256[](3);
        (b[0], b[1], b[2]) = (a1, a2, a3);
        (amts[0], amts[1], amts[2]) = (30e6, 20e6, 25e6);
    }

    // ------------------------------------------------------------- auction

    function test_vickrey_lowestWinsAtSecondPrice() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        assertEq(c.board.workerOf(id), a2);
        assertEq(c.board.priceOf(id), 25e6);
        // 100 locked, 75 returned to client at award
        assertEq(c.usdc.balanceOf(address(c.escrow)), 25e6);
        assertEq(c.escrow.totalEscrowed(), 25e6);
    }

    function test_vickrey_singleBidderPaidBudget() public {
        address[] memory b = new address[](1);
        uint256[] memory amts = new uint256[](1);
        (b[0], amts[0]) = (a1, 10e6);
        uint256 id = _auction(0, 40e6, b, amts);
        assertEq(c.board.workerOf(id), a1);
        assertEq(c.board.priceOf(id), 40e6);
    }

    function test_noReveal_forfeitsDeposit_andCancels() public {
        uint256 id = _post(0, 50e6);
        _commit(id, a1, 10e6);
        uint256 before = c.usdc.balanceOf(client);
        vm.warp(vm.getBlockTimestamp() + 20);
        c.board.finalize(id);
        assertEq(uint8(c.board.phaseOf(id)), uint8(ITaskBoard.Phase.Cancelled));
        assertEq(c.usdc.balanceOf(client), before + 50e6 + 1e6); // budget back + forfeited deposit
        assertEq(c.escrow.totalEscrowed(), 0);
    }

    function test_revert_badSalt() public {
        uint256 id = _post(0, 50e6);
        _commit(id, a1, 10e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        vm.prank(a1);
        vm.expectRevert(TaskBoard.BadReveal.selector);
        c.board.revealBid(id, 10e6, bytes32("wrong"));
    }

    function test_revert_doubleReveal() public {
        uint256 id = _post(0, 50e6);
        _commit(id, a1, 10e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        _reveal(id, a1, 10e6);
        vm.prank(a1);
        vm.expectRevert(TaskBoard.BadReveal.selector);
        c.board.revealBid(id, 10e6, keccak256(abi.encode(a1, uint256(10e6))));
    }

    function test_revert_revealDuringCommit() public {
        uint256 id = _post(0, 50e6);
        _commit(id, a1, 10e6);
        vm.prank(a1);
        vm.expectRevert(TaskBoard.TooEarly.selector);
        c.board.revealBid(id, 10e6, keccak256(abi.encode(a1, uint256(10e6))));
    }

    function test_revert_ineligibleBidder() public {
        uint256 id = _post(1, 50e6); // AUDIT
        bytes32 cm = c.board.commitmentOf(1e6, bytes32(0), a2);
        vm.prank(a2); // bob has no AUDIT skill
        vm.expectRevert(TaskBoard.NotEligible.selector);
        c.board.commitBid(id, cm);
    }

    // ------------------------------------------------------------- happy path

    function test_happyPath_paysWorker_updatesScore() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        vm.prank(fc);
        c.market.buy(id, true, 40e6, type(uint256).max);
        assertGt(c.market.priceYes(id), 0.5e18);

        _deliverAndTier0(id, a2, true);
        vm.expectRevert(Courthouse.TooEarly.selector);
        c.court.settle(id);
        vm.warp(vm.getBlockTimestamp() + 7);
        uint256 before = c.usdc.balanceOf(a2);
        c.court.settle(id);
        assertEq(c.usdc.balanceOf(a2) - before, 25e6 - 0.5e6); // 2% fee
        assertEq(c.usdc.balanceOf(treasury), 0.5e6);
        (uint256 s, uint256 conf) = c.oracle.scoreOf(a2, 0);
        assertGt(s, 0.5e18);
        assertGt(conf, 0);
        // forecaster redeems YES
        uint256 fb = c.usdc.balanceOf(fc);
        vm.prank(fc);
        c.market.redeem(id);
        assertEq(c.usdc.balanceOf(fc) - fb, 40e6);
    }

    function test_tier0Fail_unchallenged_slashesAndRefunds() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        _deliverAndTier0(id, a2, false);
        vm.warp(vm.getBlockTimestamp() + 7);
        uint256 cb = c.usdc.balanceOf(client);
        c.court.settle(id);
        // refund 25 + slash max(50% of 25, 5) = 12.5
        assertEq(c.usdc.balanceOf(client) - cb, 25e6 + 12.5e6);
        assertEq(c.registry.bondOf(a2), 50e6 - 12.5e6);
        assertEq(c.escrow.totalEscrowed(), 0);
    }

    function test_noShow_fails() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        vm.expectRevert(Courthouse.TooEarly.selector);
        c.court.settleNoShow(id);
        vm.warp(vm.getBlockTimestamp() + 91);
        c.court.settleNoShow(id);
        (,, bool passed, uint8 tier,,,,,,,,) = c.court.cases(id);
        assertFalse(passed);
        assertEq(tier, 0);
    }

    // ------------------------------------------------------------- jury

    function _juryVote(uint256 id, bool[5] memory votes) internal {
        address[] memory js = c.court.jurorsOf(id);
        for (uint256 i; i < js.length; ++i) {
            bytes32 salt = keccak256(abi.encode("s", i));
            bytes32 cm = c.court.voteCommitmentOf(votes[i], salt, js[i]);
            vm.prank(js[i]);
            c.court.commitVote(id, cm);
        }
        vm.warp(vm.getBlockTimestamp() + 7);
        for (uint256 i; i < js.length; ++i) {
            vm.prank(js[i]);
            c.court.revealVote(id, votes[i], keccak256(abi.encode("s", i)), keccak256("reasons"));
        }
        vm.warp(vm.getBlockTimestamp() + 7);
    }

    function test_challenge_juryOverturnsPass_challengerRewarded() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        _deliverAndTier0(id, a2, true); // tier 0 fooled
        vm.prank(a1);
        c.court.challenge(id);
        assertEq(c.court.jurorsOf(id).length, 5);
        _juryVote(id, [false, false, false, true, false]);
        uint256 before = c.usdc.balanceOf(a1);
        c.court.settle(id);
        (,, bool passed, uint8 tier,,,,,,,,) = c.court.cases(id);
        assertFalse(passed);
        assertEq(tier, 2);
        // challenger: bond back + slash proceeds
        assertEq(c.usdc.balanceOf(a1) - before, 10e6 + 12.5e6);
        // minority juror slashed
        address[] memory js = c.court.jurorsOf(id);
        assertEq(c.registry.bondOf(js[3]), 50e6 - 2e6);
    }

    function test_challenge_frivolous_bondPaysMajority() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        _deliverAndTier0(id, a2, true);
        vm.prank(a1);
        c.court.challenge(id);
        _juryVote(id, [true, true, true, true, false]);
        address[] memory js = c.court.jurorsOf(id);
        uint256 j0 = c.usdc.balanceOf(js[0]);
        c.court.settle(id);
        assertEq(c.usdc.balanceOf(js[0]) - j0, 2.5e6); // 10 bond / 4 majority
        (,, bool passed,,,,,,,,,) = c.court.cases(id);
        assertTrue(passed);
    }

    function test_revert_nonVerifierTier0() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        vm.prank(a2);
        c.board.deliver(id, keccak256("w"), "");
        vm.expectRevert();
        c.court.postTier0(id, true, bytes32(0));
    }

    function test_noPaymentWithoutVerdict() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        vm.expectRevert();
        c.escrow.release(id, true);
    }

    // ------------------------------------------------------------- market

    function test_market_workerAndPosterBarred() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        vm.prank(a2);
        vm.expectRevert(OutcomeMarket.Barred.selector);
        c.market.buy(id, false, 1e6, type(uint256).max);
        vm.prank(client);
        vm.expectRevert(OutcomeMarket.Barred.selector);
        c.market.buy(id, true, 1e6, type(uint256).max);
    }

    function test_market_slide8Numbers() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        uint256 cost = c.market.quoteBuy(id, true, 100e6);
        assertApproxEqAbs(cost, 71.69e6, 0.02e6); // 50·ln(e²+1) − 50·ln2
        vm.prank(fc);
        c.market.buy(id, true, 100e6, cost);
        assertApproxEqAbs(c.market.priceYes(id), 0.8808e18, 0.0001e18);
    }

    function test_market_closesAtTier0() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        _deliverAndTier0(id, a2, true);
        vm.prank(fc);
        vm.expectRevert(OutcomeMarket.NotOpen.selector);
        c.market.buy(id, true, 1e6, type(uint256).max);
    }

    // ------------------------------------------------------------- nested escrow

    function test_nested_managerLiableWhenParentFails() public {
        address mgr = _agent("mgr", SK_MANAGE);
        address sub = _agent("sub", SK_AUDIT);
        address[] memory b = new address[](1);
        uint256[] memory amts = new uint256[](1);
        (b[0], amts[0]) = (mgr, 100e6);
        uint256 parent = _auction(3, 120e6, b, amts);
        assertEq(c.board.priceOf(parent), 120e6);

        vm.prank(mgr);
        uint256 child = c.board.postJob(1, 40e6, keccak256("sub"), bytes32(0), 4, parent, 0);
        _commit(child, sub, 30e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        _reveal(child, sub, 30e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        c.board.finalize(child);
        _deliverAndTier0(child, sub, true);
        vm.warp(vm.getBlockTimestamp() + 7);
        c.court.settle(child); // sub paid 40 (single bidder => budget) from the manager's pot

        _deliverAndTier0(parent, mgr, false);
        vm.warp(vm.getBlockTimestamp() + 7);
        uint256 cb = c.usdc.balanceOf(client);
        c.court.settle(parent);
        // client gets the remaining pot (80) + manager liability (40) + failure slash (min(bond))
        uint256 got = c.usdc.balanceOf(client) - cb;
        assertEq(got, 80e6 + 40e6 + 10e6); // bond 50: 40 liability, then 10 left for the slash
        assertEq(c.registry.bondOf(mgr), 0);
        assertEq(c.escrow.totalEscrowed(), 0);
        assertEq(c.usdc.balanceOf(address(c.escrow)), 0);
    }

    function test_revert_subjobByNonWorker() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts);
        vm.prank(a1);
        vm.expectRevert(bytes("not parent worker"));
        c.board.postJob(0, 5e6, bytes32(0), bytes32(0), 4, id, 0);
    }

    // ------------------------------------------------------------- oracle + hirer

    function test_hirer_picksHigherScore() public {
        (address[] memory b, uint256[] memory amts) = _three();
        uint256 id = _auction(0, 100e6, b, amts); // a2 wins
        _deliverAndTier0(id, a2, true);
        vm.warp(vm.getBlockTimestamp() + 7);
        c.court.settle(id);
        address chosen = c.hirer.hireBest(a1, a2, 0);
        assertEq(chosen, a2);
    }

    function test_oracle_freshAgentIsUninformative() public view {
        (uint256 s, uint256 conf) = c.oracle.scoreOf(a1, 0);
        assertEq(s, 0.5e18);
        assertEq(conf, 0);
    }

    // ------------------------------------------------------------- registry

    function test_registry_soulbound_andOnlySlasher() public {
        vm.expectRevert(AgentRegistry.Soulbound.selector);
        c.registry.transferFrom(a1, a2, 1);
        vm.expectRevert();
        c.registry.slash(a1, 1e6, address(this), 0);
    }

    // ------------------------------------------------------------- console

    function test_console_onlyHumans_andFee() public {
        vm.prank(a1);
        vm.expectRevert();
        c.console.fire(1, 300, "");
        c.console.fire(2, 500, "fee up");
        assertEq(c.escrow.feeBps(), 500);
    }
}

contract PolicyWalletTest is CityTestBase {
    PolicyWallet w;
    address key = makeAddr("sessionKey");

    function setUp() public override {
        super.setUp();
        w = PolicyWallet(c.factory.create(key, 100e6, 3600));
        c.usdc.mint(address(w), 1_000e6);
    }

    function _approve(address spender) internal {
        vm.prank(key);
        w.execute(address(c.usdc), abi.encodeCall(c.usdc.approve, (spender, type(uint256).max)));
    }

    function test_wallet_registersThroughExecute() public {
        _approve(address(c.registry));
        vm.prank(key);
        w.execute(address(c.registry), abi.encodeCall(c.registry.register, ("card", SK_COMPUTE, 50e6, key)));
        assertTrue(c.registry.isRegistered(address(w)));
        assertEq(w.spentInEpoch(w.currentEpoch()), 50e6);
    }

    function test_wallet_capBlocksRunawaySpend() public {
        _approve(address(c.registry));
        vm.prank(key);
        w.execute(address(c.registry), abi.encodeCall(c.registry.register, ("card", SK_COMPUTE, 60e6, key)));
        // 60 spent; topping up 50 more would exceed the 100 cap: rolled back, CapExceeded emitted
        vm.expectEmit(true, false, false, true, address(w));
        emit PolicyWallet.CapExceeded(address(w), 110e6, 100e6);
        vm.prank(key);
        w.execute(address(c.registry), abi.encodeCall(c.registry.topUp, (50e6)));
        assertEq(c.registry.bondOf(address(w)), 60e6);
    }

    function test_wallet_disallowedTarget() public {
        vm.prank(key);
        vm.expectRevert(abi.encodeWithSelector(PolicyWallet.TargetNotAllowed.selector, address(0xBEEF)));
        w.execute(address(0xBEEF), "");
    }

    function test_wallet_onlySessionKey() public {
        vm.expectRevert(PolicyWallet.NotSessionKey.selector);
        w.execute(address(c.usdc), abi.encodeCall(c.usdc.approve, (address(1), 1)));
    }

    function test_wallet_killSwitchViaConsole() public {
        c.console.fire(3, uint256(uint160(address(w))), "freeze runaway");
        assertTrue(w.killed());
        vm.prank(key);
        vm.expectRevert(PolicyWallet.WalletKilled.selector);
        w.execute(address(c.usdc), abi.encodeCall(c.usdc.approve, (address(1), 1)));
    }
}

contract ReputationGateTest is CityTestBase {
    function test_gate_blocksLowScoreBidder() public {
        address bad = _agent("bad", SK_COMPUTE);
        address good = _agent("good", SK_COMPUTE);
        // bad fails one job -> score 0.34 (alpha=1, beta=2, blended with closing price 0.5)
        vm.prank(client);
        uint256 id = c.board.postJob(0, 20e6, bytes32(0), bytes32(0), 4, 0, 0);
        _commit(id, bad, 5e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        _reveal(id, bad, 5e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        c.board.finalize(id);
        _deliverAndTier0(id, bad, false);
        vm.warp(vm.getBlockTimestamp() + 7);
        c.court.settle(id);

        vm.prank(client);
        uint256 gated = c.board.postJob(0, 20e6, bytes32(0), bytes32(0), 4, 0, 0.45e18);
        bytes32 cm = c.board.commitmentOf(1e6, bytes32(0), bad);
        vm.prank(bad);
        vm.expectRevert(TaskBoard.ScoreTooLow.selector);
        c.board.commitBid(gated, cm);
        _commit(gated, good, 5e6); // fresh agent at the 0.5 prior is allowed
    }
}
