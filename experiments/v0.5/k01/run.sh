#!/usr/bin/env bash
set -eu
repo=$(cd "$(dirname "$0")/../../.." && pwd)
model=$(realpath "$1")
seed=${2:-}
strategy=${3:-adaptive}
domain_order=${4:-sse-first}
coverage=${5:-preflight}
case "$coverage" in preflight|all_domains) ;; *) exit 2 ;; esac
case "$domain_order" in
  sse-first) domains='sse.com.cn, szse.cn, cninfo.com.cn' ;;
  szse-first) domains='szse.cn, sse.com.cn, cninfo.com.cn' ;;
  *) exit 2 ;;
esac
case "$strategy" in adaptive|fixed) ;; *) exit 2 ;; esac
if [[ -n "$seed" ]]; then seed=$(realpath "$seed"); fi
root=$(mktemp -d /tmp/ik-v05-plan.XXXXXX)
profile="$root/profiles/ik-poc"
mkdir -p "$profile/node_modules/@local" "$root/probe"
ln -s "$repo" "$profile/node_modules/dsh-industry-knowledge"
cp "$repo/experiments/v0.5/k01/probe.mjs" "$root/probe/"
echo '{"name":"@local/factory-probe","type":"module","exports":"./probe.mjs"}' > "$root/probe/package.json"
ln -s "$root/probe" "$profile/node_modules/@local/factory-probe"
echo '{"private":true,"name":"ik-profile","dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-industry-knowledge"]}}}' > "$profile/package.json"
cd "$repo"
node --input-type=module - "$root" "$seed" "$coverage" <<'JS'
import { readFileSync } from 'node:fs'
import { planFactoryRun } from './src/core/factory-plan.mjs'
import { openStore, bootstrapGenesis } from './src/core/store.mjs'
const workspaceDir = process.argv[2]
const seed = process.argv[3] ? JSON.parse(readFileSync(process.argv[3])).plan : null
const wide = process.argv[4] === 'all_domains'
const store = openStore(workspaceDir+'/study.sqlite')
bootstrapGenesis(store.db,{ workspaceId:'workspace:k01',taskId:'task:k01',runId:'run:k01',now:new Date().toISOString(),
  spec:{original_request:'系统研究半导体封装测试行业的经营原型、价值链与业务能力、流程、组织职能、岗位与人员能力',
    target_scope_json:JSON.stringify(seed?.scope ?? {industry_ids:['industry:semiconductor-packaging-test'],as_of:new Date().toISOString().slice(0,10)}),budget_json:JSON.stringify({max_units:9,max_search_calls:wide?12:2,max_fetch_attempts:wide?12:2,max_agent_invocations:wide?24:3,max_model_calls:wide?24:6})}})
if (seed) {
  await planFactoryRun({ db: store.db, workspaceId: 'workspace:k01', workspaceDir, runId: 'run:k01',
    executor: { async invoke({ schemaValidate }) {
      const structured = { units: seed.slots.map(({ domain, question, query, sourceStrategy, acceptance, counterQuestion }) =>
        ({ domain, question, query, sourceStrategy, acceptance, counterQuestion })) }
      if (!schemaValidate(structured)) throw new Error('冻结计划无效')
      return { structured }
    } } })
}
store.close()
JS
cat > "$root/study.yml" <<YAML
- id: hmr
  disabled: true
- id: web
  config:
    searchProvider: deepseek-official
- id: web-search-deepseek
  config:
    apiKeyEnv: DEEPSEEK_API_KEY
    maxUses: 1
- id: dsh-ik-host
  config:
    mode: host
    workspaceId: workspace:k01
    dbPath: $root/study.sqlite
    research:
      runId: run:k01
      sessionId: factory-k01
      workspaceDir: $root
      workflow: factory
      discovery:
        coverage: $coverage
        strategy: $strategy
        domains: [$domains]
        rights: {access_level: public, use_scope: local_copy, retention: full_text}
- insert:
    - id: factory-probe
      name: '@local/factory-probe'
      config: {sessionId: factory-k01, output: $root/result.json}
YAML
echo "$root"
DSH_HOME="$root" timeout 1800 dsh --profile ik-poc --patch "$root/study.yml" --patch "$model" --host 127.0.0.1 --port 0 --no-open > "$root/web.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
while kill -0 "$pid" 2>/dev/null && ! test -s "$root/result.json"; do sleep 1; done
test -s "$root/result.json"
