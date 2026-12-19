// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "./interfaces/IERC20.sol";

/// @title PolicyWallet
/// @notice Minimal ERC-4337-style smart account for one bot. The bot's EOA is only a *session key*:
///         it can call allow-listed protocol contracts, and net tUSDC outflow per epoch is capped.
///         The owner (city operator) or guardian (CityConsole) can freeze it with a kill switch.
///         No bundler/EntryPoint: the session key sends the transaction directly.
contract PolicyWallet {
    address public immutable owner;
    address public immutable guardian;
    address public immutable sessionKey;
    IERC20 public immutable usdc;

    uint256 public cap; // max net tUSDC outflow per epoch
    uint256 public epochLength; // seconds
    bool public killed;

    mapping(address => bool) public allowed;
    mapping(uint256 => uint256) public spentInEpoch;

    event Executed(address indexed target, bytes4 selector, uint256 spend);
    event CapExceeded(address indexed wallet, uint256 attempted, uint256 cap);
    event Killed(address indexed wallet, address by);
    event Revived(address indexed wallet);
    event AllowListUpdated(address indexed target, bool ok);
    event CapUpdated(uint256 cap, uint256 epochLength);

    error NotSessionKey();
    error NotOwner();
    error WalletKilled();
    error TargetNotAllowed(address target);
    error CapHit(uint256 attempted);
    error OnlySelf();
    error TokenCallNotAllowed(bytes4 selector);
    error BadEpoch();

    constructor(
        address owner_,
        address guardian_,
        address sessionKey_,
        IERC20 usdc_,
        uint256 cap_,
        uint256 epochLength_,
        address[] memory targets
    ) {
        owner = owner_;
        guardian = guardian_;
        sessionKey = sessionKey_;
        usdc = usdc_;
        if (epochLength_ == 0) revert BadEpoch();
        cap = cap_;
        epochLength = epochLength_;
        for (uint256 i; i < targets.length; ++i) {
            allowed[targets[i]] = true;
            emit AllowListUpdated(targets[i], true);
        }
    }

    function currentEpoch() public view returns (uint256) {
        return block.timestamp / epochLength;
    }

    function execute(address target, bytes calldata data) external returns (bytes memory result) {
        if (msg.sender != sessionKey) revert NotSessionKey();
        if (killed) revert WalletKilled();
        if (!allowed[target]) revert TargetNotAllowed(target);
        if (target == address(usdc)) _checkTokenCall(data);
        try this.executeInner(target, data) returns (bytes memory r, uint256 spend) {
            emit Executed(target, bytes4(data[:4]), spend);
            return r;
        } catch (bytes memory err) {
            if (err.length >= 4 && bytes4(err) == CapHit.selector) {
                uint256 attempted;
                assembly {
                    attempted := mload(add(err, 36))
                }
                emit CapExceeded(address(this), attempted, cap);
                return "";
            }
            assembly {
                revert(add(err, 32), mload(err))
            }
        }
    }

    /// @dev The cap measures this wallet's balance change, so token calls are restricted to ones whose
    ///      outflow happens inside execute(): `transfer` (counted) and `approve` to an allow-listed protocol
    ///      contract (which can only pull from its own caller, i.e. inside a later execute()). Anything else,
    ///      e.g. approving the session key and calling transferFrom directly, would bypass the cap.
    function _checkTokenCall(bytes calldata data) internal view {
        bytes4 sel = bytes4(data[:4]);
        if (sel == IERC20.transfer.selector) return;
        if (sel == IERC20.approve.selector) {
            address spender = abi.decode(data[4:36], (address));
            if (allowed[spender] && spender != address(usdc)) return;
        }
        revert TokenCallNotAllowed(sel);
    }

    /// @dev External so `execute` can try/catch a cap violation and roll back the inner call.
    function executeInner(address target, bytes calldata data)
        external
        returns (bytes memory r, uint256 spend)
    {
        if (msg.sender != address(this)) revert OnlySelf();
        uint256 before = usdc.balanceOf(address(this));
        bool ok;
        (ok, r) = target.call(data);
        if (!ok) {
            assembly {
                revert(add(r, 32), mload(r))
            }
        }
        uint256 afterBal = usdc.balanceOf(address(this));
        spend = before > afterBal ? before - afterBal : 0;
        if (spend > 0) {
            uint256 ep = currentEpoch();
            uint256 total = spentInEpoch[ep] + spend;
            if (total > cap) revert CapHit(total);
            spentInEpoch[ep] = total;
        }
    }

    function kill() external {
        if (msg.sender != owner && msg.sender != guardian) revert NotOwner();
        killed = true;
        emit Killed(address(this), msg.sender);
    }

    function revive() external {
        if (msg.sender != owner) revert NotOwner();
        killed = false;
        emit Revived(address(this));
    }

    function setAllowed(address target, bool ok) external {
        if (msg.sender != owner) revert NotOwner();
        allowed[target] = ok;
        emit AllowListUpdated(target, ok);
    }

    function setCap(uint256 cap_, uint256 epochLength_) external {
        if (msg.sender != owner) revert NotOwner();
        if (epochLength_ == 0) revert BadEpoch();
        cap = cap_;
        epochLength = epochLength_;
        emit CapUpdated(cap_, epochLength_);
    }
}

/// @notice Deploys PolicyWallets with the city's default allow-list.
contract PolicyWalletFactory {
    address public immutable owner;
    address public immutable guardian;
    IERC20 public immutable usdc;
    address[] public defaultTargets;
    mapping(address => address) public walletOf; // sessionKey => wallet

    event WalletCreated(address indexed wallet, address indexed sessionKey, uint256 cap);

    constructor(address owner_, address guardian_, IERC20 usdc_, address[] memory targets_) {
        owner = owner_;
        guardian = guardian_;
        usdc = usdc_;
        defaultTargets = targets_;
    }

    function create(address sessionKey, uint256 cap, uint256 epochLength) external returns (address w) {
        require(msg.sender == owner, "factory: owner");
        require(walletOf[sessionKey] == address(0), "factory: exists");
        w = address(new PolicyWallet(owner, guardian, sessionKey, usdc, cap, epochLength, defaultTargets));
        walletOf[sessionKey] = w;
        emit WalletCreated(w, sessionKey, cap);
    }

    function targets() external view returns (address[] memory) {
        return defaultTargets;
    }
}
