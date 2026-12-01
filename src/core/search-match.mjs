// src/core/search-match.mjs — 最小确定性检索（P2a.1 / CC-07）
//
// 目标：让 knowledge_search 的 query 真正参与匹配，而不是只校验「非空」。
// 约束：无外部依赖、无向量库、无模型；同 query 两次结果必须稳定可解释。
//
// 匹配文本 = claim_id + expression 文本/谓词 + 引用实体的 canonical_name
//          + 直接证据原文 + 前提 claim 的递归文本（带环保护）。
// 分数：CJK 二元组 / ASCII 词 权重 2；单字权重 1。命中至少 1 个 token 才返回。

const CJK = /[\u3400-\u9fff]/
const ASCII = /[a-z0-9_:.\-]/

export function tokenize(input) {
  const s = String(input ?? '').normalize('NFKC').toLowerCase()
  const tokens = new Set()
  let buf = ''
  const flush = () => { if (buf) { tokens.add(buf); buf = '' } }
  for (const ch of s) {
    if (ASCII.test(ch)) { buf += ch; continue }
    flush()
  }
  flush()
  // 连续 CJK 段：二元组 + 段本身（单字段保留单字）
  for (const seg of s.match(/[\u3400-\u9fff]+/g) ?? []) {
    if (seg.length === 1) { tokens.add(seg); continue }
    for (let i = 0; i + 1 < seg.length; i++) tokens.add(seg.slice(i, i + 2))
    if (seg.length <= 8) tokens.add(seg)
  }
  return [...tokens].filter(t => t.length > 0)
}

export function scoreText(tokens, text) {
  const hay = String(text ?? '').normalize('NFKC').toLowerCase()
  if (!hay) return { score: 0, matched: [] }
  const matched = []
  let score = 0
  for (const t of tokens) {
    if (!hay.includes(t)) continue
    matched.push(t)
    score += t.length >= 2 ? 2 : 1
  }
  return { score, matched }
}
