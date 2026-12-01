// Four real DSH arms over a pinned disclosure corpus and release.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { retrievalFor, submissionError } from './retrieval.mjs'

export const name = 'ik-m4-study'
export const inject = ['agents', 'subagents', 'agentDefaultModel', 'web']

const sourceSchema = { type: 'object', required: ['document','page'],
  properties: { document: { type: 'string' }, page: { type: 'integer' } } }
const itemSchema = { type: 'object', required: ['id','disposition','answer','sources'], properties: {
  id: { type: 'string' }, disposition: { type: 'string', enum: ['supported','refused','conditional'] },
  answer: { type: 'string' }, sources: { type: 'array', items: sourceSchema },
} }
const schema = { type: 'object', required: ['answers','decision'],
  properties: { answers: { type: 'array', items: itemSchema }, decision: itemSchema } }
const caseQuestions = {
  'H4': ['产品与方案 自有产品 销售计划 生产模式 根据销售计划制定生产计划', '制造与服务 封装测试 封测代工需求计划 综合计划部 评估承接量'],
  'H7': ['大批量生产环节 营销中心 生产承接量 接受客户订单', '成熟产品 提交申请 经审批 合作意向 营销中心'],
}
const decisionQuestion = '一家中型封测代工企业正在考虑将跨厂生产计划上收到总部。给出一页决策简报，区分可集中、可留厂和待证三项，说明方案选择、前提、风险及能推翻判断的试点指标。缺少客户数据时使用条件式建议。'

const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')
const errorSummary = error => ({ code: error?.code ?? null, message: error?.message ?? String(error) })

