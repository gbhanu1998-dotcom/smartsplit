#!/bin/sh
# needs the backend's packages (cd ../backend && npm ci) and Postgres 16
set -e
sed 's/node test.mjs/node --experimental-transform-types ..\/mobile\/test.mjs/' ../backend/pgtest.sh > /tmp/smartsplit-apptest.sh
cd ../backend && sh /tmp/smartsplit-apptest.sh
