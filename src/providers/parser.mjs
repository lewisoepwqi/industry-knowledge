// src/providers/parser.mjs — P3a-04 PDF 与静态 HTML 解析器
//
// 纪律：零第三方 npm 依赖；PDF 走本机 pdftotext，扫描件无文本层时诚实标记
//       requiresVisualReview=true，不假装可读；动态渲染 HTML 明确拒绝。

import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const sha256 = (s) => 'sha256:' + createHash('sha256').update(s, 'utf8').digest('hex')
const normWs = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// 中文公告 PDF 的文本层常在词中间硬换行（如「生管中\n心」「生产，\n保证」）。
// 若只把换行折成一个空格，逐字核验会永远匹配不上。这里在空白两侧均为
// CJK 字符/标点时把空白去掉；拉丁词之间的空格（如 ISO 9001）保持不变。
const CJK_RANGES = '\\u2010-\\u2027\\u2E80-\\u2FFF\\u3000-\\u303F\\u3040-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\uFE30-\\uFE4F\\uFF00-\\uFFEF'
const CJK_GAP = new RegExp(`(?<=[${CJK_RANGES}])\\s+(?=[${CJK_RANGES}])`, 'gu')
const normForQuote = (s) => normWs(s).replace(CJK_GAP, '')

const decodeEntities = (s) =>
  String(s ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")

/**
 * 解析 PDF Buffer（通过 pdftotext -layout）。
 * 全部页面有效字符均 < minCharsPerPage 时判为扫描件，标记 requiresVisualReview=true。
 */
export function parsePdfBuffer(buffer, { minCharsPerPage = 20, pdftotextBin = 'pdftotext' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ik-pdf-'))
  const tmpFile = join(dir, 'doc.pdf')
  try {
    writeFileSync(tmpFile, Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer))
    const raw = execFileSync(pdftotextBin, ['-layout', tmpFile, '-'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      timeout: 20000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const rawPages = raw.split('\f')
    if (rawPages.length > 1 && rawPages[rawPages.length - 1].trim() === '') rawPages.pop()

    const pages = rawPages.map((p, idx) => {
      const lines = p.split(/\r?\n/).map(l => l.trimEnd()).filter(l => l.trim().length > 0)
      return { page: idx + 1, text: lines.join('\n'), lines }
    })

    const hasText = pages.some(p => p.text.replace(/\s+/g, '').length >= minCharsPerPage)
    if (!hasText) {
      return {
        ok: true,
        mime: 'application/pdf',
        parserName: 'pdftotext',
        parserVersion: 'local',
        textAvailable: false,
        requiresVisualReview: true,
        pages,
        fullText: '',
      }
    }
    const fullText = pages.map(p => p.text).filter(Boolean).join('\n\n')
    return {
      ok: true,
      mime: 'application/pdf',
      parserName: 'pdftotext',
      parserVersion: 'local',
      textAvailable: true,
      requiresVisualReview: false,
      pages,
      fullText,
    }
  } catch (e) {
    return {
      ok: false,
      errorCode: 'PARSE_FAILED',
      message: String(e?.message ?? e).slice(0, 300),
    }
  } finally {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

/**
 * 解析静态 HTML 文本，生成带 section/paragraph_index 定位的结构化片段。
 * 检测到 SPA 空壳（root/app/__NEXT_DATA__ 且正文 < 40 非空白字符）时拒绝。
 */
export function parseHtml(htmlText) {
  const raw = String(htmlText ?? '')
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)
  const title = titleMatch ? normWs(decodeEntities(titleMatch[1].replace(/<[^>]+>/g, ''))) : ''

  const cleaned = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')

  const sections = []
  let currentHeading = title || 'document'
  let paraIdx = 0

  const blockRe = /<(h[1-6]|p|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi
  let m
  while ((m = blockRe.exec(cleaned)) !== null) {
    const tag = m[1].toLowerCase()
    const text = normWs(decodeEntities(m[2].replace(/<[^>]+>/g, ' ')))
    if (!text) continue
    if (tag.startsWith('h')) {
      currentHeading = text
      continue
    }
    sections.push({
      index: paraIdx,
      heading: currentHeading,
      text,
      locator: { kind: 'html', section: currentHeading, paragraph_index: paraIdx },
    })
    paraIdx++
  }

  const fullText = sections.map(s => s.text).join('\n')
  const nonWsLen = fullText.replace(/\s+/g, '').length
  const looksLikeSpa = /<div\s+id=["'](?:root|app)["']|__NEXT_DATA__/i.test(raw)
  if (looksLikeSpa && nonWsLen < 40) {
    return {
      ok: false,
      errorCode: 'DYNAMIC_PAGE_UNSUPPORTED',
      requiresVisualReview: true,
      textAvailable: false,
    }
  }

  return {
    ok: true,
    mime: 'text/html',
    parserName: 'html-static',
    parserVersion: '1.0.0',
    title,
    textAvailable: nonWsLen > 0,
    requiresVisualReview: false,
    sections,
    fullText,
  }
}

/**
 * 核验 quote 是否在 parsed 原文的指定 locator 范围内逐字匹配。
 * 规范化：空白折叠为单空格，并去掉 CJK 字符/标点之间的换行空白。
 */
export function verifyQuote(parsed, locator, quote) {
  const nq = normForQuote(quote)
  const normalizedQuoteHash = sha256(nq)
  if (!parsed || !nq) return { matched: false, normalizedQuoteHash }

  let haystack = parsed.fullText ?? ''
  if (locator?.kind === 'pdf') {
    const p = parsed.pages?.find(x => x.page === locator.page)
    haystack = p ? p.text : ''
  } else if (locator?.kind === 'html') {
    const s = parsed.sections?.find(x => x.index === locator.paragraph_index &&
      (locator.section == null || x.heading === locator.section))
    haystack = s ? s.text : ''
  }
  const matched = normForQuote(haystack).includes(nq)
  return { matched, normalizedQuoteHash }
}
