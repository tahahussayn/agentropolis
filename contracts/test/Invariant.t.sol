// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {CityBase} from "../script/CityBase.sol";
import {ITaskBoard} from "../src/interfaces/ICity.sol";
import {OutcomeMarket} from "../src/OutcomeMarket.sol";

/// Random walk over the whole job lifecycle. The invariant contract checks money conservation.
contract Handler is Test {
    CityBase.City public c;
    address public verifier;
    address public client;
    address[] public agents;
    uint256[] public jobIds;
    uint256 public now_;

    mapping(uint256 => mapping(address => uint256)) public bidOf;

    constructor(CityBase.City memory c_, address verifier_, address client_, address[] memory agents_) {
        c = c_;
        verifier = verifier_;
        client = client_;
        agents = agents_;
        now_ = block.timestamp;
    }

    function _tick(uint256 s) internal {
        now_ += s;
        vm.warp(now_);
    }

    function post(uint256 budget) external {
        budget = bound(budget, 2e6, 200e6);
        vm.prank(client);
        uint256 id = c.board.postJob(0, budget, bytes32(budget), bytes32(0), 4, 0, 0);
        jobIds.push(id);
    }

    function commit(uint256 jobSeed, uint256 agentSeed, uint256 bid) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[jobSeed % jobIds.length];
        address a = agents[agentSeed % agents.length];
        (,, ITaskBoard.Phase ph, uint64 commitEnd,,, uint256 budget,,,,,,,,,,,) = c.board.jobs(id);
        if (ph != ITaskBoard.Phase.Bidding || now_ > commitEnd) return;
        (bytes32 cm,,,) = c.board.bids(id, a);
        if (cm != bytes32(0)) return;
        bid = bound(bid, 1, budget);
        bidOf[id][a] = bid;
        bytes32 commitment = c.board.commitmentOf(id, bid, bytes32(uint256(7)), a);
        vm.prank(a);
        c.board.commitBid(id, commitment);
    }

    function revealAll(uint256 jobSeed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[jobSeed % jobIds.length];
        address[] memory bs = c.board.biddersOf(id);
        for (uint256 i; i < bs.length; ++i) {
            if (uint256(keccak256(abi.encode(jobSeed, i))) % 5 == 0) continue; // some never reveal
            vm.prank(bs[i]);
            try c.board.revealBid(id, bidOf[id][bs[i]], bytes32(uint256(7))) {} catch {}
        }
    }

    function advance(uint256 s) external {
        _tick(bound(s, 1, 30));
    }

    function finalize(uint256 jobSeed) external {
        if (jobIds.length == 0) return;
        try c.board.finalize(jobIds[jobSeed % jobIds.length]) {} catch {}
    }

    function deliverAndCheck(uint256 jobSeed, bool pass) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[jobSeed % jobIds.length];
        if (c.board.phaseOf(id) != ITaskBoard.Phase.Awarded) return;
        vm.prank(c.board.workerOf(id));
        try c.board.deliver(id, bytes32(id), "") {}
        catch {
            return;
        }
        vm.prank(verifier);
        c.court.postTier0(id, pass, bytes32(0));
    }

    function trade(uint256 jobSeed, uint256 agentSeed, uint256 shares, bool yes) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[jobSeed % jobIds.length];
        address a = agents[agentSeed % agents.length];
        shares = bound(shares, 1e3, 50e6);
        vm.prank(a);
        try c.market.buy(id, yes, shares, type(uint256).max) {} catch {}
    }

    function settle(uint256 jobSeed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[jobSeed % jobIds.length];
        try c.court.settle(id) {} catch {}
        try c.court.settleNoShow(id) {} catch {}
    }

    function redeem(uint256 jobSeed, uint256 agentSeed) external {
        if (jobIds.length == 0) return;
        vm.prank(agents[agentSeed % agents.length]);
        try c.market.redeem(jobIds[jobSeed % jobIds.length]) {} catch {}
    }

    function jobCount() external view returns (uint256) {
        return jobIds.length;
    }

    function jobAt(uint256 i) external view returns (uint256) {
        return jobIds[i];
    }

    function agentCount() external view returns (uint256) {
        return agents.length;
    }
}

contract InvariantTest is Test, CityBase {
    City c;
    Handler h;
    address verifier = makeAddr("verifier");
    address treasury = makeAddr("treasury");
    address client = makeAddr("client");
    uint256 totalSupplyAtStart;

    function setUp() public {
        c = _deployCity(address(this), verifier, treasury);
        address[] memory agents = new address[](6);
        for (uint256 i; i < 6; ++i) {
            address a = makeAddr(string.concat("agent", vm.toString(i)));
            agents[i] = a;
            c.usdc.mint(a, 10_000e6);
            vm.startPrank(a);
            c.usdc.approve(address(c.registry), type(uint256).max);
            c.usdc.approve(address(c.board), type(uint256).max);
            c.usdc.approve(address(c.market), type(uint256).max);
            c.registry.register("card", 1 | (1 << 5), 500e6, a);
            vm.stopPrank();
        }
        c.usdc.mint(client, 1_000_000e6);
        vm.prank(client);
        c.usdc.approve(address(c.escrow), type(uint256).max);
        h = new Handler(c, verifier, client, agents);
        targetContract(address(h));
        totalSupplyAtStart = c.usdc.totalSupply();
    }

    /// Escrow holds exactly the sum of open pots.
    function invariant_escrowBalanceEqualsOpenPots() public view {
        assertEq(c.usdc.balanceOf(address(c.escrow)), c.escrow.totalEscrowed());
    }

    /// No pot is released unless the Courthouse issued a verdict (or the auction was cancelled).
    function invariant_noPaymentWithoutVerdict() public view {
        for (uint256 i; i < h.jobCount(); ++i) {
            uint256 id = h.jobAt(i);
            (,,,,, bool released) = _pot(id);
            if (!released) continue;
            (uint8 stage,,,,,,,,,,,) = c.court.cases(id);
            bool cancelled = c.board.phaseOf(id) == ITaskBoard.Phase.Cancelled;
            assertTrue(stage == 3 || cancelled, "released without verdict");
        }
    }

    function _pot(uint256 id) internal view returns (uint256, uint256, address, uint256, uint256, bool) {
        (uint256 amount, uint256 paidSubs, address poster, uint256 parent, bool released,) = c.escrow.pots(id);
        return (amount, paidSubs, poster, parent, 0, released);
    }

    /// The market contract can always pay every outstanding winning share and the pool.
    function invariant_marketSolvent() public view {
        uint256 owed = c.market.subsidyPool();
        for (uint256 i; i < h.jobCount(); ++i) {
            (,, uint256 collateral,,,,,,) = c.market.markets(h.jobAt(i));
            owed += collateral;
        }
        assertGe(c.usdc.balanceOf(address(c.market)), owed);
    }

    /// The market maker never loses more than b·ln2: collateral always covers the worst-case payout.
    function invariant_makerLossBounded() public view {
        for (uint256 i; i < h.jobCount(); ++i) {
            (uint256 qY, uint256 qN, uint256 collateral,,,,, OutcomeMarket.State st,) =
                c.market.markets(h.jobAt(i));
            if (st == OutcomeMarket.State.None || st == OutcomeMarket.State.Resolved) continue;
            assertGe(collateral, qY > qN ? qY : qN, "collateral below worst-case payout");
        }
    }

    /// tUSDC is only created by mint; the protocol never creates or destroys it.
    function invariant_supplyConserved() public view {
        assertEq(c.usdc.totalSupply(), totalSupplyAtStart);
    }
}
