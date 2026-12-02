import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

function sourceEntries(root, path) {
  return readdirSync(join(root, path), { withFileTypes: true }).flatMap(entry => {
    const child = path + '/' + entry.name
    if (entry.isDirectory()) return sourceEntries(root, child)
    return entry.isFile() ? [[child, hash(readFileSync(join(root, child)))]] : []
  })
}

export function inputDerivationVersion(packagePath, targetScope) {
  const poppler = spawnSync('pdftotext', ['-v'], { encoding: 'utf8', timeout: 10000 })
  const parserVersion = (poppler.stderr || poppler.stdout || '').match(/^pdftotext version [^\r\n]+/im)?.[0]
  if (poppler.error || poppler.status !== 0 || !parserVersion) throw new Error('无法确认 PDF 文本工具版本')
  const entries = ['src', 'spec/v1/ontology'].flatMap(path => sourceEntries(packagePath, path))
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  return { sourceSha256: hash(JSON.stringify(entries)), scopeSha256: hash(JSON.stringify(targetScope)), parserVersion }
}

export function assertInputDerivation(expected, packagePath, targetScope) {
  const current = inputDerivationVersion(packagePath, targetScope)
  if (!expected || current.sourceSha256 !== expected.sourceSha256 ||
      current.scopeSha256 !== expected.scopeSha256 || current.parserVersion !== expected.parserVersion) {
    throw new Error('盲跑输入的文本和上下文版本与已固定的编译包不一致')
  }
}
