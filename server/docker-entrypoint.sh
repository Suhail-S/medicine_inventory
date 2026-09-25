#!/bin/sh
set -e
DATA_DIR="$(dirname "${DB_PATH:-/data/medicine.db}")"
mkdir -p "$DATA_DIR"
# A bind-mounted ./data is usually created by Docker as root; hand it to the app user.
if [ "$(id -u)" = "0" ]; then
  chown -R node:node "$DATA_DIR" 2>/dev/null || true
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
