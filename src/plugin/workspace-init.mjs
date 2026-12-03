import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { dirname, isAbsolute, basename, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import {
  LATEST_VERSION,
  applyMigrationsInTransaction,
  bootstrapGenesis,
  migrateExclusive,
  openQueryStore,
  prepareConnection,
} from '../core/store.mjs'

const ACTIVE_RUN_STATES = [
  'created', 'scoping', 'checking_existing', 'planning', 'researching',
  'compiling', 'verifying', 'assessing', 'committing',
]
const REQUIRED_TABLES = [
  'workspaces', 'tasks', 'research_specs', 'runs', 'patches', 'releases',
  'current_release', 'claims', 'scopes', 'sources', 'snapshots', 'evidence',
]

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })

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

export function initMarkerPath(dbPath) {
  return `${dbPath}.init.json`
}

export function maintenanceErrorPath(dbPath) {
  return `${dbPath}.maintenance-error.json`
}

function spin(ms) {
  const until = Date.now() + ms
  while (Date.now() < until) { /* bounded wait for another initializer */ }
}

function waitForReady(dbPath, workspaceId, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const info = inspectStore(dbPath)
    if (info.state === 'ok' && info.workspaces.includes(workspaceId) && info.currentRelease[workspaceId]) return info
    if (Date.now() >= deadline) return info
    spin(50)
  }
}

function isManagedDefaultPath(dbPath) {
  try {
    return resolve(dbPath) === resolve(defaultWorkspacePath())
  } catch {
    return false
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function initMarkerMatches(dbPath) {
  const marker = readJson(initMarkerPath(dbPath))
  if (!marker) return false
  try {
    const stat = statSync(dbPath)
    return marker.path === resolve(dbPath) && marker.dev === stat.dev && marker.ino === stat.ino
  } catch {
    return false
  }
}

function writeInitMarker(dbPath, workspaceId) {
  const stat = statSync(dbPath)
  writeFileSync(initMarkerPath(dbPath), JSON.stringify({
    schemaVersion: 1,
    path: resolve(dbPath),
    workspaceId,
    pid: process.pid,
    dev: stat.dev,
    ino: stat.ino,
    startedAt: new Date().toISOString(),
  }), { mode: 0o600 })
}

function clearInitMarker(dbPath) {
  try { rmSync(initMarkerPath(dbPath), { force: true }) } catch { /* ignore */ }
}

export function assertNoMaintenanceError(dbPath) {
  if (!existsSync(maintenanceErrorPath(dbPath))) return
  const detail = readJson(maintenanceErrorPath(dbPath))
  throw err('ikWorkspace/maintenance-error', '知识库处于维护错误状态，请按恢复流程处理', { detail })
}

/**
 * Version-independent read-only inspection. Callers must decide what to do with
 * each state; this function never converts failures into "no data".
 */
export function inspectStore(dbPath) {
  if (!existsSync(dbPath)) return { state: 'missing', path: dbPath }
  let stat
  try {
    stat = statSync(dbPath)
  } catch (cause) {
    return { state: 'unreadable', path: dbPath, message: String(cause?.message ?? cause) }
  }
  if (stat.size === 0) return { state: 'empty', path: dbPath, size: 0 }
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    db.exec('PRAGMA busy_timeout=5000')
    const integrity = db.prepare('PRAGMA integrity_check').all()
    const integrityOk = integrity.length === 1 && integrity[0]?.integrity_check === 'ok'
    if (!integrityOk) return { state: 'corrupt', path: dbPath, integrity }
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
    if (version > LATEST_VERSION) return { state: 'version-too-new', path: dbPath, version }
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name))
    if (tables.size === 0) return { state: 'empty', path: dbPath, version, size: stat.size }
    if (!tables.has('workspaces')) return { state: 'foreign-schema', path: dbPath, version, tables: [...tables] }
    const missing = REQUIRED_TABLES.filter(name => !tables.has(name))
    if (missing.length > 0) return { state: 'partial-schema', path: dbPath, version, missing }
    const workspaces = db.prepare('SELECT workspace_id FROM workspaces ORDER BY workspace_id').all().map(row => row.workspace_id)
    const pointers = db.prepare('SELECT workspace_id, release_id, seq FROM current_release').all()
    const placeholders = ACTIVE_RUN_STATES.map(() => '?').join(',')
    const activeRuns = db.prepare(`SELECT run_id, workspace_id, state FROM runs
      WHERE state IN (${placeholders})
        AND NOT (
          state='created'
            AND (
              runs.run_id LIKE 'run:genesis:%'
              OR (
                EXISTS (SELECT 1 FROM patches p WHERE p.workspace_id=runs.workspace_id AND p.patch_id='patch:genesis' AND p.run_id=runs.run_id)
                AND NOT EXISTS (SELECT 1 FROM events e WHERE e.workspace_id=runs.workspace_id AND e.run_id=runs.run_id)
                AND NOT EXISTS (SELECT 1 FROM stage_artifacts a WHERE a.workspace_id=runs.workspace_id AND a.run_id=runs.run_id)
                AND NOT EXISTS (SELECT 1 FROM units u WHERE u.workspace_id=runs.workspace_id AND u.run_id=runs.run_id)
              )
            )
        )`).all(...ACTIVE_RUN_STATES)
    const researchRunning = tables.has('research_requests')
      ? Number(db.prepare("SELECT count(*) AS n FROM research_requests WHERE status='running'").get()?.n ?? 0)
      : null
    return {
      state: 'ok',
      path: dbPath,
      version,
      workspaces,
      currentRelease: Object.fromEntries(pointers.map(row => [row.workspace_id, row.release_id])),
      activeRuns,
      researchRunning,
      tables: [...tables],
    }
  } catch (cause) {
    const message = String(cause?.message ?? cause)
    if (/not a database|malformed|integrity|file is encrypted/i.test(message)) {
      return { state: 'corrupt', path: dbPath, message, code: cause?.code }
    }
    return { state: 'unreadable', path: dbPath, message, code: cause?.code }
  } finally {
    try { db?.close() } catch { /* ignore */ }
  }
}

