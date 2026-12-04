#!/usr/bin/env node
// 把本地 Markdown 交付物登记为知识库资产（正文 + 引用主张 + 版本），支持对外放行预检。
import { readFileSync, writeFileSync } from 'node:fs'
import { openStore } from '../src/core/store.mjs'
import { getDeliverable, runDeliverablePreflight, saveDeliverable } from '../src/core/deliverables.mjs'
import { renderDeliverableHtml } from '../src/core/html-renderer.mjs'

const args = { claims: [], preflightOnly: false }
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 1) {
  const key = argv[i]
  if (key === '--db') args.db = argv[++i]
  else if (key === '--workspace') args.workspace = argv[++i]
  else if (key === '--title') args.title = argv[++i]
  else if (key === '--file') args.file = argv[++i]
  else if (key === '--status') args.status = argv[++i]
  else if (key === '--audience') args.audience = argv[++i]
  else if (key === '--release') args.release = argv[++i]
  else if (key === '--deliverable') args.deliverable = argv[++i]
  else if (key === '--render-html') args.renderHtml = argv[++i]
  else if (key === '--preflight-only') args.preflightOnly = true
  else if (key === '--claims') args.claims = String(argv[++i] ?? '').split(',').map(v => v.trim()).filter(Boolean)
  else if (key === '--help' || key === '-h') args.help = true
}
if (args.help || !args.db || !args.workspace || !args.file || (!args.preflightOnly && !args.title)) {
  console.log(`用法：
  node tools/ik-deliverable.mjs --db <knowledge.sqlite> --workspace <workspace:id> \\
    --title "交付物标题" --file <markdown.md> [--claims claim:id,...] [--status final] \\
    [--audience internal_draft|client_ready] [--preflight-only] [--render-html <out.html>] [--release release:id] [--deliverable deliv:id]`)
  process.exit(args.help ? 0 : 2)
}

const store = openStore(args.db)
try {
  const markdown = readFileSync(args.file, 'utf8')
  const audience = args.audience ?? 'internal_draft'
  if (args.preflightOnly) {
    const report = runDeliverablePreflight({
      db: store.db,
      workspaceId: args.workspace,
      markdown,
      claimIds: args.claims,
      audience,
    })
    console.log(JSON.stringify(report, null, 2))
    if (!report.ok) process.exitCode = 1
  } else {
    const result = saveDeliverable({
      db: store.db,
      workspaceId: args.workspace,
      deliverableId: args.deliverable ?? null,
      title: args.title,
      markdown,
      status: args.status ?? 'final',
      audience,
      claimIds: args.claims,
      releaseId: args.release ?? null,
      sourcePath: args.file,
      createdBy: 'local-operator',
    })
    if (args.renderHtml) {
      const detail = getDeliverable({ db: store.db, workspaceId: args.workspace, deliverableId: result.deliverableId, version: result.version })
      const html = renderDeliverableHtml({
        title: detail.title,
        meta: `v${detail.version} ｜ ${detail.createdAt}`,
        markdown: detail.markdown,
        audience: detail.audience,
        staleRefs: detail.staleRefs,
        preflight: detail.preflight,
      })
      writeFileSync(args.renderHtml, html, 'utf8')
      result.renderedHtmlPath = args.renderHtml
    }
    console.log(JSON.stringify(result, null, 2))
  }
} finally {
  store.close()
}
