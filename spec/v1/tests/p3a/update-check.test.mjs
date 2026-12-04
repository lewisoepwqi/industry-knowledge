import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkForPluginUpdate } from '../../../../src/core/update-check.mjs'

function makeFakePkg(pkg) {
  const dir = mkdtempSync(join(tmpdir(), 'ik-update-'))
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2))
  return dir
}

test('update-check: 远端 commit 不同时报告 hasUpdate=true 并生成最新安装链接', async () => {
  const dir = makeFakePkg({
    name: 'dsh-industry-knowledge',
    version: '0.4.0-poc',
    repository: { url: 'git+https://github.com/lewisoepwqi/industry-knowledge.git' },
    _resolved: 'git+https://github.com/lewisoepwqi/industry-knowledge.git#1111111',
  })
  try {
    const res = await checkForPluginUpdate({
      rootDir: dir,
      fetcher: async (url) => {
        if (url.includes('/commits/main')) {
          return {
            sha: '2222222aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            commit: { message: 'feat: next release\n\ndetails', committer: { date: '2026-12-05T00:00:00Z' } },
          }
        }
        return { version: '0.4.1-poc' }
      },
    })
    assert.equal(res.ok, true)
    assert.equal(res.hasUpdate, true)
    assert.equal(res.currentSha, '1111111')
    assert.equal(res.latestShortSha, '2222222')
    assert.equal(res.latestVersion, '0.4.1-poc')
    assert.equal(res.commitMessage, 'feat: next release')
    assert.equal(res.installUrl, 'git+https://github.com/lewisoepwqi/industry-knowledge.git#2222222')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('update-check: 远端 commit 与本地一致时报告 hasUpdate=false', async () => {
  const dir = makeFakePkg({
    name: 'dsh-industry-knowledge',
    version: '0.4.0-poc',
    repository: { url: 'git+https://github.com/lewisoepwqi/industry-knowledge.git' },
    _resolved: 'git+https://github.com/lewisoepwqi/industry-knowledge.git#abcdef1',
  })
  try {
    const res = await checkForPluginUpdate({
      rootDir: dir,
      fetcher: async (url) => {
        if (url.includes('/commits/main')) {
          return { sha: 'abcdef1234567890abcdef1234567890abcdef12', commit: { message: 'same', committer: { date: '2026-12-04T00:00:00Z' } } }
        }
        return { version: '0.4.0-poc' }
      },
    })
    assert.equal(res.ok, true)
    assert.equal(res.hasUpdate, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('update-check: 离线或超时优雅降级返回 ok=false 且不抛异常', async () => {
  const dir = makeFakePkg({
    name: 'dsh-industry-knowledge',
    version: '0.4.0-poc',
    repository: { url: 'git+https://github.com/lewisoepwqi/industry-knowledge.git' },
  })
  try {
    const res = await checkForPluginUpdate({
      rootDir: dir,
      fetcher: async () => { throw new Error('network offline') },
    })
    assert.equal(res.ok, false)
    assert.equal(res.hasUpdate, false)
    assert.match(res.error, /network offline/)
    assert.equal(res.installUrl, 'git+https://github.com/lewisoepwqi/industry-knowledge.git')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
