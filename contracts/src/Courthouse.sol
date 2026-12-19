// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";
import {IERC20} from "./interfaces/IERC20.sol";
import {
    Skills,
    IAgentRegistry,
    ITaskBoard,
    IJobEscrow,
    IOutcomeMarket,
    ICreditOracle
} from "./interfaces/ICity.sol";

interface IMarketPositions {
    function hasPosition(uint256 jobId, address who) external view returns (bool);
}

/// @title Courthouse: the 3-tier verification ladder.
/// @notice Tier 0: the verifier posts a machine-check result. Trading on the job's market closes.
///         Tier 1: an optimistic window in which any registered agent can challenge by posting a bond.
///         Tier 2: a jury of up to 5 agents (no market position, not a party) votes by commit-reveal;
///                 majority wins, minority/no-show jurors are slashed, the losing side's bond pays jurors.
///         settle() is the only path that moves escrowed money: it releases escrow, resolves the market,
///         records the outcome in the CreditOracle and slashes a failed worker's bond.
contract Courthouse is Owned {
    struct Case {
        uint8 stage; // 0 none, 1 window open, 2 jury, 3 settled
        bool tier0Pass;
        bool passed;
        uint8 tier;
        uint8 yes;
        uint8 no;
        uint64 windowEnd;
        uint64 commitEnd;
        uint64 revealEnd;
        bytes32 reportHash;
        address challenger;
        uint256 bond;
    }

    IERC20 public immutable usdc;
    IAgentRegistry public registry;
    ITaskBoard public board;
    IJobEscrow public escrow;
    IOutcomeMarket public market;
    ICreditOracle public oracle;
    address public verifier;
    address public treasury;

    uint64 public challengeWindow = 6;
    uint64 public juryCommitWindow = 6;
    uint64 public juryRevealWindow = 6;
    uint256 public challengeBond = 10e6;
    uint256 public jurySize = 5;
    uint256 public slashBps = 5000; // failed worker loses 50% of the price from its bond...
    uint256 public minSlash = 5e6; // ...but at least 5 tUSDC
    uint256 public jurorSlash = 2e6;
    uint256 public jurorFee = 1e6;
    uint256 public rewardPool;

    mapping(uint256 => Case) public cases;
    mapping(uint256 => address[]) internal _jurors;
    mapping(uint256 => mapping(address => bool)) public isJurorOf;
    mapping(uint256 => mapping(address => bytes32)) public voteCommit;
    mapping(uint256 => mapping(address => uint8)) public voteOf; // 0 none, 1 pass, 2 fail

    address[] public jurorPool;
    mapping(address => bool) public inJurorPool;

    event Tier0Posted(uint256 indexed jobId, bool passed, bytes32 reportHash, uint64 windowEnd);
    event Challenged(uint256 indexed jobId, address indexed challenger, uint256 bond);
    event JurorsDrawn(uint256 indexed jobId, address[] jurors, uint64 commitEnd, uint64 revealEnd);
    event VoteCommitted(uint256 indexed jobId, address indexed juror);
    event VoteRevealed(uint256 indexed jobId, address indexed juror, bool pass, bytes32 reasoningHash);
    event JurorJoined(address indexed juror);
    event JurorPaid(uint256 indexed jobId, address indexed juror, uint256 amount);
    event ChallengeResolved(
        uint256 indexed jobId, address indexed challenger, bool challengerWon, uint256 bond
    );
    event Verdict(uint256 indexed jobId, bool passed, uint8 tier, address indexed worker, uint256 slashed);

    error BadStage();
    error TooEarly();
    error TooLate();
    error NotJuror();
    error BadReveal();
    error JuryPoolTooSmall();

    constructor(address owner_, IERC20 usdc_, address verifier_, address treasury_) Owned(owner_) {
        usdc = usdc_;
        verifier = verifier_;
        treasury = treasury_;
    }

    function wire(IAgentRegistry r, ITaskBoard b, IJobEscrow e, IOutcomeMarket m, ICreditOracle o)
        external
        onlyOwner
    {
        require(address(registry) == address(0), "wired");
        registry = r;
        board = b;
        escrow = e;
        market = m;
        oracle = o;
    }

    function setWindows(uint64 challenge_, uint64 commit_, uint64 reveal_) external onlyOwner {
        challengeWindow = challenge_;
        juryCommitWindow = commit_;
        juryRevealWindow = reveal_;
    }

    function setVerifier(address v) external onlyOwner {
        verifier = v;
    }

    function fundRewards(uint256 amount) external {
        require(usdc.transferFrom(msg.sender, address(this), amount), "fund");
        rewardPool += amount;
    }

    function joinJuryPool() external {
        require(registry.isEligible(msg.sender, Skills.JURY), "not a juror");
        require(!inJurorPool[msg.sender], "joined");
        inJurorPool[msg.sender] = true;
        jurorPool.push(msg.sender);
        emit JurorJoined(msg.sender);
    }

    // ------------------------------------------------------------------ tier 0

    function postTier0(uint256 jobId, bool passed, bytes32 reportHash) external {
        if (msg.sender != verifier) revert NotAuthorized();
        Case storage c = cases[jobId];
        if (c.stage != 0 || board.phaseOf(jobId) != ITaskBoard.Phase.Delivered) revert BadStage();
        c.stage = 1;
        c.tier0Pass = passed;
        c.reportHash = reportHash;
        c.windowEnd = uint64(block.timestamp) + challengeWindow;
        market.close(jobId);
        emit Tier0Posted(jobId, passed, reportHash, c.windowEnd);
    }

    // ------------------------------------------------------------------ tier 1

    function challenge(uint256 jobId) external {
        Case storage c = cases[jobId];
        if (c.stage != 1) revert BadStage();
        if (block.timestamp > c.windowEnd) revert TooLate();
        require(registry.isRegistered(msg.sender), "not an agent");
        require(usdc.transferFrom(msg.sender, address(this), challengeBond), "bond");
        c.stage = 2;
        c.challenger = msg.sender;
        c.bond = challengeBond;
        _drawJury(jobId, msg.sender);
        c.commitEnd = uint64(block.timestamp) + juryCommitWindow;
        c.revealEnd = c.commitEnd + juryRevealWindow;
        emit Challenged(jobId, msg.sender, challengeBond);
        emit JurorsDrawn(jobId, _jurors[jobId], c.commitEnd, c.revealEnd);
    }

    function _drawJury(uint256 jobId, address challenger) internal {
        uint256 n = jurorPool.length;
        address worker = board.workerOf(jobId);
        address poster = board.posterOf(jobId);
        uint256 start =
            n == 0 ? 0 : uint256(keccak256(abi.encode(block.prevrandao, block.timestamp, jobId))) % n;
        for (uint256 i; i < n && _jurors[jobId].length < jurySize; ++i) {
            address j = jurorPool[(start + i) % n];
            if (j == worker || j == poster || j == challenger) continue;
            if (!registry.isEligible(j, Skills.JURY)) continue;
            if (IMarketPositions(address(market)).hasPosition(jobId, j)) continue;
            _jurors[jobId].push(j);
            isJurorOf[jobId][j] = true;
        }
        if (_jurors[jobId].length < 3) revert JuryPoolTooSmall();
    }

    // ------------------------------------------------------------------ tier 2

    function voteCommitmentOf(bool pass, bytes32 salt, address juror) public pure returns (bytes32) {
        return keccak256(abi.encode(pass, salt, juror));
    }

    function commitVote(uint256 jobId, bytes32 commitment) external {
        Case storage c = cases[jobId];
        if (c.stage != 2) revert BadStage();
        if (!isJurorOf[jobId][msg.sender]) revert NotJuror();
        if (block.timestamp > c.commitEnd) revert TooLate();
        require(voteCommit[jobId][msg.sender] == bytes32(0), "committed");
        voteCommit[jobId][msg.sender] = commitment;
        emit VoteCommitted(jobId, msg.sender);
    }

    function revealVote(uint256 jobId, bool pass, bytes32 salt, bytes32 reasoningHash) external {
        Case storage c = cases[jobId];
        if (c.stage != 2) revert BadStage();
        if (block.timestamp <= c.commitEnd) revert TooEarly();
        if (block.timestamp > c.revealEnd) revert TooLate();
        bytes32 vc = voteCommit[jobId][msg.sender];
        if (
            vc == bytes32(0) || voteOf[jobId][msg.sender] != 0
                || vc != voteCommitmentOf(pass, salt, msg.sender)
        ) {
            revert BadReveal();
        }
        voteOf[jobId][msg.sender] = pass ? 1 : 2;
        if (pass) c.yes++;
        else c.no++;
        emit VoteRevealed(jobId, msg.sender, pass, reasoningHash);
    }

    // ------------------------------------------------------------------ settlement

    function settle(uint256 jobId) external {
        Case storage c = cases[jobId];
        if (c.stage == 1) {
            if (block.timestamp <= c.windowEnd) revert TooEarly();
            _finalize(jobId, c.tier0Pass, 1, board.posterOf(jobId));
        } else if (c.stage == 2) {
            if (block.timestamp <= c.revealEnd) revert TooEarly();
            bool passed = c.yes == c.no ? c.tier0Pass : c.yes > c.no;
            bool challengerWon = passed != c.tier0Pass;
            _payJury(jobId, passed, challengerWon);
            if (challengerWon) {
                require(usdc.transfer(c.challenger, c.bond), "bond back");
            }
            emit ChallengeResolved(jobId, c.challenger, challengerWon, c.bond);
            address beneficiary = challengerWon ? c.challenger : board.posterOf(jobId);
            _finalize(jobId, passed, 2, beneficiary);
        } else {
            revert BadStage();
        }
    }

    /// @notice Worker never delivered before the deadline: automatic fail.
    function settleNoShow(uint256 jobId) external {
        Case storage c = cases[jobId];
        if (c.stage != 0) revert BadStage();
        if (board.phaseOf(jobId) != ITaskBoard.Phase.Awarded) revert BadStage();
        if (block.timestamp <= board.deliverByOf(jobId)) revert TooEarly();
        _finalize(jobId, false, 0, board.posterOf(jobId));
    }

    function _payJury(uint256 jobId, bool passed, bool challengerWon) internal {
        Case storage c = cases[jobId];
        address[] storage js = _jurors[jobId];
        uint8 winning = passed ? 1 : 2;
        uint256 majority = passed ? c.yes : c.no;
        uint256 share = (!challengerWon && majority > 0) ? c.bond / majority : 0;
        uint256 paidOut;
        for (uint256 i; i < js.length; ++i) {
            address j = js[i];
            uint8 v = voteOf[jobId][j];
            if (v == winning) {
                uint256 amt = share;
                if (challengerWon && rewardPool >= jurorFee) {
                    rewardPool -= jurorFee;
                    amt = jurorFee;
                }
                if (amt > 0) {
                    paidOut += share;
                    require(usdc.transfer(j, amt), "juror pay");
                    emit JurorPaid(jobId, j, amt);
                }
            } else {
                // voted with the minority, or never revealed
                registry.slash(j, jurorSlash, treasury, jobId);
            }
        }
        if (!challengerWon && c.bond > paidOut) {
            require(usdc.transfer(treasury, c.bond - paidOut), "bond dust");
        }
    }

    function _finalize(uint256 jobId, bool passed, uint8 tier, address beneficiary) internal {
        Case storage c = cases[jobId];
        c.stage = 3;
        c.passed = passed;
        c.tier = tier;
        address worker = board.workerOf(jobId);
        escrow.release(jobId, passed);
        uint256 closing = market.resolve(jobId, passed);
        oracle.record(worker, board.skillOf(jobId), passed, closing);
        uint256 slashed;
        if (!passed) {
            uint256 amt = (board.priceOf(jobId) * slashBps) / 10_000;
            if (amt < minSlash) amt = minSlash;
            slashed = registry.slash(worker, amt, beneficiary, jobId);
        }
        board.markSettled(jobId);
        emit Verdict(jobId, passed, tier, worker, slashed);
    }

    // ------------------------------------------------------------------ views

    function jurorsOf(uint256 jobId) external view returns (address[] memory) {
        return _jurors[jobId];
    }

    function jurorPoolSize() external view returns (uint256) {
        return jurorPool.length;
    }
}
