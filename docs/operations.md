# Operating the execution service

Use [the disposable development stack](local.md) for a normal local session. The operator reads a trusted manifest and works on one chain. No scheduler registration endpoint is needed. Activations and revocations are discovered on-chain.

## Standalone local operator

From the repository root, install Node.js 22.14 or newer in the 22 line, npm 10 and PostgreSQL 16–18 with `pg_config` on PATH. The local cluster uses a Unix socket and requires an unprivileged user. Use a short private path because macOS limits socket length. Start from a clean checkout and keep other RPC, database and deployment environment overrides unset.

```bash
npm ci
npm run build -w sdk
npm run build -w engine
(cd contracts && ../node_modules/.bin/forge build)
# Terminal 1
node_modules/.bin/anvil --chain-id 31338 --host 127.0.0.1 --port 8546 --silent --block-time 1 --mixed-mining --allow-origin http://127.0.0.1:5174
```

```bash
# Terminal 2, once per fresh chain
npm run seed
npm run db -w engine
npm run start -w engine
```

```bash
# Terminal 3
curl --fail http://127.0.0.1:8787/health
curl --fail http://127.0.0.1:8787/metrics
npm run dev
```

The seeded chain is public test data. Never reuse its accounts, local signatures or balances for anything of value. Keep the node loopback-only. A healthy operator can execute the seeded recurring rule without any browser open. The local scheduler needs ongoing blocks, even when no user is transacting.

Stop the worker before stopping Anvil. If keeping the chain, reuse the database and manifest across restarts. For an independent fresh chain, stop PostgreSQL, preserve the original directory, then deploy anew. Keep backups private.

```bash
npm run db:stop -w engine
mkdir -p .local
mv engine/.state ".local/engine-$(date -u +%Y%m%dT%H%M%SZ)"
# Restart Anvil, then repeat Terminal 2.
```

If overriding RELAYLOOM_DB_DIR, archive that directory instead. Do not mix the standalone cluster with a disposable run. A new chain can have the same chain ID, contract address and account addresses. Never use outbox rows from a previous chain instance.

## Configuration

| Variable | Meaning and default |
| --- | --- |
| MANIFEST | Absolute manifest path. Defaults to public/deployment.json in the repository. Treat as privileged input. |
| ENABLE_TESTNET | Required for remote execution. Numeric chain ID 84532, 421614 or 827449 must match the manifest. All other remote networks are refused. |
| EXECUTOR_KEY_FILE | Dedicated funded testnet executor key, 0x-prefixed, in a protected file. Must match manifest executor. Never the deployer or vault owner. Local Anvil uses the unlocked account instead. |
| OWNER_ALLOWLIST | Comma-separated addresses whose grants the operator sponsors. Required on Sepolia and by default on Fieldnet. An empty local setting sponsors all owners. |
| OPEN_SPONSORSHIP | Set exactly `true` to sponsor all nonzero owners on Fieldnet. Omit OWNER_ALLOWLIST with this option. Rejected on every other chain. |
| MAX_DAILY_EXECUTIONS | Optional positive integer per chain and executor. Defaults to 2400 for open Fieldnet sponsorship. See the quota semantics below. |
| RPC_URLS_FILE or RPC_URLS | Comma-separated HTTPS Sepolia endpoints. File takes precedence. Defaults to the manifest RPC except on Fieldnet, where the private URL below is mandatory. Local endpoints must be loopback. Keep authenticated providers out of the web manifest. |
| DATABASE_URL | Dedicated PostgreSQL connection. Default local socket under engine/.state, DB postgres, user relayloom, socket port 55438. Use verified TLS outside the private deployment network. |
| DB_PASSWORD_FILE | Optional file for the application role password when using DATABASE_URL. Avoid embedding passwords in URLs. |
| RELAYLOOM_DB_DIR | Isolated local cluster and socket path, at most 85 bytes. Use a private 0700 directory. Does not override DATABASE_URL. |
| REDIS_URL | Optional Redis connection for a two-second metrics scrape cache only. Loss of cache does not affect execution. |
| BIND / PORT | HTTP interface, defaults to 127.0.0.1 and 8787. |
| POLL_MS | Delay after an active cycle. Default 1000 locally or 3000 on testnets. Allow for RPC latency. |
| IDLE_POLL_MS | Optional delay ceiling when idle. Defaults to POLL_MS. Set a whole number between POLL_MS and 120000. |
| LOG_RANGE_BLOCKS | Maximum blocks per eth_getLogs request, 1 through 500 inclusive. Defaults to 500. Match the smallest limit across all configured endpoints. |
| CONFIRMATIONS | Operational finalization depth, 2 on local Anvil or Fieldnet, 24 on Sepolia. L1 settlement is outside this calculation. |
| MAX_FEE_WEI / MAX_GAS | Maximum fee per gas 20000000000 wei and gas limit 2500000 units per transaction. Extra rollup data fees and aggregate gas costs can apply. |
| REPLACE_SECONDS | Default 45 seconds before replacement. Three bumps maximum. |

