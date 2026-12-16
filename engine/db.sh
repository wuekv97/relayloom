#!/usr/bin/env bash
# Development and tests only. No TCP listener and no shared DB credentials.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$(pg_config --bindir):$PATH"
export LC_ALL=C
dir=${RELAYLOOM_DB_DIR:-$PWD/.state}
case "${1:-}" in
  test|bench) dir=$(mktemp -d /tmp/relayloom.XXXXXXXX);;
  start|stop) ;;
  *) echo "Use start, stop, test or bench" >&2; exit 2;;
esac
if [[ $dir != /* || $dir == *"'"* || ${#dir} -gt 85 ]]; then
  echo "Use a short absolute RELAYLOOM_DB_DIR without single quotes" >&2
  exit 2
fi
export RELAYLOOM_DB_DIR="$dir"
export PGHOST="$dir" PGUSER=relayloom PGPORT=55438 PGDATABASE=postgres
unset DATABASE_URL REDIS_URL
umask 077
mkdir -p "$dir"
if [[ $1 == stop ]]; then
  pg_ctl -D "$dir/data" -m fast stop
  exit
fi
if [[ ! -f $dir/data/PG_VERSION ]]; then
  initdb -D "$dir/data" --username="$PGUSER" -A trust --encoding=UTF8 --locale=C --no-instructions >/dev/null
fi
if ! pg_ctl -D "$dir/data" status >/dev/null; then
  pg_ctl -D "$dir/data" -l "$dir/db.log" -o "-h '' -p $PGPORT -k '$PGHOST'" -w start
fi
if [[ $1 == test || $1 == bench ]]; then
  trap 'pg_ctl -D "$dir/data" -m fast stop && node -e "require(\"node:fs\").rmSync(process.argv[1], {recursive:true})" "$dir"' EXIT
  if [[ $1 == test ]]; then tsx --test test/*.test.ts; else tsx test/bench.ts; fi
fi
