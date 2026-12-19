// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CityTestBase} from "./CityTestBase.sol";
import {TaskBoard} from "../src/TaskBoard.sol";
import {PolicyWallet} from "../src/PolicyWallet.sol";
import {Courthouse} from "../src/Courthouse.sol";
import {ITaskBoard} from "../src/interfaces/ICity.sol";

/// Regression tests for the findings of the internal contract audit (see docs/AUDIT.md).
contract AuditRegressions is CityTestBase {
    address mgr;
    address sub;
    address a1;
    address a2;

    function setUp() public override {
        super.setUp();
        mgr = _agent("mgr", SK_MANAGE);
        sub = _agent("sub", SK_AUDIT | SK_COMPUTE);
        a1 = _agent("a1", SK_COMPUTE | SK_AUDIT);
        a2 = _agent("a2", SK_COMPUTE);
        for (uint256 i; i < 5; ++i) {
            _agent(string.concat("j", vm.toString(i)), SK_JURY);
        }
    }

    function _win(address who, uint8 skill, uint256 budget) internal returns (uint256 id) {
        address[] memory b = new address[](1);
        uint256[] memory amts = new uint256[](1);
        (b[0], amts[0]) = (who, budget / 2);
        id = _auction(skill, budget, b, amts);
    }

    /// C1: an orphaned sub-job's refund goes to the client, never back to the manager.
    function test_C1_orphanedSubRefundGoesToClient() public {
        uint256 parent = _win(mgr, 3, 200e6); // sole bidder: price = budget = 200
        vm.prank(mgr);
        uint256 child = c.board.postJob(1, 200e6, bytes32("s"), bytes32(0), 4, parent, 0); // drains the pot
        vm.warp(vm.getBlockTimestamp() + 241); // parent no-show (sub never got bids)
        c.court.settleNoShow(parent);
        uint256 mgrBefore = c.usdc.balanceOf(mgr);
        uint256 clientBefore = c.usdc.balanceOf(client);
        c.board.finalize(child); // no bids -> cancel -> refund
        assertEq(c.usdc.balanceOf(mgr), mgrBefore, "manager got the refund");
        assertEq(c.usdc.balanceOf(client) - clientBefore, 200e6, "client not made whole");
        assertEq(c.usdc.balanceOf(address(c.escrow)), c.escrow.totalEscrowed());
    }

    /// C1 (guard): a sub-auction can't be scheduled to outlive the parent's deadline.
    function test_C1_subCannotOutliveParent() public {
        uint256 parent = _win(mgr, 3, 200e6);
        vm.prank(mgr);
        vm.expectRevert(bytes("sub outlives parent"));
        c.board.postJob(1, 50e6, bytes32("s"), bytes32(0), 10_000, parent, 0);
    }

    /// C1 variant: sub-work paid after the parent failed is charged to the manager's bond.
    function test_C1_lateSubPaymentChargesManager() public {
        vm.prank(mgr);
        c.registry.topUp(300e6); // enough bond to cover both the failure slash and the liability
        uint256 parent = _win(mgr, 3, 200e6);
        vm.prank(mgr);
        uint256 child = c.board.postJob(1, 40e6, bytes32("s"), bytes32(0), 4, parent, 0);
        _commit(child, sub, 30e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        _reveal(child, sub, 30e6);
        vm.warp(vm.getBlockTimestamp() + 5);
        c.board.finalize(child);
        _deliverAndTier0(parent, mgr, false); // parent fails first
        vm.warp(vm.getBlockTimestamp() + 9);
        c.court.settle(parent);
        _deliverAndTier0(child, sub, true);
        vm.warp(vm.getBlockTimestamp() + 9);
        uint256 clientBefore = c.usdc.balanceOf(client);
        c.court.settle(child); // sub passes late: paid 40, manager owes it
        assertGt(c.usdc.balanceOf(client), clientBefore, "client not compensated for late sub pay");
    }

    /// H1: approving an outsider and pulling with transferFrom can no longer bypass the cap.
    function test_H1_capBypassBlocked() public {
        address key = makeAddr("key");
        PolicyWallet w = PolicyWallet(c.factory.create(key, 100e6, 3600));
        c.usdc.mint(address(w), 1_000e6);
        vm.prank(key);
        vm.expectRevert(abi.encodeWithSelector(PolicyWallet.TokenCallNotAllowed.selector, bytes4(0x095ea7b3)));
        w.execute(address(c.usdc), abi.encodeCall(c.usdc.approve, (key, type(uint256).max)));
        // approving a protocol contract is fine; transfers still count against the cap
        vm.prank(key);
        w.execute(address(c.usdc), abi.encodeCall(c.usdc.approve, (address(c.board), type(uint256).max)));
        vm.prank(key);
        w.execute(address(c.usdc), abi.encodeCall(c.usdc.transfer, (key, 150e6))); // over cap: blocked
        assertEq(c.usdc.balanceOf(key), 0);
    }

    /// H2: zero commitments are rejected, so one account can't take every bidder slot.
    function test_H2_zeroCommitmentRejected() public {
        uint256 id = _post(0, 50e6);
        vm.prank(a1);
        vm.expectRevert(TaskBoard.BadReveal.selector);
        c.board.commitBid(id, bytes32(0));
    }

    /// M1: changing b after a market opens does not break its settlement.
    function test_M1_bChangeDoesNotBrickOpenMarket() public {
        uint256 id = _win(a1, 0, 20e6);
        address fx = _agent("fx", SK_FORECAST);
        c.market.setParams(500e6, 300e6);
        vm.prank(fx);
        c.market.buy(id, true, 300e6, type(uint256).max);
        _deliverAndTier0(id, a1, true);
        vm.warp(vm.getBlockTimestamp() + 9);
        c.court.settle(id); // used to underflow in resolve()
        assertEq(uint8(c.board.phaseOf(id)), uint8(ITaskBoard.Phase.Settled));
    }

    /// M2: a delivered job with no Tier 0 can be voided after a timeout (refund, no slash).
    function test_M2_settleNoVerdict() public {
        uint256 id = _win(a1, 0, 20e6);
        vm.prank(a1);
        c.board.deliver(id, keccak256("w"), "");
        vm.expectRevert(Courthouse.TooEarly.selector);
        c.court.settleNoVerdict(id);
        vm.warp(vm.getBlockTimestamp() + 90 + 301);
        uint256 bond = c.registry.bondOf(a1);
        c.court.settleNoVerdict(id);
        assertEq(c.registry.bondOf(a1), bond, "worker slashed without a verdict");
        assertEq(c.escrow.totalEscrowed(), 0);
    }

    /// L3: if no juror reveals, the challenger gets its bond back.
    function test_L3_noVotesRefundsChallenger() public {
        uint256 id = _win(a1, 0, 20e6);
        _deliverAndTier0(id, a1, true);
        uint256 before = c.usdc.balanceOf(a2);
        _challengeAndDraw(id, a2);
        vm.warp(vm.getBlockTimestamp() + 40);
        c.court.settle(id);
        assertEq(c.usdc.balanceOf(a2), before, "bond lost to an absent jury");
    }

    /// M3: operator-linked agents are never drawn onto a jury for their operator's job.
    function test_M3_operatorLinkedJurorsExcluded() public {
        // a juror registered under the worker's operator
        address shill = makeAddr("shill");
        _fund(shill, 1_000e6);
        vm.prank(shill);
        c.registry.register("shill", SK_JURY, 50e6, a1); // operator = a1 (the worker)
        vm.prank(shill);
        c.court.joinJuryPool();
        uint256 id = _win(a1, 0, 20e6);
        _deliverAndTier0(id, a1, false);
        _challengeAndDraw(id, a1);
        address[] memory js = c.court.jurorsOf(id);
        for (uint256 i; i < js.length; ++i) assertTrue(js[i] != shill, "operator-linked juror drawn");
    }

    /// The jury can't be drawn in the challenge block itself.
    function test_juryDrawnFromFutureBlock() public {
        uint256 id = _win(a1, 0, 20e6);
        _deliverAndTier0(id, a1, true);
        vm.prank(a2);
        c.court.challenge(id);
        vm.expectRevert(Courthouse.TooEarly.selector);
        c.court.drawJury(id);
    }
}
