# Agentropolis: every command you need.  Requires Docker (+ git, make).
SHELL := /bin/sh
COMPOSE := docker compose
FORGE ?= $(shell command -v forge 2>/dev/null || echo $(HOME)/.foundry/bin/forge)


.PHONY: help up up-live up-offline record down reset logs demo test test-contracts test-python test-web sim abis dev status env

help: ## show this help
	@grep -hE '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

env:
	@test -f .env || cp .env.example .env
	@test -f contracts/lib/forge-std/src/Test.sol || git submodule update --init --recursive

up: env ## build + start the whole city (auto LLM mode: replays recordings, goes live if .env has a key) → http://localhost:3000
	$(COMPOSE) up -d --build
	@echo ""
	@echo "  Live Window   http://localhost:3000"
	@echo "  Explorer      http://localhost:5100   (Otterscan on the local chain)"
	@echo "  Chain RPC     http://localhost:8545"
	@echo "  First boot deploys contracts and bootstraps 40 bots (~1 min). 'make logs' to watch."

up-live: env ## same, but bots call the live LLM (needs LLM_API_KEY in .env)
	LLM_MODE=live $(COMPOSE) up -d --build

up-offline: env ## replay + heuristics only, never touches the network for LLMs
	LLM_MODE=replay $(COMPOSE) up -d --build

record: env ## run live and record every LLM response into llm-cache/ (commit it afterwards)
	LLM_MODE=record $(COMPOSE) up -d --build

down: ## stop everything (keeps chain state)
	$(COMPOSE) down

reset: ## wipe chain + bot state, redeploy, re-bootstrap
	$(COMPOSE) down -v
	rm -f shared/deployments/31337.json
	$(MAKE) up

logs: ## follow logs (s=agents|api|chain|deploy|explorer)
	$(COMPOSE) logs -f --tail=100 $(s)

status: ## what is running
	$(COMPOSE) ps

demo: ## run the scripted 3-minute demo against the running city (needs only python3)
	python3 scripts/demo.py

test: test-contracts test-python test-web ## all tests

test-contracts: ## forge unit + fuzz + invariant + golden tests
	cd contracts && $(FORGE) test

test-python: ## pytest (mechanics, job catalog, LLM cache)
	cd city && uv run pytest -q

test-web: ## typecheck the Live Window
	cd web && npm ci --no-audit --no-fund >/dev/null && npx tsc -b

sim: ## 10,000-job simulation x 6 seeds → sim/out/ (numbers for the deck)
	cd city && uv run --group dev python ../sim/run_sim.py

abis: ## re-export ABIs after changing contracts
	cd contracts && $(FORGE) build && cd .. && python3 scripts/export_abis.py && cd city && uv run python ../sim/golden.py

dev: env ## chain+explorer in docker, run api/agents/web natively with hot reload
	$(COMPOSE) up -d chain explorer deploy
	@echo "then in 3 terminals:"
	@echo "  cd city && uv run python -m agentropolis.orchestrator"
	@echo "  cd city && uv run uvicorn agentropolis.api:app --reload --port 8000"
	@echo "  cd web && npm run dev            # http://localhost:3000"
