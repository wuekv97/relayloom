# Operator validation

Run on macOS or Linux as an unprivileged user with PostgreSQL server binaries and pg_config installed. The test harness creates a new local cluster with no TCP listener, launches separate Anvil processes on ephemeral ports, and stops its own processes. No shared database or testnet is required.

```bash
npm ci
npm run build -w sdk
(cd contracts && ../node_modules/.bin/forge build)
npm run typecheck -w engine
npm run build -w engine
npm run test -w engine
npm run benchmark -w engine
```

## Verified scenarios

The local backend campaign passed 27 tests. The earlier browser campaign passed 24 tests. Backend integration tests use actual vault contracts, SDK signatures and local RPC broadcasts. The pilot browser fixture presents a Base Sepolia profile using reads from disposable Anvil. It never contacts a public chain or signs a transaction.

| Suite | Coverage |
| --- | --- |
| [Queue](../engine/test/queue.test.ts) | Fee bump and retry math, duplicate insertion, rollback, 30 competing leases for a single job, expired lease fencing, eight concurrent signer reservations and forced PostgreSQL session loss, file-mounted password handling |
| [Operator](../engine/test/operator.test.ts) | Sepolia and Fieldnet policy isolation, one private-key execution on disposable Anvil with chain ID 827449, daily signing limits and recovery, self-paid logs without sponsored work, transient lag without replay |
| [Deployment](../engine/test/deployment.test.ts) | Fee rejection before broadcast, two-contract deployment and discovery, protected manifest and endpoint redaction. All RPC requests go to a disposable local chain with ID 84532. |
| [Polling](../engine/test/polling.test.ts) | Wake-up deadlines, idle heartbeats, pending work, bounded log ranges, checkpoint recovery, RPC counts and owner-specific sponsorship |
| [Lifecycle](../engine/test/lifecycle.test.ts) | Restart around broadcast, reorganizations both before indexing and after depth threshold, revoked grant and reverted receipt, waiting and expiry, insufficient gas and dead letters, nonce conflict, actual fee replacement with mining paused, provider timeout and read-only API, sponsorship policy change and a pending owner withdrawal race with mining disabled |
| [Wallet workflows](../tests/flows.spec.ts) | Missing wallet, EIP-6963 discovery with injected test providers, account changes after signing, clipboard, exact gas display, injected Anvil signer, network switching, vault creation if absent, mint, exact approval, deposit, invalid input, four EIP-712 authorizations, live one-time and treasury execution, execution explorer, conditional wait, revocation and withdrawal |
| [Console](../tests/product.spec.ts) | Four viewport sizes, keyboard focus, wallet and rule dialogs, sampled accessibility checks, RPC failure and retry, workspace search, sorting and state filters |
| [Pilot](../tests/pilot.spec.ts) | Missing configuration, unlisted wallets, unknown sponsorship, eligibility changes during review and pausing reads while hidden |
| [Authorization recovery](../tests/recovery.spec.ts) | Retrying the same permission after interrupted activation and cancelling an unused nonce |
| [Product page](../tests/about.spec.ts) | Two viewport sizes, motion controls, keyboard-driven simulation, visible balance bars, shared week selection, CSV values, illustrated manual, navigation to the console and sampled accessibility checks |

The [standalone planner tests](../tooling/plan.test.ts) run separately with `npx tsx --test tooling/plan.test.ts`. They cover micro-USDC precision, calendar dates, batch limits, input validation and exports.

Use the [local launcher](local.md) for the Playwright suite. It signs only with a local unlocked account. A separate native smoke run verified a cache key after a scrape, then stopped the isolated Redis process and confirmed HTTP readiness and metrics continued through PostgreSQL. The production server modules loaded after a clean dependency install and workspace-only production reinstall. Compose configuration validated locally. A Docker daemon timeout prevented an image build and live Compose test. The PostgreSQL bootstrap role and worker schema migration also passed in a temporary SCRAM-authenticated cluster. Native promtool 3.17.0 validated the configuration, metric output and all four rules. Unit tests cover provider fallback, outage, terminal failure and a stalled job with a ten-minute delay. A native Prometheus 3.17.0 smoke test with the scrape target mapped to loopback returned one live worker and four healthy rules. External alert delivery and testnet behavior remain unverified.

To rerun monitoring checks with promtool on PATH, map the container rule path to the checkout for configuration validation. For the metrics check run the local demo first.

```bash
mkdir -p .local
sed 's@/etc/prometheus/alerts.yml@../infrastructure/alerts.yml@' infrastructure/prometheus.yml > .local/prometheus.yml
promtool check config .local/prometheus.yml
promtool test rules infrastructure/alerts.test.yml
curl --fail --silent http://127.0.0.1:8787/metrics | promtool check metrics
```

## Local measurements

One run of the [benchmark](../engine/test/bench.ts) processed 25 independent one-time rules with immediate Anvil mining. The harness asserts distinct receipt hashes and verifies the aggregate vault debit.

| Measured interval | Median | p95 |
| --- | ---: | ---: |
| Activation receipt to lease, including scan | 8.99 ms | 10.76 ms |
| PostgreSQL lease only | 0.32 ms | 0.69 ms |
| Eligibility, simulation, fees, signing and persistence | 12.25 ms | 16.12 ms |
| Activation receipt to indexed confirmation | 42.29 ms | 53.22 ms |

There were 25 unique executions and 22.46 active processing cycles per second. The timer excludes activation, readiness sleeps, receipt housekeeping and the configured polling delay. The live worker serializes one pending transaction per signer, so this is a processing benchmark, not sustained deployment throughput. A timed-out primary with a healthy secondary served a chain ID read in 205.42 ms under a 200 ms test timeout. Reacquisition after forcing lease expiry took 2.28 ms. Under normal operation a crashed worker's lease can persist for 60 seconds. Local observations do not predict testnet inclusion, rollup settlement or fee costs.
