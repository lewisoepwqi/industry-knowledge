// node sample.mjs <private PDF directory> <verified SHA256SUMS file>
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const [root, manifest] = process.argv.slice(2)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const sample = []
const lines = readFileSync(manifest, 'utf8').trim().split('\n')
const seen = new Set()
if (lines.length < 8) throw new Error('正式留出集至少 8 份完整原件')
for (const line of lines) {
  const match = /^([a-f0-9]{64})  ([a-z-]+\.pdf)$/.exec(line)
  if (!match) throw new Error('无效的原件哈希清单')
  const [, sha256, file] = match
  if (seen.has(sha256)) throw new Error('留出集原件重复 ' + file)
  seen.add(sha256)
  const path = join(root, file)
  if (digest(readFileSync(path)) !== sha256) throw new Error('原件哈希不一致 ' + file)
  const pages = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
    .split('\f').slice(0, -1)
  const imagePages = new Set(execFileSync('pdfimages', ['-list', path], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
    .split('\n').slice(2).map(row => Number(row.trim().split(/\s+/)[0])).filter(Number.isInteger))
  const byStratum = new Map()
  pages.forEach((page, index) => {
    const pageNumber = index + 1
    const tableLines = page.split('\n').filter(row => /\S {2,}\S.+ {2,}[-(\d]/.test(row)).length
    const stratum = imagePages.has(pageNumber) ? 'image-bearing'
      : tableLines >= 4 ? 'table-bearing' : page.trim().length >= 150 ? 'narrative' : null
    if (!stratum) return
    const key = digest(sha256 + ':' + pageNumber)
    if (!byStratum.has(stratum) || key < byStratum.get(stratum).key) byStratum.set(stratum, { pageNumber, key })
  })
  sample.push({ file, sha256, pages: [...byStratum].map(([stratum, row]) => ({ stratum, physicalPage: row.pageNumber })) })
}
console.log(JSON.stringify(sample, null, 2))
