// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {CityBase} from "../script/CityBase.sol";
import {Skills} from "../src/interfaces/ICity.sol";

abstract contract CityTestBase is Test, CityBase {
    City internal c;
    address internal verifier = makeAddr("verifier");
    address internal treasury = makeAddr("treasury");
    address internal client = makeAddr("client");

    uint256 internal constant SK_COMPUTE = 1 << 0;
    uint256 internal constant SK_AUDIT = 1 << 1;
    uint256 internal constant SK_WRITE = 1 << 2;
    uint256 internal constant SK_MANAGE = 1 << 3;
    uint256 internal constant SK_JURY = 1 << 4;
    uint256 internal constant SK_FORECAST = 1 << 5;

    function setUp() public virtual {
        c = _deployCity(address(this), verifier, treasury);
        _fund(client, 10_000e6);
    }

    function _fund(address who, uint256 amt) internal {
        c.usdc.mint(who, amt);
        vm.startPrank(who);
        c.usdc.approve(address(c.registry), type(uint256).max);
        c.usdc.approve(address(c.board), type(uint256).max);
        c.usdc.approve(address(c.escrow), type(uint256).max);
        c.usdc.approve(address(c.market), type(uint256).max);
        c.usdc.approve(address(c.court), type(uint256).max);
        vm.stopPrank();
    }

    function _agent(string memory label, uint256 skills) internal returns (address a) {
        a = makeAddr(label);
        _fund(a, 1_000e6);
        vm.prank(a);
        c.registry.register(string.concat("data:agent-card,", label), skills, 50e6, a);
        if (skills & SK_JURY != 0) {
            vm.prank(a);
            c.court.joinJuryPool();
        }
    }

    function _post(uint8 skill, uint256 budget) internal returns (uint256 id) {
        vm.prank(client);
        id = c.board.postJob(skill, budget, keccak256("spec"), keccak256("key"), 4, 0, 0);
    }

    function _commit(uint256 id, address bidder, uint256 bid) internal {
        bytes32 salt = keccak256(abi.encode(bidder, bid));
        bytes32 cm = c.board.commitmentOf(id, bid, salt, bidder);
        vm.prank(bidder);
        c.board.commitBid(id, cm);
    }

    function _reveal(uint256 id, address bidder, uint256 bid) internal {
        vm.prank(bidder);
        c.board.revealBid(id, bid, keccak256(abi.encode(bidder, bid)));
    }

    /// post -> 1..3 bids -> reveal -> finalize. Returns jobId; worker is the lowest bidder.
    function _auction(uint8 skill, uint256 budget, address[] memory bidders, uint256[] memory amts)
        internal
        returns (uint256 id)
    {
        id = _post(skill, budget);
        for (uint256 i; i < bidders.length; ++i) {
            _commit(id, bidders[i], amts[i]);
        }
        vm.warp(vm.getBlockTimestamp() + 5);
        for (uint256 i; i < bidders.length; ++i) {
            _reveal(id, bidders[i], amts[i]);
        }
        vm.warp(vm.getBlockTimestamp() + 5);
        c.board.finalize(id);
    }

    function _challengeAndDraw(uint256 id, address challenger) internal {
        vm.prank(challenger);
        c.court.challenge(id);
        vm.roll(block.number + 2);
        c.court.drawJury(id);
    }

    function _deliverAndTier0(uint256 id, address worker, bool pass) internal {
        vm.prank(worker);
        c.board.deliver(id, keccak256("work"), "blob://work");
        vm.prank(verifier);
        c.court.postTier0(id, pass, keccak256("report"));
    }
}
