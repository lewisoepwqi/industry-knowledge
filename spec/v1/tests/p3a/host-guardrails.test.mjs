import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply as applyPlugin } from '../../../../src/plugin/index.mjs'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'

const WS = 'workspace:test'

test('Host 工具描述包含研究路由护栏，preset 包含去内部化展示策略', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-guardrail-'))
  const dbPath = join(dir, 'ik.sqlite')
  const store = openStore(dbPath)
  bootstrapGenesis(store.db, { workspaceId: WS, taskId: 'task:test', runId: 'run:test', now: '2026-12-03T00:00:00.000Z', spec: { budget_json: '{}' } })
  store.close()
  const defs = new Map()
  const ctx = {
    tools: {
      register(def) { defs.set(def.name, def); return () => defs.delete(def.name) },
      get(name) { return defs.has(name) ? { name } : undefined },
      guard: () => () => {},
      restrict: () => () => {},
    },
    on() {},
    inject() {},
  }
  try {
    applyPlugin(ctx, { mode: 'host', dbPath, workspaceId: WS })
    for (const name of ['knowledge_search', 'industry_knowledge', 'knowledge_research']) {
      assert.match(defs.get(name).description, /不要读取插件仓库|do not read the plugin repository/i, `${name} 缺护栏`)
    }
    const preset = readFileSync(join(process.cwd(), 'cordis.patch.yml'), 'utf8')
    assert.match(preset, /Never mention releaseId/)
    assert.match(preset, /Do not read the plugin repository/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
