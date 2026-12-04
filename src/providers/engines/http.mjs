// src/providers/engines/http.mjs — shared JSON-over-POST helper for search engines.
//
// Every engine adapter calls through here so timeout, cancellation, HTTP status
// mapping, and response-size discipline stay identical across vendors. Errors
// carry a stable `code` and the engine id; no credential is ever echoed back.

const DEFAULT_TIMEOUT_MS = 8_000
const MAX_RESPONSE_CHARS = 2 * 1024 * 1024

export class EngineError extends Error {
  constructor(code, message, { engine = null, status = null, retryable = false, cause = null } = {}) {
    super(message, cause ? { cause } : undefined)
    this.name = 'EngineError'
    this.code = code
    this.engine = engine
    this.status = status
    this.retryable = retryable
  }
}

function httpCode(status) {
  if (status === 401 || status === 403) return 'ENGINE_UNAUTHORIZED'
  if (status === 429) return 'ENGINE_RATE_LIMITED'
  if (status === 432 || status === 433) return 'ENGINE_QUOTA_EXCEEDED'
  if (status === 400 || status === 422) return 'ENGINE_INVALID_REQUEST'
  if (status >= 500) return 'ENGINE_UNAVAILABLE'
  return 'ENGINE_BAD_STATUS'
}

function errorDetail(payload) {
  const detail = payload?.detail
  const message = typeof detail === 'string'
    ? detail
    : (typeof detail?.error === 'string' ? detail.error : null)
      ?? payload?.error?.message
      ?? payload?.error
      ?? payload?.message
      ?? ''
  return String(message).replace(/\s+/g, ' ').slice(0, 300)
}

/**
 * POST a JSON body and parse a JSON response.
 *
 * @param {object} options
 * @param {string} options.engine stable engine id used in errors
 * @param {string} options.url absolute endpoint
 * @param {Record<string,string>} options.headers
 * @param {unknown} options.body
 * @param {number} [options.timeoutMs]
 * @param {AbortSignal} [options.signal] caller cancellation
 * @param {typeof fetch} [options.fetchImpl] injectable for tests
 */
export async function postJson({
  engine,
  url,
  headers = {},
  body,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof fetchImpl !== 'function') {
    throw new EngineError('ENGINE_UNAVAILABLE', `${engine}: 当前运行环境没有可用的 fetch`, { engine })
  }
  let parsedUrl
  try { parsedUrl = new URL(url) } catch { parsedUrl = null }
  if (!parsedUrl || !['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new EngineError('ENGINE_INVALID_CONFIG', `${engine}: 搜索地址必须是 http(s) URL`, { engine })
  }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, Math.max(1, timeoutMs))
  const forwardAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', forwardAbort, { once: true })
  }

  try {
    const response = await fetchImpl(parsedUrl.toString(), {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body ?? {}),
      signal: controller.signal,
    })
    const text = await response.text()
    if (text.length > MAX_RESPONSE_CHARS) {
      throw new EngineError('ENGINE_BAD_RESPONSE', `${engine}: 响应超过 ${MAX_RESPONSE_CHARS} 字符上限`, { engine })
    }
    let payload = null
    if (text.trim() !== '') {
      try { payload = JSON.parse(text) } catch {
        throw new EngineError('ENGINE_BAD_RESPONSE', `${engine}: 响应不是合法 JSON`, { engine, status: response.status })
      }
    }
    if (!response.ok) {
      const detail = errorDetail(payload)
      throw new EngineError(httpCode(response.status), `${engine}: HTTP ${response.status}${detail ? ` — ${detail}` : ''}`, {
        engine,
        status: response.status,
        retryable: response.status === 429 || response.status >= 500,
      })
    }
    return payload
  } catch (error) {
    if (error instanceof EngineError) throw error
    if (signal?.aborted) {
      throw new EngineError('ENGINE_ABORTED', `${engine}: 搜索已取消`, { engine })
    }
    if (timedOut) {
      throw new EngineError('ENGINE_TIMEOUT', `${engine}: 搜索超时（${timeoutMs}ms）`, { engine, retryable: true })
    }
    throw new EngineError('ENGINE_UNAVAILABLE', `${engine}: 网络请求失败 — ${String(error?.message ?? error)}`, {
      engine,
      retryable: true,
      cause: error,
    })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', forwardAbort)
  }
}
