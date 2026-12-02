import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readFactoryImages, reopenFactoryVisualAnchor } from '../../../src/core/factory-visual-evidence.mjs'
const [root] = process.argv.slice(2)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = readFileSync(join(root, 'compiled.json'))
const report = JSON.parse(bytes)
const [page] = report.results
if (page.file !== 'powertech.pdf' || page.page !== 91 || page.error) throw Error('Powertech page 91 run failed')
const pdf = readFileSync(join(root, 'originals', page.file))
const rawHash = 'sha256:' + hash(pdf)
const { images } = readFactoryImages(pdf, rawHash, page.page)
const latent = page.candidates.filter(row => row.modalityOfEvidence === 'figure')
const deferred = page.deferred.filter(row => row.visual)
const restored = latent.flatMap(c => c.anchors).filter(anchor =>
  reopenFactoryVisualAnchor(images.find(item => item.ref.index === anchor.image.index), anchor)).length
const expectedClear = new Set(['2015:3099', '2016:3238', '2017:3330', '2018:3445', '2019:3463', '2020:3775', '2021:4354', '2023:3931', '2024:2002', '2026(e):5163'])
const numberOfKnownClear = latent.filter(row => expectedClear.has(row.scope.reportedTime + ':' + row.object.literal.value)).length
const unresolved = row => row.scope.reportedTime === '2018' && /測試|测试|test/i.test(row.subject.name)
const possiblyClipped = deferred.filter(row => row.reason === '裁剪边缘穿过可见笔画')
const originalClippedReused = possiblyClipped.some(old => latent.some(candidate => candidate.anchors.some(anchor =>
  anchor.image.index === old.visual.index && JSON.stringify(anchor.valueBox) === JSON.stringify(old.reading.box))))
const expectedTable = page.candidates.filter(row => row.claimType === 'statistical' &&
  row.modalityOfEvidence !== 'figure' && row.anchors.some(anchor => anchor.valueQuote && anchor.basisQuote)).length
const passing = !page.modelStageError && expectedTable >= 20 && numberOfKnownClear > 0 && restored === latent.flatMap(row => row.anchors).length &&
  latent.every(row => row.requiredVisualReview) && !latent.some(unresolved) &&
  possiblyClipped.length > 0 && !originalClippedReused
const clean = latent.map(c => ({ year: c.scope.reportedTime, series: c.subject.name, value: c.object.literal.value,
  unit: c.object.literal.unit, periodKind: c.periodKind, valueBox: c.anchors[0].valueBox, review: c.requiredVisualReview }))
const unclean = deferred.map(row => ({ year: row.reading?.period, series: row.reading?.series,
  valueBox: row.reading?.box, reason: row.reason }))
console.log(JSON.stringify({ run: root, originalSha256: hash(pdf), compiledSha256: hash(bytes),
  pinnedInputsSha256: hash(readFileSync(join(root, 'run-inputs.sha256'))), file: page.file, physicalPage: page.page,
  passing, textLayerCandidates: page.candidates.length - latent.length, tableCandidates: expectedTable,
  figureCandidates: clean.length, figureAnchorsReopened: restored, knownClearReadings: numberOfKnownClear, deferredVisual: deferred.length,
  historicalProbeWindowCandidates: latent.filter(row => /^20(?:1[5-9]|2[01])$/.test(row.scope.reportedTime)).length,
  potentialClipsDeferred: possiblyClipped.length, unresolved2018Accepted: latent.some(unresolved), originalClippedReused,
  modelCalls: report.receipts.map(row => ({ model: row.model, totalTokens: row.tokens?.totalTokens })),
  clean, unclean }, null, 2))

if (!passing) process.exitCode = 1
