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
| ENABLE_TESTNET | Required for remote execution. Numeric chain ID 84532 or 421614 must match the manifest. All other remote networks are refused. |
| EXECUTOR_KEY_FILE | Dedicated funded testnet executor key, 0x-prefixed, in a protected file. Must match manifest executor. Never the deployer or vault owner. Local Anvil uses the unlocked account instead. |
| OWNER_ALLOWLIST | Comma-separated addresses whose grants the operator sponsors. Required on testnets. Empty local setting indexes all owners. |
| RPC_URLS_FILE or RPC_URLS | Comma-separated HTTPS testnet endpoints. File takes precedence. Defaults to the manifest RPC. Local endpoints must be loopback. Keep authenticated providers out of the web manifest. |
| DATABASE_URL | Dedicated PostgreSQL connection. Default local socket under engine/.state, DB postgres, user relayloom, socket port 55438. Use verified TLS outside the private deployment network. |
| DB_PASSWORD_FILE | Optional file for the application role password when using DATABASE_URL. Avoid embedding passwords in URLs. |
| RELAYLOOM_DB_DIR | Isolated local cluster and socket path, at most 85 bytes. Use a private 0700 directory. Does not override DATABASE_URL. |
| REDIS_URL | Optional Redis connection for a two-second metrics scrape cache only. Loss of cache does not affect execution. |
| BIND / PORT | HTTP interface, defaults to 127.0.0.1 and 8787. |
| POLL_MS | Delay after a complete cycle. Default 1000 locally or 3000 on testnets. Allow for RPC latency. |
| CONFIRMATIONS | Operational finalization depth, 2 local or 24 testnet. L1 settlement is outside this calculation. |
| MAX_FEE_WEI / MAX_GAS | Maximum fee per gas 20000000000 wei and gas limit 2500000 units per transaction. Extra rollup data fees and aggregate gas costs can apply. |
| REPLACE_SECONDS | Default 45 seconds before replacement. Three bumps maximum. |

Do not rotate signer or allowlist mid-flight. Drain and reconcile pending work first. To add owners whose activations predate the checkpoint, prepare a fresh isolated database and replay after draining the old scheduler. All replicas must share the same policy and database. Do not run both schedulers concurrently.

## Guarded testnet stack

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

Confirm that the example manifest owner is the intended sponsored owner or explicitly replace OWNER_ALLOWLIST. For Arbitrum Sepolia repeat with chain ID 421614, deployments/arbitrum-sepolia.json and a distinct project name, signer's secret and RPC configuration. Set API_PORT and PROM_PORT to different host ports if running both. The defaults are 8787 and 9095. Reverse proxy only the required GET routes with TLS, request limits and network access controls. Point the dashboard's VITE_ENGINE_URL at the corresponding gateway. The private network holds database and cache. No database or cache port is published. Add an Alertmanager destination before depending on paging.

Start with test ETH only. Protect the executor as a hot signer. Anyone controlling that key can spend its gas and submit authorized batches. Keep balance low, impose external budget alerts and replace compromised keys through new authorizations. The stack does not include managed key custody, a daily gas budget, automated failover for PostgreSQL, automatic backup distribution or public web ingress.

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
