"""web3 plumbing: deployment + ABIs, HD accounts, signing with per-account nonce management,
and routing bot actions through their PolicyWallet."""

from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass, field
from typing import Any

from eth_account import Account
from eth_account.signers.local import LocalAccount
from web3 import AsyncWeb3
from web3.providers.rpc import AsyncHTTPProvider

from .config import CFG

Account.enable_unaudited_hdwallet_features()
log = logging.getLogger("chain")

USDC = 10**6
WAD = 10**18

CONTRACTS = [
    "MockUSDC", "AgentRegistry", "TaskBoard", "JobEscrow", "OutcomeMarket", "Courthouse",
    "CreditOracle", "Hirer", "CityConsole", "PolicyWalletFactory",
]


def load_abi(name: str) -> list:
    return json.loads((CFG.shared_dir / "abis" / f"{name}.json").read_text())


def load_deployment(chain_id: int = 31337) -> dict:
    return json.loads((CFG.shared_dir / "deployments" / f"{chain_id}.json").read_text())


def account(index: int) -> LocalAccount:
    return Account.from_mnemonic(CFG.mnemonic, account_path=f"m/44'/60'/0'/0/{index}")


class TxError(Exception):
    pass


@dataclass
class Signer:
    """One EOA. Serializes nonce assignment; receipts are awaited outside the lock."""

    chain: "Chain"
    acct: LocalAccount
    _nonce: int | None = None
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    @property
    def address(self) -> str:
        return self.acct.address

    async def send(self, fn, value: int = 0, gas: int | None = None, wait: bool = True) -> dict:
        try:
            return await self._send(fn, value, gas, wait)
        except TxError as e:
            if "nonce" not in str(e).lower():
                raise
            self._nonce = None  # someone else used this key; resync and retry once
            return await self._send(fn, value, gas, wait)

    async def _send(self, fn, value: int = 0, gas: int | None = None, wait: bool = True) -> dict:
        w3 = self.chain.w3
        async with self._lock:
            if self._nonce is None:
                self._nonce = await w3.eth.get_transaction_count(self.address, "pending")
            tx_params = {"from": self.address, "value": value, "nonce": self._nonce, "chainId": self.chain.chain_id}
            try:
                if gas is None:
                    est = await fn.estimate_gas({"from": self.address, "value": value})
                    gas = int(est * 1.25) + 20_000
            except Exception as e:  # revert caught before spending a nonce
                raise TxError(_reason(e)) from e
            tx = await fn.build_transaction({**tx_params, "gas": gas, "maxFeePerGas": 2 * 10**9, "maxPriorityFeePerGas": 10**9})
            signed = self.acct.sign_transaction(tx)
            try:
                h = await w3.eth.send_raw_transaction(signed.raw_transaction)
            except Exception as e:
                self._nonce = None  # resync next time
                raise TxError(_reason(e)) from e
            self._nonce += 1
        if not wait:
            return {"transactionHash": h}
        rcpt = await w3.eth.wait_for_transaction_receipt(h, timeout=60, poll_latency=0.25)
        if rcpt["status"] != 1:
            raise TxError(f"reverted: {h.hex()}")
        return rcpt


def _reason(e: Exception) -> str:
    s = str(e)
    return s[:300]


class Chain:
    def __init__(self, rpc_url: str | None = None):
        self.w3 = AsyncWeb3(AsyncHTTPProvider(rpc_url or CFG.rpc_url, request_kwargs={"timeout": 30}))
        self.chain_id = 31337
        self.dep: dict = {}
        self.c: dict[str, Any] = {}
        self.abis: dict[str, list] = {}

    async def connect(self, retries: int = 120) -> None:
        for i in range(retries):
            try:
                self.chain_id = await self.w3.eth.chain_id
                break
            except Exception:
                if i == retries - 1:
                    raise
                await asyncio.sleep(1)
        self.load()

    def load(self) -> None:
        self.dep = load_deployment(self.chain_id)
        for n in CONTRACTS:
            self.abis[n] = load_abi(n)
            self.c[n] = self.w3.eth.contract(address=AsyncWeb3.to_checksum_address(self.dep[n]), abi=self.abis[n])
        self.abis["PolicyWallet"] = load_abi("PolicyWallet")

    def wallet(self, address: str):
        return self.w3.eth.contract(address=AsyncWeb3.to_checksum_address(address), abi=self.abis["PolicyWallet"])

    def signer(self, index: int) -> Signer:
        return Signer(self, account(index))


@dataclass
class BotWallet:
    """A bot = session-key Signer + its PolicyWallet. Every protocol action goes through execute()."""

    chain: Chain
    signer: Signer
    address: str  # the PolicyWallet address (= the agent's on-chain identity)

    async def call(self, contract: str, fn_name: str, *args, gas: int | None = None) -> dict:
        target = self.chain.c[contract]
        data = target.encode_abi(fn_name, args=list(args))
        w = self.chain.wallet(self.address)
        return await self.signer.send(w.functions.execute(target.address, data), gas=gas)

    async def balance(self) -> int:
        return await self.chain.c["MockUSDC"].functions.balanceOf(self.address).call()
