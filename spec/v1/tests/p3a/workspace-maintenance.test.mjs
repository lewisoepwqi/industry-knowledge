import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { bootstrapGenesis, LATEST_VERSION, migrate, openReadyStore } from '../../../../src/core/store.mjs'
import {
  defaultWorkspacePath,
  ensureWorkspace,
  initMarkerPath,
  inspectStore,
  maintenanceErrorPath,
  upgradeWorkspace,
} from '../../../../src/plugin/workspace-init.mjs'

const WS = 'workspace:test'
const T0 = '2026-12-03T00:00:00.000Z'

const withTemp = (fn) => async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-maintenance-'))
  try {
    await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function createVersion(path, version = 6, workspaceId = WS) {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA foreign_keys=ON')
    db.exec('PRAGMA journal_mode=WAL')
    migrate(db, version)
    bootstrapGenesis(db, {
      workspaceId,
      taskId: `task:${workspaceId}`,
      runId: `run:${workspaceId}`,
      now: T0,
      spec: { original_request: 'maintenance fixture' },
    })
    return db
  } finally {
    db.close()
  }
}

test('inspectStore 不依赖当前版本门槛，并能区分未来版本与损坏文件', withTemp(dir => {
  const v6 = join(dir, 'v6.sqlite')
  createVersion(v6, 6)
  const info = inspectStore(v6)
  assert.equal(info.state, 'ok')
  assert.equal(info.version, 6)
  assert.deepEqual(info.workspaces, [WS])

  const future = join(dir, 'future.sqlite')
  const db = new DatabaseSync(future)
  db.exec('PRAGMA user_version = 99')
  db.close()
  assert.equal(inspectStore(future).state, 'version-too-new')

  const corrupt = join(dir, 'corrupt.sqlite')
  writeFileSync(corrupt, 'definitely not sqlite')
  assert.ok(['corrupt', 'unreadable'].includes(inspectStore(corrupt).state))
}))

test('v6 → 最新版维护升级生成可读备份，并保留 workspace 与发布指针', withTemp(dir => {
  const dbPath = join(dir, 'knowledge.sqlite')
  createVersion(dbPath, 6)
  const result = upgradeWorkspace(dbPath, { workspaceId: WS })
  assert.equal(result.upgraded, true)
  assert.equal(result.fromVersion, 6)
  assert.equal(result.toVersion, LATEST_VERSION)
  assert.ok(existsSync(result.backupPath))
  const backup = new DatabaseSync(result.backupPath, { readOnly: true })
  assert.equal(backup.prepare('PRAGMA user_version').get().user_version, 6)
  assert.equal(backup.prepare('SELECT count(*) AS n FROM workspaces').get().n, 1)
  backup.close()
  const after = inspectStore(dbPath)
  assert.equal(after.version, LATEST_VERSION)
  assert.equal(after.currentRelease[WS], 'release:genesis')
}))

test('正在执行的 run 阻止升级；awaiting_review 不阻止', withTemp(dir => {
  const busyPath = join(dir, 'busy.sqlite')
  createVersion(busyPath, 6)
  const busy = new DatabaseSync(busyPath)
  busy.prepare("UPDATE runs SET state='checking_existing' WHERE run_id=?").run(`run:${WS}`)
  busy.close()
  assert.throws(() => upgradeWorkspace(busyPath, { workspaceId: WS }), /正在执行|busy/i)

  const waitingPath = join(dir, 'waiting.sqlite')
  createVersion(waitingPath, 6)
  const waiting = new DatabaseSync(waitingPath)
  waiting.prepare("UPDATE runs SET state='awaiting_review' WHERE run_id=?").run(`run:${WS}`)
  waiting.close()
  assert.equal(upgradeWorkspace(waitingPath, { workspaceId: WS }).upgraded, true)
}))

