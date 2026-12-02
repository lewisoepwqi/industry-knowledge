#!/usr/bin/env bash
set -euo pipefail
study=$(cd "$(dirname "$0")" && pwd)
root=$(realpath "$1")
model=$(realpath "$2")
test -f "$root/study.sqlite"
cp "$study/probe.mjs" "$root/probe/probe.mjs"
probe_session="factory-k01-compile-$(date +%s)-$$"
sed -e "s/sessionId: factory-k01/sessionId: $probe_session/g" \
  -e 's@output: \(.*\)/result.json}@output: \1/compiled.json, actions: [compile, compile]}@' \
  "$root/study.yml" > "$root/compile.patch.yml"
test ! -e "$root/compiled.json"
DSH_HOME="$root" timeout 240 dsh --profile ik-poc --patch "$root/compile.patch.yml" \
  --patch "$model" --host 127.0.0.1 --port 0 --no-open > "$root/compile.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
while kill -0 "$pid" 2>/dev/null && ! test -s "$root/compiled.json"; do sleep 1; done
test -s "$root/compiled.json"
