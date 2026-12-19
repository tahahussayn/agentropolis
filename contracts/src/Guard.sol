// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// Minimal reentrancy guard. Our token (tUSDC) has no callbacks, but defense in depth is cheap.
abstract contract Guard {
    uint256 private _locked = 1;

    error Reentrancy();

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }
}
