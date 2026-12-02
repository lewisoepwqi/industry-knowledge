import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertInputDerivation } from './input-version.mjs'
import { k02TargetScope } from './target-scope.mjs'

export const name = 'ik-k02-blind'
export const inject = ['agents', 'subagents', 'agentDefaultModel', 'attachments']

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n')

export function apply(ctx, { root, packagePath }) {
  const controller = new AbortController()
  const timer = setTimeout(() => { void run() }, 1000)
  ctx.on('dispose', () => { clearTimeout(timer); controller.abort() })

  async function run() {
    let store
    const parents = []
    try {
      const bytes = readFileSync(join(root, 'blind-pages.json'))
      const { blindPagesSha256, mode, visualModel, inputDerivation, batch, groundedNarratives, diagramRelations,
        segmentedExtraction } = JSON.parse(readFileSync(join(root, 'blind-input-manifest.json')))
      if (sha(bytes) !== blindPagesSha256) throw new Error('盲跑页输入哈希不一致')
      if (inputDerivation || /^k02-holdout-03/.test(batch ?? '')) assertInputDerivation(inputDerivation, packagePath, k02TargetScope)
      const pages = JSON.parse(bytes)
      const issuers = new Map(readFileSync(join(root, 'sources.tsv'), 'utf8').trim().split('\n')
        .map(line => line.split('\t')).map(([id, issuer]) => [id + '.pdf', issuer]))
      for (const page of pages) {
        if (!issuers.get(page.file) || sha(page.pageText) !== page.textHash) throw new Error('盲跑页记录校验失败')
      }
      const load = path => import(join(packagePath, 'src', path))
      const [{ openStore, bootstrapGenesis }, { createBudgetLedger }, { createAgentExecutor },
        { createModelBudget }, { compileFactoryInputs, factoryRegistryVersion }, { hasRuledTableHeader, readRuledTable }, { createFactoryScopeLookup, readFactoryTextBlocks }, { parsePdfBuffer }] = await Promise.all([
        'core/store.mjs', 'core/budget.mjs', 'providers/agent-executor.mjs',
        'providers/model-budget.mjs', 'core/factory-compiler.mjs', 'core/factory-ruled-table.mjs', 'core/factory-text-blocks.mjs', 'providers/parser.mjs',
      ].map(load))
      store = openStore(join(root, 'blind.sqlite'))
      const workspaceId = 'workspace:k02'
      const runId = 'run:k02.blind'
      const maxCalls = pages.length * ((visualModel ? 22 : 2) + (groundedNarratives === true ? 4 : 0) +
        (visualModel && diagramRelations === true ? 6 : 0) + (segmentedExtraction === true ? 47 : 0))
      bootstrapGenesis(store.db, { workspaceId, runId, taskId: 'task:k02.blind', predicateRegistryVersion: factoryRegistryVersion, now: new Date().toISOString(),
        spec: { original_request: 'K02 固定样本原始页盲跑',
          budget_json: JSON.stringify({ max_agent_invocations: maxCalls, max_model_calls: maxCalls }) } })
      const budget = createBudgetLedger({ db: store.db, workspaceId })
      const modelBudget = createModelBudget()
      ctx.on('llm/stream', modelBudget.stream)
      const executor = createAgentExecutor({ subagents: ctx.subagents, db: store.db, workspaceId, runId, budget, modelBudget })
      const model = ctx.agentDefaultModel.currentSelection()
      const runStarted = Date.now()
      const results = Array(pages.length).fill(null)
      let cursor = 0
      const scopeLookups = new Map()

      async function readChart(parent, ref) {
        const jpg = readFileSync(join(root, 'chart.jpg'))
        const attachment = await ctx.attachments.saveImage({ data: jpg, mediaType: 'image/jpeg', name: 'chart.jpg' })
        const schema = { type: 'object', required: ['entries'], properties: { entries: { type: 'array', items: {
          type: 'object', required: ['year', 'series', 'value', 'status'], additionalProperties: false,
          properties: { year: { type: 'string' }, series: { type: 'string', enum: ['packaging', 'testing'] },
            value: { type: 'string' }, status: { type: 'string', enum: ['readable', 'uncertain'] } },
        } } } }
        const out = await executor.invoke({ role: 'researcher', presetId: 'ik-researcher', parent,
          callKey: 'k02-chart:' + ref.evidenceId, signal: controller.signal, timeoutMs: 140000, outputSchema: schema,
          schemaValidate: value => Array.isArray(value?.entries) && value.entries.length > 0 &&
            value.entries.length <= 24 && value.entries.every(row => /^(?:201[5-9]|202[01])$/.test(row?.year) &&
              ['packaging', 'testing'].includes(row.series) &&
              (row.status === 'uncertain' && row.value === '' || row.status === 'readable' && /^[\d,]+$/.test(row.value))) &&
            new Set(value.entries.map(row => row.year + ':' + row.series)).size === value.entries.length,
          prompt: [{ type: 'text', text: '只读图中 2015–2021 年黄色 IC封裝業 与绿色 IC測試業的柱内原数值，分别映射 packaging 和 testing。不要换算、估读、补数，也不要引用任何外部资料。不能从图辨认时输出 uncertain 和空值。按图例和横轴定位。' },
            { type: 'image', attachment }] })
        return { authoritative: false, candidates: [], deferred: [], visualProbe: out.structured,
          imageSha256: sha(jpg), imageLocator: { page: ref.page, objectId: 266 } }
      }

      async function worker(workerIndex) {
        const parent = await ctx.agents.create({ sessionId: 'factory-k02-blind-' + workerIndex, agentOptions: model })
        parents.push(parent)
        const vision = visualModel && await ctx.agents.create({ sessionId: 'factory-k02-visual-' + workerIndex, agentOptions: visualModel })
        if (vision) parents.push(vision)
        for (let index = cursor++; index < pages.length; index = cursor++) {
          const page = pages[index]
          const ref = { file: page.file, page: page.locator.page, evidenceId: 'ev:k02.blind.' + (index + 1) }
          const started = Date.now()
          try {
            const original = join(root, 'originals', page.file)
            const tableEvidence = /^[a-z-]+\.pdf$/.test(page.file) && existsSync(original) && hasRuledTableHeader(page.pageText)
              ? readRuledTable(readFileSync(original), 'sha256:' + page.sha256, page.locator.page) ??
                { unresolved: true, locator: page.locator }
              : null
            const groundedTextBlocks = (groundedNarratives === true || segmentedExtraction === true) &&
              /^[a-z-]+\.pdf$/.test(page.file) && existsSync(original)
              ? readFactoryTextBlocks(readFileSync(original), 'sha256:' + page.sha256, page.locator.page) : null
            const result = mode === 'chart-vision-regression' ? await readChart(parent.agent, ref) : await compileFactoryInputs({
              groundedNarratives: groundedNarratives === true, segmentedExtraction: segmentedExtraction === true,
              targetScope: k02TargetScope, timeoutMs: mode === 'segment-regression' ? 170000 : 100000,
              registryVersion: factoryRegistryVersion, executor, parent: parent.agent, signal: controller.signal,
              lookupScope: (_id, actor) => {
                if (!groundedTextBlocks) return null
                if (!scopeLookups.has(page.sha256)) {
                  const raw = readFileSync(original)
                  if (sha(raw) !== page.sha256) throw new Error('定向补证的原件哈希与冻结输入不同')
                  scopeLookups.set(page.sha256, createFactoryScopeLookup(raw, 'sha256:' + page.sha256, parsePdfBuffer(raw).pages, k02TargetScope))
                }
                return scopeLookups.get(page.sha256)(actor)
              },
              callKey: 'k02-blind:' + ref.evidenceId,
              evidence: [{ ...ref, issuer: { name: issuers.get(page.file), basis: 'frozen_public_source_catalog' },
                locator: page.locator, quote: page.pageText, documentContext: page.firstPageContext, context: page.context ?? [], textViews: page.textViews ?? [],
                rawHash: 'sha256:' + page.sha256, parsedHash: 'sha256:' + page.textHash, ...(tableEvidence ? { tableEvidence } : {}), ...(groundedTextBlocks ? { groundedTextBlocks } : {}) }] },
              vision && { parent: vision.agent, diagramRelations: diagramRelations === true, saveImage: options => ctx.attachments.saveImage(options),
                documentFor: source => {
                  if (!/^[a-z-]+\.pdf$/.test(source.file)) throw new Error('Invalid original filename')
                  return readFileSync(join(root, 'originals', source.file))
                } })
            results[index] = { ...ref, ...result, elapsedMs: Date.now() - started }
          } catch (error) {
            results[index] = { ...ref, error: { code: error.code ?? 'UNKNOWN', message: error.message }, elapsedMs: Date.now() - started }
          }
          write(join(root, 'page-' + (index + 1) + '.json'), results[index])
        }
      }
      const settled = await Promise.allSettled([0, 1, 2].map(worker))
      const failedWorker = settled.find(item => item.status === 'rejected')
      if (failedWorker) throw failedWorker.reason
      if (results.some(row => row === null)) throw new Error('不是所有抽样页都已留下回执')
      write(join(root, 'compiled.json'), { blindPagesSha256, elapsedMs: Date.now() - runStarted,
        model: { provider: model.provider, model: model.model }, visualModel, results,
        usage: budget.usage({ runId }), receipts: store.db.prepare(
          "SELECT payload_json FROM events WHERE event_type='model_dispatch_receipt' ORDER BY seq"
        ).all().map(row => JSON.parse(row.payload_json)) })
    } catch (error) {
      write(join(root, 'failure.json'), { code: error.code ?? 'UNKNOWN', message: error.message })
    } finally {
      await Promise.allSettled(parents.map(parent => parent.dispose()))
      store?.close()
    }
  }
}
