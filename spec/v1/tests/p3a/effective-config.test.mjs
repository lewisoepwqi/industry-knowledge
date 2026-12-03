import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  effectiveConfigHash,
  markEffectiveUnavailable,
  readEffectiveConfig,
  writeEffectiveConfig,
} from '../../../../src/plugin/effective-config.mjs'

test('effective.json 原子发布、代次递增、权限 0600', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-effective-'))
  const path = join(dir, 'effective.json')
  try {
    assert.equal(readEffectiveConfig(path), null)
    const first = writeEffectiveConfig({ dbPath: join(dir, 'a.sqlite'), workspaceId: 'workspace:default' }, path)
    assert.equal(first.state, 'ready')
    assert.equal(first.generation, 1)
    assert.equal(first.releaseSelector, 'latest')
    assert.equal(statSync(path).mode & 0o777, 0o600)
    const second = writeEffectiveConfig({ dbPath: join(dir, 'b.sqlite'), workspaceId: 'workspace:default', releaseSelector: 'release:r2' }, path)
    assert.equal(second.generation, 2)
    assert.equal(second.releaseSelector, 'release:r2')
    assert.notEqual(effectiveConfigHash(first), effectiveConfigHash(second))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('effective.json 损坏时明确标记而不回退', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-effective-bad-'))
  const path = join(dir, 'effective.json')
  try {
    writeFileSync(path, '{not json')
    const value = readEffectiveConfig(path)
    assert.equal(value.corrupt, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('禁用时发布不可用状态，保留上次目标便于诊断', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ik-effective-disabled-'))
  const path = join(dir, 'effective.json')
  try {
    writeEffectiveConfig({ dbPath: join(dir, 'k.sqlite'), workspaceId: 'workspace:default' }, path)
    const disabled = markEffectiveUnavailable('disabled', {}, path)
    assert.equal(disabled.state, 'disabled')
    assert.equal(disabled.dbPath, join(dir, 'k.sqlite'))
    assert.ok(JSON.parse(readFileSync(path, 'utf8')).generation >= 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
