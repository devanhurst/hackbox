#!/usr/bin/env bash
# TEMPORARY: diagnostics for a docs Workers Build that hangs at the Vite client
# "transforming..." step (it builds in ~40s locally). Prints the container's
# limits up front, a resource ticker every 30s while the build runs, and Vite's
# per-import resolve log, so the last resolve before a hang names the culprit.
# Wired in as the docs package's `build` script (the Workers Build runs
# `npm run build` from the dashboard, so wrangler.toml's [build] is not used).
# Remove once the cause is known.
set -uo pipefail
cd "$(dirname "$0")/.."

echo "::diag:: node $(node -v), npm $(npm -v), cpus $(nproc)"
echo "::diag:: cgroup memory.max: $(cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null || echo n/a)"
free -m | sed 's/^/::diag:: /'

(
  while sleep 30; do
    echo "::diag:: $(date -u +%T) mem-used-MB=$(free -m | awk '/Mem:/{print $3}') cgroup-mem=$(cat /sys/fs/cgroup/memory.current 2>/dev/null || echo n/a)"
    ps -eo pid,pcpu,rss,etime,args --sort=-pcpu | head -4 | cut -c1-150 | sed 's/^/::diag:: /'
  done
) &
ticker=$!
trap 'kill "$ticker" 2>/dev/null' EXIT

DEBUG='vite:resolve-details' npm run build:nuxt
