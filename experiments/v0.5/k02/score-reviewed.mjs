import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [sealedPath, goldPath, reviewPath] = process.argv.slice(2)
if (!sealedPath || !goldPath || !reviewPath) throw new Error('Usage: node score-reviewed.mjs <sealed output> <gold> <independent reviewed matches>')
const read = path => {
  const bytes = readFileSync(path)
  return { hash: createHash('sha256').update(bytes).digest('hex'), data: JSON.parse(bytes) }
}
const sealed = read(sealedPath)
const gold = read(goldPath)
const { data: review } = read(reviewPath)
if (sealed.hash !== review.sealedOutputSha256 || gold.hash !== review.goldSha256) {
  throw new Error('独立评阅须绑定确切编译输出和基准版本')
}

const candidates = new Set(sealed.data.sealedPages.flatMap(({ result }) =>
  (result.candidates ?? []).map(row => JSON.stringify([result.file, result.page, row.id]))))
const labels = new Set(gold.data.entries.filter(row => row.outcome === 'include')
  .map(row => JSON.stringify([row.file, row.canonicalRef])))
const releaseSample = new Set((review.releaseSample ?? []).map(ref => JSON.stringify(ref)))
if ([...releaseSample].some(ref => !candidates.has(ref))) throw new Error('发布抽样引用不属于封存批次')
const release = { evidence: 0, scope: 0, inspected: 0, seriousErrors: 0 }
const visited = new Set()
const matched = new Set()
const counts = {
  fact: { correct: 0, total: 0 },
  identity: { correct: 0, total: 0 },
  relation: { correct: 0, total: 0 },
  evidence: { correct: 0, total: 0 },
  scope: { correct: 0, total: 0 },
}
const modalities = ['narrative', 'table', 'figure']
const breakdown = new Map(modalities.map(name => [name, {
  ...Object.fromEntries(['precision', 'recall', 'identity', 'relation', 'evidence', 'scope']
    .map(key => [key, { correct: 0, total: 0 }])),
}]))
const withModalities = review.labelModalities != null
const labelModalities = new Map()
if (withModalities) {
  for (const { goldRef, medium } of review.labelModalities) {
    const key = JSON.stringify(goldRef)
    if (!labels.has(key) || labelModalities.has(key) || !breakdown.has(medium)) throw new Error('基准证据形式无效或重复')
    labelModalities.set(key, medium)
    breakdown.get(medium).recall.total++
  }
  if (labelModalities.size !== labels.size) throw new Error('基准证据形式缺失')
}
let seriousErrors = 0
for (const row of review.decisions) {
  const candidate = JSON.stringify(row.candidateRef)
  if (!candidates.has(candidate) || visited.has(candidate)) throw new Error('待评分候选无效或重复')
  visited.add(candidate)
  for (const [dimension, counter] of Object.entries(counts)) {
    const value = row[dimension]
    if (typeof value !== 'boolean' && (value !== null || ['fact', 'evidence', 'scope'].includes(dimension))) {
      throw new Error('独立评阅缺少维度裁决：' + dimension)
    }
    if (value === null) continue
    counter.total++
    if (value) counter.correct++
  }
  if (withModalities) {
    if (!breakdown.has(row.medium)) throw new Error('候选缺少证据形式')
    const metrics = breakdown.get(row.medium)
    for (const dimension of Object.keys(counts)) {
      if (row[dimension] === null) continue
      const metric = metrics[dimension === 'fact' ? 'precision' : dimension]
      metric.total++
      if (row[dimension]) metric.correct++
    }
  }
  if (releaseSample.has(candidate)) {
    release.inspected++
    if (row.evidence) release.evidence++
    if (row.scope) release.scope++
    if (row.seriousError) release.seriousErrors++
  }
  if (row.seriousError === true) seriousErrors++
  else if (row.seriousError !== false) throw new Error('缺少严重错误裁决')
  if (row.goldRef === null) continue
  const target = JSON.stringify(row.goldRef)
  if (!row.fact || !row.evidence || !row.scope || !labels.has(target) || matched.has(target)) {
    throw new Error('召回匹配必须为有证据和范围的唯一正确匹配')
  }
  matched.add(target)
  if (withModalities) breakdown.get(labelModalities.get(target)).recall.correct++
}
const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null
const scores = Object.fromEntries(Object.entries(counts).map(([name, raw]) =>
  [name, { ...raw, rate: ratio(raw.correct, raw.total) }]))
const recall = { correct: matched.size, total: labels.size, rate: ratio(matched.size, labels.size) }
const coverageComplete = visited.size === candidates.size
const releaseComplete = releaseSample.size > 0 && release.inspected === releaseSample.size
const candidateThresholdsMet = coverageComplete && scores.fact.rate >= 0.9 && recall.rate >= 0.8 &&
  scores.identity.rate >= 0.9 && scores.relation.rate >= 0.9
const thresholdResult = candidateThresholdsMet && releaseComplete && release.seriousErrors === 0 &&
  release.evidence === release.inspected && release.scope === release.inspected
console.log(JSON.stringify({
  sealedOutputSha256: sealed.hash, goldSha256: gold.hash,
  candidates: candidates.size, reviewedCandidates: visited.size, coverageComplete,
  scores, recall: { ...recall, lowerBound: !coverageComplete }, seriousErrors, releaseSample: { ...release, expected: releaseSample.size, complete: releaseComplete },
  ...(withModalities ? { byMedium: Object.fromEntries([...breakdown].map(([medium, metrics]) =>
    [medium, Object.fromEntries(Object.entries(metrics).map(([name, value]) =>
      [name, { ...value, rate: ratio(value.correct, value.total) }]))])) } : {}),
  candidateThresholdsMet, measuredThresholdsMet: thresholdResult,
}, null, 2))
