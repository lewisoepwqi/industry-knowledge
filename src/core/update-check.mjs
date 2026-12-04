// src/core/update-check.mjs — 插件按需检查更新（只读查询 GitHub 最新 commit/版本，绝不原地自修改代码）
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const DEFAULT_REPO = 'lewisoepwqi/industry-knowledge'

function parseRepoSlug(repoUrl = '') {
  const m = String(repoUrl).match(/github\.com[/:]([^/]+\/[^/.]+?)(?:\.git)?(?:$|\?|#)/i)
  return m ? m[1] : DEFAULT_REPO
}

function readLocalPackage(rootDir) {
  const pkgPath = join(rootDir, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const repoSlug = parseRepoSlug(pkg?.repository?.url ?? pkg?.repository ?? '')
  let currentSha = null
  const resolved = String(pkg?._resolved ?? '')
  const resolvedMatch = resolved.match(/#([0-9a-f]{7,40})$/i)
  if (resolvedMatch) {
    currentSha = resolvedMatch[1]
  } else {
    const gitHead = join(rootDir, '.git', 'HEAD')
    if (existsSync(gitHead)) {
      const head = readFileSync(gitHead, 'utf8').trim()
      if (head.startsWith('ref:')) {
        const refPath = join(rootDir, '.git', head.slice(4).trim())
        if (existsSync(refPath)) currentSha = readFileSync(refPath, 'utf8').trim()
      } else if (/^[0-9a-f]{7,40}$/i.test(head)) {
        currentSha = head
      }
    }
  }
  return {
    name: pkg.name ?? 'dsh-industry-knowledge',
    currentVersion: pkg.version ?? '0.0.0',
    currentSha,
    repoSlug,
  }
}

function compareSemver(a = '0.0.0', b = '0.0.0') {
  const parse = v => String(v).split('-')[0].split('.').map(n => Number.parseInt(n, 10) || 0)
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0) ? 1 : -1
  }
  return 0
}

async function defaultFetchJson(url, { timeoutMs = 5000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'dsh-industry-knowledge-update-check',
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function checkForPluginUpdate({
  rootDir = DEFAULT_ROOT,
  fetcher = defaultFetchJson,
  timeoutMs = 5000,
  now = new Date().toISOString(),
} = {}) {
  const local = readLocalPackage(rootDir)
  const repoUrl = `https://github.com/${local.repoSlug}`
  const commitApiUrl = `https://api.github.com/repos/${local.repoSlug}/commits/main`
  const pkgRawUrl = `https://raw.githubusercontent.com/${local.repoSlug}/main/package.json`

  try {
    const commitData = await fetcher(commitApiUrl, { timeoutMs })
    const latestSha = String(commitData?.sha ?? '').trim()
    const latestShortSha = latestSha ? latestSha.slice(0, 7) : null
    const commitMessage = String(commitData?.commit?.message ?? '').split('\n')[0].trim()
    const commitDate = commitData?.commit?.committer?.date ?? commitData?.commit?.author?.date ?? null

    let latestVersion = null
    try {
      const remotePkg = await fetcher(pkgRawUrl, { timeoutMs })
      if (remotePkg?.version) latestVersion = String(remotePkg.version).trim()
    } catch { /* raw package.json is optional */ }

    let hasUpdate = false
    if (local.currentSha && latestSha) {
      hasUpdate = !latestSha.toLowerCase().startsWith(local.currentSha.toLowerCase()) &&
        !local.currentSha.toLowerCase().startsWith(latestSha.toLowerCase())
    } else if (latestVersion) {
      hasUpdate = compareSemver(latestVersion, local.currentVersion) > 0
    }

    const installUrl = latestShortSha
      ? `git+https://github.com/${local.repoSlug}.git#${latestShortSha}`
      : `git+https://github.com/${local.repoSlug}.git`

    return {
      ok: true,
      currentVersion: local.currentVersion,
      currentSha: local.currentSha ? local.currentSha.slice(0, 7) : null,
      latestVersion: latestVersion ?? local.currentVersion,
      latestSha: latestSha || null,
      latestShortSha,
      commitMessage,
      commitDate,
      hasUpdate,
      installUrl,
      repoUrl,
      checkedAt: now,
    }
  } catch (error) {
    return {
      ok: false,
      currentVersion: local.currentVersion,
      currentSha: local.currentSha ? local.currentSha.slice(0, 7) : null,
      latestVersion: null,
      latestSha: null,
      latestShortSha: null,
      commitMessage: null,
      commitDate: null,
      hasUpdate: false,
      installUrl: `git+https://github.com/${local.repoSlug}.git`,
      repoUrl,
      checkedAt: now,
      error: String(error?.message ?? error),
    }
  }
}
