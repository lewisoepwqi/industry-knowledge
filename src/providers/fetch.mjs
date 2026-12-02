// src/providers/fetch.mjs — P3a-03 受控 Fetch Provider + 原文快照
//
// 纪律：
//   * 校验协议（http/https）与域名 allowlist；
//   * 失败分类记录（TRANSIENT_PROVIDER_ERROR / UNAUTHORIZED / DEADLINE_EXCEEDED / UNSUPPORTED_MIME），不静默；
//   * 内容寻址写入 artifactStore（先落盘再写 snapshots）；计算正文 UTF-8 sha256。

import { isIP } from 'node:net'
import { requestPublicDocument, publicAddress } from './http-transport.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { parsePdfBuffer, parseHtml } from './parser.mjs'
import { permitsLocalCopy } from '../core/evidence-access.mjs'
import { appendEvent } from '../core/store.mjs'

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })
const sha256 = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex')

function parseUrl(raw) {
  try { return new URL(raw) } catch { return null }
}

function domainAllowed(host, allowlist) {
  if (!host) return false
  const h = host.toLowerCase()
  return allowlist.some(d => {
    const norm = String(d).toLowerCase()
    return h === norm || h.endsWith('.' + norm)
  })
}

export function createFetchProvider({
  db,
  workspaceId,
  runId,
  artifactStore,
  budget = null,
  allowlist = [],
  transport = requestPublicDocument,
  timeoutMs = 15000,
  maxBytes = 16 * 1024 * 1024,
  parser = { parsePdfBuffer, parseHtml },
  clock = () => new Date().toISOString(),
}) {
  async function fetch({ sourceId, url, unitId = null, rightsSnapshot = {}, sourceMeta = null, idempotencyKey = null } = {}) {
    if (!sourceId || !url) throw err('INVALID_ARGUMENT', 'sourceId 与 url 必填')
    const u = parseUrl(url)
    if (!u || !['http:', 'https:'].includes(u.protocol)) {
      appendEvent(db, {
        workspaceId, runId, unitId, eventType: 'fetch_rejected', actor: 'core', actorType: 'system',
        payload: { sourceId, url, reason: 'INVALID_PROTOCOL' }, now: clock(),
      })
      throw err('UNAUTHORIZED', `不支持的协议: ${url}`)
    }
    if (!domainAllowed(u.hostname, allowlist) || u.username || u.password || u.port ||
        u.hostname.includes(':') || (isIP(u.hostname) && !publicAddress(u.hostname))) {
      appendEvent(db, {
        workspaceId, runId, unitId, eventType: 'fetch_rejected', actor: 'core', actorType: 'system',
        payload: { sourceId, url, host: u.hostname, reason: 'DOMAIN_NOT_ALLOWED' }, now: clock(),
      })
      throw err('UNAUTHORIZED', `域名 ${u.hostname} 不在 allowlist 内`)
    }
    if (typeof transport !== 'function') {
      throw err('PROVIDER_UNAVAILABLE', 'fetch transport 未配置')
    }

    if (!permitsLocalCopy(rightsSnapshot) || (sourceMeta && !permitsLocalCopy(sourceMeta.rights ?? rightsSnapshot))) {
      throw err('UNAUTHORIZED', '抓取需有明确的来源及快照原件保存权限')
    }
    const now = clock()
    if (sourceMeta) {
      db.prepare(`INSERT OR IGNORE INTO sources(source_id,workspace_id,source_family_id,publisher,origin,role,canonical_uri,rights_json,independence_note,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?)`)
        .run(
          sourceId,
          workspaceId,
          sourceMeta.sourceFamilyId ?? `fam:${sourceId}`,
          sourceMeta.publisher ?? null,
          sourceMeta.origin ?? 'public',
          sourceMeta.role ?? 'primary',
          url,
          JSON.stringify(sourceMeta.rights ?? rightsSnapshot ?? {}),
          sourceMeta.independenceNote ?? null,
          now,
        )
    }

    const source = db.prepare('SELECT rights_json FROM sources WHERE source_id=? AND workspace_id=?')
      .get(sourceId, workspaceId)
    if (!source || !permitsLocalCopy(JSON.parse(source.rights_json))) {
      throw err('UNAUTHORIZED', '抓取需有明确的来源及快照原件保存权限')
    }

    let ledgerId = null
    if (budget) {
      const reserved = budget.reserve({
        runId,
        unitId,
        subject: 'fetch',
        amount: 1,
        callKey: `fetch:${runId}:${sourceId}:${idempotencyKey ?? sha256(u.href)}`,
      })
      if (reserved.replayed) throw err('PROVIDER_RECONCILIATION_REQUIRED', '同键抓取已有账本记录，需先核对快照和用量', {
        ledgerId: reserved.ledgerId,
      })
      ledgerId = reserved.ledgerId
    }

    let resp
    let timer
    const controller = new AbortController()
    try {
      resp = await Promise.race([
        Promise.resolve().then(() => transport(u.href, { signal: controller.signal, maxBytes })),
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => {
            const failure = err('DEADLINE_EXCEEDED', 'fetch deadline exceeded')
            reject(failure)
            controller.abort(failure)
          }, timeoutMs)
        }),
      ])
      if (resp?.status >= 300 && resp.status < 400) throw err('UNAUTHORIZED', 'HTTP redirects denied', { httpStatus: resp.status })
      if (Buffer.byteLength(resp?.body ?? '') > maxBytes) throw err('RESPONSE_TOO_LARGE', 'Response exceeds configured byte limit')
    } catch (e) {
      const code = e?.code ?? 'TRANSIENT_PROVIDER_ERROR'
      appendEvent(db, {
        workspaceId, runId, unitId, eventType: 'fetch_failed', actor: 'core', actorType: 'system',
        payload: { sourceId, url, errorCode: code, message: String(e?.message ?? e).slice(0, 200) }, now,
      })
      if (budget && ledgerId) {
        try { budget.settle({ ledgerId, actualAmount: 1, usageKnown: false }) } catch { /* ignore */ }
      }
      throw err(code, `fetch 失败: ${e?.message ?? e}`, { httpStatus: e?.httpStatus })
    } finally {
      clearTimeout(timer)
    }

    if (resp?.status && resp.status >= 400) {
      const code = resp.status === 403 || resp.status === 401 ? 'UNAUTHORIZED'
        : resp.status === 408 || resp.status === 504 ? 'DEADLINE_EXCEEDED'
          : 'TRANSIENT_PROVIDER_ERROR'
      appendEvent(db, {
        workspaceId, runId, unitId, eventType: 'fetch_failed', actor: 'core', actorType: 'system',
        payload: { sourceId, url, httpStatus: resp.status, errorCode: code }, now,
      })
      if (budget && ledgerId) {
        try { budget.settle({ ledgerId, actualAmount: 1, usageKnown: true }) } catch { /* ignore */ }
      }
      throw err(code, `HTTP ${resp.status} for ${url}`, { httpStatus: resp.status })
    }

    const mime = String(resp?.mime ?? 'text/html').split(';')[0].trim().toLowerCase()
    const rawBuf = Buffer.isBuffer(resp?.body) ? resp.body : Buffer.from(String(resp?.body ?? ''), 'utf8')

    let parsed
    if (mime === 'application/pdf') {
      parsed = parser.parsePdfBuffer(rawBuf)
    } else if (mime === 'text/html' || mime === 'application/xhtml+xml') {
      parsed = parser.parseHtml(rawBuf.toString('utf8'))
    } else if (mime.startsWith('text/')) {
      const txt = rawBuf.toString('utf8')
      parsed = { ok: true, mime, parserName: 'plain-text', parserVersion: '1.0.0', textAvailable: txt.trim().length > 0, requiresVisualReview: false, fullText: txt }
    } else {
      appendEvent(db, {
        workspaceId, runId, unitId, eventType: 'fetch_failed', actor: 'core', actorType: 'system',
        payload: { sourceId, url, mime, errorCode: 'UNSUPPORTED_MIME' }, now,
      })
      if (budget && ledgerId) {
        try { budget.settle({ ledgerId, actualAmount: 1, usageKnown: true }) } catch { /* ignore */ }
      }
      throw err('UNSUPPORTED_MIME', `不支持的内容类型: ${mime}`)
    }

    if (!parsed.ok) {
      appendEvent(db, {
        workspaceId, runId, unitId, eventType: 'fetch_parse_failed', actor: 'core', actorType: 'system',
        payload: { sourceId, url, mime, errorCode: parsed.errorCode }, now,
      })
      if (budget && ledgerId) {
        try { budget.settle({ ledgerId, actualAmount: 1, usageKnown: true }) } catch { /* ignore */ }
      }
      throw err(parsed.errorCode ?? 'PARSE_FAILED', `解析失败: ${parsed.errorCode}`)
    }

    const artId = `art:snap:${randomUUID()}`
    const stored = artifactStore.putArtifact({
      artifactId: artId,
      artifactType: 'source_snapshot',
      stage: 'researching',
      unitId,
      payload: rawBuf,
      payloadMime: mime,
      producer: { role: 'fetch_provider', url },
    })

    const textHash = sha256(Buffer.from(parsed.fullText ?? '', 'utf8'))
    const snapshotId = `snap:${randomUUID()}`
    db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,uri,published_at,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,blob_id,rights_snapshot_json,text_available)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        snapshotId,
        workspaceId,
        sourceId,
        url,
        resp?.publishedAt ?? null,
        now,
        textHash,
        mime,
        parsed.parserName ?? 'unknown',
        parsed.parserVersion ?? '1.0.0',
        stored.payloadRef,
        stored.blobId,
        JSON.stringify(rightsSnapshot ?? {}),
        parsed.textAvailable ? 1 : 0,
      )

    if (budget && ledgerId) {
      budget.settle({ ledgerId, actualAmount: 1, usageKnown: true })
    }

    return {
      snapshotId,
      blobId: stored.blobId,
      contentHash: textHash,
      rawHash: sha256(rawBuf),
      parsedHash: textHash,
      mime,
      storageRef: stored.payloadRef,
      textAvailable: Boolean(parsed.textAvailable),
      requiresVisualReview: Boolean(parsed.requiresVisualReview),
      parsed,
    }
  }

  return { fetch }
}
