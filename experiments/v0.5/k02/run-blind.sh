#!/usr/bin/env bash
set -euo pipefail
study=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$study/../../.." && pwd)
inputs=$(realpath "$1")
model=$(realpath "$2")
root=$(mktemp -d /tmp/ik-v05-k02-blind.XXXXXX)
profile="$root/profiles/ik-poc"
package="$root/pinned-package"
mkdir -p "$profile/node_modules/@local" "$root/probe" "$package/spec/v1"
cp -r "$repo"/{src,package.json,cordis.patch.yml} "$package/"
cp -r "$repo"/spec/v1/{migrations,ontology} "$package/spec/v1/"
cp "$study/blind-probe.mjs" "$root/"
cp "${4:-$study/sources.tsv}" "$root/sources.tsv"
cp "${3:-$study/blind-input-manifest.json}" "$root/blind-input-manifest.json"
mv "$root/blind-probe.mjs" "$root/probe/"
cp "$study/target-scope.mjs" "$study/input-version.mjs" "$root/probe/"
cp "$inputs" "$root/blind-pages.json"
if [[ -n "${5:-}" ]]; then
  if [[ -d "$5" ]]; then
    mkdir "$root/originals"
    while IFS=$'\t' read -r source _; do
      [[ "$source" =~ ^[a-z-]+$ ]]
      if [[ -f "$5/$source.pdf" ]]; then cp "$5/$source.pdf" "$root/originals/"; fi
    done < "$root/sources.tsv"
  else
    cp "$5" "$root/chart.jpg"
  fi
fi
cp "$model" "$root/model.patch.yml"
echo '{"name":"@local/ik-k02-blind","type":"module","exports":"./blind-probe.mjs"}' > "$root/probe/package.json"
ln -s "$root/probe" "$profile/node_modules/@local/ik-k02-blind"
ln -s "$package" "$profile/node_modules/dsh-industry-knowledge"
echo '{"private":true,"name":"ik-profile","dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-industry-knowledge"]}}}' > "$profile/package.json"
cat > "$root/blind.patch.yml" <<YAML
- id: hmr
  disabled: true
- insert:
    - id: k02-blind
      name: '@local/ik-k02-blind'
      config: {root: $root, packagePath: $package}
YAML
(
  cd "$root"
  find pinned-package probe -type f -print0 | sort -z | xargs -0 sha256sum
  sha256sum blind-pages.json blind-input-manifest.json sources.tsv blind.patch.yml model.patch.yml
  if [[ -f chart.jpg ]]; then sha256sum chart.jpg; fi
  if [[ -d originals ]]; then sha256sum originals/*.pdf; fi
) > "$root/run-inputs.sha256"
echo "$root"
DSH_HOME="$root" timeout 2200 dsh --profile ik-poc --patch "$root/blind.patch.yml" --patch "$root/model.patch.yml" \
  --host 127.0.0.1 --port 0 --no-open > "$root/web.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
while kill -0 "$pid" 2>/dev/null && ! test -s "$root/compiled.json" && ! test -s "$root/failure.json"; do sleep 1; done
test -s "$root/compiled.json"
