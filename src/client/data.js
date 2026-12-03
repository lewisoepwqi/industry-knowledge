import { useEffect, useState } from 'react'

export class ApiError extends Error {
  constructor(message, { code = 'HTTP', status = 0 } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

export async function api(path, signal) {
  let response
  try {
    response = await fetch(path, { signal, headers: { accept: 'application/json' } })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(String(error?.message ?? error), { code: 'NETWORK' })
  }
  let body = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    throw new ApiError(body?.message ?? body?.error ?? `HTTP ${response.status}`, {
      code: body?.error ?? `HTTP_${response.status}`,
      status: response.status,
    })
  }
  return body
}

export async function postJson(path, payload) {
  let response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch (error) {
    throw new ApiError(String(error?.message ?? error), { code: 'NETWORK' })
  }
  let body = null
  try { body = await response.json() } catch { body = null }
  if (!response.ok) {
    throw new ApiError(body?.message ?? body?.error ?? `HTTP ${response.status}`, {
      code: body?.error ?? `HTTP_${response.status}`,
      status: response.status,
    })
  }
  return body
}

/**
 * 读一个只读端点。path 变化即重新请求；`token` 变化用于手动刷新。
 * 组件卸载或 path 变化时中止旧请求，避免旧响应覆盖新状态。
 */
export function useJson(path, { enabled = true, token = 0 } = {}) {
  const [state, setState] = useState({ loading: enabled, refreshing: false, data: null, error: null })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!enabled || !path) {
      setState({ loading: false, refreshing: false, data: null, error: null })
      return undefined
    }
    let alive = true
    const controller = new AbortController()
    setState({ loading: true, refreshing: false, data: null, error: null })
    api(path, controller.signal)
      .then(data => {
        if (alive) setState({ loading: false, refreshing: false, data, error: null })
      })
      .catch(error => {
        if (!alive || controller.signal.aborted) return
        setState({ loading: false, refreshing: false, data: null, error })
      })
    return () => {
      alive = false
      controller.abort()
    }
  }, [path, enabled, token, version])

  return [state, () => setVersion(v => v + 1)]
}

export function buildClaimsPath({ releaseId, compareReleaseId, entityId, query, claimId, includePending }) {
  const params = new URLSearchParams()
  if (releaseId) params.set('releaseId', releaseId)
  if (compareReleaseId) params.set('compareReleaseId', compareReleaseId)
  if (entityId) params.set('entityId', entityId)
  if (query) params.set('q', query)
  if (claimId) params.set('claimId', claimId)
  if (includePending) params.set('includePending', 'true')
  const suffix = params.toString()
  return '/api/ik/claims' + (suffix ? `?${suffix}` : '')
}

export function evidencePagePath(evidenceId) {
  return `/api/ik/evidence/${encodeURIComponent(evidenceId)}/page`
}

export function evidencePdfPath(evidenceId) {
  return `/api/ik/evidence/${encodeURIComponent(evidenceId)}/pdf`
}