// src/agents/fake-agent.mjs — P2a 端到端用的确定性 FakeAgent（无模型、无网络）
//
// 角色按 protocol 的语言分工，但全部是确定性函数：
//   fakeResearcher：读取 fixture 来源 → 产出 snapshot 清单（content_hash 必须与 body_text 复算一致）
//   fakeCompiler  ：把 fixture 候选主张原子化为 patch 操作候选（含 binding / derivation / scope）
//   fakeVerifier  ：按契约规则独立判定，不看 fixture 的 expected 字段（避免自证）
//
// 判定规则（gates.md / closure.md / claim.schema.json 的可机检部分）：
//   1. 无 admitted 支持绑定（supports/qualifies）→ source_missing
//   2. causal_claim && derivation.method='inference' 且无 inference 记录/替代解释 → invalid_inference（+ requires_human）
//   3. derivation.method≠direct_extraction 且 isExpansion=true 且缺 generalization_warrant → scope_expansion
//   4. 其它 → pass
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { isExpansion } from '../core/gates.mjs'

const sha256 = (s) => createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex')

export function loadFixture(dir) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
  return { sources: read('sources.json'), claims: read('claims.json'), scopes: read('scopes.json'), expected: read('expected.json') }
}

export function fakeResearcher(fixture) {
  const snapshots = []
  for (const s of fixture.sources.sources) {
    const declared = (s.snapshot?.content_hash ?? '').replace(/^sha256:/, '')
    const actual = sha256(s.body_text ?? '')
    if (declared !== actual) throw new Error(`snapshot hash 不匹配：${s.snapshot?.snapshot_id}`)
    snapshots.push({ snapshotId: s.snapshot.snapshot_id, sourceId: s.source_id, contentHash: s.snapshot.content_hash, sizeBytes: Buffer.byteLength(s.body_text ?? '') })
  }
  return { snapshots, evidence: fixture.sources.evidence, searches: 0 }
}

export function fakeCompiler(fixture) {
  return fixture.claims.claims.map((entry) => {
    const c = entry.claim
    return {
      claimId: c.claim_id,
      revision: c.revision,
      claimType: c.claim_type,
      causalClaim: c.causal_claim === true,
      scopeId: c.scope_id,
      derivation: c.derivation,
      expression: c.expression,
      bindings: (entry.evidence_bindings ?? c.evidence_bindings ?? []).map((b) => ({
        bindingId: b.binding_id, revision: b.revision, evidenceId: b.evidence_id,
        relationship: b.relationship, directness: b.directness, scopeMatch: b.scope_match,
      })),
    }
  })
}

function scopeById(fixture, id) {
  const s = fixture.scopes.scopes.find((x) => x.scope_id === id)
  if (!s) throw new Error(`scope ${id} 不存在`)
  return { dimensions: s.dimensions }
}

/**
 * FakeVerifier：独立判定，不读 fixture.expected。
 * @returns {Array<{claimId, verdict, reasonCodes, gates: {G1,G2,G3,G4}}>}
 */
export function fakeVerifier(fixture, claims, { closure = () => [] } = {}) {
  const byId = new Map(fixture.claims.claims.map((e) => [e.claim.claim_id, e.claim]))
  const byClaim = new Map(claims.map((c) => [c.claimId, c]))
  const memo = new Map()

  // 支持判定（closure.md §2）：直接 admitted 绑定，或 synthesis/inference 且全部前提均被支持。
  // 这是独立于 fixture.expected 的递归规则；带环保护。
  function supported(claimId, stack = new Set()) {
    if (memo.has(claimId)) return memo.get(claimId)
    if (stack.has(claimId)) return false
    const c = byClaim.get(claimId)
    if (!c) return false
    const admitted = c.bindings.filter((b) => ['supports', 'qualifies'].includes(b.relationship))
    let ok = admitted.length > 0
    if (!ok) {
      const method = c.derivation?.method
      const premises = c.derivation?.premises ?? []
      if (['synthesis', 'inference'].includes(method) && premises.length > 0) {
        stack.add(claimId)
        ok = premises.every((p) => supported(p.claim_id, stack))
        stack.delete(claimId)
      }
    }
    memo.set(claimId, ok)
    return ok
  }

  return claims.map((c) => {
    const reasonCodes = []
    const full = byId.get(c.claimId)

    if (!supported(c.claimId)) {
      reasonCodes.push('source_missing')
    }
    if (c.causalClaim && c.derivation?.method === 'inference') {
      const inference = full?.inference ?? null
      const hasAlternatives = Array.isArray(inference?.alternative_explanations) && inference.alternative_explanations.length > 0
      if (!inference || !hasAlternatives) reasonCodes.push('invalid_inference', 'needs_human_review')
    }
    if (c.derivation?.method !== 'direct_extraction' && !c.derivation?.generalization_warrant) {
      const premises = (c.derivation?.premises ?? []).map((p) => scopeById(fixture, byId.get(p.claim_id)?.scope_id))
      if (premises.length > 0) {
        const exp = isExpansion(scopeById(fixture, c.scopeId), premises, closure)
        if (exp.expansion) reasonCodes.push('scope_expansion')
      }
    }

    const verdict = reasonCodes.length === 0 ? 'pass'
      : reasonCodes.includes('source_missing') ? 'needs_evidence'
        : reasonCodes.includes('invalid_inference') ? 'needs_evidence'
          : reasonCodes.includes('scope_expansion') ? 'needs_evidence'
            : 'needs_revision'

    const gates = verdict === 'pass'
      ? { G1: 'pass', G2: 'pass', G3: 'pass', G4: 'pass' }
      : {
        G1: 'pass', G2: reasonCodes.includes('source_missing') ? 'blocked' : 'pass',
        G3: 'pass', G4: 'pass',
      }
    return { claimId: c.claimId, verdict, reasonCodes, gates }
  })
}