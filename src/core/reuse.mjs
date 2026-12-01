// src/core/reuse.mjs — 新 ResearchSpec 的复用决策（P2a.1 / CC-11）
//
// 职责：在 checking_existing 阶段，用**已发布 release 视图**回答 spec 的 slot；
// 只有全部 required slot 被 exact/compatible 覆盖时，才允许产生 no_change receipt。
//
// 纪律：
//   * 只读 retrieval.search（published 视图），不读 candidate/verified；
//   * reused_claim_refs 由 gap report 派生，不接受调用方写死；
//   * gap report 是研究计划的输入，不直接发布任何知识。

import { createHash } from 'node:crypto'

const sha256 = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex')

export function createReuse({ retrieval }) {
  /** 把 spec 转成 slot 清单；没有显式 slots 时每个 question 一个 slot。 */
  function slotsOf(spec) {
    if (Array.isArray(spec?.slots) && spec.slots.length > 0) return spec.slots
    return (spec?.questions ?? []).map((q, i) => ({
      slotId: `slot:q${i + 1}`, question: q, required: true,
      allowedClaimTypes: null, scope: spec?.target_scope ?? null,
    }))
  }

  /**
   * @returns {{basisReleaseId, slots, coveredRequired, applicableRequired, reuseSufficient, reusedClaimRefs}}
   */
  function gapReport({ spec, basisReleaseId }) {
    const slots = slotsOf(spec)
    const out = []
    const refs = new Map()
    for (const slot of slots) {
      const items = retrieval.search({
        query: slot.question,
        scope: slot.scope ?? null,
        claimTypes: slot.allowedClaimTypes ?? null,
        limit: 50,
        releaseSelector: { kind: 'exact', value: basisReleaseId },
      }).items
      // 只保留与最高分同量级的命中，避免「部门」这类泛词把无关主张带进复用集
      const topScore = items.reduce((m, i) => Math.max(m, i.matchScore ?? 0), 0)
      const relevant = topScore === 0 ? [] : items.filter(i => (i.matchScore ?? 0) >= Math.max(2, topScore * 0.5))
      const covering = relevant.filter(i => i.scopeMatch === 'exact' || i.scopeMatch === 'compatible')
      const partial = relevant.filter(i => i.scopeMatch === 'partial')
      const status = covering.length > 0 ? 'covered' : partial.length > 0 ? 'partial' : 'missing'
      for (const i of covering) refs.set(`${i.claimId}@${i.revision}`, { claimId: i.claimId, revision: i.revision })
      out.push({
        slotId: slot.slotId, required: slot.required !== false, question: slot.question,
        status, claimRefs: covering.map(i => ({ claimId: i.claimId, revision: i.revision })),
      })
    }
    const required = out.filter(s => s.required)
    const covered = required.filter(s => s.status === 'covered')
    return {
      basisReleaseId,
      slots: out,
      coveredRequired: covered.length,
      applicableRequired: required.length,
      reuseSufficient: required.length > 0 && covered.length === required.length,
      reusedClaimRefs: [...refs.values()],
    }
  }

  /**
   * 决策：复用足够 → no_change receipt；否则返回 gap report 进入 planning/researching。
   * @returns {{outcome:'reuse_only'|'research', receiptId?:string, gapReport}}
   */
  function decideReuse({ spec, basisReleaseId, runId, idempotencyKey }) {
    const report = gapReport({ spec, basisReleaseId })
    if (!report.reuseSufficient) return { outcome: 'research', gapReport: report }
    const payloadDigest = sha256(JSON.stringify({
      basis_release_id: basisReleaseId,
      slots: report.slots.map(s => ({ slot_id: s.slotId, status: s.status })),
      reused: report.reusedClaimRefs,
    }))
    const receipt = retrieval.noChangeReceipt({
      runId, patchId: spec?.patchId ?? 'patch:genesis',
      basisReleaseId,
      idempotencyKey: idempotencyKey ?? `reuse:${runId}:${basisReleaseId}:${payloadDigest}`,
      payloadDigest,
      reusedClaimRefs: report.reusedClaimRefs,
    })
    return { outcome: 'reuse_only', receiptId: receipt.receiptId, gapReport: report }
  }

  return { slotsOf, gapReport, decideReuse }
}
