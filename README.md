<p align="center">
  <a href="https://relayloom.app/"><img src="portfolio-assets/cover.png" alt="Relayloom, a recurring token payments console styled as a hardware sequencer" width="100%"></a>
</p>

<h1 align="center">Relayloom</h1>

<p align="center">
  Recurring token payments with a spending cap the contract enforces.<br>
  Sign one rule. A PostgreSQL-backed worker sends each payment when it is due.
</p>

<p align="center">
  <a href="https://relayloom.app/"><b>Website</b></a> ·
  <a href="https://relayloom.app/console"><b>Live testnet console</b></a> ·
  <a href="portfolio-assets/case-study.md"><b>Case study</b></a> ·
  <a href="portfolio-assets/demo.mp4"><b>Demo video</b></a> ·
  <a href="sdk/README.md"><b>SDK</b></a>
</p>

<p align="center">
  <a href="https://github.com/wuekv97/relayloom/actions/workflows/ci.yml"><img src="https://github.com/wuekv97/relayloom/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/Solidity-0.8.30-262622?logo=solidity" alt="Solidity 0.8.30">
  <img src="https://img.shields.io/badge/TypeScript-SDK_%2B_worker-262622?logo=typescript" alt="TypeScript SDK and worker">
  <img src="https://img.shields.io/badge/PostgreSQL-16--18-262622?logo=postgresql" alt="PostgreSQL 16 to 18">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ff4f17" alt="MIT license"></a>
</p>

![Depositing test tokens, signing a payment rule and following its execution in Relayloom](portfolio-assets/demo.gif)

> [!NOTE]
> Relayloom is an engineering project for test assets. Its dUSD token has no monetary value and the contracts have not had an independent audit.

## Highlights

- **One signature sets the terms.** An EIP-712 permission fixes the recipients, amounts, schedule, total cap and executor. The worker cannot change any of them.
- **A retry cannot pay twice.** Each payment has an expected time slot, and the vault accepts that slot once. Two competing workers still produce one payment.
- **The worker recovers from failures.** It saves each signed transaction before broadcast, then handles dropped RPC responses, fee replacement, restarts and chain reorganizations.
- **Batches settle together.** A rule can pay up to 16 recipients. If one transfer fails, the whole batch reverts.
- **Owners stay in control.** They can withdraw available funds or revoke a rule through the contract, even if the worker is offline.
- **SDK included.** The [TypeScript SDK](sdk/README.md) builds, signs, activates, tracks and revokes permissions.

## Screens

| Console | Automations |
| --- | --- |
| ![Vault balance, rule bank and automation queue](portfolio-assets/overview-1440.png) | ![Signed permissions with schedules and spending limits](portfolio-assets/automations-1440.png) |
| **Executions** | **Vault** |
| ![Execution history with transactions and states](portfolio-assets/executions-1440.png) | ![Vault balance and spending authority](portfolio-assets/vault-1440.png) |
| **Payment mixer** | **Illustrated manual** |
| ![Three faders that model an eight-week payment schedule](portfolio-assets/mixer-1440.png) | ![Operator's manual styled as a spiral-bound booklet](portfolio-assets/manual-1440.png) |

<p align="center">
  <img src="portfolio-assets/about-390.png" alt="Relayloom landing page on a phone" width="30%">
  <img src="portfolio-assets/overview-390.png" alt="Console overview on a phone" width="30%">
  <img src="portfolio-assets/vault-390.png" alt="Vault on a phone" width="30%">
</p>

The screenshots show a seeded local chain with test tokens.

## How it works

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

| Part | What it does |
| --- | --- |
| [Loom vault](contracts/src/Loom.sol) | Holds owner balances, verifies EIP-712 and ERC-1271 signatures, enforces caps and schedules, handles revocation |
| [Engine](docs/engine.md) | Indexes logs, leases jobs, signs and replaces transactions, tracks confirmations and replays after a reorganization |
| [TypeScript SDK](sdk/README.md) | Builds typed permissions and wraps simulation, signing, transactions and event decoding |
| [React console](src/main.tsx) | Reads the contract directly and shows rules, payments, failed jobs and worker health |
| [Infrastructure](docs/operations.md) | Dockerfile, Compose stack, restricted database role, Prometheus metrics and alerts |

**Stack:** Solidity, Foundry, OpenZeppelin, TypeScript, Node.js, PostgreSQL, Redis (optional), viem, React, Vite, Docker, Prometheus, Playwright, GitHub Actions.

## Run it locally

You need macOS or Linux with Node 22.14 or later, npm 10, Bash, curl and the PostgreSQL 16–18 server tools. Use a non-root account.

```bash
npm ci
npm run local
```

The launcher starts a temporary database and a local chain, deploys the vault, seeds example rules and runs the worker. Open the [product page](http://127.0.0.1:5174/about.html) or the [console](http://127.0.0.1:5174), then choose **Connect wallet** and **Use local wallet**. Try this:

1. Open Vault and deposit 500 dUSD.
2. Choose **New automation**. Enter recipient `0x0000000000000000000000000000000000001234`, amount 125, **Hourly**, total limit 750 and a 15-second delay. Review the rule and sign.
3. Follow the payment in Executions, then revoke the rule from Automations.

Ctrl+C stops everything and deletes the database. [Local setup](docs/local.md) covers ports and recovery.

## Tests

| Check | Result |
| --- | --- |
| Foundry | 16 tests, including fuzz and invariant suites. The invariant run makes 8,192 calls. |
| Branch coverage | 24/24 in the vault |
| Engine | 27 tests on real PostgreSQL and Anvil, covering concurrent claims, RPC timeouts, database outages and reorganizations |
| SDK and planner | 3 SDK unit tests, an SDK integration run and 10 planner tests |
| Browser | 24 Playwright tests, including signing, settlement and revocation on a local chain |
| Forks | The contract suite runs on pinned Base Sepolia and Arbitrum Sepolia forks |

```bash
npm run lint
npm run build
npm run contracts
npm test -w sdk
npm run integration -w sdk
npm test -w engine
npx tsx --test tooling/plan.test.ts
npx playwright install chromium
npm run local -- --test
```

[Contract test methodology](docs/contracts-tests.md) · [Worker tests and benchmark](docs/engine-tests.md)

## Known limits

- The bundled scheduler has one operator. If it stops, payments wait. A rule can allow any address to execute it instead.
- Each signer sends one transaction at a time, so a stuck transaction delays later payments.
- A cap does not reserve funds. All rules draw on the same vault balance.
- The live console runs on Fieldnet, a test network with a single operator.

The [threat model](docs/threat-model.md) covers these in detail.

## Documentation

| Contracts | Worker | App |
| --- | --- | --- |
| [Authorization schema](docs/authorization.md) | [Execution state machine](docs/engine.md) | [Hosted builds](docs/hosted.md) |
| [Threat model](docs/threat-model.md) | [Operator guide](docs/operations.md) | [Design notes](docs/design.md) |
| [Contract findings](docs/contracts-findings.md) | [Engine findings](docs/engine-findings.md) | [Contributing](CONTRIBUTING.md) |
| [Testnet deployment](docs/deploy.md) | [Security policy](SECURITY.md) | [Changelog](CHANGELOG.md) |

## License

[MIT](LICENSE). Keep the [dependency notices](docs/licensing.md) when you redistribute the app.
