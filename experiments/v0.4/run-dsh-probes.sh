#!/usr/bin/env bash
set -euo pipefail

if [[ $# < 1 || $# > 2 ]]; then
  printf 'Usage: bash experiments/v0.4/run-dsh-probes.sh <fresh-staged-reference.json> [model.patch.yml]\n' >&2
  exit 2
fi

stage_record=$(realpath "$1")
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
stage_dir=$(jq -er .workspaceDir "$stage_record")
run_id=$(jq -er .runId "$stage_record")
session_id=$(node -p "require('node:crypto').randomUUID()")
ik_dsh=$(mktemp -d /tmp/ik-v04-dsh.XXXXXX)
ik_package="$ik_dsh/pinned-package"
profile="$ik_dsh/profiles/ik-poc"
probe_modules="$profile/node_modules/@local"
mkdir -p "$ik_package/spec/v1" "$probe_modules"/{ik-v04-runtime-probe,ik-v04-research-probe}
cp -r "$repo"/{src,package.json,cordis.patch.yml} "$ik_package/"
cp -r "$repo"/spec/v1/{migrations,ontology} "$ik_package/spec/v1/"
cp "$stage_record" "$ik_dsh/staged-reference.json"
model_args=()
run_timeout=24
tool_timeout_ms=8000
if [[ $# == 2 ]]; then
  cp "$2" "$ik_dsh/model.patch.yml"
  model_args=(--patch "$ik_dsh/model.patch.yml")
  run_timeout=145
  tool_timeout_ms=130000
fi
raw_artifact=$(jq -er '.candidates[] | select(.evidenceId == "ev:reference-v04.juxin") | .rawArtifact' "$stage_record")
cp "$stage_dir/$raw_artifact" "$stage_dir/approved-juxin.pdf"
approved_sources=$(jq -c '[.candidates[] | select(.evidenceId == "ev:reference-v04.juxin") | {
  sourceId:"src:juxin", sourceFamilyId:"family:juxin", origin:"public", relativePath:"approved-juxin.pdf",
  canonicalUri:.sourceUrl, publishedAt, locator, quote, rights
}]' "$stage_record")
ln -s "$ik_package" "$profile/node_modules/dsh-industry-knowledge"
cat > "$profile/package.json" <<'JSON'
{
  "name": "dsh-profile-ik-poc",
  "private": true,
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-industry-knowledge"] } }
}
JSON
cp "$repo/experiments/v0.4/m0/dsh-probe.mjs" "$probe_modules/ik-v04-runtime-probe/index.mjs"
cp "$repo/experiments/v0.4/m2/dsh-research-probe.mjs" "$probe_modules/ik-v04-research-probe/index.mjs"
for plugin in ik-v04-runtime-probe ik-v04-research-probe; do
  jq -n --arg name "@local/$plugin" '{name:$name,type:"module",exports:"./index.mjs"}' > "$probe_modules/$plugin/package.json"
done

cat > "$ik_dsh/run.patch.yml" <<YAML
- id: hmr
  disabled: true
- id: dsh-ik-host
  config:
    dbPath: $stage_dir/reference.sqlite
    workspaceId: workspace:reference-v04
    research:
      workspaceDir: $stage_dir
      runId: $run_id
      sessionId: $session_id
      workflow: ${IK_RESEARCH_WORKFLOW:-draft}
      sources: $approved_sources
- insert:
    - id: ik-v04-runtime-probe
      name: '@local/ik-v04-runtime-probe'
      config:
        output: $ik_dsh/runtime-probe.json
YAML
cat > "$ik_dsh/research.patch.yml" <<YAML
- insert:
    - id: ik-v04-research-probe
      name: '@local/ik-v04-research-probe'
      config:
        sessionId: $session_id
        timeoutMs: $tool_timeout_ms
        output: $ik_dsh/research-probe.json
YAML

(
  cd "$ik_dsh"
  find pinned-package profiles -type f -print0 | sort -z | xargs -0 sha256sum
  sha256sum run.patch.yml research.patch.yml staged-reference.json
  if [[ -f model.patch.yml ]]; then sha256sum model.patch.yml; fi
) > "$ik_dsh/pinned-files.sha256"

printf '%s\n' "$ik_dsh"
DSH_HOME="$ik_dsh" timeout "${run_timeout}s" dsh --profile ik-poc --patch "$ik_dsh/run.patch.yml" \
  --patch "$ik_dsh/research.patch.yml" "${model_args[@]}" --host 127.0.0.1 --port 0 --no-open > "$ik_dsh/web.raw" 2>&1 &
dsh_pid=$!
stop_dsh() {
  kill -TERM "$dsh_pid" 2>/dev/null || true
  wait "$dsh_pid" || true
  sed -E 's/token=[A-Za-z0-9_-]+/token=[redacted]/g' "$ik_dsh/web.raw" > "$ik_dsh/web.txt"
  rm -f "$ik_dsh/web.raw"
}
trap stop_dsh EXIT
while kill -0 "$dsh_pid" 2>/dev/null; do
  if jq -e . "$ik_dsh/runtime-probe.json" "$ik_dsh/research-probe.json" >/dev/null 2>&1; then break; fi
  sleep 1
done
stop_dsh
trap - EXIT
jq -e '.executions == 1 and (.results | has("error") | not) and
  ([.results.researcher,.results.compiler,.results.verifier,.results.consulting]
    | all((.result.results[0].result.error.info.code | IN("UNAUTHORIZED","UNKNOWN_TOOL")) and
          .fileRead.results[0].result.isError == true)) and
  ([.results.researcher,.results.verifier] | all(.scopedCapture.results[0].result.value.captured == true)) and
  ([.results.compiler,.results.consulting] | all(.scopedCapture.results[0].result.error.info.code == "UNAUTHORIZED"))' "$ik_dsh/runtime-probe.json" > /dev/null
jq -e '
  .search.value.releaseId == "release:genesis" and .search.value.items == [] and
  .gaps.value.reuseSufficient == false and .unowned.isError == true and
  .source.value.status == "candidate" and .source.value.evidenceId == "ev:reference-v04.juxin" and
  (has("error") | not) and has("research") and has("replay")
' "$ik_dsh/research-probe.json" > /dev/null

if jq -e '.research.isError == false' "$ik_dsh/research-probe.json" > /dev/null; then
  jq -r '.research.value | "Research draft saved: \(.findings | length) findings, \(.gaps | length) gaps."' "$ik_dsh/research-probe.json" >&2
else
  jq -r '"Research failed: " + (.research.error.message // "unknown error")' "$ik_dsh/research-probe.json" >&2
  exit 1
fi
