#!/usr/bin/env bash
# Disposable loopback demo. This does not start, stop or reset a shared database.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  ""|--test) ;;
  *) echo "Use npm run local [-- --test]" >&2; exit 2;;
esac
export PATH="$PWD/node_modules/.bin:$PATH"
for command in node npm curl pg_config anvil forge; do
  command -v "$command" >/dev/null || { echo "Missing $command (see docs/local.md)" >&2; exit 1; }
done
export RELAYLOOM_RPC_PORT=${RELAYLOOM_RPC_PORT:-8546}
export VITE_ANVIL_PORT=$RELAYLOOM_RPC_PORT
export PORT=${RELAYLOOM_API_PORT:-8787}
export BIND=127.0.0.1
ui_port=${RELAYLOOM_UI_PORT:-5174}
export VITE_ENGINE_URL="http://$BIND:$PORT"
ui="http://$BIND:$ui_port"
rpc="http://$BIND:$RELAYLOOM_RPC_PORT"
unset DATABASE_URL DB_PASSWORD_FILE REDIS_URL RPC_URLS RPC_URLS_FILE EXECUTOR_KEY_FILE
unset ENABLE_TESTNET OWNER_ALLOWLIST CONFIRMATIONS POLL_MS MAX_FEE_WEI MAX_GAS REPLACE_SECONDS
unset PGSSLMODE PGSERVICE PGOPTIONS PGHOSTADDR PGDATA
export MANIFEST="$PWD/public/deployment.json"
# Fail before sending a single RPC request if any chosen listener is already in use.
node --input-type=module - "$RELAYLOOM_RPC_PORT" "$PORT" "$ui_port" <<'NODE'
import {createServer} from 'node:net'
for (const value of process.argv.slice(2)) {
  const port=Number(value)
  if(!Number.isInteger(port)||port<1024||port>65535||String(port)!==value) throw new Error("Invalid local port")
  const listener=createServer()
  await new Promise((resolve,reject)=>listener.once("error",reject).listen(port,"127.0.0.1",resolve))
  listener.unref()
}
NODE
umask 077
mkdir -p .local public
if ! mkdir .local/demo.lock 2>/dev/null; then
  echo 'A local session already owns this checkout. See docs/local.md.' >&2
  exit 1
fi
root=$(mktemp -d /tmp/relayloom-demo.XXXXXXXX)
export PGHOST="$root" RELAYLOOM_DB_DIR="$root"
changed=0
web_pid=
worker_pid=
anvil_pid=
cleanup() {
  trap - EXIT
  trap '' HUP INT TERM
  set +e
  for pid in "${web_pid:-}" "${worker_pid:-}" "${anvil_pid:-}"; do
    if [[ -n $pid ]]; then
      kill -TERM "$pid" 2>/dev/null
      wait "$pid" 2>/dev/null
    fi
  done
  if [[ -f $root/data/postmaster.pid ]]; then
    bash engine/db.sh stop
  fi
  if [[ $changed == 1 ]]; then
    if [[ -f .local/demo.lock/previous.json ]]; then
      mv .local/demo.lock/previous.json "$MANIFEST"
    else
      rm -f "$MANIFEST"
    fi
  fi
  if [[ $root == /tmp/relayloom-demo.* && ! -f $root/data/postmaster.pid ]]; then
    rm -rf "$root"
  else
    echo "Temporary data retained at $root. Check PostgreSQL shutdown." >&2
  fi
  rm -f .local/demo.lock/state
  rmdir .local/demo.lock
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n' "$root" > .local/demo.lock/state
ready() {
  local pid=$1 url=$2
  for ((i=0;i<120;i++)); do
    if ! kill -0 "$pid" 2>/dev/null; then echo "Local service exited before readiness: $url" >&2; return 1; fi
    if curl --silent --fail --max-time 2 "$url" >/dev/null; then return; fi
    sleep .25
  done
  echo "Timed out waiting for $url" >&2
  return 1
}

npm run build -w sdk
npm run build -w engine
(cd contracts && forge build --quiet)
bash engine/db.sh start
anvil --silent --chain-id 31338 --host "$BIND" --allow-origin "$ui" --port "$RELAYLOOM_RPC_PORT" --block-time 1 --mixed-mining >/dev/null 2>&1 &
anvil_pid=$!
# Anvil accepts JSON-RPC via POST. Require this invocation's listener and expected chain.
for ((i=0;i<60;i++)); do
  kill -0 "$anvil_pid"
  if curl --silent --fail --max-time 1 -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' "$rpc" | grep -q '0x7a6a'; then break; fi
  sleep .25
done
if [[ $i == 60 ]]; then echo "Anvil did not become ready" >&2; exit 1; fi
kill -0 "$anvil_pid"
if [[ -f "$MANIFEST" ]]; then cp "$MANIFEST" .local/demo.lock/previous.json; fi
changed=1
tsx scripts/deploy.ts
node engine/dist/main.js &
worker_pid=$!
ready "$worker_pid" "$VITE_ENGINE_URL/health"
if [[ ${1:-} == --test ]]; then
  vite build --outDir "$root/web"
  vite preview --outDir "$root/web" --host "$BIND" --port "$ui_port" --strictPort &
else
  vite --host "$BIND" --port "$ui_port" --strictPort &
fi
web_pid=$!
ready "$web_pid" "$ui"
echo "Relayloom is ready at $ui (disposable Anvil and PostgreSQL)"
if [[ ${1:-} == --test ]]; then
  PLAYWRIGHT_BASE_URL=$ui npm run test:ui
  exit
fi
while kill -0 "$worker_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null && kill -0 "$anvil_pid" 2>/dev/null; do sleep 1; done
echo "A demo service exited unexpectedly" >&2
exit 1