function inspectOrThrow(dbPath) {
  const info = inspectStore(dbPath)
  switch (info.state) {
    case 'ok':
      return info
    case 'version-too-new':
      throw err('ikWorkspace/version-too-new', `知识库版本 ${info.version} 高于当前插件支持的 ${LATEST_VERSION}，请升级插件`, { version: info.version })
    case 'corrupt':
      throw err('ikWorkspace/corrupt', '知识库完整性检查失败，请从 backups/ 恢复', {})
    case 'partial-schema':
      throw err('ikWorkspace/partial-schema', `知识库结构不完整，缺少表：${info.missing.join(', ')}`, { missing: info.missing })
    case 'foreign-schema':
      throw err('ikWorkspace/foreign-schema', '目标文件不是本插件的知识库（存在其它表且无 workspaces）', {})
    case 'unreadable':
      throw err('ikWorkspace/unreadable', `无法读取知识库：${info.message}`, {})
    case 'missing':
      throw err('ikWorkspace/missing', '知识库文件不存在', {})
    default:
      throw err('ikWorkspace/unrecognized', `无法识别的知识库状态：${info.state}`, {})
  }
}

function verifyBackup(backupPath, expected) {
  const db = new DatabaseSync(backupPath, { readOnly: true })
  try {
    const integrity = db.prepare('PRAGMA integrity_check').all()
    if (!(integrity.length === 1 && integrity[0]?.integrity_check === 'ok')) {
      throw err('ikWorkspace/backup-invalid', '备份完整性检查失败', {})
    }
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
    if (version !== expected.version) throw err('ikWorkspace/backup-invalid', `备份版本 ${version}，预期 ${expected.version}`, {})
    const workspaces = db.prepare('SELECT workspace_id FROM workspaces ORDER BY workspace_id').all().map(row => row.workspace_id)
    if (JSON.stringify(workspaces) !== JSON.stringify(expected.workspaces)) {
      throw err('ikWorkspace/backup-invalid', '备份中的 workspace 与源库不一致', {})
    }
    const pointer = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(expected.workspaceId)
    if (pointer?.release_id !== expected.releaseId) {
      throw err('ikWorkspace/backup-invalid', '备份中的 current_release 与源库不一致', {})
    }
  } finally {
    db.close()
  }
}

