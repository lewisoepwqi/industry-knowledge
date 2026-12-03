#!/usr/bin/env node
// 本地交互式人工审核：唯一能产生 identity_assurance='verified_human' 的通道。
// 必须由真实终端运行；非 TTY（Agent/管道）一律拒绝。
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { DatabaseSync } from 'node:sqlite'
import { openStore } from '../src/core/store.mjs'
import { decideHumanReview } from '../src/core/human-review.mjs'

function parseArgs(argv) {
  const out = { decision: null, claims: [], note: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--db') out.db = argv[++i]
    else if (arg === '--workspace') out.workspace = argv[++i]
    else if (arg === '--claims') out.claims = String(argv[++i] ?? '').split(',').map(v => v.trim()).filter(Boolean)
    else if (arg === '--decision') out.decision = argv[++i]
    else if (arg === '--note') out.note = argv[++i]
    else if (arg === '--list') out.list = true
    else if (arg === '--help' || arg === '-h') out.help = true
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
if (args.help || !args.db || !args.workspace) {
  console.log(`用法：
  node tools/ik-review.mjs --db <knowledge.sqlite> --workspace <workspace:id> --list
  node tools/ik-review.mjs --db <knowledge.sqlite> --workspace <workspace:id> \\
    --decision approve|reject --claims <claimId,claimId> [--note "说明"]

说明：必须在真实终端运行；HTTP 审核写入已关闭，本命令是唯一 verified_human 通道。`)
  process.exit(args.help ? 0 : 2)
}
const store = openStore(args.db)
const { db } = store
try {
  const pending = db.prepare(`SELECT c.claim_id, c.revision, cr.expression_json,
      (SELECT json_extract(e.locator_json,'$.fetchStatus') FROM evidence_bindings b JOIN evidence e ON e.evidence_id=b.evidence_id
        WHERE b.claim_id=c.claim_id AND b.claim_revision=c.revision LIMIT 1) AS fetch_status,
      (SELECT json_extract(e.locator_json,'$.quoteVerified') FROM evidence_bindings b JOIN evidence e ON e.evidence_id=b.evidence_id
        WHERE b.claim_id=c.claim_id AND b.claim_revision=c.revision LIMIT 1) AS quote_verified
    FROM claims c JOIN claim_revisions cr ON cr.claim_id=c.claim_id AND cr.revision=c.revision
    WHERE c.workspace_id=? AND c.lifecycle_status='pending_review' ORDER BY c.claim_id`).all(args.workspace)
  if (args.list || !args.decision) {
    for (const row of pending) {
      let text = ''
      try { text = JSON.parse(row.expression_json || '{}')?.text ?? '' } catch { /* ignore */ }
      console.log(`${row.claim_id}\t${row.fetch_status ?? '?'}\t${row.quote_verified ? 'quote-ok' : 'quote-check'}\t${text.slice(0, 100)}`)
    }
    console.log(`\n共 ${pending.length} 条 pending_review。`)
    process.exit(0)
  }
  if (!stdin.isTTY || !stdout.isTTY) {
    console.error('拒绝执行：人工审核必须在交互式终端（TTY）中完成，不能通过管道或 Agent 调用。')
    process.exit(2)
  }
  if (!['approve', 'reject'].includes(args.decision) || args.claims.length === 0) {
    console.error('需要 --decision approve|reject 与 --claims。')
    process.exit(2)
  }
  const selected = pending.filter(row => args.claims.includes(row.claim_id))
  if (selected.length !== args.claims.length) {
    const missing = args.claims.filter(id => !selected.some(row => row.claim_id === id))
    console.error(`以下主张不是 pending_review：${missing.join(', ')}`)
    process.exit(2)
  }
  console.log(`\n即将 ${args.decision === 'approve' ? '批准并发布' : '驳回'} ${selected.length} 条主张：`)
  for (const row of selected) {
    let text = ''
    try { text = JSON.parse(row.expression_json || '{}')?.text ?? '' } catch { /* ignore */ }
    console.log(`- ${row.claim_id} [${row.fetch_status ?? '?'}/${row.quote_verified ? 'quote-ok' : 'quote-check'}] ${text}`)
  }
  const code = String(Math.floor(1000 + Math.random() * 9000))
  const rl = createInterface({ input: stdin, output: stdout })
  const answer = await rl.question(`\n这是人类签字操作。请输入 ${code} 确认：`)
  rl.close()
  if (answer.trim() !== code) {
    console.error('确认码不匹配，已取消。')
    process.exit(1)
  }
  const result = decideHumanReview({
    db,
    workspaceId: args.workspace,
    claimIds: args.claims,
    decision: args.decision,
    reviewer: 'local-operator',
    reviewerRole: 'owner',
    channel: 'cli_command',
    authMethod: 'local_operator',
    identityAssurance: 'verified_human',
    note: args.note || 'Local interactive review',
  })
  console.log(JSON.stringify(result, null, 2))
} finally {
  store.close()
}
