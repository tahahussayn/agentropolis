// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";
import {Guard} from "./Guard.sol";
import {IERC20} from "./interfaces/IERC20.sol";
import {IAgentRegistry, ITaskBoard, IJobEscrow, IOutcomeMarket, ICreditOracle} from "./interfaces/ICity.sol";

/// @title TaskBoard
/// @notice Job posting + sealed-bid (commit-reveal) reverse Vickrey auction.
///         Lowest revealed bid wins and is paid the second-lowest bid (or the budget if alone).
///         Each commit posts a small deposit, refunded on reveal and forfeited to the poster otherwise.
contract TaskBoard is Owned, Guard, ITaskBoard {
    struct Job {
        address poster;
        uint8 skill;
        Phase phase;
        uint64 commitEnd;
        uint64 revealEnd;
        uint64 deliverBy;
        uint256 budget;
        uint256 parentJobId;
        bytes32 specHash;
        bytes32 answerKeyCommit;
        address worker;
        uint256 price;
        uint256 secondPrice;
        uint256 lowest;
        uint256 second;
        address lowestBidder;
        bytes32 deliverableHash;
        uint256 minScore; // reputation gate: bidders need CreditOracle score >= minScore (1e18)
    }

    struct Bid {
        bytes32 commitment;
        uint256 amount;
        bool revealed;
        uint256 deposit; // what this bidder actually paid (bidDeposit may change later)
    }

    uint256 public constant MAX_BIDDERS = 32;

    IERC20 public immutable usdc;
    IAgentRegistry public registry;
    IJobEscrow public escrow;
    IOutcomeMarket public market;
    address public courthouse;
    ICreditOracle public oracle;

    uint256 public bidDeposit = 1e6; // 1 tUSDC
    uint64 public revealWindow = 4;
    mapping(uint8 => uint64) public deliverWindowOf;
    uint64 public defaultDeliverWindow = 90;

    uint256 public nextJobId = 1;
    mapping(uint256 => Job) public jobs;
    mapping(uint256 => address[]) internal _bidders;
    mapping(uint256 => mapping(address => Bid)) public bids;
    mapping(uint256 => string) public deliverableURI;

    event JobPosted(
        uint256 indexed jobId,
        address indexed poster,
        uint8 skill,
        uint256 budget,
        uint256 parentJobId,
        bytes32 specHash,
        bytes32 answerKeyCommit,
        uint64 commitEnd,
        uint64 revealEnd,
        uint256 minScore
    );
    event BidCommitted(uint256 indexed jobId, address indexed bidder, bytes32 commitment);
    event BidRevealed(uint256 indexed jobId, address indexed bidder, uint256 bid);
    event DepositForfeited(uint256 indexed jobId, address indexed bidder, uint256 amount);
    event JobAwarded(
        uint256 indexed jobId, address indexed worker, uint256 price, uint256 secondPrice, uint64 deliverBy
    );
    event JobCancelled(uint256 indexed jobId);
    event Delivered(uint256 indexed jobId, address indexed worker, bytes32 deliverableHash, string uri);

    error BadPhase();
    error TooEarly();
    error TooLate();
    error NotEligible();
    error AlreadyCommitted();
    error BadReveal();
    error BidTooHigh();
    error NotWorker();
    error TooManyBidders();
    error ScoreTooLow();

    constructor(address owner_, IERC20 usdc_) Owned(owner_) {
        usdc = usdc_;
    }

    function wire(IAgentRegistry r, IJobEscrow e, IOutcomeMarket m, address c, ICreditOracle o)
        external
        onlyOwner
    {
        require(address(registry) == address(0), "wired");
        registry = r;
        escrow = e;
        market = m;
        courthouse = c;
        oracle = o;
    }

    function setParams(uint256 bidDeposit_, uint64 revealWindow_, uint64 defaultDeliverWindow_)
        external
        onlyOwner
    {
        bidDeposit = bidDeposit_;
        revealWindow = revealWindow_;
        defaultDeliverWindow = defaultDeliverWindow_;
    }

    function setDeliverWindow(uint8 skill, uint64 secs) external onlyOwner {
        deliverWindowOf[skill] = secs;
    }

    // ------------------------------------------------------------------ posting

    function postJob(
        uint8 skill,
        uint256 budget,
        bytes32 specHash,
        bytes32 answerKeyCommit,
        uint64 bidWindow,
        uint256 parentJobId,
        uint256 minScore
    ) external returns (uint256 jobId) {
        require(budget > 0 && bidWindow > 0 && minScore <= 1e18, "bad job");
        jobId = nextJobId++;
        Job storage j = jobs[jobId];
        j.poster = msg.sender;
        j.skill = skill;
        j.phase = Phase.Bidding;
        j.budget = budget;
        j.parentJobId = parentJobId;
        j.specHash = specHash;
        j.answerKeyCommit = answerKeyCommit;
        j.commitEnd = uint64(block.timestamp) + bidWindow;
        j.revealEnd = j.commitEnd + revealWindow;
        j.lowest = type(uint256).max;
        j.second = type(uint256).max;
        j.minScore = minScore;

        if (parentJobId == 0) {
            escrow.lockFrom(msg.sender, jobId, budget);
        } else {
            Job storage p = jobs[parentJobId];
            // Only the manager that won the parent can subcontract, and only while it is working on it.
            require(p.worker == msg.sender && p.phase == Phase.Awarded, "not parent worker");
            // A sub-auction must finish before the parent's own delivery deadline.
            require(j.revealEnd < p.deliverBy, "sub outlives parent");
            escrow.fundSub(parentJobId, jobId, msg.sender, budget);
        }
        emit JobPosted(
            jobId,
            msg.sender,
            skill,
            budget,
            parentJobId,
            specHash,
            answerKeyCommit,
            j.commitEnd,
            j.revealEnd,
            minScore
        );
    }

    // ------------------------------------------------------------------ auction

    function commitBid(uint256 jobId, bytes32 commitment) external nonReentrant {
        if (commitment == bytes32(0)) revert BadReveal(); // zero would let one bidder take every slot
        Job storage j = jobs[jobId];
        if (j.phase != Phase.Bidding) revert BadPhase();
        if (block.timestamp > j.commitEnd) revert TooLate();
        if (msg.sender == j.poster || !registry.isEligible(msg.sender, j.skill)) revert NotEligible();
        if (j.minScore > 0) {
            (uint256 score,) = oracle.scoreOf(msg.sender, j.skill);
            if (score < j.minScore) revert ScoreTooLow();
        }
        Bid storage b = bids[jobId][msg.sender];
        if (b.commitment != bytes32(0)) revert AlreadyCommitted();
        if (_bidders[jobId].length >= MAX_BIDDERS) revert TooManyBidders();
        require(usdc.transferFrom(msg.sender, address(this), bidDeposit), "deposit");
        b.commitment = commitment;
        b.deposit = bidDeposit;
        _bidders[jobId].push(msg.sender);
        emit BidCommitted(jobId, msg.sender, commitment);
    }

    /// @notice commitment = keccak256(abi.encode(jobId, bid, salt, bidder)): bound to this job and this bidder.
    function commitmentOf(uint256 jobId, uint256 bid, bytes32 salt, address bidder)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(jobId, bid, salt, bidder));
    }

    function revealBid(uint256 jobId, uint256 bid, bytes32 salt) external nonReentrant {
        Job storage j = jobs[jobId];
        if (j.phase != Phase.Bidding) revert BadPhase();
        if (block.timestamp <= j.commitEnd) revert TooEarly();
        if (block.timestamp > j.revealEnd) revert TooLate();
        Bid storage b = bids[jobId][msg.sender];
        if (
            b.revealed || b.commitment == bytes32(0)
                || b.commitment != commitmentOf(jobId, bid, salt, msg.sender)
        ) {
            revert BadReveal();
        }
        if (bid == 0 || bid > j.budget) revert BidTooHigh();
        b.revealed = true;
        b.amount = bid;
        require(usdc.transfer(msg.sender, b.deposit), "refund");
        if (bid < j.lowest) {
            j.second = j.lowest;
            j.lowest = bid;
            j.lowestBidder = msg.sender;
        } else if (bid < j.second) {
            j.second = bid;
        }
        emit BidRevealed(jobId, msg.sender, bid);
    }

    /// @notice Anyone (a keeper) can finalize once the reveal window closes.
    function finalize(uint256 jobId) external nonReentrant {
        Job storage j = jobs[jobId];
        if (j.phase != Phase.Bidding) revert BadPhase();
        if (block.timestamp <= j.revealEnd) revert TooEarly();

        address[] storage bs = _bidders[jobId];
        for (uint256 i; i < bs.length; ++i) {
            Bid storage b = bids[jobId][bs[i]];
            if (!b.revealed) {
                require(usdc.transfer(j.poster, b.deposit), "forfeit");
                emit DepositForfeited(jobId, bs[i], b.deposit);
            }
        }

        if (j.lowestBidder == address(0)) {
            j.phase = Phase.Cancelled;
            escrow.cancel(jobId);
            emit JobCancelled(jobId);
            return;
        }
        uint256 price = j.second == type(uint256).max ? j.budget : j.second;
        j.worker = j.lowestBidder;
        j.price = price;
        j.secondPrice = j.second == type(uint256).max ? 0 : j.second;
        j.phase = Phase.Awarded;
        uint64 w = deliverWindowOf[j.skill];
        j.deliverBy = uint64(block.timestamp) + (w == 0 ? defaultDeliverWindow : w);
        if (j.parentJobId != 0 && jobs[j.parentJobId].deliverBy < j.deliverBy) {
            j.deliverBy = jobs[j.parentJobId].deliverBy; // sub-work is due when the parent is due
        }
        escrow.setPrice(jobId, price);
        market.open(jobId, j.worker, j.poster);
        emit JobAwarded(jobId, j.worker, price, j.secondPrice, j.deliverBy);
    }

    function deliver(uint256 jobId, bytes32 deliverableHash, string calldata uri) external {
        Job storage j = jobs[jobId];
        if (j.phase != Phase.Awarded) revert BadPhase();
        if (msg.sender != j.worker) revert NotWorker();
        if (block.timestamp > j.deliverBy) revert TooLate();
        j.deliverableHash = deliverableHash;
        j.phase = Phase.Delivered;
        deliverableURI[jobId] = uri;
        emit Delivered(jobId, msg.sender, deliverableHash, uri);
    }

    function markSettled(uint256 jobId) external {
        if (msg.sender != courthouse) revert NotAuthorized();
        jobs[jobId].phase = Phase.Settled;
    }

    // ------------------------------------------------------------------ views

    function phaseOf(uint256 jobId) external view returns (Phase) {
        return jobs[jobId].phase;
    }

    function posterOf(uint256 jobId) external view returns (address) {
        return jobs[jobId].poster;
    }

    function workerOf(uint256 jobId) external view returns (address) {
        return jobs[jobId].worker;
    }

    function skillOf(uint256 jobId) external view returns (uint8) {
        return jobs[jobId].skill;
    }

    function priceOf(uint256 jobId) external view returns (uint256) {
        return jobs[jobId].price;
    }

    function parentOf(uint256 jobId) external view returns (uint256) {
        return jobs[jobId].parentJobId;
    }

    function deliverByOf(uint256 jobId) external view returns (uint64) {
        return jobs[jobId].deliverBy;
    }

    function biddersOf(uint256 jobId) external view returns (address[] memory) {
        return _bidders[jobId];
    }
}
