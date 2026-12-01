#!/usr/bin/env bash
set -euo pipefail
stage=$(realpath "$1")
model_patch=$(realpath "$2")
pinned_package=$(realpath "$3")
output=$(realpath "$4")
replaces=${5:-}
freeze=(--freeze)
if [[ -n "$replaces" ]]; then freeze+=("$replaces"); fi
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
root=$(mktemp -d /tmp/ik-v04-m3-promotion.XXXXXX)
profile="$root/profiles/ik-poc"
plugin="$profile/node_modules/@local/ik-reference-verifier"
mkdir -p "$plugin"
ln -s "$pinned_package" "$profile/node_modules/dsh-industry-knowledge"
cp "$repo/experiments/v0.4/m1/reference-verifier.mjs" "$plugin/index.mjs"
printf '%s\n' '{"name":"@local/ik-reference-verifier","type":"module","exports":"./index.mjs"}' > "$plugin/package.json"
cat > "$profile/package.json" <<'JSON'
{"name":"dsh-profile-ik-poc","private":true,"dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-industry-knowledge"]}}}
JSON
printf '%s\n' "$root" > "$output/promotion-dsh-path"
compile_start=$(date +%s%3N)
node "$repo/tools/v04-compile-reference.mjs" "$stage" "$root/compiled" "${freeze[@]}" > "$output/compile.log"
compile_end=$(date +%s%3N)
cp "$root/compiled/candidates.json" "$output/candidates.json"
cat > "$root/verify.patch.yml" <<YAML
- id: hmr
  disabled: true
- insert:
    - id: ik-reference-verifier
      name: '@local/ik-reference-verifier'
      config:
        packagePath: $pinned_package
        stagedReference: $stage
        candidatesPath: $root/compiled/candidates.json
        output: $root/verification.json
        workflow: true
YAML
sha256sum "$stage" "$model_patch" "$plugin/index.mjs" "$root/verify.patch.yml" > "$output/promotion-config.sha256"
DSH_HOME="$root" timeout 105s dsh --profile ik-poc --patch "$root/verify.patch.yml" --patch "$model_patch" --host 127.0.0.1 --port 0 --no-open > "$root/web.raw" 2>&1 &
pid=$!
finish() {
  kill -TERM "$pid" 2>/dev/null || true
  wait "$pid" || true
  sed -E 's/token=[A-Za-z0-9_-]+/token=[redacted]/g' "$root/web.raw" > "$output/promotion-web.txt"
  rm -f "$root/web.raw"
}
trap finish EXIT
while kill -0 "$pid" 2>/dev/null; do
  if jq -e . "$root/verification.json" >/dev/null 2>&1; then break; fi
  sleep 1
done
finish
trap - EXIT
cp "$root/verification.json" "$output/verification.json"
jq -e '(.error == null) and (.decisions | contains([{"semantic":"pass","scope":"pass"}]))' "$root/verification.json" >/dev/null
publish_start=$(date +%s%3N)
node "$repo/tools/v04-publish-reference.mjs" "$stage" "$root/compiled/candidates.json" "$root/verification.json" > "$output/release.json"
publish_end=$(date +%s%3N)
jq -n --argjson compilation "$((compile_end-compile_start))" --argjson verification "$((publish_start-compile_end))"   --argjson publication "$((publish_end-publish_start))" '{compilationMs:$compilation, verificationWallMs:$verification, publicationMs:$publication}' > "$output/promotion-time.json"
