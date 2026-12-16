# Changes

## 0.1.0 · Unreleased

- Added a single-token vault, EIP-712 permissions, ERC-1271 activation, bounded transfer batches, conditional and scheduled execution.
- Added an ESM SDK, console, PostgreSQL worker, RPC failover, signed outbox, transaction monitoring and Prometheus rules.
- Preserved pending signer reservations when eligibility changes. Retained unsettled authorization terms after failed activation. Added reorganization, database outage, browser and signature recovery tests. See [the review register](docs/engine-findings.md).
- Added a product page with an eight-week payment sequencer. The console uses the same keys to select permissions and a shared dot-matrix display for the balance. Added keyboard workspace search, live schedule inspection and responsive vault and execution views.
- Linked the sequencer to a three-fader mixer, week-by-week CSV export and five illustrated manual pages. Added browser wallet discovery, provider-bound sessions, exact address and balance inspection, and page titles for history navigation.
- Added a standalone USDC planner with optional recipient addresses, budget checks, CSV export and all-day calendar reminders. The static build runs without a wallet or transactions.
- Added testnet sponsorship checks before signing designated rules, idle polling controls, configurable log ranges and a console fallback for missing deployments.
