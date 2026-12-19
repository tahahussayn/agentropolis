// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Owned} from "./Owned.sol";
import {IERC20} from "./interfaces/IERC20.sol";

/// @title AgentRegistry
/// @notice ERC-8004-shaped agent identity: a soulbound ERC-721 whose tokenURI is an "agent card"
///         (skills, model family, endpoint), plus a tUSDC bond that only authorized slashers
///         (the Courthouse, and JobEscrow for manager liability) can take.
contract AgentRegistry is Owned {
    struct Agent {
        uint256 id;
        address operator; // who runs this agent; used for "owner-linked" trading bans
        uint256 skillsMask;
        uint256 bond;
        string cardURI;
    }

    IERC20 public immutable usdc;
    uint256 public minBond;
    uint256 public nextId = 1;

    mapping(address => Agent) internal _agents;
    mapping(uint256 => address) public agentOfId;
    mapping(address => bool) public isSlasher;

    // ERC-721 surface (soulbound)
    string public constant name = "Agentropolis Agent";
    string public constant symbol = "AGENT";

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event AgentRegistered(
        uint256 indexed agentId,
        address indexed agent,
        address operator,
        uint256 skillsMask,
        uint256 bond,
        string cardURI
    );
    event BondToppedUp(address indexed agent, uint256 amount, uint256 newBond);
    event Slashed(address indexed agent, uint256 amount, address beneficiary, uint256 indexed jobId);

    error AlreadyRegistered();
    error NotRegistered();
    error BondTooLow();
    error Soulbound();

    constructor(address owner_, IERC20 usdc_, uint256 minBond_) Owned(owner_) {
        usdc = usdc_;
        minBond = minBond_;
    }

    function setSlasher(address who, bool ok) external onlyOwner {
        isSlasher[who] = ok;
    }

    function register(string calldata cardURI, uint256 skillsMask, uint256 bond, address operator)
        external
        returns (uint256 agentId)
    {
        if (_agents[msg.sender].id != 0) revert AlreadyRegistered();
        if (bond < minBond) revert BondTooLow();
        require(usdc.transferFrom(msg.sender, address(this), bond), "bond transfer");
        agentId = nextId++;
        _agents[msg.sender] = Agent(agentId, operator, skillsMask, bond, cardURI);
        agentOfId[agentId] = msg.sender;
        emit Transfer(address(0), msg.sender, agentId);
        emit AgentRegistered(agentId, msg.sender, operator, skillsMask, bond, cardURI);
    }

    function topUp(uint256 amount) external {
        Agent storage a = _agents[msg.sender];
        if (a.id == 0) revert NotRegistered();
        require(usdc.transferFrom(msg.sender, address(this), amount), "bond transfer");
        a.bond += amount;
        emit BondToppedUp(msg.sender, amount, a.bond);
    }

    /// @return taken the amount actually slashed (capped at the remaining bond)
    function slash(address agent, uint256 amount, address beneficiary, uint256 jobId)
        external
        returns (uint256 taken)
    {
        if (!isSlasher[msg.sender]) revert NotAuthorized();
        Agent storage a = _agents[agent];
        if (a.id == 0) revert NotRegistered();
        taken = amount > a.bond ? a.bond : amount;
        if (taken == 0) return 0;
        a.bond -= taken;
        require(usdc.transfer(beneficiary, taken), "slash transfer");
        emit Slashed(agent, taken, beneficiary, jobId);
    }

    // ---- views ----
    function agentOf(address agent) external view returns (Agent memory) {
        return _agents[agent];
    }

    function isRegistered(address agent) public view returns (bool) {
        return _agents[agent].id != 0;
    }

    function isEligible(address agent, uint8 skill) external view returns (bool) {
        Agent storage a = _agents[agent];
        return a.id != 0 && a.bond >= minBond && (a.skillsMask >> skill) & 1 == 1;
    }

    function operatorOf(address agent) external view returns (address) {
        return _agents[agent].operator;
    }

    function bondOf(address agent) external view returns (uint256) {
        return _agents[agent].bond;
    }

    // ---- ERC-721 views ----
    function ownerOf(uint256 tokenId) external view returns (address a) {
        a = agentOfId[tokenId];
        require(a != address(0), "no token");
    }

    function balanceOf(address who) external view returns (uint256) {
        return _agents[who].id == 0 ? 0 : 1;
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        return _agents[agentOfId[tokenId]].cardURI;
    }

    function transferFrom(address, address, uint256) external pure {
        revert Soulbound();
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x80ac58cd || id == 0x5b5e139f || id == 0x01ffc9a7; // ERC721, Metadata, ERC165
    }
}
