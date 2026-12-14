#!/usr/bin/env bash
# PROTOTYPE, throwaway. Two runs: baseline CSP, then CSP opened for asset: and vegamod:.
set -e
cd "$(dirname "$0")"; mkdir -p out
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-/tmp/claude-1000/s/335663488919/scratchpad/spike-target}"
BASE="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ipc: http://ipc.localhost"
OPEN="default-src 'self'; script-src 'self' asset: http://asset.localhost vegamod: http://vegamod.localhost; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ipc: http://ipc.localhost"
for v in baseline open; do
  csp=$BASE; [ $v = open ] && csp=$OPEN
  rm -rf ~/.local/share/app.vega.spike
  TAURI_CONFIG="{\"app\":{\"security\":{\"csp\":\"$csp\"}}}" SPIKE_OUT="$PWD/out/$v.json" cargo build --release 2>&1 | tail -2; SPIKE_OUT="$PWD/out/$v.json" timeout 60 "$CARGO_TARGET_DIR/release/spike-module-loading" 2>&1 | tail -5
done
