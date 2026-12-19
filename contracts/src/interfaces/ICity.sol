// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// Skills (bit positions in AgentRegistry.skillsMask)
library Skills {
    uint8 internal constant COMPUTE = 0;
    uint8 internal constant AUDIT = 1;
    uint8 internal constant WRITE = 2;
    uint8 internal constant MANAGE = 3;
    uint8 internal constant JURY = 4;
    uint8 internal constant FORECAST = 5;
}

interface IAgentRegistry {
    function isEligible(address agent, uint8 skill) external view returns (bool);
    function isRegistered(address agent) external view returns (bool);
    function operatorOf(address agent) external view returns (address);
    function bondOf(address agent) external view returns (uint256);
    function slash(address agent, uint256 amount, address beneficiary, uint256 jobId)
        external
        returns (uint256);
}

interface ITaskBoard {
    enum Phase {
        None,
        Bidding,
        Awarded,
        Delivered,
        Settled,
        Cancelled
    }

    function phaseOf(uint256 jobId) external view returns (Phase);
    function posterOf(uint256 jobId) external view returns (address);
    function workerOf(uint256 jobId) external view returns (address);
    function skillOf(uint256 jobId) external view returns (uint8);
    function priceOf(uint256 jobId) external view returns (uint256);
    function parentOf(uint256 jobId) external view returns (uint256);
    function deliverByOf(uint256 jobId) external view returns (uint64);
    function markSettled(uint256 jobId) external;
}

interface IJobEscrow {
    function lockFrom(address from, uint256 jobId, uint256 amount) external;
    function fundSub(uint256 parentJobId, uint256 childJobId, address manager, uint256 amount) external;
    function setPrice(uint256 jobId, uint256 price) external;
    function cancel(uint256 jobId) external;
    function release(uint256 jobId, bool passed) external;
    function setFeeBps(uint256 bps) external;
}

interface IOutcomeMarket {
    function open(uint256 jobId, address worker, address poster) external;
    function close(uint256 jobId) external;
    function resolve(uint256 jobId, bool passed) external returns (uint256 closingPriceYes);
}

interface ICourthouse {
    function isJurorOf(uint256 jobId, address who) external view returns (bool);
}

interface ICreditOracle {
    function record(address agent, uint8 skill, bool passed, uint256 closingPrice) external;
    function scoreOf(address agent, uint8 skill) external view returns (uint256 score, uint256 confidence);
}

interface IPolicyWallet {
    function kill() external;
}
