#!/usr/bin/env node
// tools/exp2-sample-check.mjs — EXP2 首个真实 PDF 样本的确定性验收
//
// 只读、离线：复算文件哈希，调用项目 parser（pdftotext）解析第 35 页，
// 逐字核验 5 条证据，检查 6 条候选事实的 scope/边界，确认访谈问题与缺口登记。
// 用法：node tools/exp2-sample-check.mjs（或 npm run exp2:sample）

import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parsePdfBuffer, verifyQuote } from '../src/providers/parser.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RUN_DIR = join(ROOT, 'experiments/exp2/run-001')

let passed = 0
let failed = 0
let warned = 0

const short = (s, n = 120) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

function check(name, ok, detail = '') {
  if (ok) {
    passed++
    console.log(`ok   ${name}${detail ? ' — ' + detail : ''}`)
  } else {
    failed++
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`)
  }
  return ok
}

function warn(name, detail = '') {
  warned++
  console.log(`warn ${name}${detail ? ' — ' + detail : ''}`)
}

function readJson(relPath) {
  return JSON.parse(readFileSync(join(RUN_DIR, relPath), 'utf8'))
}

function readJsonl(relPath) {
  const raw = readFileSync(join(RUN_DIR, relPath), 'utf8')
  return raw
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      try {
        return JSON.parse(line)
      } catch (e) {
        throw new Error(`${relPath} 第 ${i + 1} 行不是合法 JSON：${e.message}`)
      }
    })
}

const sha256 = (buf) => 'sha256:' + createHash('sha256').update(buf).digest('hex')

try {
  console.log('EXP2 real sample acceptance — sample:exp2.tongfu.p35\n')

  const sample = readJson('sample.json')
  const pdfPath = join(RUN_DIR, sample.source.file)
  if (!existsSync(pdfPath)) {
    const reason = `缺少本地 PDF：${sample.source.file}。请按 run-001/README.md 获取并核对原件。`
    if (process.argv.includes('--if-present')) {
      console.log('SKIP EXP2 真实原件验收 — ' + reason)
      process.exit(0)
    }
    throw new Error(reason)
  }
  const snap = readJson(sample.files.snapshot)
  const scope = readJson(sample.files.scope)
  const evidence = readJsonl(sample.files.evidence)
  const claims = readJsonl(sample.files.candidate_claims)
  const gaps = readJson(sample.files.gap_register)
  const interview = readFileSync(join(RUN_DIR, sample.files.interview_questions), 'utf8')

  // 1) 清单与来源身份
  check('sample-status', sample.status === 'ready', sample.status)
  check('run-id', sample.run_id === snap.run_id, sample.run_id)
  check('scope-id', sample.scope_id === scope.scope_id, sample.scope_id)
  check('published-date', sample.source.published_at === snap.published_at, sample.source.published_at)
  check('pdf-page', sample.source.pdf_page === snap.target_page.pdf_page, String(sample.source.pdf_page))
  check('printed-page', sample.source.printed_page === snap.target_page.printed_page, sample.source.printed_page)
  check('file-hash-binding', sample.source.file_sha256 === snap.file_sha256)
  check('page-hash-binding', sample.source.target_page_text_sha256 === snap.target_page.text_sha256)

  // 2) 文件哈希与大小
  const pdf = readFileSync(pdfPath)
  check('file-size', pdf.length === sample.source.file_size_bytes, `${pdf.length} bytes`)
  const fileHash = sha256(pdf)
  check('file-sha256', fileHash === sample.source.file_sha256, fileHash)

  // 3) 解析 PDF 文本层（项目 parser 的真实路径）
  const parsed = parsePdfBuffer(pdf)
  check('parse-ok', parsed.ok === true, parsed.ok ? parsed.parserName : parsed.errorCode)
  check('text-available', parsed.textAvailable === true, String(parsed.textAvailable))
  check('page-count', parsed.pages.length === sample.source.pdf_page_count, `${parsed.pages.length} pages`)

  const page = parsed.pages.find(p => p.page === sample.source.pdf_page)
  check('target-page-exists', Boolean(page), `page ${sample.source.pdf_page}`)
  check('target-section', Boolean(page) && page.text.includes('3、生产模式'), '含「3、生产模式」')
  check('printed-page-on-page', Boolean(page) && page.text.includes(sample.source.printed_page), sample.source.printed_page)

  // 文本哈希绑定到 pdftotext 版本；版本不同时只告警，语义核验仍以 verifyQuote 为准。
  const fullHash = sha256(Buffer.from(parsed.fullText ?? '', 'utf8'))
  if (fullHash === snap.content_hash) {
    check('full-text-sha256', true, fullHash)
  } else {
    warn('full-text-sha256', `当前 ${fullHash} ≠ 登记 ${snap.content_hash}（pdftotext 版本差异？）`)
  }
  const pageHash = page ? sha256(Buffer.from(page.text, 'utf8')) : null
  if (pageHash === snap.target_page.text_sha256) {
    check('target-page-sha256', true, pageHash)
  } else {
    warn('target-page-sha256', `当前 ${pageHash} ≠ 登记 ${snap.target_page.text_sha256}（pdftotext 版本差异？）`)
  }

  // 4) 证据：定位、哈希、逐字匹配
  const evidenceIds = new Set(evidence.map(e => e.evidence_id))
  check('evidence-count', evidence.length === sample.expected.evidence_ids.length, `${evidence.length} 条`)
  for (const id of sample.expected.evidence_ids) {
    check(`evidence-present:${id}`, evidenceIds.has(id))
  }
  for (const ev of evidence) {
    const tag = ev.evidence_id
    check(`evidence-snapshot:${tag}`, ev.snapshot_id === snap.snapshot_id, ev.snapshot_id)
    check(`evidence-status:${tag}`, ev.status === 'admitted', ev.status)
    check(`evidence-locator:${tag}`, ev.locator?.kind === 'pdf' && ev.locator?.page === sample.source.pdf_page,
      `${ev.locator?.kind}/${ev.locator?.page}`)
    check(`evidence-run:${tag}`, ev.extraction?.research_run_id === sample.run_id, ev.extraction?.research_run_id)

    const quoted = sha256(Buffer.from(ev.original_text ?? '', 'utf8'))
    check(`evidence-quote-hash:${tag}`, quoted === ev.quote_hash, quoted)

    const q = verifyQuote(parsed, ev.locator, ev.original_text)
    check(`evidence-quote-match:${tag}`, q.matched, short(ev.original_text))
  }

  // 5) 候选事实：仅通富微电、candidate、不推断审批权
  const claimIds = new Set(claims.map(c => c.local_id))
  check('claim-count', claims.length === sample.expected.candidate_claim_ids.length, `${claims.length} 条`)
  for (const id of sample.expected.candidate_claim_ids) {
    check(`claim-present:${id}`, claimIds.has(id))
  }

  const forbidden = sample.guards.forbidden_in_claims
  for (const c of claims) {
    const tag = c.local_id
    check(`claim-scope:${tag}`, c.scope?.scope_id === sample.scope_id && c.scope?.enterprise === 'ent:tongfu',
      `${c.scope?.scope_id}/${c.scope?.enterprise}`)
    check(`claim-candidate:${tag}`, c.lifecycle_status === 'candidate' && c.maturity === 'K1',
      `${c.lifecycle_status}/${c.maturity}`)
    check(`claim-enterprise-named:${tag}`, String(c.statement ?? '').includes('通富微电'))
    check(`claim-limitations:${tag}`,
      Array.isArray(c.limitations) && c.limitations.some(x => x.includes('仅通富') || x.includes('不得')),
      `${c.limitations?.length ?? 0} 条`)
    const hit = forbidden.filter(w => String(c.statement ?? '').includes(w))
    check(`claim-no-approval-inference:${tag}`, hit.length === 0, hit.join(',') || '无')
    check(`claim-bindings:${tag}`,
      Array.isArray(c.evidence_bindings) && c.evidence_bindings.length > 0 &&
      c.evidence_bindings.every(b => evidenceIds.has(b.evidence_id)),
      `${c.evidence_bindings?.length ?? 0} 条`)
  }

  const generalization = sample.guards.forbidden_generalization_terms ?? []
  const genHit = claims.flatMap(c =>
    generalization.filter(w => String(c.statement ?? '').includes(w)).map(w => `${c.local_id}:${w}`))
  check('claim-no-industry-generalization', genHit.length === 0, genHit.join(',') || '无')

  const c6 = claims.find(c => c.local_id === 'claim:exp2_001.tongfu.c6')
  check('claim-synthesis-premises',
    c6?.derivation_method === 'synthesis' &&
    Array.isArray(c6?.premises) && c6.premises.length === 4 &&
    c6.premises.every(p => claimIds.has(p.claim_id)),
    `${c6?.premises?.length ?? 0} 个前提`)

  // 6) Scope：企业边界与排除项
  check('scope-enterprise', scope.dimensions?.enterprise?.status === 'specified' &&
    scope.dimensions.enterprise.values?.includes('ent:tongfu'), 'ent:tongfu')
  check('scope-business-model', scope.dimensions?.business_model?.values?.includes('代工服务'), '代工服务')
  check('scope-valid-from', scope.valid_time?.valid_from === sample.source.published_at, scope.valid_time?.valid_from)
  check('scope-excludes-approval',
    Array.isArray(scope.exclusions) && scope.exclusions.some(x => x.includes('插单') && x.includes('批准')))

  // 7) 缺口与访谈问题
  const g1 = gaps.gaps?.find(g => g.gap_id === sample.expected.open_gap_id)
  check('gap-present', Boolean(g1), sample.expected.open_gap_id)
  check('gap-reason', g1?.reason_code === 'insufficient_disclosure', g1?.reason_code)
  check('gap-blocking', g1?.blocking === true, String(g1?.blocking))
  check('slot-s05-partial', gaps.slot_state?.['S-05']?.state === 'partial', gaps.slot_state?.['S-05']?.state)

  const question = sample.guards.interview_only_question
  check('interview-question', interview.includes(question), question)
  check('interview-open', interview.includes('open（未访谈）'), 'open（未访谈）')
  check('interview-id', interview.includes(sample.expected.interview_question_id), sample.expected.interview_question_id)

  console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} ${passed}/${passed + failed} checks` +
    (warned ? `, ${warned} warning(s)` : ''))
  if (failed > 0) process.exitCode = 1
} catch (e) {
  console.error(`\nFAIL sample acceptance — ${e?.message ?? e}`)
  process.exitCode = 1
}