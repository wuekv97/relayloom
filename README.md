# Relayloom

Set up recurring token payments, review spending caps and inspect execution history. The [hosted console](https://relayloom.app/console) opens the operator’s live test vault on Fieldnet. Connecting a browser wallet selects your own account. A Solidity vault and a PostgreSQL-backed worker execute and reconcile authorized test payments.

![Relayloom console showing real seeded Anvil authorizations, spending limits and scheduled execution slots](portfolio-assets/overview-1440.png)

[Product page](portfolio-assets/about-1440.png) · [Mobile console](portfolio-assets/overview-390.png) · [Watch the local demo](portfolio-assets/demo.mp4) · [SDK reference](sdk/README.md) · [Authorization schema](docs/authorization.md) · [Execution state machine](docs/engine.md) · [Threat model](docs/threat-model.md)

**Test infrastructure.** dUSD is freely mintable and has no backing. The reference scheduler is centrally operated. A grant with a zero executor lets anyone pay gas to execute the exact authorized operation. Fieldnet is a single-operator test network. No production service or independent audit is claimed.

## Live console

The [console](https://relayloom.app/console) uses Fieldnet Testnet (827449), with TETH for gas and dUSD for payments. Use a separate test account, select **Connect wallet**, confirm the network and choose **Get test gas** for an empty account. Create a vault, mint test dUSD, approve a deposit and review a new automation. Your wallet signs the rule and submits its activation. A designated executor polls for due slots after the browser is closed, subject to the [operator limits](docs/operations.md). A permissionless rule can also be executed by another signer when due.

```bash
npm ci
VITE_LANDING_ROOT=true VITE_LIVE_TESTNET=true VITE_FIELDNET=true npm run build
```

Serve the verified deployment at `/deployment.json`, the chain gateway at `/rpc`, the test dispenser at `/faucet` and the read-only status endpoint at `/v1/status`. Serve `about.html` at `/` and `index.html` at `/console`. The app reads the vault from the selected chain and refreshes the indexed job history. Approval and execution checks use the contract state. The independent Base Sepolia build omits `VITE_FIELDNET` and needs its own manifest, RPC and funded worker.

## Optional offline console

```bash
npm ci
VITE_LANDING_ROOT=true VITE_WALLET_READONLY=true npm run build
```

Serve `dist/about.html` at `/` and `dist/index.html` at `/console` over HTTPS. **Connect wallet** lets the user choose a browser wallet to view their address, current network and native balance. No private keys, signatures, network switches or transactions are requested. Wallets are optional. All six console pages, deposit and withdrawal previews, and rule review work without a wallet.

The [sample](src/preview-data.ts) was captured on an isolated local chain. Its dUSD, permissions, activity and execution times describe the example vault. Connecting a wallet never attributes them to the visitor. The offline build requires no local RPC, API server or worker. See [the capture script](tooling/capture-preview.ts) to regenerate the sample.

## Optional standalone planner

The [planner](src/Planner.tsx) needs only static hosting. It calculates projections locally without a wallet, RPC, database or transaction. Add 1–16 recipients, choose up to 52 payment dates and review which batches fit your budget. Download the CSV or import the covered dates into your calendar.

```bash
npm ci
VITE_LANDING_ROOT=true VITE_PLANNER_ONLY=true npm run build
```

Serve `dist/` over HTTPS. Configure the host to serve `about.html` at `/` and `index.html` at `/console`, preserving the requested URL. The first flag changes navigation. The second selects the planner and excludes the wallet console and deployment manifest from the build. [Interface and examples](docs/design.md)

## Start the local test console

Use a non-root account on macOS or Linux with Node 22.23.2, npm 10, Bash, curl, Git symlinks and PostgreSQL 16–18 server tools. Confirm that pg_config, initdb and pg_ctl belong to the same installation. First use requires internet access to install the pinned packages and Solidity compiler.

```bash
npm ci
npm run local
```

Open [the product page](http://127.0.0.1:5174/about.html) to try an eight-week payment schedule. Drag the dial to set a weekly amount or use the arrow keys. Press a numbered key to see the balance after that week. The mixer shares those eight weeks. Move the faders to see where payments stop and export the projected balances to CSV. No account is needed for the preview. Choose **Launch console** to work with the local vault or [open the console directly](http://127.0.0.1:5174).

The launcher creates an isolated socket-only database and a disposable Anvil chain, deploys and seeds the vault, runs the operator and starts Vite. Choose **Connect wallet** and **Use local wallet**. The account already has a funded vault. Ctrl+C stops the stack and removes the temporary database. [Local setup](docs/local.md) covers alternate ports and recovery.

1. Open Vault and deposit 500 dUSD. The wallet approves the amount and sends the deposit.
2. Choose New automation. For a local-only example, enter recipient `0x0000000000000000000000000000000000001234`, amount 125, **Hourly** cadence, total limit 750 and delay 15 seconds. Review the EIP-712 scope and sign.
3. Search Executions by rule ID to inspect the receipt, confirmations and state transitions. Revoke the grant from Automations. Executions ordered before revocation remain effective.
4. To try other strategies, configure a batch of up to 16 recipients, one scheduled transfer or a payment conditional on the vault's pre-transfer balance. Deposits are shared and never reserved per rule.

On the console’s overview, select a numbered key to see the corresponding payment rule, next slot and remaining budget. Select the display to inspect its history. Use **Command–K** or **Control–K** to find a page, recipient or rule. The overview links each metric to the corresponding permissions, operator telemetry or indexed executions. On phones, use the bottom bar to switch views.

## System design

```mermaid
flowchart LR
  Wallet -->|typed permission| Loom[Solidity vault]
  Loom -->|logs| Indexer
  Indexer -->|canonical checkpoint| PG[(PostgreSQL)]
  PG -->|lease| Worker
  Worker -->|persist signed intent| PG
  Worker -->|simulate and submit| RPC[RPC pool]
  RPC --> Loom
  PG --> API[Status and metrics]
  API --> Console
  API --> Prometheus
```

| Surface | Responsibility |
| --- | --- |
| [Loom](contracts/src/Loom.sol) | Owner-scoped balances, EIP-712 and ERC-1271 activation, cumulative budgets, fixed ERC-20 transfers, nonce invalidation, atomic distribution and revocation |
| [TypeScript SDK](sdk/README.md) | Deployment discovery, typed permission construction, simulation, signing, wallet transactions, decoding and error handling |
| [Node engine](docs/engine.md) | Log indexing, durable leases, outbox, EIP-1559 replacement, retry, provider health, signer coordination, confirmation depth and reorg replay |
| [React console](src/main.tsx) | Independent contract reads and worker telemetry, wallet actions, per-rule history, failed jobs, provider latency and developer reference |
| [Operator infrastructure](docs/operations.md) | PostgreSQL, optional Redis metrics cache, replicas, restricted HTTP surface and Prometheus alerts |

Backend attempts can repeat. The contract checks the expected slot, preventing a second successful payment for that slot on the canonical chain. A dedicated signer holds one outstanding nonce at a time. This limits throughput and a stuck transaction can stall work. [Read the operational assumptions](docs/threat-model.md) before testing.

## Reproduce checks

Run these commands without a launcher already occupying the default ports.

```bash
npm run lint
npm run build
npx tsx --test tooling/plan.test.ts
npm run contracts
npm run check -w sdk
npm run typecheck -w engine
npm test -w sdk
npm run integration -w sdk
npm test -w engine
npx playwright install chromium
npm run local -- --test
```

Local checks passed 10 planner tests, 16 Forge tests, three SDK unit tests, a separate SDK integration, 27 backend tests and 24 browser tests. Forge measured 24/24 Loom branches. Both historical testnet forks passed the contract suite. A local benchmark of 25 distinct payments measured median preparation at 12.25 ms with immediate mining. Polling, transaction inclusion and remote finality are separate costs. [Contract test methodology](docs/contracts-tests.md) and [worker evidence](docs/engine-tests.md) describe scope.

## Deployment and recovery

The test console requires a reviewed `deployment.json`. Base Sepolia and Arbitrum Sepolia need separate manifests, operator configuration and dedicated testnet funds. Before signing a designated rule, the console checks that the operator sponsors your wallet. Permissionless execution lets anyone submit a due payment at their own gas expense. Follow [contract deployment](docs/deploy.md) and [the runbook](docs/operations.md). Native services and Prometheus rules were tested locally. The container definition was validated without a running Docker deployment.

A stalled scheduler cannot revoke authorizations. If activation fails after signing, reopen the composer in the same tab to retry that nonce or invalidate it. If already registered, revoke the grant on-chain. See [contract findings](docs/contracts-findings.md) and [engine and browser findings](docs/engine-findings.md). This software does not support arbitrary calldata, real funds or guaranteed timing.

[Design and capture](docs/design.md) · [Architecture graphic](portfolio-assets/architecture.png) · [Contract graphic](portfolio-assets/contracts.png) · [Case study](portfolio-assets/case-study.md) · [Portfolio copy](portfolio-assets/copy.md) · [CI](.github/workflows/ci.yml) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changes](CHANGELOG.md)

Original work uses [MIT](LICENSE). Preserve the [dependency notices](docs/licensing.md) when distributing the application.
