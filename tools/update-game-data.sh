#!/bin/sh
# Build or update data/game-data.json from your own Star Citizen install.
# Usage: sh tools/update-game-data.sh "/path/to/StarCitizen" [--channel PTU]
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22.15 or newer is required: https://nodejs.org" >&2
  exit 1
fi
exec node "$(dirname -- "$0")/update-game-data.js" "$@"
