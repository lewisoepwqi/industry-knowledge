#!/usr/bin/env node
// 把本地 Markdown 交付物登记为知识库资产（正文 + 引用主张 + 版本）。
import { readFileSync } from 'node:fs'
import { openStore } from '../src/core/store.mjs'
import { saveDeliverable } from '../src/core/deliverables.mjs'

const args = { claims: [] }
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 1) {
  const key = argv[i]
  if (key === '--db') args.db = argv[++i]
  else if (key === '--workspace') args.workspace = argv[++i]
  else if (key === '--title') args.title = argv[++i]
  else if (key === '--file') args.file = argv[++i]
  else if (key === '--status') args.status = argv[++i]
  else if (key === '--release') args.release = argv[++i]
  else if (key === '--deliverable') args.deliverable = argv[++i]
  else if (key === '--claims') args.claims = String(argv[++i] ?? '').split(',').map(v => v.trim()).filter(Boolean)
  else if (key === '--help' || key === '-h') args.help = true
}
if (args.help || !args.db || !args.workspace || !args.title || !args.file) {
  console.log(`用法：
  node tools/ik-deliverable.mjs --db <knowledge.sqlite> --workspace <workspace:id> \\
    --title "交付物标题" --file <markdown.md> [--claims claim:id,...] [--status final] \\
    [--release release:id] [--deliverable deliv:id]`)
  process.exit(args.help ? 0 : 2)
}

const store = openStore(args.db)
try {
  const markdown = readFileSync(args.file, 'utf8')
  const result = saveDeliverable({
    db: store.db,
    workspaceId: args.workspace,
    deliverableId: args.deliverable ?? null,
    title: args.title,
    markdown,
    status: args.status ?? 'final',
    claimIds: args.claims,
    releaseId: args.release ?? null,
    sourcePath: args.file,
    createdBy: 'local-operator',
  })
  console.log(JSON.stringify(result, null, 2))
} finally {
  store.close()
}
