// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";

/// @title CreditOracle: the Agent Credit Score (ACS)
/// @notice ACS = (1 - w)·α/(α+β) + w·p̄, with α = 1 + passes, β = 1 + fails (uniform prior),
///         p̄ = mean closing market price over the agent's settled jobs, w = min(n, 20)/40.
///         confidence = 1 - 12·Var[Beta(α,β)], i.e. 0 for a fresh agent, approaching 1 with history.
///         Only the Courthouse can record, and only from escrow-settled jobs.
contract CreditOracle is Owned {
    struct Stats {
        uint32 passes;
        uint32 fails;
        uint256 sumPrice; // 1e18-scaled closing prices
    }

    address public courthouse;
    mapping(address => mapping(uint8 => Stats)) public stats;

    event ScoreUpdated(
        address indexed agent, uint8 indexed skill, bool passed, uint256 score, uint256 confidence, uint32 n
    );

    constructor(address owner_) Owned(owner_) {}

    function wire(address courthouse_) external onlyOwner {
        require(courthouse == address(0), "wired");
        courthouse = courthouse_;
    }

    function record(address agent, uint8 skill, bool passed, uint256 closingPrice) external {
        if (msg.sender != courthouse) revert NotAuthorized();
        Stats storage s = stats[agent][skill];
        if (passed) s.passes++;
        else s.fails++;
        s.sumPrice += closingPrice;
        (uint256 score, uint256 conf) = scoreOf(agent, skill);
        emit ScoreUpdated(agent, skill, passed, score, conf, s.passes + s.fails);
    }

    function scoreOf(address agent, uint8 skill) public view returns (uint256 score, uint256 confidence) {
        Stats storage s = stats[agent][skill];
        return compute(s.passes, s.fails, s.sumPrice);
    }

    function compute(uint256 passes, uint256 fails, uint256 sumPrice)
        public
        pure
        returns (uint256 score, uint256 confidence)
    {
        uint256 n = passes + fails;
        uint256 a = 1 + passes;
        uint256 b = 1 + fails;
        uint256 mean = (a * 1e18) / (a + b);
        uint256 pbar = n == 0 ? 0.5e18 : sumPrice / n;
        uint256 w = ((n < 20 ? n : 20) * 1e18) / 40;
        score = ((1e18 - w) * mean + w * pbar) / 1e18;
        uint256 v = (a * b * 1e18) / ((a + b) * (a + b) * (a + b + 1));
        uint256 twelveV = 12 * v;
        confidence = twelveV >= 1e18 ? 0 : 1e18 - twelveV;
    }

    function countOf(address agent, uint8 skill) external view returns (uint32 passes, uint32 fails) {
        Stats storage s = stats[agent][skill];
        return (s.passes, s.fails);
    }
}
