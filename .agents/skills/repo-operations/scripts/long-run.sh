#!/bin/bash
set -euo pipefail
usage() { echo "usage: long-run.sh <name> ['<command>']   start a command, or without one keep waiting for it"; exit 2; }
[ $# -eq 1 ] || [ $# -eq 2 ] || usage
[[ $1 =~ ^[A-Za-z0-9._-]+$ ]] || usage
dir=${LONG_RUN_DIR:-/tmp/long-run}; mkdir -p "$dir"
run=$dir/$1; wait_seconds=${LONG_RUN_WAIT:-230}
running() { [ -f "$run.pid" ] && [ ! -f "$run.exit" ] && kill -0 "$(cat "$run.pid")" 2>/dev/null; }
if [ $# -eq 2 ]; then
  if running; then echo "REFUSED: $1 is still running"; exit 2; fi
  rm -f "$run.exit" "$run.pid"
  setsid bash -c 'bash -c "$1"; echo $? > "$2.exit"' _ "$2" "$run" > "$run.log" 2>&1 < /dev/null &
  echo $! > "$run.pid"
fi
[ -f "$run.pid" ] || { echo "REFUSED: $1 was never started"; exit 2; }
deadline=$((SECONDS + wait_seconds))
while running && [ $SECONDS -lt $deadline ]; do sleep 1; done
if running; then echo "RUNNING: call long-run.sh $1 again"; exit 0; fi
[ -f "$run.exit" ] || { echo "FAILED: $1 was stopped; log: $run.log"; exit 1; }
tail -n "${LONG_RUN_TAIL:-40}" "$run.log"
code=$(cat "$run.exit"); echo "DONE: exit $code; log: $run.log"; exit "$code"
