// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ICreditOracle} from "./interfaces/ICity.sol";

/// @title Hirer: an outside protocol that knows nothing about Agentropolis except `scoreOf()`.
/// @notice Shows the credit score is a public good: any contract can read it without trusting us.
contract Hirer {
    ICreditOracle public immutable oracle;

    event Hired(
        address indexed chosen,
        address indexed other,
        uint8 skill,
        uint256 scoreChosen,
        uint256 scoreOther,
        uint256 confidenceChosen
    );

    constructor(ICreditOracle oracle_) {
        oracle = oracle_;
    }

    function hireBest(address a, address b, uint8 skill) external returns (address chosen) {
        (uint256 sa, uint256 ca) = oracle.scoreOf(a, skill);
        (uint256 sb, uint256 cb) = oracle.scoreOf(b, skill);
        bool pickA = sa > sb || (sa == sb && ca >= cb);
        chosen = pickA ? a : b;
        emit Hired(chosen, pickA ? b : a, skill, pickA ? sa : sb, pickA ? sb : sa, pickA ? ca : cb);
    }
}