function createBackup(dbPath, info, workspaceId) {
  const backupsDir = dirname(dbPath) === '.' ? 'backups' : `${dirname(dbPath)}/backups`
  mkdirSync(backupsDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = `${backupsDir}/${basename(dbPath)}.v${info.version}.${stamp}.${randomUUID().slice(0, 8)}.sqlite`
  const source = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const escaped = backupPath.replace(/'/g, "''")
    source.exec(`VACUUM INTO '${escaped}'`)
  } finally {
    source.close()
  }
  verifyBackup(backupPath, {
    version: info.version,
    workspaces: info.workspaces,
    workspaceId,
    releaseId: info.currentRelease[workspaceId],
  })
  return backupPath
}

function writeMaintenanceError(dbPath, detail) {
  try {
    writeFileSync(maintenanceErrorPath(dbPath), JSON.stringify({
      schemaVersion: 1,
      at: new Date().toISOString(),
      ...detail,
    }), { mode: 0o600 })
  } catch { /* best effort */ }
}

/**
 * Upgrade an existing database under a single maintenance write transaction.
 * The backup is taken from a separate read-only connection while writes are
 * blocked, so backup and migration observe the same state.
 */
export function upgradeWorkspace(dbPath, { workspaceId = null } = {}) {
  assertNoMaintenanceError(dbPath)
  const before = inspectOrThrow(dbPath)
  if (before.version > LATEST_VERSION) {
    throw err('ikWorkspace/version-too-new', `知识库版本 ${before.version} 高于 ${LATEST_VERSION}`, {})
  }
  const targetWorkspace = workspaceId ?? before.workspaces[0] ?? null
  const db = new DatabaseSync(dbPath)
  prepareConnection(db)
  let backupPath = null
  try {
    db.exec('BEGIN IMMEDIATE')
    try {
      const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
      if (version > LATEST_VERSION) throw err('ikWorkspace/version-too-new', `知识库版本 ${version} 高于 ${LATEST_VERSION}`, {})
      const placeholders = ACTIVE_RUN_STATES.map(() => '?').join(',')
      const active = db.prepare(`SELECT run_id FROM runs
        WHERE state IN (${placeholders})
          AND NOT (
            state='created'
            AND (
              runs.run_id LIKE 'run:genesis:%'
              OR (
                EXISTS (SELECT 1 FROM patches p WHERE p.workspace_id=runs.workspace_id AND p.patch_id='patch:genesis' AND p.run_id=runs.run_id)
                AND NOT EXISTS (SELECT 1 FROM events e WHERE e.workspace_id=runs.workspace_id AND e.run_id=runs.run_id)
                AND NOT EXISTS (SELECT 1 FROM stage_artifacts a WHERE a.workspace_id=runs.workspace_id AND a.run_id=runs.run_id)
                AND NOT EXISTS (SELECT 1 FROM units u WHERE u.workspace_id=runs.workspace_id AND u.run_id=runs.run_id)
              )
            )
          )`).all(...ACTIVE_RUN_STATES)
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name))
      const runningResearch = tables.has('research_requests')
        ? Number(db.prepare("SELECT count(*) AS n FROM research_requests WHERE status='running'").get()?.n ?? 0)
        : 0
      if (active.length > 0 || runningResearch > 0) {
        throw err('ikWorkspace/busy', '有正在执行的研究任务，暂不能升级知识库', { activeRuns: active.length, runningResearch })
      }
      if (version < LATEST_VERSION) {
        const info = inspectOrThrow(dbPath)
        backupPath = createBackup(dbPath, info, targetWorkspace)
        applyMigrationsInTransaction(db, LATEST_VERSION)
      }
      const workspaces = db.prepare('SELECT workspace_id FROM workspaces ORDER BY workspace_id').all().map(row => row.workspace_id)
      const pointer = targetWorkspace
        ? db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(targetWorkspace)?.release_id ?? null
        : null
      db.exec('COMMIT')
      const after = inspectOrThrow(dbPath)
      if (after.version !== LATEST_VERSION) {
        writeMaintenanceError(dbPath, { code: 'ikWorkspace/verify-failed', message: '升级后版本不符', backupPath })
        throw err('ikWorkspace/verify-failed', '升级后版本校验失败，已进入维护错误状态', { backupPath })
      }
      if (JSON.stringify(after.workspaces) !== JSON.stringify(workspaces) || (targetWorkspace && after.currentRelease[targetWorkspace] !== pointer)) {
        writeMaintenanceError(dbPath, { code: 'ikWorkspace/verify-failed', message: '升级后工作区或发布指针变化', backupPath })
        throw err('ikWorkspace/verify-failed', '升级后工作区或发布指针校验失败，已进入维护错误状态', { backupPath })
      }
      return { ok: true, upgraded: version < LATEST_VERSION, fromVersion: version, toVersion: LATEST_VERSION, backupPath }
    } catch (cause) {
      try { db.exec('ROLLBACK') } catch { /* already rolled back */ }
      throw cause
    }
  } finally {
    try { db.close() } catch { /* ignore */ }
  }
}

