import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { verifyQuote } from '../providers/parser.mjs'

const hash = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex')
const entity = token => {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  return named[token] ?? '&' + token + ';'
}

function pageLayout(raw, rawHash, page) {
  if (!Number.isSafeInteger(page) || page < 1 || hash(raw) !== rawHash) throw new Error('文字版面原件或物理页校验失败')
  try {
    const number = String(page)
    return execFileSync('pdftotext', ['-f', number, '-l', number, '-bbox-layout', '-', '-'],
      { input: raw, encoding: 'utf8', timeout: 15000, maxBuffer: 4 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (error) {
    if (!error.code && !Number.isInteger(error.status)) throw error
    return ''
  }
}

export function readFactoryTextBlocks(raw, rawHash, page) {
  const layout = pageLayout(raw, rawHash, page)
  const blocks = []
  for (const match of layout.matchAll(/<block xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/block>/g)) {
    const box = match.slice(1, 5).map(Number)
    if (box[0] >= box[2] || box[1] >= box[3]) continue
    const lines = [...match[5].matchAll(/<line\b[^>]*>([\s\S]*?)<\/line>/g)].map(line => {
      const words = [...line[1].matchAll(/<word\b[^>]*>([^<]*)<\/word>/g)]
      return words.map(word => word[1].replace(/&([a-z]+);/g, (_, token) => entity(token))).join(' ')
    })
    const text = lines.filter(Boolean).join('\n')
    if (text.length < 30 || text.length > 2200 || !/\p{L}/u.test(text)) continue
    // Store coordinates as integer centipoints for the canonical hasher.
    const boxCentipoints = box.map(value => Math.round(value * 100))
    blocks.push({ locator: { kind: 'pdf', page }, boxCentipoints, text, textHash: hash(text) })
    if (blocks.length === 48) break
  }
  return blocks
}

export function reopenFactoryTextBlock(raw, rawHash, anchor) {
  if (anchor?.locator?.kind !== 'pdf' || anchor.boxCentipoints?.length !== 4 ||
      !anchor.boxCentipoints.every(Number.isSafeInteger)) return false
  const match = readFactoryTextBlocks(raw, rawHash, anchor.locator.page).find(block => block.textHash === anchor.textHash &&
    block.boxCentipoints.every((point, index) => point === anchor.boxCentipoints[index]))
  return Boolean(match && verifyQuote({ fullText: match.text }, null, anchor.quote).matched)
}

// At 72 dpi PDF points and render pixels share the same scale.
export function readFactoryPositionedLines(raw, rawHash, page, bounds) {
  const layout = pageLayout(raw, rawHash, page)
  const [left, top, right, bottom] = bounds
  const words = [...layout.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map(([, x1, y1, x2, y2, word]) => ({
      x: Number(x1), y: Number(y1), cx: (Number(x1) + Number(x2)) / 2, cy: (Number(y1) + Number(y2)) / 2,
      word: word.replace(/&([a-z]+);/g, (_, token) => entity(token)),
    }))
    .filter(w => w.cx >= left && w.cy >= top && w.cx <= right && w.cy <= bottom)
    .sort((a, b) => a.y - b.y || a.x - b.x)
  const lines = []
  for (const word of words) {
    const last = lines.at(-1)
    if (last && Math.abs(last[0].y - word.y) < 1.2) last.push(word)
    else lines.push([word])
  }
  return lines.map(row => row.sort((a, b) => a.x - b.x).map(w => w.word).join(' '))
}

// A scope lookup reads at most three qualifying physical pages per entity.
// Only a single original block containing both the named entity and industry
// wording is returned to the independent semantic verifier.
export function createFactoryScopeLookup(raw, rawHash, pages, targetScope) {
  const normalized = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
  const terms = (targetScope?.terms ?? []).map(normalized)
  const cache = new Map()
  return actor => {
    const name = normalized(actor)
    if (name.length < 6 || !terms.length) return null
    const mentionsBoth = text => {
      const value = normalized(text)
      return value.includes(name) && terms.some(term => value.includes(term))
    }
    let inspected = 0
    for (const page of pages) {
      if (!mentionsBoth(page.text)) continue
      if (!cache.has(page.page)) cache.set(page.page, readFactoryTextBlocks(raw, rawHash, page.page))
      const block = cache.get(page.page).find(item => mentionsBoth(item.text))
      if (block) return { kind: 'same_document_scope', rawHash, locator: block.locator, quote: block.text,
        boxCentipoints: block.boxCentipoints, textHash: block.textHash }
      if (++inspected === 3) break
    }
    return null
  }
}