MAX_DAILY_EXECUTIONS counts new signed intents committed in PostgreSQL during a UTC calendar day. The signer lock covers the quota check and the reservation. Failed preparation rolls back the count. Replacements reuse the paid reservation and nonce. A fresh retry after a revert consumes a new reservation. The cap survives restarts and is shared by replicas using the same database. At the limit the worker keeps indexing and reconciling its outbox, pauses new leases and resumes at the next UTC day. An individual execution may still expire. A cap applies to all participating owners together and one busy owner can consume it. This limits submission count only. Set MAX_FEE_WEI and MAX_GAS separately, and account for network-specific fees outside the gas limit.

Do not rotate signer or allowlist mid-flight. Drain and reconcile pending work first. To add owners whose activations predate the checkpoint, prepare a fresh isolated database and replay after draining the old scheduler. All replicas must share the same policy and database. Do not run both schedulers concurrently.

## Low-traffic operation on a shared server

Use a single operator process with a dedicated database and role on the existing PostgreSQL server. The operator owns its tables and applies a schema migration on startup. Give it a dedicated database even when other applications share the same PostgreSQL instance. Additional replicas duplicate scanning and provider probes. Redis is optional. Leave REDIS_URL unset to skip the scrape cache. Keep HTTP on loopback behind the server's existing authenticated, rate-limited gateway.

For an occasional Base Sepolia demonstration, pass the following environment settings to the operator process alongside the manifest, database, testnet signer and sponsorship settings above. These settings alone do not enable testnet signing.

```bash
export POLL_MS=3000
export IDLE_POLL_MS=120000
export LOG_RANGE_BLOCKS=500
```

With those settings, the worker may take up to two minutes plus network and processing time to discover a new grant, a revocation, an independently submitted payment or a top-up. A rule with a shorter validity window could expire before discovery. Leave IDLE_POLL_MS unset for interactive demonstrations or time-sensitive schedules. The vault checks the current authorization at execution time, even when the displayed history trails the chain.

- **Known deadlines.** The worker aims to wake two active intervals before a known due slot. A clock ahead of the latest block can shorten that sleep. Only the chain timestamp permits a lease for a due payment. Database time still controls retries and expired leases.
- **Open work.** Signed intents and sponsored confirmations awaiting depth keep the active interval. The worker processes additional scan ranges immediately when behind. A failed cycle retries at the active interval. A grant waiting for more funds is rechecked on the idle interval, with a five-second minimum.
- **Health.** An active heartbeat expires after 30 seconds. When sleeping longer than the active interval, the worker records its planned sleep plus 30 seconds in PostgreSQL and uses the same window for /health. A crash during a full two-minute sleep can take 150 seconds to register as stale. SIGTERM interrupts sleep and clears that process's heartbeat on a clean exit.
- **Provider limits.** Each scan pass covers at most 500 blocks and eight log requests. For an endpoint with a ten-block range limit, set LOG_RANGE_BLOCKS to 10. A pass then covers up to 80 blocks. All pages must succeed and the final block hash must still match before the checkpoint advances. Startup after a long gap can require many passes.

### RPC budget

