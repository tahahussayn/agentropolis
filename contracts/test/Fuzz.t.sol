// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CityTestBase} from "./CityTestBase.sol";

contract FuzzTest is CityTestBase {
    address a1;
    address a2;
    address a3;
    address fc;

    function setUp() public override {
        super.setUp();
        a1 = _agent("ada", SK_COMPUTE);
        a2 = _agent("bob", SK_COMPUTE);
        a3 = _agent("cyd", SK_COMPUTE);
        fc = _agent("fox", SK_FORECAST);
        c.usdc.mint(fc, 1_000_000e6);
    }

    /// Vickrey: winningBid <= price <= budget, winner is the minimum bid.
    function testFuzz_vickreyBounds(uint256 budget, uint256 x, uint256 y, uint256 z) public {
        budget = bound(budget, 3e6, 5_000e6);
        x = bound(x, 1, budget);
        y = bound(y, 1, budget);
        z = bound(z, 1, budget);
        address[] memory b = new address[](3);
        uint256[] memory amts = new uint256[](3);
        (b[0], b[1], b[2]) = (a1, a2, a3);
        (amts[0], amts[1], amts[2]) = (x, y, z);
        uint256 id = _auction(0, budget, b, amts);
        uint256 lo = x < y ? (x < z ? x : z) : (y < z ? y : z);
        uint256 price = c.board.priceOf(id);
        assertLe(price, budget);
        assertGe(price, lo);
        (, uint256 winningBid,,) = c.board.bids(id, c.board.workerOf(id));
        assertEq(winningBid, lo);
    }

    /// LMSR: buying then immediately selling the same shares never makes money.
    function testFuzz_lmsrNoFreeMoney(uint256 pre, uint256 shares, bool yes) public {
        pre = bound(pre, 0, 250e6);
        shares = bound(shares, 1e3, 290e6);
        address[] memory b = new address[](1);
        uint256[] memory amts = new uint256[](1);
        (b[0], amts[0]) = (a1, 5e6);
        uint256 id = _auction(0, 10e6, b, amts);
        address other = _agent("other", SK_FORECAST);
        c.usdc.mint(other, 1_000e6);
        if (pre > 0) {
            vm.prank(other);
            c.market.buy(id, !yes, pre, type(uint256).max);
        }
        uint256 before = c.usdc.balanceOf(fc);
        vm.startPrank(fc);
        c.market.buy(id, yes, shares, type(uint256).max);
        c.market.sell(id, yes, shares, 0);
        vm.stopPrank();
        assertLe(c.usdc.balanceOf(fc), before);
    }

    /// LMSR: the price is always a probability and moves in the direction of the trade.
    function testFuzz_lmsrPriceMonotone(uint256 shares) public {
        shares = bound(shares, 1e3, 290e6);
        address[] memory b = new address[](1);
        uint256[] memory amts = new uint256[](1);
        (b[0], amts[0]) = (a1, 5e6);
        uint256 id = _auction(0, 10e6, b, amts);
        uint256 p0 = c.market.priceYes(id);
        vm.prank(fc);
        c.market.buy(id, true, shares, type(uint256).max);
        uint256 p1 = c.market.priceYes(id);
        assertGt(p1, p0);
        assertLe(p1, 1e18);
    }

    /// ACS stays in [0, 1e18] and confidence in [0, 1e18).
    function testFuzz_acsBounded(uint32 passes, uint32 fails, uint256 avgPrice) public view {
        passes = uint32(bound(passes, 0, 100_000));
        fails = uint32(bound(fails, 0, 100_000));
        avgPrice = bound(avgPrice, 0, 1e18);
        uint256 n = uint256(passes) + fails;
        (uint256 s, uint256 conf) = c.oracle.compute(passes, fails, avgPrice * n);
        assertLe(s, 1e18);
        assertLt(conf, 1e18);
    }
}
