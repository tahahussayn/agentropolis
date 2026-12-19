// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";
import {IJobEscrow, IPolicyWallet} from "./interfaces/ICity.sol";

/// @title CityConsole: humans can shock the city, but can never approve a transaction for a bot.
/// @notice Every shock is an on-chain event the bots listen to, so the whole demo is auditable.
contract CityConsole is Owned {
    uint8 public constant SCAMMER = 0; // param: scam mode (0 junk, 1 prompt injection)
    uint8 public constant DEMAND = 1; // param: demand multiplier x100 (e.g. 300 = 3x)
    uint8 public constant FEE = 2; // param: new protocol fee in bps
    uint8 public constant KILL = 3; // param: PolicyWallet address to freeze
    uint8 public constant JUDGE_SUBMISSION = 4; // param: uint256(sha256 of the blob a judge typed)
    uint8 public constant CALM = 5; // reset shocks
    uint8 public constant RUNAWAY = 6; // param: wallet address that should start overspending

    IJobEscrow public escrow;
    mapping(address => bool) public isHuman;

    event Shock(uint8 indexed kind, uint256 param, address indexed by, string note);
    event HumanSet(address indexed who, bool ok);

    constructor(address owner_) Owned(owner_) {
        isHuman[owner_] = true;
        emit HumanSet(owner_, true);
    }

    function wire(IJobEscrow e) external onlyOwner {
        require(address(escrow) == address(0), "wired");
        escrow = e;
    }

    function setHuman(address who, bool ok) external onlyOwner {
        isHuman[who] = ok;
        emit HumanSet(who, ok);
    }

    function fire(uint8 kind, uint256 param, string calldata note) external {
        if (!isHuman[msg.sender]) revert NotAuthorized();
        require(kind <= RUNAWAY, "kind");
        if (kind == FEE) escrow.setFeeBps(param);
        if (kind == KILL) IPolicyWallet(address(uint160(param))).kill();
        emit Shock(kind, param, msg.sender, note);
    }
}