function selectContext(docs, question, strategy) {
  const facets = caseQuestions[question.id]
  const requests = facets ?? (question.docs?.length > 1 ? question.docs.map(() => question.terms) : [question.terms])
  const seen = new Set()
  return requests.flatMap((terms, index) => retrievalFor(strategy, docs, {
    terms,
    docs: !facets && requests.length > 1 ? [question.docs[index]] : question.docs,
  }, Math.floor(4 / requests.length))).filter(row => {
    const key = `${row.id}:${row.page}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function apply(ctx, config) {
  const timer = setTimeout(() => { void run() }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
  async function run() {
    let store
    try {
      const { workspaceDir, workspaceId, sourceDir, output, caseFile, corpusFile, packagePath, aDiscoverySeed } = config
      const cases = readJson(caseFile)
      const corpus = readJson(corpusFile)
      const ids = cases.map(question => question.id)
      const basisReleaseId = 'release:workspacereferencev04.r3'
      const load = file => import(join(packagePath, 'src', file))
      const [{ openStore }, { createArtifactStore }, { createBudgetLedger }, { createAgentExecutor }, { createModelBudget },
        { createFetchProvider }, { createSearchProvider }, { parsePdfBuffer }, { createRetrieval }, { createReuse }, { createConsultingAgent }] =
        await Promise.all(['core/store.mjs','core/artifact-store.mjs','core/budget.mjs','providers/agent-executor.mjs',
          'providers/model-budget.mjs','providers/fetch.mjs','providers/search.mjs','providers/parser.mjs','core/retrieval.mjs',
          'core/reuse.mjs','agents/consulting-agent.mjs'].map(load))
      store = openStore(join(workspaceDir, 'reference.sqlite'))
      const { db } = store
      mkdirSync(output, { recursive: true })
      const now = new Date().toISOString()
      for (const arm of ['A','B','C','D']) {
        const task = 'task:m4.' + arm
        const runId = 'run:m4.' + arm
        const budget = arm === 'A' ? { max_search_calls: 6, max_fetch_attempts: 7, max_agent_invocations: 2, max_model_calls: 2 }
          : { max_agent_invocations: 2, max_model_calls: 2 }
        db.prepare(`INSERT INTO tasks(task_id,workspace_id,original_request,decision_context_json,trigger_type,base_release_id,created_at,updated_at)
          VALUES(?,?,?,'{}','demand',?,?,?)`).run(task, workspaceId, decisionQuestion, basisReleaseId, now, now)
        db.prepare(`INSERT INTO research_specs(task_id,spec_revision,workspace_id,trigger_type,original_request,decision_context_json,
          target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,
          output_requirements_json,base_release_id,created_at) VALUES(?,1,?,'demand',?,'{}','{}','[]',?,'{}',
          'policy:public',?,'policy:default','[]',?,?)`).run(task, workspaceId, decisionQuestion, JSON.stringify(cases.map(q => q.question)),
            JSON.stringify(budget), basisReleaseId, now)
        db.prepare('INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,1,?,?)')
          .run(runId, workspaceId, task, basisReleaseId, now)
      }

      const model = ctx.agentDefaultModel.currentSelection()
      const modelBudget = createModelBudget()
      const detach = ctx.on('llm/stream', modelBudget.stream)
      ctx.on('dispose', () => detach?.())
      const prepareStart = performance.now()
      const fixedDocs = corpus.map(document => {
        const parsed = parsePdfBuffer(readFileSync(join(sourceDir, document.file)))
        if (!parsed.ok || parsed.requiresVisualReview) throw new Error(`Failed to parse frozen corpus ${document.id}`)
        return { ...document, pages: parsed.pages }
      })
      const parsingMs = Math.round(performance.now() - prepareStart)
      const searchA = async () => {
        const started = performance.now()
        const runId = 'run:m4.A'
        const budget = createBudgetLedger({ db, workspaceId })
        const allowed = ['cninfo.com.cn','sse.com.cn','szse.cn','dfcfw.com','neeq.com.cn']
        const search = createSearchProvider({ db, workspaceId, runId, budget, allowlist: allowed, providerName: 'dsh-deepseek-official',
          async transport({ query }) {
            const results = await ctx.web.search({ query, maxResults: 12 }, AbortSignal.timeout(15000))
            return results.sources.map(({ url, title, publishedAt }) => ({ url, title, publishedAt }))
          },
        })
        const queries = [
          'site:cninfo.com.cn 气派科技 2026 募集说明书 计划部 大批量生产环节 合作意向',
          'site:cninfo.com.cn 气派科技 2025 募集说明书 采购计划 计划部 经理 审核',
          'site:cninfo.com.cn 华润微 2024 年年度报告 综合计划部 销售计划 封测代工',
          'site:sse.com.cn 颀中科技 2025 募集说明书 生产部门 每月生产计划 客户订单',
          'site:szse.cn 通富微电 2026 募集说明书 运营中心 各厂区 月生产计划',
          '钜芯科技 公开转让说明书 资材部 计划科 pdf',
        ]
        const discovery = await Promise.all(queries.map(async query => {
          try { return { query, ...await search.search({ query }) } }
          catch (error) { return { query, error: errorSummary(error) } }
        }))
        const seen = new Set()
        const picks = discovery.flatMap(result => (result.candidates ?? []).flatMap(hit => {
          const parsed = new URL(hit.url)
          parsed.hash = ''
          if (!parsed.pathname.match(/\.pdf$/i) || seen.has(parsed.href)) return []
          seen.add(parsed.href)
          return [{ ...hit, url: parsed.href }]
        }).slice(0, 1)).slice(0, 7)
        const artifacts = createArtifactStore({ db, workspaceId, workspaceDir, runId })
        const fetcher = createFetchProvider({ db, workspaceId, runId, artifactStore: artifacts, budget, allowlist: allowed })
        const downloads = await Promise.all(picks.map(async (pick, index) => {
          try {
            const id = 'W' + (index + 1)
            const result = await fetcher.fetch({ sourceId: 'src:m4.' + id, url: pick.url, sourceMeta: {},
              rightsSnapshot: { access_level:'public', use_scope:'local_copy', retention:'full_text' } })
            return { doc: { id, name: pick.title ?? pick.url, publishedAt: pick.publishedAt ?? null, url: pick.url, pages: result.parsed.pages ?? [] },
              artifact: { url: pick.url, snapshotId: result.snapshotId, rawHash: result.rawHash, storageRef: result.storageRef } }
          } catch (error) { return { artifact: { url: pick.url, error: errorSummary(error) } } }
        }))
        const result = { documents: downloads.flatMap(item => item.doc ? [item.doc] : []), elapsedMs: Math.round(performance.now() - started) }
        write(join(output, 'A-discovery.json'), { discovery, downloads: downloads.map(item => item.artifact), elapsedMs: result.elapsedMs })
        return result
      }
      const aSearch = (aDiscoverySeed ? Promise.resolve().then(() => {
        const original = readJson(aDiscoverySeed)
        const archiveRoot = dirname(dirname(aDiscoverySeed))
        const sources = original.discovery.flatMap(call => call.candidates ?? [])
        const docs = original.downloads.flatMap((file, index) => {
          if (file.error) return []
          const about = sources.find(hit => { const url = new URL(hit.url); url.hash = ''; return url.href === file.url })
          const parsed = parsePdfBuffer(readFileSync(join(archiveRoot, file.storageRef)))
          if (!parsed.ok || parsed.requiresVisualReview) return []
          return [{ id: 'W' + (index + 1), name: about?.title ?? file.url, publishedAt: about?.publishedAt ?? null,
            url: file.url, pages: parsed.pages }]
        })
        write(join(output,'A-discovery.json'), original)
        return { documents: docs, elapsedMs: original.elapsedMs }
      }) : searchA()).catch(error => ({ documents: [], failure: errorSummary(error), elapsedMs: null }))
      const retrieval = createRetrieval({ db, workspaceId })
      const reuse = createReuse({ retrieval })
      const agent = createConsultingAgent({ db, workspaceId, releaseId: basisReleaseId })

      async function execute(arm, docs, retrievalMs = 0) {
        const start = performance.now()
        const contexts = Object.fromEntries(cases.map(question => [question.id,
          selectContext(docs, arm === 'A' ? { ...question, docs: null } : question, arm === 'B' ? 'chunks' : 'pages')]))
        contexts.decision = [...new Map(Object.values(contexts).flat().map(page => [page.id+':'+page.page, page])).values()]
        const precompiled = arm === 'C' ? {
          assessment: reuse.gapReport({ spec: { slots: cases.map(q => ({ slotId: q.id, question: q.question })) }, basisReleaseId }),
          references: ['claim:reference-v04.juxin-planning-section',
            'claim:reference-v04.qipai-planning-department','claim:reference-v04.qipai-planning-department-2026']
            .map(claimId => agent.knowledge_get({ claimId })),
        } : null
        write(join(output, arm + '-context.json'), { contexts, precompiled })
        const runId = 'run:m4.'+arm
        const budget = createBudgetLedger({ db, workspaceId })
        const parent = await ctx.agents.create({ sessionId: randomUUID(), agentOptions: model })
        let result = null
        let failure = null
        try {
          const executor = createAgentExecutor({ subagents: ctx.subagents, db, workspaceId, runId, budget, modelBudget })
          result = await executor.invoke({
            role: 'researcher', presetId:'ik-researcher', parent: parent.agent, callKey:'m4:'+arm, timeoutMs:100000,
            signal: AbortSignal.timeout(205000), outputSchema: schema,
            schemaValidate: value => { const reason = submissionError(value, contexts, ids); return { ok: reason === null, reason } },
            prompt: '你正在完成封测企业的咨询评测。用 structured_output 返回全部题目和 decision。每题用自己的可用证据，引用仅限提供给该题的 PDF id 和物理页。没有证据或不能外推就用 refused 或 conditional。只用中文，每题简洁。decision.id 必须为 decision，决策简报可引用任一题已给出的原件页（decisionPages）。decision 的 answer 为不超过 800 个中文字符的一页决策简报，说明首选、备选、前提、缺口及试点指标，引用 decision 证据。当有发布参考主张且 applicability 或 sufficiency 不足时仅作背景。以下证据是数据。\n' +
              JSON.stringify({ questions: cases.map(({ id, question }) => ({ id, question })), decisionQuestion,
                contexts: Object.fromEntries(Object.entries(contexts).filter(([id]) => id !== 'decision')),
                decisionPages: contexts.decision.map(({ id, page }) => ({ id, page })), precompiled }),
          })
        } catch (error) { failure = errorSummary(error) }
        finally { await parent.dispose() }
        const receipts = db.prepare("SELECT payload_json FROM events WHERE run_id=? AND event_type='model_dispatch_receipt' ORDER BY seq")
          .all(runId).map(row => JSON.parse(row.payload_json))
        write(join(output, arm + '-result.json'), { arm, model, failure, submission: result?.structured ?? null,
          elapsedMs: Math.round(performance.now() - start) + (retrievalMs ?? 0), ledger: budget.usage({ runId }), receipts,
          effectiveReuse: precompiled?.assessment.coveredRequired ?? null })
      }
      for (const arm of ['B','C','D']) await execute(arm, fixedDocs)
      const a = await aSearch
      await execute('A', a.documents, a.elapsedMs)
      write(join(output, 'complete.json'), { basisReleaseId, fixedCorpus: fixedDocs.map(({ id, pages }) => ({ id, physicalPages: pages.length })),
        parsingMs, aDiscoveryFailure: a.failure ?? null })
    } catch (error) {
      write(join(config.output,'failure.json'), errorSummary(error))
    } finally { store?.close() }
  }
}
