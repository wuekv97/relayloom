# Local development

Use a normal, non-root account on macOS or Linux with Bash, Node 22.14 or newer, npm 10, curl and PostgreSQL server tools. Start from the repository root. You need pg_config and its matching initdb and pg_ctl binaries. A separately running PostgreSQL service is unnecessary. The first compilation needs network access to download solc. Git must preserve symbolic links.

```bash
node --version
pg_config --version
"$(pg_config --bindir)/initdb" --version
npm ci
npm run local
```

Open [the dashboard](http://127.0.0.1:5174) when the launcher announces readiness. Use **Connect wallet** and **Use local wallet**. No extension, private key or external testnet account is needed. The development node has unlocked accounts, so keep its listeners on loopback and use an isolated browser profile. These accounts must never hold anything of value.

The wallet picker lists providers announced by browser extensions. It requests account access only after you select one. The local wallet option uses an unlocked account and appears only on a loopback host running the Anvil profile. Open the account panel to copy the full address, check the selected network or inspect the exact gas balance. Switching account or chain ends the current session. Reconnect to load the new account.

## What starts

1. The script checks required tools and probes all three listener ports. It builds the SDK, Node engine and Solidity artifacts.
2. A new private PostgreSQL cluster starts in a fresh temporary directory. It uses a Unix socket with no TCP listener. Authentication trusts processes that can enter that directory. The operator's dedicated database, if any, remains untouched.
3. Anvil starts on chain 31338 with one-second interval blocks and instant transaction mining. The script deploys DemoUSD and Loom. It mints 40,000 test dollars and deposits 25,000 into the first unlocked account's vault. It signs eight rules, settles four, revokes one and leaves time-based and conditional work for the operator. The second account is the designated executor. Contracts and actions come from real local transactions. Timestamps, rule ids and hashes depend on the session.
4. The worker starts against the fresh manifest in public/deployment.json. The script checks [health](http://127.0.0.1:8787/health) before starting Vite. Observe [execution status](http://127.0.0.1:8787/v1/status) and [Prometheus metrics](http://127.0.0.1:8787/metrics). Local cache is disabled. A false cache flag is expected.

Press Ctrl+C to stop the stack. The launcher stops its child processes and temporary database, removes its disposable state and restores any previous deployment manifest. A new launch creates a new history. To test the worker across process restarts with a persistent database, follow the [operator guide](operations.md) and keep the original chain and deployment running throughout.

## Ports and environment

| Variable | Default | Scope |
|---|---:|---|
| RELAYLOOM_RPC_PORT | 8546 | Anvil loopback RPC, generated manifest and VITE_ANVIL_PORT |
| RELAYLOOM_API_PORT | 8787 | Read-only engine API and VITE_ENGINE_URL |
| RELAYLOOM_UI_PORT | 5174 | Vite, RPC CORS origin and Playwright base URL |
| PLAYWRIGHT_BASE_URL | http://127.0.0.1:5174 | Override when invoking Playwright separately |

For an isolated run alongside another checkout, use distinct ports for all three services.

```bash
RELAYLOOM_RPC_PORT=18546 RELAYLOOM_API_PORT=18787 RELAYLOOM_UI_PORT=15174 npm run local
```

See [.env.example](../.env.example) for names. Pass shell variables explicitly. Keep credentials outside the checkout. All VITE_ settings are public. The launcher clears remote RPC, worker key, deployment and database overrides, and configures a fresh local session.

## Checks

```bash
npm run build
npm run lint
npm run check
npm run contracts
npm run check -w sdk
npm run typecheck -w engine
npm test -w sdk
npm run integration -w sdk
npm test -w engine
npm run benchmark -w engine
npx playwright install chromium
npm run local -- --test
```

On Linux the browser may also require system libraries. CI uses `playwright install --with-deps chromium`. The last command starts the stack, builds a separate production console with a temporary manifest, runs browser workflows via Vite preview and closes the stack automatically. Stop any previous launcher first. The SDK and engine integration tests use their own ephemeral services. For coverage and online historical forks see [contract test evidence](contracts-tests.md). The [CI definition](../.github/workflows/ci.yml) also scans dependencies and history, runs Slither, checks ABI drift and packs unsigned artifacts. Hosted CI requires a future authorized repository.

## Troubleshooting

- If a port is busy, choose alternate ports. The launcher never takes ownership of an existing listener.
- If the dashboard shows a network error, check the exact loopback origin, manifest and /health. Open the dashboard using 127.0.0.1 rather than localhost because the Anvil origin is restricted.
- A forced kill can leave .local/demo.lock behind. Confirm the original session is gone. Inspect .local/demo.lock/state for its private temporary directory and verify ownership before stopping only that database via `RELAYLOOM_DB_DIR=/absolute/path bash engine/db.sh stop`. Restore .local/demo.lock/previous.json to public/deployment.json if it exists. Archive the lock directory after examining it. Never reuse that cluster for a different chain history.
- If a seed fails, review the first failure and start a fresh disposable session. The underlying deployment and recovery steps are in [deploy.md](deploy.md).

The launcher handles terminal hangup as well as interrupt and termination signals. Local process-group smoke tests for interrupt and hangup verified removal of the temporary database, lock and manifest. Uncatchable termination or a host crash still requires the recovery procedure above.