function bootstrapExisting(dbPath, workspaceId) {
  const db = new DatabaseSync(dbPath)
  prepareConnection(db)
  try {
    bootstrapGenesis(db, {
      workspaceId,
      taskId: `task:genesis:${randomUUID()}`,
      runId: `run:genesis:${randomUUID()}`,
      now: new Date().toISOString(),
      spec: { original_request: 'Industry knowledge workspace' },
    })
  } finally {
    db.close()
  }
  clearInitMarker(dbPath)
}

function createNewDatabase(dbPath, workspaceId) {
  mkdirSync(dirname(dbPath), { recursive: true })
  let fd
  try {
    fd = openSync(dbPath, 'wx')
  } catch (cause) {
    if (cause?.code === 'EEXIST') {
      throw err('ikConfig/already-exists', `数据库已存在 (EEXIST): ${dbPath}`, {})
    }
    throw cause
  }
  closeSync(fd)
  writeInitMarker(dbPath, workspaceId)
  const db = new DatabaseSync(dbPath)
  prepareConnection(db)
  try {
    migrateExclusive(db, LATEST_VERSION)
    bootstrapGenesis(db, {
      workspaceId,
      taskId: `task:genesis:${randomUUID()}`,
      runId: `run:genesis:${randomUUID()}`,
      now: new Date().toISOString(),
      spec: { original_request: 'Industry knowledge workspace' },
    })
  } finally {
    db.close()
  }
  const query = openQueryStore(dbPath)
  try {
    const release = query.db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId)
    if (!release) throw err('ikWorkspace/verify-failed', '新库缺少 current_release 指针', {})
  } finally {
    query.close()
  }
  clearInitMarker(dbPath)
  return { ok: true, dbPath, workspaceId, releaseId: 'release:genesis', created: true }
}

