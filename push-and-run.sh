#!/usr/bin/env sh
set -eu

node prisma/migrate-deploy.mjs
exec node server.js
