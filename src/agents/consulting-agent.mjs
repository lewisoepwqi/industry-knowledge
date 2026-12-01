// src/agents/consulting-agent.mjs — EXP3 §1 只读 Consulting Agent
//
// 纪律：
//   * 仅暴露 5 个只读/草案工具（knowledge_search / knowledge_get / knowledge_coverage /
//     knowledge_reuse / research_request_create）；
//   * 任何写库、发布、公网搜索尝试一律抛 UNAUTHORIZED；
//   * validateConsultingOutput 强制 100% 来源标签 [K]/[I]/[G]/[P]/[H]，拦截假引用与过期引用。

import { createRetrieval } from '../core/retrieval.mjs'
import { createReleaseView } from '../core/release-view.mjs'
import { createReuse } from '../core/reuse.mjs'
import { computeFourCoverages } from '../core/coverage-v3.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

export const CONSULTING_TAGS = Object.freeze(['[K]', '[I]', '[G]', '[P]', '[H]'])

export function createConsultingAgent({
  db,
  workspaceId,
  releaseId,
  closure = () => [],
}) {
  if (!releaseId) throw err('INVALID_ARGUMENT', 'releaseId 必填')
  const view = createReleaseView({ db, workspaceId })
  const retrieval = createRetrieval({ db, workspaceId, closure })
  const reuse = createReuse({ retrieval })

  const state = view.stateAt(releaseId)

  function knowledge_search({ query, scope = null, claimTypes = null, limit = 20 } = {}) {
    return retrieval.search({
      query,
      scope,
      claimTypes,
      limit,
      releaseSelector: { kind: 'exact', value: releaseId },
    })
  }

  function knowledge_get({ claimId } = {}) {
    if (!claimId) throw err('INVALID_ARGUMENT', 'claimId 必填')
    const entry = state.claims[claimId]
    if (!entry || entry.lifecycle_status !== 'published') {
      throw err('NOT_FOUND', `claim ${claimId} 在 release ${releaseId} 中不存在或未发布`)
    }
    const rev = db.prepare(`SELECT claim_type, scope_id, expression_json, derivation_json
                              FROM claim_revisions WHERE claim_id=? AND revision=? AND workspace_id=?`)
      .get(claimId, entry.revision, workspaceId)
    const evidence = db.prepare(`
      SELECT eb.binding_id, eb.evidence_id, eb.relationship, e.original_text, sn.uri, sn.content_hash
        FROM evidence_bindings eb
        JOIN evidence e ON e.evidence_id = eb.evidence_id AND e.workspace_id = eb.workspace_id
        JOIN snapshots sn ON sn.snapshot_id = e.snapshot_id AND sn.workspace_id = e.workspace_id
       WHERE eb.workspace_id=? AND eb.claim_id=? AND eb.claim_revision=?
    `).all(workspaceId, claimId, entry.revision)

    return {
      claimId,
      releaseId,
      revision: entry.revision,
      lifecycleStatus: entry.lifecycle_status,
      claimType: rev?.claim_type ?? null,
      expression: rev ? JSON.parse(rev.expression_json || '{}') : {},
      evidence,
    }
  }

  function knowledge_coverage({ slots = [], scope = null } = {}) {
    return computeFourCoverages({ db, workspaceId, releaseId, slots, scope, closure })
  }

  function knowledge_reuse({ spec } = {}) {
    return reuse.gapReport({ spec, basisReleaseId: releaseId })
  }

  function research_request_create({ title, questions = [], targetScope = {}, gapSlotIds = [] } = {}) {
    if (!title || !Array.isArray(questions) || questions.length === 0) {
      throw err('INVALID_ARGUMENT', 'title 与 questions 必填')
    }
    return {
      draft: true,
      persisted: false,
      trigger_type: 'demand',
      title,
      basis_release_id: releaseId,
      target_scope: targetScope,
      gap_slot_ids: gapSlotIds,
      questions,
    }
  }

  const forbidden = (action) => () => {
    throw err('UNAUTHORIZED', `Consulting Agent 为只读角色，禁止执行 ${action}`)
  }

  return {
    releaseId,
    knowledge_search,
    knowledge_get,
    knowledge_coverage,
    knowledge_reuse,
    research_request_create,
    // 显式禁止写/发布/联网入口
    commit: forbidden('commit'),
    publish: forbidden('publish'),
    web_search: forbidden('web_search'),
    web_fetch: forbidden('web_fetch'),
  }
}

/**
 * 校验 Consulting 输出每条都带合法标签 [K]/[I]/[G]/[P]/[H]，且 [K]/[I] 引用真实有效的已发布 claim。
 */
export function validateConsultingOutput(items = [], { stateAtRelease }) {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, errors: [{ index: -1, reason: 'EMPTY_OUTPUT' }] }
  }
  const errors = []
  const claims = stateAtRelease?.claims ?? {}

  items.forEach((item, index) => {
    if (!CONSULTING_TAGS.includes(item?.tag)) {
      errors.push({ index, reason: 'MISSING_OR_INVALID_TAG', tag: item?.tag ?? null })
      return
    }
    if (item.tag === '[K]') {
      const cid = item.claimId
      const c = cid ? claims[cid] : null
      if (!c) {
        errors.push({ index, reason: 'UNKNOWN_CLAIM_REF', claimId: cid ?? null })
      } else if (c.lifecycle_status !== 'published') {
        errors.push({ index, reason: 'NON_PUBLISHED_CLAIM_REF', claimId: cid, lifecycleStatus: c.lifecycle_status })
      }
    }
    if (item.tag === '[I]') {
      const prem = item.premiseClaimIds
      if (!Array.isArray(prem) || prem.length === 0) {
        errors.push({ index, reason: 'MISSING_PREMISE_REFS' })
      } else {
        for (const pid of prem) {
          const c = claims[pid]
          if (!c || c.lifecycle_status !== 'published') {
            errors.push({ index, reason: 'INVALID_PREMISE_REF', claimId: pid })
          }
        }
      }
    }
  })

  return { ok: errors.length === 0, errors }
}
