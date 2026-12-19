// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";
import {Guard} from "./Guard.sol";
import {IERC20} from "./interfaces/IERC20.sol";
import {IAgentRegistry, ITaskBoard} from "./interfaces/ICity.sol";

/// @title JobEscrow
/// @notice Holds every job's budget. Nested: a manager funds sub-jobs out of its own parent pot,
///         and stays liable for them: if the parent job fails after subs were paid, the manager's
///         bond is slashed to make the original poster whole.
///         Invariant: usdc.balanceOf(this) == sum of all pot amounts.
contract JobEscrow is Owned, Guard {
    struct Pot {
        uint256 amount; // currently escrowed for this job
        uint256 paidSubs; // paid out of this pot to sub-workers
        address poster;
        uint256 parent;
        bool released;
        bool failed;
    }

    uint256 public constant MAX_FEE_BPS = 2000;

    IERC20 public immutable usdc;
    ITaskBoard public board;
    IAgentRegistry public registry;
    address public courthouse;
    address public console;
    address public treasury;
    uint256 public feeBps = 200; // 2%
    uint256 public totalEscrowed;

    mapping(uint256 => Pot) public pots;

    event Locked(uint256 indexed jobId, address indexed from, uint256 amount);
    event SubFunded(uint256 indexed parentJobId, uint256 indexed childJobId, uint256 amount);
    event PriceSet(uint256 indexed jobId, uint256 price, uint256 returned);
    event Paid(uint256 indexed jobId, address indexed to, uint256 amount, uint256 fee);
    event Refunded(uint256 indexed jobId, address indexed to, uint256 amount);
    event ManagerLiable(uint256 indexed jobId, address indexed manager, uint256 owed, uint256 recovered);
    event FeeChanged(uint256 feeBps);

    constructor(address owner_, IERC20 usdc_, address treasury_) Owned(owner_) {
        usdc = usdc_;
        treasury = treasury_;
    }

    function wire(ITaskBoard b, IAgentRegistry r, address c, address console_) external onlyOwner {
        require(address(board) == address(0), "wired");
        board = b;
        registry = r;
        courthouse = c;
        console = console_;
    }

    modifier onlyBoard() {
        if (msg.sender != address(board)) revert NotAuthorized();
        _;
    }

    function setFeeBps(uint256 bps) external {
        if (msg.sender != owner && msg.sender != console) revert NotAuthorized();
        require(bps <= MAX_FEE_BPS, "fee too high");
        feeBps = bps;
        emit FeeChanged(bps);
    }

    function lockFrom(address from, uint256 jobId, uint256 amount) external onlyBoard {
        require(usdc.transferFrom(from, address(this), amount), "lock");
        pots[jobId] = Pot(amount, 0, from, 0, false, false);
        totalEscrowed += amount;
        emit Locked(jobId, from, amount);
    }

    function fundSub(uint256 parentJobId, uint256 childJobId, address manager, uint256 amount)
        external
        onlyBoard
    {
        Pot storage p = pots[parentJobId];
        require(!p.released && p.amount >= amount, "parent pot");
        p.amount -= amount;
        pots[childJobId] = Pot(amount, 0, manager, parentJobId, false, false);
        emit SubFunded(parentJobId, childJobId, amount);
    }

    /// @dev Called at award: anything above the clearing price goes back where it came from.
    /// @dev lockFrom's `from` is always TaskBoard's msg.sender (the poster): Slither's arbitrary-send flag is a false positive.
    function setPrice(uint256 jobId, uint256 price) external onlyBoard nonReentrant {
        Pot storage p = pots[jobId];
        uint256 excess = p.amount - price;
        p.amount = price;
        if (excess > 0) _returnFunds(jobId, p, excess);
        emit PriceSet(jobId, price, excess);
    }

    function cancel(uint256 jobId) external onlyBoard nonReentrant {
        Pot storage p = pots[jobId];
        uint256 amt = p.amount;
        p.amount = 0;
        p.released = true;
        if (amt > 0) _returnFunds(jobId, p, amt);
    }

    /// @notice Only the Courthouse, only after a verdict.
    function release(uint256 jobId, bool passed) external nonReentrant {
        if (msg.sender != courthouse) revert NotAuthorized();
        Pot storage p = pots[jobId];
        require(!p.released, "released");
        p.released = true;
        uint256 amt = p.amount;
        p.amount = 0;
        address worker = board.workerOf(jobId);

        if (passed) {
            uint256 fee = (amt * feeBps) / 10_000;
            totalEscrowed -= amt;
            if (fee > 0) require(usdc.transfer(treasury, fee), "fee");
            require(usdc.transfer(worker, amt - fee), "pay");
            emit Paid(jobId, worker, amt - fee, fee);
            if (p.parent != 0) {
                Pot storage parent = pots[p.parent];
                if (!parent.released) {
                    parent.paidSubs += amt;
                } else if (parent.failed) {
                    // Sub-work paid after the parent already failed: the manager owes it to the client now.
                    address manager = board.workerOf(p.parent);
                    uint256 got = registry.slash(manager, amt, parent.poster, p.parent);
                    emit ManagerLiable(p.parent, manager, amt, got);
                }
            }
        } else {
            p.failed = true;
            if (amt > 0) _returnFunds(jobId, p, amt);
            // Manager liability: a failed parent whose subs were already paid.
            if (p.paidSubs > 0) {
                uint256 got = registry.slash(worker, p.paidSubs, p.poster, jobId);
                emit ManagerLiable(jobId, worker, p.paidSubs, got);
            }
        }
    }

    /// @dev Where unspent sub-job money goes:
    ///      parent still open      -> back into the parent pot (the manager can re-subcontract)
    ///      parent already failed  -> to the parent's poster (the client), never to the manager
    ///      parent passed / no parent -> to this pot's poster
    function _returnFunds(uint256 jobId, Pot storage p, uint256 amt) internal {
        if (p.parent != 0 && !pots[p.parent].released) {
            pots[p.parent].amount += amt;
            emit Refunded(jobId, p.poster, amt);
            return;
        }
        address to = (p.parent != 0 && pots[p.parent].failed) ? pots[p.parent].poster : p.poster;
        totalEscrowed -= amt;
        require(usdc.transfer(to, amt), "refund");
        emit Refunded(jobId, to, amt);
    }
}
