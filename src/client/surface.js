import { useEffect, useState } from 'react'

// 跨座位的最小导航状态：工具卡/右栏要求"在主面板打开某条主张"时，
// 主面板下次挂载（或已挂载）读取一次。刻意不做成 DOM 事件或全局总线。
let pendingClaimId = null
const listeners = new Set()

export function setPendingClaim(claimId) {
  if (typeof claimId !== 'string' || claimId.length === 0) return
  pendingClaimId = claimId
  for (const listener of listeners) listener()
}

export function takePendingClaim() {
  const value = pendingClaimId
  pendingClaimId = null
  return value
}

const ARTIFACT_BINDING_KEY = 'dsh-ik.artifact-tab-bindings.v1'
const LATEST_ARTIFACT_KEY = 'dsh-ik.latest-artifact.v1'
const FOLLOW_KEY = 'dsh-ik.artifact-auto-follow.v1'
const AUTO_OPEN_KEY = 'dsh-ik.artifact-auto-opened.v1'

function storageGet(storage, key) {
  try { return storage?.getItem(key) ?? null } catch { return null }
}

function storageSet(storage, key, value) {
  try { storage?.setItem(key, value) } catch { /* storage is optional */ }
}

export function readArtifactBinding(tabId) {
  try {
    const row = JSON.parse(storageGet(globalThis.localStorage, ARTIFACT_BINDING_KEY) ?? '{}')?.[tabId]
    return row && typeof row.kind === 'string' ? row : null
  } catch { return null }
}

export function writeArtifactBinding(tabId, artifact) {
  if (!tabId || !artifact || typeof artifact.kind !== 'string') return
  try {
    const all = JSON.parse(storageGet(globalThis.localStorage, ARTIFACT_BINDING_KEY) ?? '{}') ?? {}
    all[tabId] = { ...artifact, at: Date.now() }
    const entries = Object.entries(all).sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0))
    storageSet(globalThis.localStorage, ARTIFACT_BINDING_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, 50))))
  } catch { /* storage is optional */ }
  storageSet(globalThis.localStorage, LATEST_ARTIFACT_KEY, JSON.stringify(artifact))
}

export function readArtifact(tabId) {
  const binding = readArtifactBinding(tabId)
  if (binding) return binding
  try { return JSON.parse(storageGet(globalThis.localStorage, LATEST_ARTIFACT_KEY) ?? 'null') } catch { return null }
}

export function readAutoFollow() {
  return storageGet(globalThis.localStorage, FOLLOW_KEY) !== 'false'
}

export function writeAutoFollow(enabled) {
  storageSet(globalThis.localStorage, FOLLOW_KEY, String(Boolean(enabled)))
}

export function wasArtifactAutoOpened(key) {
  try {
    const all = JSON.parse(storageGet(globalThis.sessionStorage, AUTO_OPEN_KEY) ?? '[]')
    return Array.isArray(all) && all.includes(key)
  } catch { return false }
}

export function markArtifactAutoOpened(key) {
  try {
    const all = JSON.parse(storageGet(globalThis.sessionStorage, AUTO_OPEN_KEY) ?? '[]')
    const entries = Array.isArray(all) ? all : []
    entries.push(key)
    storageSet(globalThis.sessionStorage, AUTO_OPEN_KEY, JSON.stringify(entries.slice(-500)))
  } catch { /* storage is optional */ }
}

export function usePendingClaim() {
  const [value, setValue] = useState(() => takePendingClaim())
  useEffect(() => {
    const listener = () => setValue(takePendingClaim())
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [])
  return value
}