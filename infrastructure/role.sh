#!/bin/sh
set -eu
export RELAY_DB_PASSWORD="$(cat /run/secrets/db_password)"
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres <<'SQL'
\getenv pass RELAY_DB_PASSWORD
create role relayloom login password :'pass' nosuperuser nocreatedb nocreaterole;
create database relayloom owner relayloom;
SQL
unset RELAY_DB_PASSWORD
