#!/usr/bin/env bash
set -euo pipefail
task_path=$(realpath "$1")
model_patch=$(realpath "$2")
pinned_package=$(realpath "$3")
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
root=$(mktemp -d /tmp/ik-v04-m3-dsh.XXXXXX)
profile="$root/profiles/ik-poc"
plugin="$profile/node_modules/@local/ik-m3-case"
mkdir -p "$plugin"
ln -s "$pinned_package" "$profile/node_modules/dsh-industry-knowledge"
cp "$repo/experiments/v0.4/m3/run-case.mjs" "$plugin/index.mjs"
printf '%s\n' '{"name":"@local/ik-m3-case","type":"module","exports":"./index.mjs"}' > "$plugin/package.json"
cat > "$profile/package.json" <<'JSON'
{"name":"dsh-profile-ik-poc","private":true,"dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-industry-knowledge"]}}}
JSON
cat > "$root/case.patch.yml" <<YAML
- id: hmr
  disabled: true
- insert:
    - id: ik-m3-case
      name: '@local/ik-m3-case'
      config:
        taskPath: $task_path
        packagePath: $pinned_package
        output: $root/result.json
YAML
sha256sum "$task_path" "$model_patch" "$plugin/index.mjs" "$root/case.patch.yml" > "$root/config.sha256"
printf '%s\n' "$root"
DSH_HOME="$root" timeout 95s dsh --profile ik-poc --patch "$root/case.patch.yml" --patch "$model_patch" --host 127.0.0.1 --port 0 --no-open > "$root/web.raw" 2>&1 &
pid=$!
finish() {
  kill -TERM "$pid" 2>/dev/null || true
  wait "$pid" || true
  sed -E 's/token=[A-Za-z0-9_-]+/token=[redacted]/g' "$root/web.raw" > "$root/web.txt"
  rm -f "$root/web.raw"
}
trap finish EXIT
while kill -0 "$pid" 2>/dev/null; do
  if jq -e . "$root/result.json" >/dev/null 2>&1; then break; fi
  sleep 1
done
finish
trap - EXIT
jq -e 'has("onDemand") and has("hybrid") and (.onDemand.failure == null) and (.hybrid.failure == null)' "$root/result.json" >/dev/null