/** Create a workspace, or validate and reuse/upgrade an existing one. */
export function ensureWorkspace({ dbPath, workspaceId } = {}) {
  if (typeof dbPath !== 'string' || !isAbsolute(dbPath)) {
    throw err('ikConfig/invalid-path', 'SQLite 数据库路径必须是绝对路径')
  }
  if (typeof workspaceId !== 'string' || workspaceId.trim() === '') {
    throw err('ikConfig/invalid-workspace', '工作区 ID 不能为空')
  }
  assertNoMaintenanceError(dbPath)
  if (!existsSync(dbPath)) {
    try {
      return createNewDatabase(dbPath, workspaceId)
    } catch (cause) {
      const raced = /SQLITE_BUSY|SQLITE_CONSTRAINT|database is locked/i.test(String(cause?.message ?? cause))
      if (!raced) throw cause
      const info = waitForReady(dbPath, workspaceId)
      if (info.state === 'ok' && info.workspaces.includes(workspaceId)) {
        return { ok: true, dbPath, workspaceId, releaseId: info.currentRelease[workspaceId], created: false }
      }
      throw cause
    }
  }

  let info = inspectStore(dbPath)
  if (info.state === 'empty') {
    if (!initMarkerMatches(dbPath) && !isManagedDefaultPath(dbPath)) {
      info = waitForReady(dbPath, workspaceId)
      if (info.state !== 'ok') {
        throw err('ikWorkspace/unrecognized', '目标文件为空且无法确认由本插件创建；请移走后重试', {})
      }
    } else {
      const created = createIntoEmpty(dbPath, workspaceId)
      return created
    }
  }
  if (info.state !== 'ok') {
    if (info.state === 'version-too-new') inspectOrThrow(dbPath)
    if (info.state === 'missing') return createNewDatabase(dbPath, workspaceId)
    inspectOrThrow(dbPath)
  }
  if (info.workspaces.length > 0 && !info.workspaces.includes(workspaceId)) {
    throw err('ikConfig/workspace-id-mismatch', `数据库中的工作区为 ${info.workspaces.join(', ')}，请求的是 ${workspaceId}`, {
      workspaces: info.workspaces,
    })
  }
  if (info.version < LATEST_VERSION) {
    upgradeWorkspace(dbPath, { workspaceId })
    return ensureWorkspace({ dbPath, workspaceId })
  }
  if (info.workspaces.length === 0) {
    try {
      bootstrapExisting(dbPath, workspaceId)
    } catch (cause) {
      const raced = /SQLITE_BUSY|SQLITE_CONSTRAINT|database is locked/i.test(String(cause?.message ?? cause))
      if (!raced) throw cause
      const after = waitForReady(dbPath, workspaceId)
      if (after.state !== 'ok' || !after.workspaces.includes(workspaceId)) throw cause
    }
    return ensureWorkspace({ dbPath, workspaceId })
  }
  const releaseId = info.currentRelease[workspaceId]
  if (!releaseId) throw err('ikWorkspace/pointer-missing', `工作区 ${workspaceId} 缺少 current_release 指针`, {})
  return { ok: true, dbPath, workspaceId, releaseId, created: false }
}

function createIntoEmpty(dbPath, workspaceId) {
  const db = new DatabaseSync(dbPath)
  prepareConnection(db)
  try {
    migrateExclusive(db, LATEST_VERSION)
    bootstrapGenesis(db, {
      workspaceId,
      taskId: `task:genesis:${randomUUID()}`,
      runId: `run:genesis:${randomUUID()}`,
      now: new Date().toISOString(),
      spec: { original_request: 'Industry knowledge workspace' },
    })
  } finally {
    db.close()
  }
  clearInitMarker(dbPath)
  return { ok: true, dbPath, workspaceId, releaseId: 'release:genesis', created: true }
}

/** Create a new workspace database without ever overwriting an existing path. */
export function initializeWorkspace({ dbPath, workspaceId } = {}) {
  if (typeof dbPath !== 'string' || !isAbsolute(dbPath)) {
    throw err('ikConfig/invalid-path', 'SQLite 数据库路径必须是绝对路径')
  }
  if (typeof workspaceId !== 'string' || workspaceId.trim() === '') {
    throw err('ikConfig/invalid-workspace', '工作区 ID 不能为空')
  }
  if (existsSync(dbPath)) {
    throw err('ikConfig/already-exists', `数据库已存在 (EEXIST): ${dbPath}`, {})
  }
  return createNewDatabase(dbPath, workspaceId)
}
