#!/usr/bin/env bash
set -euo pipefail
m3=$(realpath "$1")
pdfs=$(realpath "$2")
model=$(realpath "$3")
seed=${4:-}
if [[ -n "$seed" ]]; then seed=$(realpath "$seed"); fi
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
study="$repo/experiments/v0.4/m4"
root=$(mktemp -d /tmp/ik-v04-m4-study.XXXXXX)
pinned="$root/pinned-package"
profile="$root/profiles/ik-poc"
module="$pinned/experiments/v0.4/m4"
mkdir -p "$root/input" "$root/output" "$pinned/spec/v1" "$module" "$profile/node_modules/@local"
cp -r "$m3/blobs" "$root/"
cp "$pdfs/"*.pdf "$root/input/"
cp "$model" "$root/model.patch.yml"
(cd "$repo" && node --input-type=module - "$m3/reference.sqlite" "$root/reference.sqlite" <<'JS'
import { openQueryStore } from './src/core/store.mjs'
const db = openQueryStore(process.argv[2])
try { db.db.prepare('VACUUM INTO ?').run(process.argv[3]) } finally { db.close() }
JS
)
cp -r "$repo"/{src,package.json,cordis.patch.yml} "$pinned/"
cp -r "$repo"/spec/v1/{migrations,ontology} "$pinned/spec/v1/"
cp "$study"/{run,retrieval}.mjs "$module/"
cp "$study"/{cases.json,corpus.json,protocol.md} "$root/"
printf '%s\n' '{"name":"@local/ik-m4-study","type":"module","exports":"./run.mjs"}' > "$module/package.json"
ln -s "$pinned" "$profile/node_modules/dsh-industry-knowledge"
ln -s "$module" "$profile/node_modules/@local/ik-m4-study"
printf '%s\n' '{"name":"dsh-profile-ik-poc","private":true,"dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-industry-knowledge"]}}}' > "$profile/package.json"
cat > "$root/study.patch.yml" <<YAML
- id: hmr
  disabled: true
- id: web
  config:
    searchProvider: deepseek-official
- id: web-search-deepseek
  config:
    apiKeyEnv: DEEPSEEK_API_KEY
    maxUses: 1
- insert:
    - id: ik-m4-study
      name: '@local/ik-m4-study'
      config:
        workspaceDir: $root
        workspaceId: workspace:reference-v04
        packagePath: $pinned
        sourceDir: $root/input
        caseFile: $root/cases.json
        corpusFile: $root/corpus.json
        output: $root/output
        aDiscoverySeed: "$seed"
YAML
(
 cd "$root"
 find input pinned-package -type f -print0 | sort -z | xargs -0 sha256sum
 sha256sum cases.json corpus.json protocol.md study.patch.yml model.patch.yml profiles/ik-poc/package.json
 if [[ -n "$seed" ]]; then sha256sum "$seed"; fi
) > "$root/study.sha256"
printf '%s\n' "$root"
DSH_HOME="$root" timeout 460s dsh --profile ik-poc --patch "$root/study.patch.yml" --patch "$root/model.patch.yml"  --host 127.0.0.1 --port 0 --no-open > "$root/web.raw" 2>&1 &
pid=$!
finish() {
  kill -TERM "$pid" 2>/dev/null || true
  wait "$pid" || true
  sed -E 's/token=[A-Za-z0-9_-]+/token=[redacted]/g' "$root/web.raw" > "$root/web.txt"
  rm -f "$root/web.raw"
}
trap finish EXIT
while kill -0 "$pid" 2>/dev/null; do
  if test -s "$root/output/complete.json" || test -s "$root/output/failure.json"; then break; fi
  sleep 1
done
finish
trap - EXIT
test -s "$root/output/complete.json"
