// 右栏页签的宿主布局只持久化 tab 记录、不持久化 open 时传入的参数。
// 因此把「tab → 最近一次 claim」记在 localStorage，恢复后再读一次。
const STORAGE_KEY = 'dsh-ik.claim-tab-bindings.v1'
const MAX_ENTRIES = 50

function readAll() {
  if (typeof localStorage === 'undefined') return {}
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function readBinding(tabId) {
  if (!tabId) return null
  const row = readAll()[tabId]
  return row && typeof row.claimId === 'string' ? row : null
}

export function writeBinding(tabId, { claimId, releaseId }) {
  if (!tabId || typeof claimId !== 'string' || claimId.length === 0) return
  if (typeof localStorage === 'undefined') return
  const all = readAll()
  all[tabId] = { claimId, releaseId: releaseId ?? null, at: Date.now() }
  const entries = Object.entries(all)
  if (entries.length > MAX_ENTRIES) {
    entries.sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0))
    for (const [key] of entries.slice(MAX_ENTRIES)) delete all[key]
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // 隐私模式或配额满：绑定丢失只影响刷新恢复，不影响当前页。
  }
}