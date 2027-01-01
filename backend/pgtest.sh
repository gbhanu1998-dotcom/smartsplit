#!/bin/sh
# run the tests against a throwaway local Postgres
set -e
BIN=/usr/lib/postgresql/16/bin; D=$(mktemp -d); chown postgres "$D"
su postgres -c "$BIN/initdb -D $D/db -A trust >/dev/null && $BIN/pg_ctl -D $D/db -o '-p 5499 -k $D' -l $D/log -w start >/dev/null"
trap 'su postgres -c "$BIN/pg_ctl -D $D/db -m fast stop >/dev/null"' EXIT
DATABASE_URL=postgres://postgres@127.0.0.1:5499/postgres node test.mjs
