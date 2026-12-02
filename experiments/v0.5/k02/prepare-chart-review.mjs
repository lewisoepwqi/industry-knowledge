import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { H } from '../../../src/core/hashes.mjs'

const [compiledPath, geometryPath, pdfPath, manifestPath] = process.argv.slice(2)
if (!manifestPath) throw new Error('Usage: node prepare-chart-review.mjs <compiled vision> <geometry> <PDF> <frozen sample>')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const [result] = read(compiledPath).results
const geometry = read(geometryPath)
const input = read(manifestPath).find(row => row.file === result.file)
if (!input || hash(readFileSync(pdfPath)) !== input.sha256 ||
    !input.pages.some(page => page.physicalPage === result.page)) throw new Error('Wrong original PDF or page')
const directory = mkdtempSync(join(tmpdir(), 'ik-k02-chart-'))
try {
  const prefix = join(directory, 'chart')
  const page = String(result.page)
  const inventory = execFileSync('pdfimages', ['-f', page, '-l', page, '-list', pdfPath], { encoding: 'utf8' })
  if (!inventory.split('\n').some(line => {
    const columns = line.trim().split(/\s+/)
    return columns[0] === page && columns[1] === '0' && columns[2] === 'image' &&
      columns[3] === String(geometry.imagePixels[0]) && columns[4] === String(geometry.imagePixels[1]) &&
      columns[10] === String(result.imageLocator.objectId)
  })) throw new Error('Image object or geometry mismatch')
  execFileSync('pdfimages', ['-f', page, '-l', page, '-j', pdfPath, prefix])
  if (hash(readFileSync(prefix + '-000.jpg')) !== result.imageSha256) throw new Error('Extracted image hash mismatch')
  const candidates = result.visualProbe.entries.flatMap(entry => {
    if (entry.status !== 'readable') return []
    const year = geometry.rows.find(row => row.year.value === entry.year)
    const color = entry.series === 'packaging' ? 'yellow' : 'green'
    const box = year?.[color]?.box
    if (!box || !/^\d{1,2},?\d{3}$/.test(entry.value)) throw new Error('Missing verified chart geometry')
    const [left, top, right, bottom] = box
    if (left >= right || top >= bottom || left < 0 || top < 0 ||
        right > geometry.imagePixels[0] || bottom > geometry.imagePixels[1]) throw new Error('Chart box invalid')
    const value = entry.value.replaceAll(',', '')
    const metric = entry.series === 'packaging' ? '台湾 IC 封装业产值' : '台湾 IC 测试业产值'
    const id = 'claim:chart.' + H('dev_visual_proposal', [input.sha256, result.page, entry.year, entry.series, value]).slice(7)
    return [{
      id, claimType: 'statistical', modality: 'actual', periodKind: 'historical',
      metric, subject: { name: entry.series === 'packaging' ? '台湾 IC 封装业' : '台湾 IC 测试业', entity_type: 'Industry' },
      object: { literal: { value, unit: '亿新台币', denominator: '台湾该产业当年产值' } },
      scope: { reportedTime: entry.year, sampleFrame: '报告图例所述台湾产业范围' }, requiredVisualReview: true,
      statements: [entry.year + ' 年 ' + metric + ' ' + value + ' 亿新台币'],
      anchors: [{ locator: { kind: 'pdf', page: result.page }, imageObjectId: result.imageLocator.objectId,
        imageSha256: result.imageSha256, originalSha256: input.sha256, valueBox: box, yearBox: year.year.box,
        chartTitle: 'Taiwan Semiconductor Revenue by Sector', legendColor: color }],
    }]
  })
  console.log(JSON.stringify({ mode: 'development_visual_review_queue', file: result.file, page: result.page,
    compiledSha256: hash(readFileSync(compiledPath)), candidates }, null, 2))
} finally {
  rmSync(directory, { recursive: true, force: true })
}
