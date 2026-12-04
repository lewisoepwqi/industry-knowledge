// 纯函数：待审核队列的归一化、分组与推进规则。可被 node --test 直接导入，不依赖 React/DOM。
//
// AI-native 减负原则：
//   * 一次只聚焦一条草稿，而不是 N 张平铺卡片；
//   * 「原文已命中」的条目可以整组一键签字，人只处理需要判断的例外；
//   * 所有规则确定性可回放，便于测试。

/** 把研究结果里的 claims 归一化成队列条目（保持输入顺序、去重）。 */
export function normalizeQueue(claims) {
  if (!Array.isArray(claims)) return []
  const seen = new Set()
  const items = []
  for (const claim of claims) {
    const claimId = claim?.claimId
    if (typeof claimId !== 'string' || !claimId || seen.has(claimId)) continue
    seen.add(claimId)
    items.push({
      claimId,
      statement: String(claim.statement ?? ''),
      quote: String(claim.quote ?? ''),
      sourceUrl: typeof claim.sourceUrl === 'string' ? claim.sourceUrl : '',
      sourceTitle: String(claim.sourceTitle ?? ''),
      evidenceId: typeof claim.evidenceId === 'string' ? claim.evidenceId : '',
      quoteVerified: Boolean(claim.quoteVerified),
      lifecycleStatus: claim.lifecycleStatus ?? 'pending_review',
    })
  }
  return items
}

/**
 * 按「机器是否已核对过原文」分组。
 * checkedIds: Set<claimId>，由调用方根据 evidence page API 的 verified 结果填充。
 * ready = 引文已在快照中命中，可批量签字；attention = 未命中/缺证据/尚未核验，需逐条看。
 */
export function partitionQueue(items, checkedIds = new Set()) {
  const ready = []
  const attention = []
  for (const item of items) {
    if (item.lifecycleStatus !== 'pending_review') continue
    ;(checkedIds.has(item.claimId) ? ready : attention).push(item)
  }
  return { ready, attention }
}

/**
 * 生成批量签字计划：只包含仍处 pending_review 且未被本轮决策覆盖的 id。
 * decisions: { [claimId]: 'approve' | 'reject' | 'skip' }
 */
export function planBatchApprove(items, decisions = {}) {
  return items
    .filter(item => item.lifecycleStatus === 'pending_review' && !decisions[item.claimId])
    .map(item => item.claimId)
}

/** 队列进度：done 含 approve/reject/skip；remaining 是尚未处理的 pending 条目数。 */
export function queueProgress(items, decisions = {}) {
  const pending = items.filter(item => item.lifecycleStatus === 'pending_review')
  const done = pending.filter(item => decisions[item.claimId]).length
  return { total: pending.length, done, remaining: pending.length - done }
}

/**
 * 焦点推进：从 currentIndex 出发找下一条未决策的 pending 条目。
 * direction: +1 向后 / -1 向前；到边界时回绕到另一端；没有可聚焦项返回 null。
 */
export function nextFocusIndex(items, decisions, currentIndex, direction = 1) {
  const indexes = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.lifecycleStatus === 'pending_review' && !decisions[item.claimId])
    .map(({ index }) => index)
  if (indexes.length === 0) return null
  if (direction > 0) return indexes.find(index => index > currentIndex) ?? indexes[0]
  return [...indexes].reverse().find(index => index < currentIndex) ?? indexes[indexes.length - 1]
}

/** 本轮审核是否产生了真实决定。跳过不算审核完成。 */
export function reviewCompletion(decisions = {}) {
  const values = Object.values(decisions)
  const approved = values.filter(value => value === 'approve').length
  const rejected = values.filter(value => value === 'reject').length
  const skipped = values.filter(value => value === 'skip').length
  return { approved, rejected, skipped, complete: approved + rejected > 0 }
}

/** 从 URL 提取可读的来源标签（hostname + 末段路径），失败时退回截断原串。 */
export function sourceLabel(url) {
  const value = String(url ?? '')
  if (!value) return ''
  try {
    const parsed = new URL(value)
    const host = parsed.hostname.replace(/^www\./, '')
    const last = parsed.pathname.split('/').filter(Boolean).pop()
    return last ? `${host} · ${decodeURIComponent(last).slice(0, 40)}` : host
  } catch {
    return value.slice(0, 60)
  }
}
