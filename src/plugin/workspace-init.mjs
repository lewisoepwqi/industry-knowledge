import { closeSync, existsSync, mkdirSync, openSync, rmSync } from 'node:fs'
import { dirname, isAbsolute, basename, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { bootstrapGenesis, openQueryStore, openStore } from '../core/store.mjs'

function safeProfile(value) {
  const text = String(value ?? 'default').trim()
  if (!text || text === '.' || text === '..') return 'default'
  return text.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function activeProfile({ profile = process.env.DSH_PROFILE, profileDir = process.env.DSH_PROFILE_DIR } = {}) {
  const argv = process.argv ?? []
  const profileFlag = argv.indexOf('--profile')
  if (profileFlag >= 0 && argv[profileFlag + 1]) return safeProfile(argv[profileFlag + 1])
  const home = dshHomePath()
  if (profileDir) {
    const resolved = resolve(profileDir)
    const profilesRoot = resolve(home, 'profiles')
    if (resolved === profilesRoot || resolved.startsWith(`${profilesRoot}/`)) return safeProfile(basename(resolved))
  }
  return safeProfile(profile)
}

/** Stable per-profile default location under the Harness data home. */
export function defaultWorkspacePath(options = {}) {
  return dshHomePath('data', 'industry-knowledge', activeProfile(options), 'knowledge.sqlite')
}

/** Create a workspace, or validate and reuse an existing one without overwriting it. */
export function ensureWorkspace({ dbPath, workspaceId } = {}) {
  if (typeof dbPath !== 'string' || !isAbsolute(dbPath)) {
    throw Object.assign(new Error('SQLite 数据库路径必须是绝对路径'), { code: 'ikConfig/invalid-path' })
  }
  if (typeof workspaceId !== 'string' || workspaceId.trim() === '') {
    throw Object.assign(new Error('工作区 ID 不能为空'), { code: 'ikConfig/invalid-workspace' })
  }
  if (existsSync(dbPath)) {
    const query = openQueryStore(dbPath)
    try {
      const row = query.db.prepare('SELECT workspace_id FROM workspaces WHERE workspace_id=?').get(workspaceId)
      if (!row) throw Object.assign(new Error('数据库中不存在该工作区'), { code: 'ikConfig/workspace-missing' })
      const release = query.db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
      return { ok: true, dbPath, workspaceId, releaseId: release?.release_id ?? 'release:genesis', created: false }
    } finally {
      query.close()
    }
  }
  mkdirSync(dirname(dbPath), { recursive: true })
  return { ...initializeWorkspace({ dbPath, workspaceId }), created: true }
}

/** Create a new workspace database without ever overwriting an existing path. */
export function initializeWorkspace({ dbPath, workspaceId } = {}) {
  if (typeof dbPath !== 'string' || !isAbsolute(dbPath)) {
    throw Object.assign(new Error('SQLite 数据库路径必须是绝对路径'), { code: 'ikConfig/invalid-path' })
  }
  if (typeof workspaceId !== 'string' || workspaceId.trim() === '') {
    throw Object.assign(new Error('工作区 ID 不能为空'), { code: 'ikConfig/invalid-workspace' })
  }
  const suffix = randomUUID()
  let store
  let reserved = false
  try {
    // Reserve the exact filename atomically. openStore() itself is intentionally
    // allowed to open existing databases, so it must not be the overwrite guard.
    const fd = openSync(dbPath, 'wx')
    closeSync(fd)
    reserved = true
    store = openStore(dbPath)
    bootstrapGenesis(store.db, {
      workspaceId,
      taskId: `task:genesis:${suffix}`,
      runId: `run:genesis:${suffix}`,
      now: new Date().toISOString(),
      spec: { original_request: 'Industry knowledge workspace' },
    })
    store.close()
    store = null
    const query = openQueryStore(dbPath)
    query.close()
    return { ok: true, dbPath, workspaceId, releaseId: 'release:genesis' }
  } catch (cause) {
    if (reserved) {
      // Only remove files this invocation created after winning the exclusive
      // reservation. Never follow a caller-supplied existing path.
      for (const path of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
        try { rmSync(path, { force: true }) } catch { /* preserve the original failure */ }
      }
    }
    throw cause
  } finally {
    try { store?.close() } catch { /* ignore cleanup failure */ }
  }
}