test('ensureWorkspace 拒绝未来版本、工作区不符与维护错误标记', withTemp(dir => {
  const future = join(dir, 'future.sqlite')
  const db = new DatabaseSync(future)
  db.exec('PRAGMA user_version = 99')
  db.close()
  assert.throws(() => ensureWorkspace({ dbPath: future, workspaceId: WS }), /版本|version/i)

  const mismatch = join(dir, 'mismatch.sqlite')
  createVersion(mismatch, 6, 'workspace:other')
  const before = statSync(mismatch).size
  assert.throws(() => ensureWorkspace({ dbPath: mismatch, workspaceId: WS }), /工作区|workspace/i)
  assert.equal(statSync(mismatch).size, before)

  const blocked = join(dir, 'blocked.sqlite')
  createVersion(blocked, 7)
  writeFileSync(maintenanceErrorPath(blocked), JSON.stringify({ code: 'ikWorkspace/verify-failed' }))
  assert.throws(() => ensureWorkspace({ dbPath: blocked, workspaceId: WS }), /维护错误|maintenance/i)
}))

test('自定义空文件无标记时保守拒绝；有匹配标记时认领', withTemp(dir => {
  const custom = join(dir, 'custom.sqlite')
  writeFileSync(custom, '')
  assert.throws(() => ensureWorkspace({ dbPath: custom, workspaceId: WS }), /无法确认|unrecognized/i)
  assert.equal(statSync(custom).size, 0)

  const marked = join(dir, 'marked.sqlite')
  writeFileSync(marked, '')
  const stat = statSync(marked)
  writeFileSync(initMarkerPath(marked), JSON.stringify({
    schemaVersion: 1, path: marked, workspaceId: WS, pid: process.pid, dev: stat.dev, ino: stat.ino,
  }))
  const result = ensureWorkspace({ dbPath: marked, workspaceId: WS })
  assert.equal(result.created, true)
  assert.equal(inspectStore(marked).version, LATEST_VERSION)
  assert.equal(existsSync(initMarkerPath(marked)), false)
}))

test('约定的默认路径下零字节文件可以自动认领', withTemp(dir => {
  const previousHome = process.env.DSH_HOME
  const previousProfile = process.env.DSH_PROFILE
  try {
    process.env.DSH_HOME = dir
    process.env.DSH_PROFILE = 'ik-maintenance-default'
    const dbPath = defaultWorkspacePath()
    mkdirSync(join(dir, 'data', 'industry-knowledge', 'ik-maintenance-default'), { recursive: true })
    writeFileSync(dbPath, '')
    const result = ensureWorkspace({ dbPath, workspaceId: 'workspace:default' })
    assert.equal(result.created, true)
    assert.equal(inspectStore(dbPath).version, LATEST_VERSION)
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    if (previousProfile === undefined) delete process.env.DSH_PROFILE
    else process.env.DSH_PROFILE = previousProfile
  }
}))

test('v7 → 最新版维护升级创建空请求表并保留数据', withTemp(dir => {
  const dbPath = join(dir, 'v7.sqlite')
  createVersion(dbPath, 7)
  const result = upgradeWorkspace(dbPath, { workspaceId: WS })
  assert.equal(result.fromVersion, 7)
  assert.equal(result.toVersion, LATEST_VERSION)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, LATEST_VERSION)
  assert.equal(db.prepare('SELECT count(*) AS n FROM research_requests').get().n, 0)
  assert.ok(db.prepare('PRAGMA table_info(research_requests)').all().some(column => column.name === 'persisted_count'))
  assert.equal(db.prepare('SELECT count(*) AS n FROM workspaces').get().n, 1)
  db.close()
}))

test('业务写连接拒绝旧版本库且不自动迁移', withTemp(dir => {
  const dbPath = join(dir, 'v6.sqlite')
  createVersion(dbPath, 6)
  assert.throws(() => openReadyStore(dbPath), /版本|SCHEMA_NOT_READY|升级/)
  const check = new DatabaseSync(dbPath, { readOnly: true })
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 6)
  check.close()
  upgradeWorkspace(dbPath, { workspaceId: WS })
  const store = openReadyStore(dbPath)
  assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, LATEST_VERSION)
  store.close()
}))

test('部分 schema 不修改原文件', withTemp(dir => {
  const partial = join(dir, 'partial.sqlite')
  const db = new DatabaseSync(partial)
  db.exec('CREATE TABLE workspaces(workspace_id TEXT PRIMARY KEY)')
  db.close()
  const before = statSync(partial).size
  assert.throws(() => ensureWorkspace({ dbPath: partial, workspaceId: WS }), /结构不完整|partial/i)
  assert.equal(statSync(partial).size, before)
}))
