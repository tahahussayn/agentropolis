// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";
import {Guard} from "./Guard.sol";
import {IERC20} from "./interfaces/IERC20.sol";
import {IAgentRegistry} from "./interfaces/ICity.sol";
import {SD59x18, sd, exp, ln} from "@prb/math/SD59x18.sol";

/// @title OutcomeMarket
/// @notice One binary LMSR market per awarded job: "will this job pass verification?"
///         C(q) = b·ln(e^{qY/b} + e^{qN/b}), computed as m + b·ln(e^{(qY-m)/b} + e^{(qN-m)/b}), m = max(qY,qN).
///         Shares and tUSDC both use 6 decimals; one winning share redeems for 1 tUSDC.
///         The market maker's worst-case loss per market is b·ln2 (the subsidy reserved at open).
///         Trading closes when the Tier-0 result is posted; the closing price feeds the CreditOracle.
contract OutcomeMarket is Owned, Guard {
    enum State {
        None,
        Open,
        Closed,
        Resolved
    }

    struct Market {
        uint256 qYes;
        uint256 qNo;
        uint256 collateral;
        uint256 subsidy;
        uint256 closingPrice;
        address worker;
        address poster;
        State state;
        bool passed;
    }

    struct Position {
        uint256 yes;
        uint256 no;
    }

    IERC20 public immutable usdc;
    IAgentRegistry public registry;
    address public board;
    address public courthouse;

    uint256 public b = 50e6; // liquidity parameter, 50 tUSDC
    uint256 public maxPosition = 300e6; // max shares per side per trader per market
    uint256 public subsidyPool;

    mapping(uint256 => Market) public markets;
    /// @dev b is fixed per market at open: changing the global b must never re-price an open market.
    mapping(uint256 => uint256) public liquidityOf;
    mapping(uint256 => mapping(address => Position)) public positions;

    event MarketOpened(uint256 indexed jobId, address indexed worker, uint256 b, uint256 subsidy);
    event MarketSkipped(uint256 indexed jobId, string reason);
    event Trade(
        uint256 indexed jobId,
        address indexed trader,
        bool yes,
        int256 shares,
        uint256 cost,
        uint256 newPriceYes
    );
    event MarketClosed(uint256 indexed jobId, uint256 closingPriceYes);
    event MarketResolved(
        uint256 indexed jobId, bool passed, uint256 closingPriceYes, uint256 makerPnlReturned
    );
    event Redeemed(uint256 indexed jobId, address indexed trader, uint256 payout);
    event PoolFunded(address indexed from, uint256 amount);

    error NotOpen();
    error Barred();
    error Slippage();
    error PositionCap();
    error NotResolved();
    error NothingToRedeem();

    constructor(address owner_, IERC20 usdc_) Owned(owner_) {
        usdc = usdc_;
    }

    function wire(IAgentRegistry r, address board_, address courthouse_) external onlyOwner {
        require(board == address(0), "wired");
        registry = r;
        board = board_;
        courthouse = courthouse_;
    }

    function setParams(uint256 b_, uint256 maxPosition_) external onlyOwner {
        b = b_;
        maxPosition = maxPosition_;
    }

    function fundPool(uint256 amount) external {
        require(usdc.transferFrom(msg.sender, address(this), amount), "fund");
        subsidyPool += amount;
        emit PoolFunded(msg.sender, amount);
    }

    // ------------------------------------------------------------------ math

    /// @return cost in 1e18-scaled tUSDC
    function cost18(uint256 qYes, uint256 qNo) public view returns (int256) {
        return _cost18(qYes, qNo, b);
    }

    function _cost18(uint256 qYes, uint256 qNo, uint256 bb) internal pure returns (int256) {
        int256 b18 = int256(bb) * 1e12;
        int256 y = int256(qYes) * 1e12;
        int256 n = int256(qNo) * 1e12;
        int256 m = y > n ? y : n;
        SD59x18 ey = exp(sd(y - m).div(sd(b18)));
        SD59x18 en = exp(sd(n - m).div(sd(b18)));
        return m + sd(b18).mul(ln(ey.add(en))).unwrap();
    }

    /// @return price of YES in 1e18
    function priceAt(uint256 qYes, uint256 qNo) public view returns (uint256) {
        return _priceAt(qYes, qNo, b);
    }

    function _priceAt(uint256 qYes, uint256 qNo, uint256 bb) internal pure returns (uint256) {
        int256 d = (int256(qNo) - int256(qYes)) * 1e12; // (qN - qY), 1e18 scaled
        SD59x18 x = sd(d).div(sd(int256(bb) * 1e12));
        if (x.unwrap() > 100e18) return 0;
        if (x.unwrap() < -100e18) return 1e18;
        // pY = 1 / (1 + e^{(qN-qY)/b})
        return uint256(sd(1e18).div(sd(1e18).add(exp(x))).unwrap());
    }

    function priceYes(uint256 jobId) external view returns (uint256) {
        Market storage mk = markets[jobId];
        if (mk.state == State.None) return 0.5e18;
        if (mk.state != State.Open) return mk.closingPrice;
        return _priceAt(mk.qYes, mk.qNo, liquidityOf[jobId]);
    }

    function quoteBuy(uint256 jobId, bool yes, uint256 shares) public view returns (uint256) {
        Market storage mk = markets[jobId];
        (uint256 y1, uint256 n1) = yes ? (mk.qYes + shares, mk.qNo) : (mk.qYes, mk.qNo + shares);
        uint256 bb = liquidityOf[jobId];
        int256 d = _cost18(y1, n1, bb) - _cost18(mk.qYes, mk.qNo, bb);
        return uint256((d + 1e12 - 1) / 1e12) + 1; // round up, +1 unit safety margin
    }

    function quoteSell(uint256 jobId, bool yes, uint256 shares) public view returns (uint256) {
        Market storage mk = markets[jobId];
        (uint256 y1, uint256 n1) = yes ? (mk.qYes - shares, mk.qNo) : (mk.qYes, mk.qNo - shares);
        uint256 bb = liquidityOf[jobId];
        int256 d = _cost18(mk.qYes, mk.qNo, bb) - _cost18(y1, n1, bb);
        uint256 p = uint256(d / 1e12); // round down
        return p > 0 ? p - 1 : 0;
    }

    // ------------------------------------------------------------------ lifecycle

    function open(uint256 jobId, address worker, address poster) external {
        if (msg.sender != board) revert NotAuthorized();
        uint256 subsidy = uint256((cost18(0, 0) + 1e12 - 1) / 1e12) + 1; // b·ln2, rounded up
        if (subsidyPool < subsidy) {
            emit MarketSkipped(jobId, "subsidy pool empty");
            return;
        }
        subsidyPool -= subsidy;
        liquidityOf[jobId] = b;
        markets[jobId] = Market(0, 0, subsidy, subsidy, 0, worker, poster, State.Open, false);
        emit MarketOpened(jobId, worker, b, subsidy);
    }

    function isBarred(uint256 jobId, address trader) public view returns (bool) {
        Market storage mk = markets[jobId];
        if (trader == mk.worker || trader == mk.poster) return true;
        address op = registry.operatorOf(mk.worker);
        return op != address(0) && registry.operatorOf(trader) == op;
    }

    function buy(uint256 jobId, bool yes, uint256 shares, uint256 maxCost)
        external
        nonReentrant
        returns (uint256 cost)
    {
        Market storage mk = markets[jobId];
        if (mk.state != State.Open) revert NotOpen();
        if (isBarred(jobId, msg.sender)) revert Barred();
        Position storage pos = positions[jobId][msg.sender];
        if ((yes ? pos.yes : pos.no) + shares > maxPosition) revert PositionCap();
        cost = quoteBuy(jobId, yes, shares);
        if (cost > maxCost) revert Slippage();
        require(usdc.transferFrom(msg.sender, address(this), cost), "pay");
        if (yes) {
            mk.qYes += shares;
            pos.yes += shares;
        } else {
            mk.qNo += shares;
            pos.no += shares;
        }
        mk.collateral += cost;
        emit Trade(
            jobId, msg.sender, yes, int256(shares), cost, _priceAt(mk.qYes, mk.qNo, liquidityOf[jobId])
        );
    }

    function sell(uint256 jobId, bool yes, uint256 shares, uint256 minPayout)
        external
        nonReentrant
        returns (uint256 payout)
    {
        Market storage mk = markets[jobId];
        if (mk.state != State.Open) revert NotOpen();
        Position storage pos = positions[jobId][msg.sender];
        require((yes ? pos.yes : pos.no) >= shares, "position");
        payout = quoteSell(jobId, yes, shares);
        if (payout < minPayout) revert Slippage();
        if (yes) {
            mk.qYes -= shares;
            pos.yes -= shares;
        } else {
            mk.qNo -= shares;
            pos.no -= shares;
        }
        mk.collateral -= payout;
        require(usdc.transfer(msg.sender, payout), "payout");
        emit Trade(
            jobId, msg.sender, yes, -int256(shares), payout, _priceAt(mk.qYes, mk.qNo, liquidityOf[jobId])
        );
    }

    function close(uint256 jobId) external {
        if (msg.sender != courthouse) revert NotAuthorized();
        _close(jobId);
    }

    function _close(uint256 jobId) internal {
        Market storage mk = markets[jobId];
        if (mk.state != State.Open) return;
        mk.state = State.Closed;
        mk.closingPrice = _priceAt(mk.qYes, mk.qNo, liquidityOf[jobId]);
        emit MarketClosed(jobId, mk.closingPrice);
    }

    function resolve(uint256 jobId, bool passed) external returns (uint256 closingPriceYes) {
        if (msg.sender != courthouse) revert NotAuthorized();
        Market storage mk = markets[jobId];
        if (mk.state == State.None) return 0.5e18; // no market (pool empty): uninformative price
        _close(jobId);
        mk.state = State.Resolved;
        mk.passed = passed;
        uint256 owed = passed ? mk.qYes : mk.qNo;
        // LMSR guarantee: collateral = C(q) >= max(qY, qN) >= owed
        uint256 residual = mk.collateral - owed;
        mk.collateral = owed;
        subsidyPool += residual;
        emit MarketResolved(jobId, passed, mk.closingPrice, residual);
        return mk.closingPrice;
    }

    function redeem(uint256 jobId) external nonReentrant returns (uint256 payout) {
        Market storage mk = markets[jobId];
        if (mk.state != State.Resolved) revert NotResolved();
        Position storage pos = positions[jobId][msg.sender];
        payout = mk.passed ? pos.yes : pos.no;
        if (payout == 0) revert NothingToRedeem();
        pos.yes = 0;
        pos.no = 0;
        mk.collateral -= payout;
        require(usdc.transfer(msg.sender, payout), "redeem");
        emit Redeemed(jobId, msg.sender, payout);
    }

    function hasPosition(uint256 jobId, address who) external view returns (bool) {
        Position storage p = positions[jobId][who];
        return p.yes > 0 || p.no > 0;
    }
}
