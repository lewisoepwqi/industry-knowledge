import { closeSync, openSync, rmSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { bootstrapGenesis, openQueryStore, openStore } from '../core/store.mjs'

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
