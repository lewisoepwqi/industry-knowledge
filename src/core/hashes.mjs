// src/core/hashes.mjs — P2a-02 哈希与规范化（唯一权威：spec/v1/contracts/hashes.md）
//
// RFC 8785 JCS + 本项目 profile：整数原样；非整数必须 {"$dec":"..."}（禁止浮点序列化）；
// 对象键 UTF-16 码元升序；数组保序；null ≠ 缺失；UTF-8 输出。
// 分域哈希 H(domain, value) 防止跨用途互换。投影清单严格按 hashes.md §3。
// 纪律：无第三方依赖；与 §6 参考实现一致；固定向量 TV1–TV8 由 L0-HASH-T1 逐字校验。

import { createHash } from 'node:crypto'

const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex')

/** 规范序列化（hashes.md §1/§6）。非整数 number 抛错（必须用 $dec）。 */
export function canon(v) {
  if (v === null) return 'null'
  const t = typeof v
  if (t === 'string') return JSON.stringify(v)
  if (t === 'boolean') return v ? 'true' : 'false'
  if (t === 'number') {
    if (!Number.isInteger(v)) throw new Error('非整数必须用 {"$dec":"..."} 表达（禁止隐式浮点）')
    return String(v)
  }
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'
  const keys = Object.keys(v).sort() // UTF-16 码元序
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
}

/** 分域哈希（hashes.md §2）。domain ∈ {artifact,patch,op,dependency,subset,scope,policy,manifest,prompt,receipt}（+test 向量）。 */
export function H(domain, value) {
  const bytes = Buffer.from('dsh-ik:v1:' + domain + '\0' + canon(value), 'utf8')
  return 'sha256:' + sha256Hex(bytes)
}

const byOpId = (ops) => [...ops].sort((a, b) => (a.op_id < b.op_id ? -1 : a.op_id > b.op_id ? 1 : 0))

/** content_hash（§3.1）：payload 原始字节，不重新序列化；排除 created_at/run_id/attempt/producer/路径。 */
export function contentHash(payloadBytes, payloadMime, sizeBytes) {
  const bytes = Buffer.isBuffer(payloadBytes) ? payloadBytes : Buffer.from(payloadBytes)
  return H('artifact', { bytes_sha256: sha256Hex(bytes), payload_mime: payloadMime, size_bytes: sizeBytes })
}

/** op.payload_hash（§3.2）。 */
export function opPayloadHash(payload) {
  return H('op', payload)
}

/** patch_hash（§3.2）：op 按 op_id 字典序排序；排除 created_at/frozen_at/run_id/parent_patch_id/conflict_report_id。 */
export function patchHash(patch) {
  return H('patch', {
    patch_id: patch.patch_id,
    base_release_id: patch.base_release_id,
    schema_version: patch.schema_version,
    ontology_version: patch.ontology_version,
    predicate_registry_version: patch.predicate_registry_version,
    policy_hash: patch.policy_hash,
    release_kind: patch.release_kind,
    operations: byOpId(patch.operations ?? []).map(o => ({
      op_id: o.op_id, kind: o.kind, target_id: o.target_id,
      expected_revision: o.expected_revision, payload_hash: o.payload_hash,
      depends_on_op_ids: o.depends_on_op_ids,
    })),
    dependencies: patch.dependencies ?? [],
  })
}

/** approved_subset_hash（§3.3）：排除 verdict/decision 顺序、审核时间、审核人。 */
export function approvedSubsetHash({ patch_hash, base_release_id, policy_hash, approved }) {
  return H('subset', {
    patch_hash, base_release_id, policy_hash,
    approved: byOpId(approved ?? []).map(o => ({ op_id: o.op_id, payload_hash: o.payload_hash })),
  })
}

/**
 * dependency_hash（§3.4）：审核复用 / WF14。
 * 包含语义身份与有效期（valid_time/effective_*）；排除治理状态（status/maturity/published_release_id）
 * 与 created_at/research_run_id/notes/审核人/verdict。
 */
export function dependencyHash(claim) {
  const vt = claim.scope?.valid_time ?? null
  const lc = claim.lifecycle ?? {}
  const dv = claim.derivation ?? {}
  return H('dependency', {
    claim_id: claim.claim_id,
    revision: claim.revision,
    claim_type: claim.claim_type,
    polarity: claim.polarity,
    modality: claim.modality,
    causal_claim: claim.causal_claim,
    expression: claim.expression,
    scope_id: claim.scope_id,
    scope_hash: claim.scope_hash,
    scope_valid_time: vt ? { status: vt.status, valid_from: vt.valid_from, valid_to: vt.valid_to, knowledge_cutoff: vt.knowledge_cutoff } : null,
    lifecycle_effective_from: lc.effective_from ?? null,
    lifecycle_effective_to: lc.effective_to ?? null,
    evidence_bindings: (claim.evidence_bindings ?? []).map(b => ({
      binding_id: b.binding_id, revision: b.revision, evidence_id: b.evidence_id,
      relationship: b.relationship, directness: b.directness, scope_match: b.scope_match,
      snapshot_content_hash: b.snapshot_content_hash,
    })),
    derivation_method: dv.method ?? null,
    derivation_premises: (dv.premises ?? []).map(p => ({ claim_id: p.claim_id, revision: p.revision, dependency_hash: p.dependency_hash })),
    derivation_inference_id: dv.inference_id ?? null,
    derivation_generalization_warrant: dv.generalization_warrant ?? null,
    statistical_basis: claim.statistical_basis ?? null,
    normative_basis: claim.normative_basis ?? null,
    ontology_version: claim.ontology_version,
    predicate_registry_version: claim.predicate_registry_version,
  })
}

/** scope_hash（§4）：H("scope", scope 去掉 scope_id)。 */
export function scopeHash(scope) {
  const { scope_id, ...rest } = scope
  return H('scope', rest)
}

/** policy_hash（§4）：内容寻址，任一规则变化 → hash 必变。 */
export function policyHash(policyDoc) {
  return H('policy', policyDoc)
}
