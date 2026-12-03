// 纯函数：可被 node --test 直接导入，不依赖 React 或 DOM。

const DIMENSION_KEYS = new Set(['enterprise', 'time', 'business', 'geography', 'product', 'scenario', 'segment', 'industry'])

export function truncate(text, max = 160) {
  const value = String(text ?? '')
  if (value.length <= max) return value
  return value.slice(0, max - 1) + '…'
}

export function formatTime(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return String(iso)
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatCount(n) {
  return typeof n === 'number' ? n.toLocaleString('zh-CN') : '—'
}

export function formatTokens(n) {
  if (typeof n !== 'number') return '—'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

export function diffLabel(status) {
  if (status === 'added') return '本版新增'
  if (status === 'revised') return '本版修订'
  if (status === 'retracted') return '本版撤回'
  if (status === 'disputed') return '存在争议'
  if (status === 'removed') return '本版移除'
  return ''
}

export function dimensionKey(key) {
  return DIMENSION_KEYS.has(key) ? key : 'other'
}

export function scopeEntries(scope) {
  const dimensions = scope?.dimensions ?? {}
  const entries = []
  for (const [key, value] of Object.entries(dimensions)) {
    const values = Array.isArray(value?.values)
      ? value.values
      : Array.isArray(value)
        ? value
        : value == null
          ? []
          : [value]
    if (values.length === 0) continue
    entries.push({ key, labelKey: `dimension.${dimensionKey(key)}`, value: values.map(v => String(v)).join(' / ') })
  }
  const valid = scope?.validTime
  if (valid?.status === 'specified' && valid.valid_from) {
    entries.push({ key: 'validTime', labelKey: 'dimension.validTime', value: valid.valid_to ? `${valid.valid_from} → ${valid.valid_to}` : valid.valid_from })
  } else if (valid?.status === 'unknown') {
    entries.push({ key: 'validTime', labelKey: 'dimension.validTime', valueKey: 'dimension.unspecified' })
  }
  return entries
}

export function reportedTimeOf(claim) {
  return claim?.reportedTime ?? (claim?.scope?.validTime?.status === 'specified' ? claim.scope.validTime.valid_from : null)
}

export function modalityKey(modality) {
  return modality === 'actual' || modality === 'planned' || modality === 'estimated' ? modality : 'other'
}

export function coverageCards(coverages) {
  const rows = [
    ['evidenceCoverage', 'evidence'],
    ['candidateCoverage', 'candidate'],
    ['verifiedCoverage', 'verified'],
    ['publishedCoverage', 'published'],
  ]
  return rows.map(([key, id]) => {
    const item = coverages?.[key] ?? { covered: 0, total: 0 }
    const total = Number(item.total) || 0
    const covered = Number(item.covered) || 0
    return { key: id, covered, total, pct: total > 0 ? Math.round((covered / total) * 100) : 0 }
  })
}

/**
 * 把一段正文切成「普通段 / 命中段」，供 <mark> 渲染；不做 HTML 拼接。
 * 先按原文精确匹配；失败时退化为前 36 个字符的空白压缩匹配（与旧 /ik 行为一致）。
 * @returns {Array<{text: string, mark?: boolean}> | null}
 */
export function highlightSegments(pageText, quote) {
  const text = String(pageText ?? '')
  if (!text) return null
  const needle = String(quote ?? '')
  if (!needle) return [{ text }]
  let index = text.indexOf(needle)
  let matched = needle
  if (index < 0) {
    const compact = needle.replace(/\s+/g, ' ').trim().slice(0, 36)
    if (compact) {
      index = text.indexOf(compact)
      matched = compact
    }
  }
  if (index < 0) return null
  const segments = []
  if (index > 0) segments.push({ text: text.slice(0, index) })
  segments.push({ text: matched, mark: true })
  const rest = text.slice(index + matched.length)
  if (rest) segments.push({ text: rest })
  return segments
}

export function parseJsonSafe(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function describeError(error) {
  const code = error?.code ?? null
  const message = error?.message ?? String(error)
  if (code === 'WORKSPACE_NOT_CONFIGURED') {
    return { code, title: '工作区未配置', detail: message, hint: '在 profile 的 cordis.patch.yml 配置 dsh-ik-host 的 dbPath 后重载。' }
  }
  if (code === 'NOT_FOUND') {
    return { code, title: '数据不存在', detail: message, hint: '检查 dbPath 与 releaseId 是否属于当前 workspace。' }
  }
  if (code === 'NETWORK') {
    return { code, title: '无法连接宿主', detail: message, hint: '确认 Web 服务仍在运行，然后刷新。' }
  }
  return { code, title: '加载失败', detail: message, hint: null }
}
/**
 * 工具结果读取：优先 meta；否则拼 content 文本并尝试 JSON.parse。
 * P0 实测 `block.args` 是 { chunks, sealed }，`block.meta` 可能为 null。
 */
export function parseToolOutput(block) {
  if (!block) return { kind: 'empty' }
  if (block.meta && typeof block.meta === 'object') return { kind: 'object', value: block.meta }
  const content = Array.isArray(block.content) ? block.content : []
  const text = content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('')
  if (text.length === 0) return { kind: 'empty' }
  const parsed = parseJsonSafe(text)
  if (parsed && typeof parsed === 'object') return { kind: 'object', value: parsed }
  return { kind: 'text', text }
}

export function parseToolArgs(block) {
  const chunks = block?.args?.chunks
  if (!Array.isArray(chunks)) return {}
  const parsed = parseJsonSafe(chunks.join(''))
  return parsed && typeof parsed === 'object' ? parsed : {}
}
