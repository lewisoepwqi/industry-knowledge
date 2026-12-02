#!/usr/bin/env node
// 把 src/client/** 打成宿主 __ModuleLoader__ 能直接执行的单文件工件。
//
// 约定（见 docs/planning/ui-integration-plan.md §5.1）：
//   * React / react-dom / react/jsx-runtime 由宿主的模块表提供，绝不打包；
//   * 产物提交入库（lib/client.js），宿主从 package.json 的 exports["./client"] 读取；
//   * `--check` 重新构建到内存并与入库产物比较，防止源码与产物脱节。

import { build } from 'esbuild'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'lib', 'client.js')
const CHECK = process.argv.includes('--check')

const result = await build({
  absWorkingDir: ROOT,
  entryPoints: [join(ROOT, 'src', 'client', 'index.jsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: ['chrome120'],
  jsx: 'automatic',
  charset: 'utf8',
  logLevel: 'silent',
  legalComments: 'none',
  loader: { '.css': 'text' },
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
})

const code = result.outputFiles[0].text
const artifact = `window.__ModuleLoader__.load({
  id: 'dsh-industry-knowledge',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    ;(function (require, module, exports) {
${code}
    })(require, module, exports)
    return module.exports
  },
})
`

if (CHECK) {
  if (!existsSync(OUT)) {
    console.error('build:client --check: lib/client.js is missing; run npm run build:client')
    process.exit(1)
  }
  const current = readFileSync(OUT, 'utf8')
  if (current !== artifact) {
    console.error('build:client --check: lib/client.js is stale; run npm run build:client')
    process.exit(1)
  }
  console.log(`build:client --check: up to date (${(artifact.length / 1024).toFixed(1)} KiB)`)
} else {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, artifact)
  console.log(`build:client: wrote lib/client.js (${(artifact.length / 1024).toFixed(1)} KiB)`)
}