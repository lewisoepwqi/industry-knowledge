import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { defaultWorkspacePath } from './workspace-init.mjs'

export function effectiveConfigPath() {
  return join(dirname(defaultWorkspacePath()), 'effective.json')
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function effectiveConfigHash(value) {
  return createHash('sha256').update(stableJson(value)).digest('hex')
}

/** Returns null when missing, or { corrupt: true } when the file cannot be trusted. */
export function readEffectiveConfig(path = effectiveConfigPath()) {
  if (!existsSync(path)) return null
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    if (data?.schemaVersion !== 2 || typeof data.dbPath !== 'string' || typeof data.workspaceId !== 'string') {
      return { corrupt: true, path }
    }
    if (!['ready', 'disabled', 'error'].includes(data.state)) return { corrupt: true, path }
    return { ...data, corrupt: false, path, contentHash: effectiveConfigHash(data) }
  } catch {
    return { corrupt: true, path }
  }
}

function acquireLock(lockPath, timeoutMs = 10_000) {
  const started = Date.now()
  for (;;) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600)
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }))
      closeSync(fd)
      return
    } catch (cause) {
      if (cause?.code !== 'EEXIST') throw cause
      let stale = false
      try {
        stale = Date.now() - statSync(lockPath).mtimeMs > timeoutMs
      } catch { /* disappeared */ }
      if (stale) {
        try { rmSync(lockPath, { force: true }) } catch { /* retry */ }
        continue
      }
      if (Date.now() - started > timeoutMs) {
        throw Object.assign(new Error('配置文件正被另一个进程写入'), { code: 'ikConfig/effective-lock-timeout' })
      }
      // Host startup is synchronous here; spin briefly rather than sleeping the process.
      const until = Date.now() + 25
      while (Date.now() < until) { /* bounded spin */ }
    }
  }
}

/**
 * Publish the Host's effective target for read-only roles. Only Host should call
 * this. Readers detect changes by content hash, not only by generation.
 */
export function writeEffectiveConfig({ dbPath, workspaceId, releaseSelector = 'latest', state = 'ready' }, path = effectiveConfigPath()) {
  const dir = dirname(path)
  mkdirSync(dir, { recursive: true })
  const lockPath = `${path}.lock`
  acquireLock(lockPath)
  try {
    const previous = readEffectiveConfig(path)
    const generation = Number(previous?.corrupt ? 0 : previous?.generation ?? 0) + 1
    const payload = {
      schemaVersion: 2,
      generation,
      state,
      dbPath: resolve(dbPath),
      workspaceId,
      releaseSelector: releaseSelector ?? 'latest',
      updatedAt: new Date().toISOString(),
    }
    const temp = `${path}.tmp-${process.pid}-${Date.now()}`
    writeFileSync(temp, JSON.stringify(payload), { mode: 0o600 })
    renameSync(temp, path)
    return readEffectiveConfig(path)
  } finally {
    try { rmSync(lockPath, { force: true }) } catch { /* ignore */ }
  }
}

/** Record that the Host is disabled or failed, so readers stop using a stale target. */
export function markEffectiveUnavailable(state, detail = {}, path = effectiveConfigPath()) {
  const previous = readEffectiveConfig(path)
  const dbPath = previous?.corrupt ? '' : previous?.dbPath ?? ''
  return writeEffectiveConfig({
    dbPath: dbPath || join(dirname(path), 'knowledge.sqlite'),
    workspaceId: previous?.corrupt ? 'workspace:default' : previous?.workspaceId ?? 'workspace:default',
    releaseSelector: previous?.corrupt ? 'latest' : previous?.releaseSelector ?? 'latest',
    state,
    ...detail,
  }, path)
}