An [isolated Anvil test](../engine/test/polling.test.ts) counted JSON-RPC methods through an HTTP proxy over a quiet gap of 60 blocks. It measured seven methods with one log page and twelve with six ten-block pages. That includes three provider checks, the chain head, the previous checkpoint, log pages and a final block-hash check.

| Example cadence | Calls per quiet pass | Estimated methods per day |
| --- | --- | --- |
| 3 seconds, one page | 7 | 201,600 |
| 60 seconds, one page | 7 | 10,080 |
| 120 seconds, one page | 7 | 5,040 |
| 120 seconds, six pages | 12 | 8,640 |

These estimates assume one healthy endpoint, a moving chain, no relevant events, a single pass per poll and negligible cycle time. Each additional configured endpoint adds three probes per pass. New activity, retries, delayed confirmations, catch-up, browser reads and transaction preparation add traffic. Check provider-specific method weights and quotas before estimating costs. A provider may bill log scans differently from block reads.

### Sponsorship response

GET `/v1/status?owner=0x…` returns a boolean `sponsored` for the supplied owner. The response reflects the configured sponsorship policy and remaining daily quota. A nonzero address qualifies on an unrestricted local instance. Local requests without an owner and requests for the zero address receive false. Invalid addresses return HTTP 400. Remote status calls require exactly one owner parameter. The response omits the allowlist. Membership can still be tested one address at a time, so limit requests at the gateway.

A true result indicates eligibility under the configured policy only. The rule must also authorize this executor or permit open execution. Check worker availability, gas and the vault balance separately. An open permission can be executed independently even if this operator does not sponsor its owner. The next scan indexes the resulting execution hash and confirmations. Unlisted owners receive no worker leases and their indexed self-payments have null gasUsed. Status and health requests use recorded state without making extra chain calls.

## Fieldnet operator

Fieldnet Testnet is a separately operated, non-monetary chain with ID 827449 and an 18-decimal native test token, TETH. Use a separate signer, persistent chain state, trusted deployment manifest and dedicated PostgreSQL database for this chain. The manifest's public rpc field must equal `https://relayloom.app/rpc`. The operator connects only to the private service at `http://chain:8545`. The deployment must produce blocks continuously, including periods with no transactions. Provider probes reject a testnet block timestamp more than 120 seconds away from worker time.

For an explicitly open Fieldnet installation, pass the following environment directly to the operator container in addition to MANIFEST, EXECUTOR_KEY_FILE, DATABASE_URL and DB_PASSWORD_FILE. Leave OWNER_ALLOWLIST, RPC_URLS_FILE and REDIS_URL unset. The standard Sepolia Compose file requires an allowlist and uses its own secret mounts.

```bash
export ENABLE_TESTNET=827449
export RPC_URLS=http://chain:8545
export OPEN_SPONSORSHIP=true
export MAX_DAILY_EXECUTIONS=2400
export MAX_GAS=700000
export MAX_FEE_WEI=20000000000
export CONFIRMATIONS=2
export POLL_MS=3000
export IDLE_POLL_MS=10000
export LOG_RANGE_BLOCKS=500
```

Private container networking can use BIND=0.0.0.0 and PORT=8787. Mount secret files read-only and make them readable by the operator's non-root UID. The image starts `node engine/dist/main.js` in /app and initializes its own database schema. Permit same-origin public GET requests only to `/v1/status`, preserving the owner query and applying request limits. Reserve `/health` and `/metrics` for internal checks. The browser has no need for direct access to the private node, operator port or database. Protect any public RPC facade independently. Keep administrative node methods and unlocked accounts private.

## Guarded Sepolia stack

Complete [contract deployment](deploy.md) first. Use a separate Compose project and executor per network. The stack includes PostgreSQL, a read-only API with a worker, optional additional worker replicas, Redis, Prometheus and local alert rules. Image digests are pinned. The compose secrets are read-only file mounts. Keep private files outside the repository and restrict read access to the relevant service users. Ensure container UIDs can actually read the mounted secrets on the target system. Use a secret manager and isolated network for any persistent deployment.

