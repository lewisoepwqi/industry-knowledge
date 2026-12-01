import { scoreText, tokenize } from '../../../src/core/search-match.mjs'

function windows(text, width, stride) {
  const output = []
  for (let start = 0; start < text.length; start += stride) {
    output.push(text.slice(start, start + width))
    if (start + width >= text.length) break
  }
  return output
}

function bm25(rows, terms) {
  const tokenized = rows.map(row => {
    const counts = new Map()
    const text = row.text.normalize('NFKC').toLowerCase()
    for (const term of terms) {
      const occurrences = text.split(term).length - 1
      if (occurrences) counts.set(term, occurrences)
    }
    return { ...row, counts, length: text.length }
  })
  const avg = tokenized.reduce((sum, row) => sum + row.length, 0) / (tokenized.length || 1) || 1
  const idf = new Map(terms.map(term => {
    const df = tokenized.filter(row => row.counts.has(term)).length
    return [term, Math.log(1 + (tokenized.length - df + 0.5) / (df + 0.5))]
  }))
  return tokenized.map(({ counts, length, ...row }) => ({
    ...row, score: terms.reduce((sum, term) => {
      const tf = counts.get(term) ?? 0
      return sum + idf.get(term) * (2.2 * tf) / (tf + 1.2 * (0.25 + 0.75 * length / avg))
    }, 0),
  }))
}

export function retrievalFor(strategy, documents, question, max = 4) {
  const terms = [...new Set(tokenize(question.terms))]
  const pages = documents.filter(document => !question.docs || question.docs.includes(document.id)).flatMap(document =>
    document.pages.filter(page => page.text.trim()).map(({ page, text }) => ({
      id: document.id, name: document.name, publishedAt: document.publishedAt, url: document.url,
      page, text,
    })))
  const pageTermHits = text => scoreText(terms, text).score
  let ranked
  if (strategy === 'chunks') {
    ranked = bm25(pages.flatMap(page => windows(page.text, 800, 640).map(text => ({ ...page, text }))), terms)
  } else {
    ranked = pages.map(page => {
      const context = windows(page.text, 1150, 850).map(text => ({ text, score: pageTermHits(text) }))
        .sort((a,b) => b.score - a.score)[0]
      return { ...page, text: context.text, score: pageTermHits(page.text) + context.score }
    })
  }
  const seen = new Set()
  return ranked.filter(row => row.score > 0).sort((a,b) => b.score - a.score).filter(row => {
    const key = `${row.id}:${row.page}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, max).map(({ score, ...row }) => row)
}

export function submissionError(output, contexts, ids) {
  if (!Array.isArray(output?.answers) || output.answers.length !== ids.length ||
      new Set(output.answers.map(item => item?.id)).size !== ids.length ||
      !output.answers.every(item => ids.includes(item?.id))) return 'answers 必须包含且仅包含 ' + ids.join(', ')
  if (output.decision?.id !== 'decision') return 'decision.id 必须固定为 decision'
  for (const item of [...output.answers, output.decision]) {
    if (!['supported','refused','conditional'].includes(item.disposition) || typeof item.answer !== 'string' ||
        !item.answer.trim() || !Array.isArray(item.sources)) return item.id + ' 缺必要字段'
    if (item.disposition === 'supported' && item.sources.length === 0) return item.id + ' 的肯定答案须引用依据'
    for (const ref of item.sources) {
      if (!contexts[item.id]?.some(page => page.id === ref.document && page.page === ref.page)) {
        return `${item.id} 不允许引用 ${ref.document} 第 ${ref.page} 页；允许列表 ${contexts[item.id].map(p => p.id+':'+p.page).join(', ')}`
      }
    }
  }
  return null
}

export function validateSubmission(output, contexts, ids) {
  return submissionError(output, contexts, ids) === null
}
