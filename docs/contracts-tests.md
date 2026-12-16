# Contract verification notes

All reported chain tests are local EVM runs. Forks read public testnet state but send no transactions. They exercise new deployments on historical chain ids, not an already deployed service, a sequencer or live settlement.

## Reproduce

From the repository root with Node 22.14+, npm 10 and Git symlinks enabled, run

```bash
npm ci
export PATH="$PWD/node_modules/.bin:$PATH"
cd contracts
forge fmt --check
forge build
forge test
forge test --gas-report --match-test testDelayedSlotDoesNotAccumulateCredit
forge test --fork-url https://sepolia.base.org --fork-block-number 72287768
forge test --fork-url https://sepolia-rollup.arbitrum.io/rpc --fork-block-number 338019201
forge coverage --report summary
forge coverage --report lcov
cd ..
node scripts/abi.mjs
git diff --exit-code sdk/src/abi.ts
npm run build -w sdk
npm run check -w sdk
npm test -w sdk
npm run integration -w sdk
```

RPC providers may prune history or limit requests. Use equivalent archive endpoints when necessary. The first compilation downloads solc. If Forge produces verbose coverage anchor warnings, inspect the summary and lcov.info for source records. Foundry 1.7.1 attempts to anchor source ranges from multiple contracts to each compiled artifact. The workflow reduces those warnings and independently requires a nonzero branch denominator.

## Results

Foundry 1.7.1 with solc 0.8.30 passed all 16 tests locally and on each pinned fork. Each run includes 512 randomized examples each for cadence and spending caps plus 128 invariant sequences of 64 actions. The invariant handler completed 8,192 calls without unexpected reverts. The three SDK unit tests and the isolated real-Anvil integration test passed.

| Source | Lines | Statements | Branches | Functions |
|---|---:|---:|---:|---:|
| Loom | 76/76 | 119/119 | 24/24 | 11/11 |
| DemoUSD | 4/4 | 2/2 | 0/0 | 2/2 |
| Whole report including test infrastructure | 170/186 | 225/241 | 35/38 | 29/37 |

No project files were filtered from the report. Forge distinguishes project sources from third-party libraries. It reports no branches for DemoUSD. The remaining three unhit branch outcomes are in the test fixtures and action handler, including intentionally failed test assertions. Optional invariant scope selectors queried by the runner contribute 16 unreported lines and eight functions. A covered branch does not prove correctness of every compound condition. The tests check exact time and cap boundaries, delegated wallet behavior, domain mismatch, recipient mutation, amount mutation, nonce burning, replay, invalid batches, atomic rollback, reentrancy, deposit deltas, isolation, revocation and duplicate workers.

In the named two-recipient gas test, Forge reported 1,994,092 gas for Loom deployment, 44,820 for vault creation, 90,416 for deposit, 459,212 for activation and a maximum of 150,084 for execution. The test includes four expected reverts and two successful executions. Reporting a mean would mix those paths. These are local gas units, excluding rollup data fees. Calldata and storage warmth affect actual costs.

## Regression scope

The initial low-numbered owner and invalid-token fixtures had code on historical network state. The fork regressions now derive a dedicated test owner from a deterministic label and use that known EOA for rejection of a token without bytecode. The invariant campaign funds one local test sender for fork gas validation and varies account, amount, elapsed time and action through the handler. No fixture signing material is used outside the local EVM.