Set these absolute paths after a funded testnet and explicit broadcast authorization are available. The providers file contains comma-separated private HTTPS URLs. The executor file contains a dedicated testnet account key. Generate two separate high-entropy database passwords, one per file, using the deployment secret manager. The database role script runs only when initializing an empty PostgreSQL volume.

```bash
export ENABLE_TESTNET=84532
export MANIFEST="$PWD/deployments/base-sepolia.json"
export OWNER_ALLOWLIST="$(node -p 'require(process.env.MANIFEST).owner')"
export EXECUTOR_KEY_FILE=/run/relayloom/executor
export RPC_URLS_FILE=/run/relayloom/providers
export ADMIN_PASSWORD_FILE=/run/relayloom/postgres-admin
export DB_PASSWORD_FILE=/run/relayloom/postgres-app
export COMPOSE_PROJECT_NAME=relayloom-base
export COMPOSE_FILE=infrastructure/compose.yaml
docker compose config --quiet
docker compose up --build -d --wait
curl --fail http://127.0.0.1:8787/health
docker compose --profile replicas up --build -d --scale worker=2
```

Confirm that the example manifest owner is the intended sponsored owner or explicitly replace OWNER_ALLOWLIST. For Arbitrum Sepolia repeat with chain ID 421614, deployments/arbitrum-sepolia.json and a distinct project name, signer's secret and RPC configuration. Set API_PORT and PROM_PORT to different host ports if running both. The defaults are 8787 and 9095. Reverse proxy only the required GET routes with TLS, request limits and network access controls. Serve the dashboard and /v1/status on the same origin. The operator sets browser wildcard CORS only for local Anvil. The private network holds database and cache. No database or cache port is published. Add an Alertmanager destination before depending on paging.

Start with test ETH only. Protect the executor as a hot signer. Anyone controlling that key can spend its gas and submit authorized batches. Keep balance low, impose external budget alerts and replace compromised keys through new authorizations. The stack does not include managed key custody, an aggregate gas-spend guarantee, automated failover for PostgreSQL, automatic backup distribution or public web ingress.

## Runbook

- **No heartbeat.** Check readiness, process logs, database connectivity, active chain ID, token, manifest and clock. Probe failures remove providers from routing. Verify historical access and checkpoint head before declaring recovery. Never include full provider errors, key files, database URLs or signed bytes in incident reports.
- **Stuck signer.** Inspect the transaction and pending nonce across multiple trusted providers. Compare approved gas policy, remaining test ETH and current fees. A process restart preserves the outbox. Do not blindly delete an intent or manually reuse its nonce. If chain state is uncertain, stop new scheduling and reconcile before resuming.
- **Revocation.** The owner submits revoke on-chain. A transaction ordered ahead of revocation can still succeed. Stopping workers alone cannot stop independent execution of permissionless grants.
- **Reorg.** Check the checkpoint rewind log, canonical hashes and indexed head. A complete replay can take time. Registrations on a discarded fork are not recreated unless the canonical chain contains them.
- **Rollback.** Stop operator and replica services, preserve encrypted database backups, restore the previously checked image and matching manifest, then replay from the existing checkpoint. Test any database restore in isolation. Keep only one active signer coordinator. Rotation of a PostgreSQL secret file alone does not change an existing role password. Never reset volumes as routine recovery.
- **Dead letters.** Correct the cause first. Verify on-chain status, owner, signer, current due slot, expiry and receipts. Check no outstanding signed intent exists. Use a private operator database session with explicit scope, digest and slot to requeue one row. Journal entries persist. Stop if the query updates anything other than the intended single row.

```sql
-- Supply scope, id, and slot as psql variables after reconciliation.
begin;
update jobs j set state='scheduled',retry_at=now(),attempts=0,error=null,
  lease=null,detail='Operator requeue after reconciliation'
where scope=:'scope' and id=:'id' and slot=:'slot' and state='dead'
  and not exists(select from outbox b where (b.scope,b.id,b.slot)=(j.scope,j.id,j.slot))
returning scope,id,slot,state;
-- Inspect the returned row before issuing COMMIT or ROLLBACK.
```
