import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inputDerivationVersion } from './input-version.mjs'
import { buildFactoryTextViews } from '../../../src/core/factory-layout-views.mjs'
import { buildFactoryContext } from '../../../src/core/factory-context.mjs'
import { k02TargetScope } from './target-scope.mjs'
import { parsePdfBuffer } from '../../../src/providers/parser.mjs'

const [root, output, mode, samplePath] = process.argv.slice(2)
if (mode && !['with-context', 'scope-regression', 'segment-regression', 'supplier-audit-regression', 'technology-regression', 'acquisition-regression', 'chart-vision-regression', 'position-regression', 'governance-regression'].includes(mode)) throw new Error('Unknown context mode')
const regressionPages = new Set(['mpi.pdf:37', 'kulicke.pdf:4', 'kulicke.pdf:44', 'powertech.pdf:91', 'indie.pdf:91'])
if (!root || !output) throw new Error('Usage: node freeze-blind-inputs.mjs <PDF directory> <new output directory>')
if (samplePath && mode !== 'with-context') throw new Error('An alternate holdout requires with-context mode')
const sample = JSON.parse(readFileSync(samplePath ?? new URL('./sample.json', import.meta.url), 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const inputs = sample.flatMap(({ file, sha256, pages }) => {
  if (!/^[a-z-]+\.pdf$/.test(file)) throw new Error('Invalid PDF filename: ' + file)
  const bytes = readFileSync(join(root, file))
  if (hash(bytes) !== sha256) throw new Error('PDF hash mismatch: ' + file)
  const parsed = parsePdfBuffer(bytes)
  if (!parsed.ok) throw new Error('Unparseable PDF: ' + file)
  return pages.filter(row => {
    if (mode === 'scope-regression') return regressionPages.has(file + ':' + row.physicalPage)
    if (mode === 'governance-regression') return file === 'powertech.pdf' && row.physicalPage === 48 ||
      file === 'kulicke.pdf' && row.physicalPage === 18
    if (mode === 'position-regression') return file === 'chipmos.pdf' && row.physicalPage === 28
    if (mode === 'chart-vision-regression') return file === 'powertech.pdf' && row.physicalPage === 91
    if (mode === 'acquisition-regression') return file === 'teradyne.pdf' && row.physicalPage === 63
    if (mode === 'technology-regression') return file === 'kulicke.pdf' && row.physicalPage === 4
    if (mode === 'supplier-audit-regression') return file === 'mpi.pdf' && row.physicalPage === 37
    if (mode === 'segment-regression') return file === 'kulicke.pdf' && row.physicalPage === 44
    return true
  }).map(({ physicalPage, stratum }) => {
    const page = parsed.pages.find(row => row.page === physicalPage)
    if (!page) throw new Error('Missing physical page: ' + file + ' ' + physicalPage)
    return {
      file, sha256, locator: { kind: 'pdf', page: physicalPage }, stratum,
      parser: { name: parsed.parserName, version: parsed.parserVersion },
      firstPageContext: parsed.pages[0].text.slice(0, 1600),
      pageText: page.text,
      ...(mode ? { context: buildFactoryContext(parsed.pages, { kind: 'pdf', page: physicalPage }, page.text, k02TargetScope),
        textViews: buildFactoryTextViews(page.text) } : {}),
      textHash: hash(page.text),
      visualEvidenceAvailableToTextCompiler: false,
    }
  })
})

mkdirSync(output)
const bytes = JSON.stringify(inputs, null, 2) + '\n'
writeFileSync(join(output, 'blind-pages.json'), bytes)
console.log(JSON.stringify({
  sourceCount: new Set(inputs.map(row => row.file)).size,
  ...(mode ? { mode, contextWindows: inputs.flatMap(row => row.context ?? []).length } : {}),
  sampledPages: inputs.length,
  textlessPages: inputs.filter(row => !row.pageText.trim()).length,
  imageBearingPages: inputs.filter(row => row.stratum === 'image-bearing').length,
  blindPagesSha256: hash(bytes),
  inputDerivation: inputDerivationVersion(fileURLToPath(new URL('../../..', import.meta.url)), k02TargetScope),
}, null, 2))
