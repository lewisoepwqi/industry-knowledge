import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrapGenesis, openStore } from '../../../../src/core/store.mjs'
import { planFactoryRun } from '../../../../src/core/factory-plan.mjs'
import { discoverFactoryEvidence } from '../../../../src/core/factory-discovery.mjs'
import { createArtifactStore } from '../../../../src/core/artifact-store.mjs'
import { screenFactoryPassages } from '../../../../src/core/factory-screen.mjs'
import { compileFactoryEvidence, normalizeFactoryFacts } from '../../../../src/core/factory-compiler.mjs'
import { buildFactoryContext } from '../../../../src/core/factory-context.mjs'
import { extractSegmentStatistics, overlapsSegmentStatistic } from '../../../../src/core/factory-segment-table.mjs'
import { extractSupplierAuditStatistics, overlapsSupplierAuditStatistic } from '../../../../src/core/factory-supplier-audit-table.mjs'
import { extractAnnualStatistics, overlapsAnnualStatistic } from '../../../../src/core/factory-annual-table.mjs'
import { findFactorySnapshot } from '../../../../src/core/factory-snapshot.mjs'
import { createBudgetLedger } from '../../../../src/core/budget.mjs'

test('主题冻结、双轮取证、缺口保留及无额外调用重放', async t => {
  const workspaceDir = mkdtempSync(join(tmpdir(), 'factory-test-'))
  const store = openStore(join(workspaceDir, 'test.sqlite'))
  t.after(() => { store.close(); rmSync(workspaceDir, { recursive: true }) })
  const { db } = store
  const workspace = { workspaceDir, db, workspaceId: 'workspace:test', runId: 'run:factory' }
  bootstrapGenesis(db, { ...workspace, taskId: 'task:factory', now: new Date().toISOString(),
    spec: { original_request: '封装测试行业能力', budget_json: JSON.stringify({
      max_search_calls: 2, max_fetch_attempts: 2, max_model_calls: 2, max_agent_invocations: 2, max_units: 6,
    }) } })
  let calls = 0
  const unit = { domain: '流程体系', question: '谁承担封装测试工序？', query: '封装测试 工序',
    sourceStrategy: '发行人披露', acceptance: '可定位到工序', counterQuestion: '哪些封装测试工序外包？' }
  const executor = { async invoke({ schemaValidate }) {
    calls++
    const structured = { units: [unit] }
    assert.ok(schemaValidate(structured))
    assert.equal(schemaValidate({ units: [unit, unit] }), false)
    return { structured }
  } }
  const plan = await planFactoryRun({ ...workspace, executor })
  assert.deepEqual(await planFactoryRun({ ...workspace, executor }), plan)
  assert.equal(calls, 1)
  let searches = 0
  const args = { workspace, plan, budget: createBudgetLedger(workspace),
    policy: { domains: ['example.org'], rights: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' } },
    searchTransport: async ({ query }) => {
      searches++
      if (searches === 2) assert.ok(query.includes('子公司 年报'))
      return [{ title: '甲公司', url: 'https://example.org/' + searches }]
    },
    screen: options => screenFactoryPassages({ ...options, executor: { async invoke({ schemaValidate, prompt }) {
      const partial = prompt.includes('全资子公司')
      const structured = { disposition: partial ? 'partial' : 'unrelated', passage: partial ? 0 : -1,
        issuerExcerpt: '', reason: '需进一步查证具体法人', followUpTerms: ['子公司', '年报'] }
      assert.ok(schemaValidate(structured))
      assert.equal(schemaValidate({ ...structured, passage: 5 }), false)
      return { structured }
    } } }),
    fetchTransport: async () => ({ status: 200, mime: 'text/html', body: searches === 1
      ? '<p>封装测试工序由本公司全资子公司承担。</p>'
      : '<p>封装测试工序是本报告主题，全球设备开支增加。</p>' }),
  }
  const report = await discoverFactoryEvidence(args)
  assert.deepEqual(await discoverFactoryEvidence(args), report)
  await assert.rejects(discoverFactoryEvidence({ ...args, policy: { ...args.policy,
    rights: { ...args.policy.rights, expires_at: '2020-01-01' } } }), /权限/)
  const snapshotAccess = { ...workspace, artifactStore: createArtifactStore(workspace), url: 'https://example.org/1' }
  assert.equal(findFactorySnapshot(snapshotAccess).snapshotId, report.rounds[0].snapshotId)
  db.prepare("UPDATE sources SET rights_json='{}' WHERE workspace_id=?").run(workspace.workspaceId)
  await assert.rejects(discoverFactoryEvidence(args), /授权已变化/)
  assert.equal(findFactorySnapshot(snapshotAccess), null)
  db.prepare("UPDATE research_specs SET questions_json='[]' WHERE task_id=?").run('task:factory')
  await assert.rejects(planFactoryRun({ ...workspace, executor }), /冻结版本/)
  assert.equal(calls, 1)
  assert.equal(searches, 2)
  assert.equal(report.rounds.length, 2)
  assert.ok(report.rounds[0].evidenceId)
  assert.equal(report.rounds[1].assessment.disposition, 'unrelated')
  assert.equal(report.rounds[1].evidenceId, null)
  assert.equal(db.prepare("SELECT count(*) AS n FROM evidence WHERE status='candidate'").get().n, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM releases').get().n, 1)
})

test('编译保留不同证据与实质冲突，未知时点的跨原件主张不合并', () => {
  const base = { enterprise: '甲科技股份有限公司', subject: '甲科技股份有限公司',
    subjectType: 'Enterprise', predicate: 'has_organization_unit', object: '计划部',
    objectType: 'OrganizationUnit', time: '2025', statement: '甲公司设计划部', polarity: 'positive' }
  const evidence = ['a', 'b', 'c'].map(evidenceId => ({ evidenceId, rawHash: 'raw-' + evidenceId,
    issuer: { name: base.enterprise } }))
  const result = normalizeFactoryFacts({ evidence, gaps: ['人数无法映射'], facts: [
    { ...base, evidenceId: 'a' }, { ...base, evidenceId: 'b' },
    { ...base, evidenceId: 'b', polarity: 'negative' },
    { ...base, evidenceId: 'a', time: 'unknown' }, { ...base, evidenceId: 'b', time: 'unknown' },
    { ...base, evidenceId: 'c', enterprise: '乙科技股份有限公司' },
  ] })
  assert.equal(result.candidates.length, 4)
  assert.deepEqual(result.candidates.find(row => row.scope.reportedTime === '2025' && row.polarity === 'positive').evidenceIds, ['a', 'b'])
  assert.equal(result.candidates.filter(row => row.scope.reportedTime === null).length, 2)
  assert.equal(result.conflicts.length, 1)
  assert.equal(result.deferred.length, 2)
  assert.equal(new Set(result.candidates.map(row => row.object.entity_id)).size, 1)
})

test('范围编译只用同句事实原文确定时间，报告年和其他活动时间保持未知', () => {
  const relevanceQuote = 'The Patent Department aligns R&D with advanced packaging and testing needs.'
  const dated = 'In 2025, ' + relevanceQuote
  const report = '2024 ESG Report\nA different project started in 2024. ' + relevanceQuote
  const targetScope = { name: '封测', terms: ['advanced packaging and testing'] }
  const source = { evidenceId: 'ev:time', rawHash: 'raw-time', locator: { kind: 'pdf', page: 55 },
    issuer: { name: 'Example' }, quote: report }
  const fact = { evidenceId: source.evidenceId, enterprise: 'Example', subject: 'Patent Department',
    subjectType: 'OrganizationUnit', predicate: 'executes', object: 'Market alignment', objectType: 'Activity',
    time: '2024', statement: relevanceQuote, polarity: 'positive', relevanceQuote }
  const compile = (row, evidence) =>
    normalizeFactoryFacts({ facts: [row], gaps: [], evidence: [evidence], targetScope }).candidates[0]
  const unknown = compile(fact, source)
  assert.equal(unknown.scope.reportedTime, null)
  assert.equal(unknown.scope.unresolvedTimeInDocument, source.rawHash)
  assert.equal(compile({ ...fact, timeQuote: report }, source).scope.reportedTime, null)
  assert.equal(compile({ ...fact, time: '2025', timeQuote: dated }, source).scope.reportedTime, null)
  const explicit = compile({ ...fact, time: '2025', timeQuote: dated }, { ...source, quote: dated })
  assert.equal(explicit.scope.reportedTime, '2025')
  assert.deepEqual(explicit.timeAnchors, [{ evidenceId: source.evidenceId, locator: source.locator, quote: dated }])
})

test('按段编译保留先后成功候选并报告中间失败，仍由完整原文核验', async () => {
  const targetScope = { name: '封测', terms: ['advanced packaging'] }
  const locator = { kind: 'pdf', page: 66 }
  const passages = ['Department A performs advanced packaging testing.', 'Department B performs advanced packaging testing.',
    'Department C performs advanced packaging testing.']
  const evidence = [{ evidenceId: 'ev:sections', rawHash: 'raw-sections', locator, issuer: { name: 'Example' },
    quote: passages.join('\n'), groundedTextBlocks: passages.map((passage, index) => ({
      locator, text: passage + '\n' + String(index).repeat(1000),
    })) }]
  const calls = []
  const executor = { async invoke({ callKey, prompt, schemaValidate }) {
    const index = calls.length
    calls.push(callKey)
    assert.match(prompt, new RegExp(passages[index], 'u'))
    assert.doesNotMatch(prompt, new RegExp(passages[(index + 1) % passages.length], 'u'))
    if (index === 1) throw Object.assign(new Error('deadline'), { code: 'DEADLINE_EXCEEDED' })
    const statement = passages[index]
    const fact = { evidenceId: 'ev:sections', enterprise: 'Example', subject: statement.split(' performs')[0],
      subjectType: 'OrganizationUnit', predicate: 'executes', object: 'advanced packaging testing', objectType: 'Activity',
      time: 'unknown', statement, polarity: 'positive', relevanceQuote: statement, scopeEntity: '', scopeContextId: '' }
    const invalid = { ...fact, object: 'unattested activity', relevanceQuote: 'unknown advanced packaging assertion' }
    const structured = { facts: [fact, invalid], statistics: [], gaps: [] }
    assert.ok(schemaValidate(structured))
    return { structured }
  } }
  const result = await compileFactoryEvidence({ evidence, executor, targetScope, callKey: 'sections', segmentedExtraction: true })
  assert.deepEqual(calls, ['sections:section:1', 'sections:section:2', 'sections:section:3'])
  assert.deepEqual(result.candidates.map(row => row.subject.name), ['Department A', 'Department C'])
  assert.deepEqual(result.extractionSections, { total: 3, attempted: 3,
    failures: [{ section: 2, evidenceId: 'ev:sections', code: 'DEADLINE_EXCEEDED' }] })
  assert.equal(result.modelStageError.code, 'DEADLINE_EXCEEDED')
  assert.equal(result.deferred.length, 2)
})

test('编译保留原文数值、单位及估计口径，并拒绝越范围或无据数值', () => {
  const targetScope = { name: '封测', terms: ['IC Packaging'] }
  const source = { evidenceId: 'ev:e1', issuer: { name: '甲科技' }, rawHash: 'raw-1',
    locator: { kind: 'pdf', page: 8 }, quote: 'IC Packaging 482.5 14.0%\nGroup restructuring notes',
    context: [{ locator: { kind: 'pdf', page: 7 }, quote: '2025 IC Packaging expected, in NTD billions' }] }
  const value = { evidenceId: 'ev:e1', enterprise: '甲科技', subject: '台湾 IC Packaging',
    subjectType: 'Industry', metric: '产业产值', value: '482.50', unit: '十亿新台币',
    denominator: '台湾 IC 封装业合计', time: '2025', periodKind: 'estimate', sampleFrame: '台湾 IC 封装业',
    statement: '估计产值 482.5 十亿新台币', valueQuote: 'IC Packaging 482.5 14.0%',
    basisQuote: '2025 IC Packaging expected, in NTD billions', relevanceQuote: 'IC Packaging' }
  const result = normalizeFactoryFacts({ facts: [{
    evidenceId: 'ev:e1', enterprise: '甲科技', subject: '甲科技', subjectType: 'Enterprise',
    predicate: 'has_organization_unit', object: '重组部门', objectType: 'OrganizationUnit', time: '2025',
    statement: '存在集团重组部门', polarity: 'positive', relevanceQuote: 'Group restructuring notes',
  }], gaps: [], evidence: [source], targetScope, statistics: [
    value, { ...value, value: '482.500' },
    { ...value, value: '482.6' },
    { ...value, denominator: 'unknown' },
    { ...value, basisQuote: '2025 historic result' },
    { ...value, relevanceQuote: 'semiconductor packaging invented quote' },
  ] })
  assert.equal(result.candidates.length, 1)
  const [candidate] = result.candidates
  assert.deepEqual(candidate.object.literal, { value: '482.5', unit: '十亿新台币', denominator: '台湾 IC 封装业合计' })
  assert.equal(candidate.periodKind, 'estimate')
  assert.equal(candidate.modality, 'possible')
  assert.deepEqual(candidate.anchors[0].basisLocator, { kind: 'pdf', page: 7 })
  assert.equal(candidate.anchors.length, 1)
  assert.equal(result.deferred.length, 5)
})

test('年度金额与同比逐列绑定，冲突单位必须有正文同口径数值佐证', () => {
  const quote = [
    'The IC packaging industry amounted to NT$482.5 billion.',
    '2024-2026 Taiwan IC Industry Value', 'Unit：NT $billions',
    'In NTD M   2024   YoY   2025   YoY   2026(e)   YoY',
    'IC Packaging   423.3   -7.7%   482.5   14.0%   516.3   7.0%',
    'IC Industry value   5315.1   22.4%   6522.5   22.7%   7715.0   18.3%',
  ].join('\n')
  const source = { evidenceId: 'ev:table', issuer: { name: 'PTI' }, locator: { kind: 'pdf', page: 91 }, quote,
    context: [{ locator: { kind: 'pdf', page: 90 },
      quote: "IEK expected that the revenue of Taiwan's IC industry will reach NT$6,522.5 billion in 2025." }] }
  const targetScope = { name: 'IC packaging', terms: ['IC Packaging'] }
  const stats = extractAnnualStatistics(source, targetScope)
  const result = normalizeFactoryFacts({ facts: [], gaps: [], statistics: stats, evidence: [source], targetScope })
  assert.equal(result.deferred.length, 0)
  assert.deepEqual(result.candidates.map(row => [row.scope.reportedTime, row.periodKind, row.object.literal.value, row.object.literal.unit]), [
    ['2024', 'historical', '423.3', 'NT$ billions'], ['2024', 'historical', '-7.7', '%'],
    ['2025', 'estimate', '482.5', 'NT$ billions'], ['2025', 'estimate', '14', '%'],
    ['2026', 'forecast', '516.3', 'NT$ billions'], ['2026', 'forecast', '7', '%'],
  ])
  const estimate = stats.find(row => row.time === '2025' && row.unit === 'NT$ billions')
  const prose = { ...estimate, subject: '台湾 IC Packaging industry', metric: 'industry revenue', periodKind: 'historical',
    value: '482.500', unit: 'NT$ billion', valueQuote: 'NT$482.5 billion' }
  assert.equal(overlapsAnnualStatistic(prose, estimate), true)
  assert.equal(overlapsAnnualStatistic({ ...prose, unit: 'NT$ billion（十亿新台币）' }, estimate), true)
  assert.equal(overlapsAnnualStatistic({ ...prose, unit: 'NT$ billion（百万新台币）' }, estimate), false)
  assert.equal(overlapsAnnualStatistic({ ...prose, time: '2024' }, estimate), false)
  assert.equal(overlapsAnnualStatistic({ ...prose, unit: 'NT$ millions' }, estimate), false)
  assert.match(result.candidates[0].anchors[0].unitCorroborationQuote, /482\.5 billion/)
  assert.deepEqual(extractAnnualStatistics({ ...source, quote: quote.replace('amounted to NT$482.5', 'amounted to NT$999.5') }, targetScope), [])
  assert.deepEqual(extractAnnualStatistics({ ...source, context: [] }, targetScope), [])
})

test('跨页范围须由同一具名对象桥接，发行人背景不能替代业务证据', () => {
  const local = 'Carsem SZ supplier audit\nMPI owns the subsidiary Carsem SZ.\nHolding group equity and financial restructuring'
  const scoped = 'The subsidiaries provide outsourced semiconductor assembly and testing.\nCarsem SZ supplier audit site is listed under operations.'
  const targetScope = { name: 'semiconductor assembly', terms: ['semiconductor assembly'] }
  const locator = { kind: 'pdf', page: 37 }
  const context = buildFactoryContext([
    { page: 4, text: scoped }, { page: 36, text: 'Prior period financial statement' }, { page: 37, text: local },
    { page: 80, text: 'Generic supplier audit in a separate semiconductor assembly case.' },
  ], locator, local, targetScope)
  assert.equal(context.find(row => row.kind === 'period').id, 'period-p36')
  assert.equal(context.find(row => row.kind === 'scope').id, 'scope-p4')
  const base = { evidenceId: 'ev:crosspage', enterprise: 'MPI', subject: 'MPI',
    subjectType: 'Enterprise', predicate: 'has_organization_unit', object: 'Carsem SZ',
    objectType: 'OrganizationUnit', time: 'unknown', statement: 'Carsem SZ is referenced in operational audit.',
    polarity: 'positive', relevanceQuote: 'Carsem SZ supplier audit', relationQuote: 'MPI owns the subsidiary Carsem SZ.', scopeEntity: 'Carsem SZ',
    scopeContextId: 'scope-p4' }
  const result = normalizeFactoryFacts({ facts: [
    base,
    { ...base, object: 'unrelated holding group' },
    { ...base, scopeContextId: 'period-p36' },
    { ...base, scopeContextId: 'scope-p999' },
    { ...base, relevanceQuote: 'Holding group equity and financial restructuring' },
  ], gaps: [], targetScope, evidence: [{ evidenceId: base.evidenceId, issuer: { name: 'MPI' },
    locator, quote: local, context, rawHash: 'source-hash' }] })
  assert.equal(result.candidates.length, 1)
  assert.equal(result.deferred.length, 4)
  assert.deepEqual(result.candidates[0].scopeAnchors, [{ evidenceId: base.evidenceId,
    locator: { kind: 'pdf', page: 4 }, quote: scoped, entity: 'Carsem SZ',
    localLocator: locator, localQuote: base.relevanceQuote }])
})

test('分部统计保留主体和集团分母，旧版或错行的数值不能进入候选', () => {
  const evidenceId = 'ev:segment'
  const issuer = { name: '甲封测' }
  const fact = { evidenceId, enterprise: issuer.name, subject: 'Ball Bonding Equipment', subjectType: 'OrganizationUnit',
    metric: '净营收占比', value: '44.8', unit: '%', denominator: '集团净营收 654081 千美元',
    time: 'FY2025', periodKind: 'historical', sampleFrame: '全部报告分部合计', statement: '球焊设备占营收 44.8%',
    valueQuote: '44.8 %', basisQuote: '2025 share of group revenue', relevanceQuote: '' }
  const source = { evidenceId, issuer, rawHash: 'hash', locator: { kind: 'pdf', page: 44 },
    quote: '2025 share of group revenue\nBall Bonding Equipment   $ 292,951\n    44.8 %\nWedge Bonding Equipment   110,593   16.9 %' }
  const input = { facts: [], statistics: [fact, { ...fact, value: '16.9', valueQuote: '16.9 %' }], gaps: [],
    evidence: [source] }
  const current = normalizeFactoryFacts(input)
  assert.equal(current.registryVersion, '1.3.0')
  assert.equal(current.candidates.length, 1)
  assert.match(current.deferred[0].reason, /同一表行/)
  const [candidate] = current.candidates
  assert.equal(candidate.subject.name, 'Ball Bonding Equipment')
  assert.equal(candidate.scope.organizationUnitId, candidate.subject.entity_id)
  assert.notEqual(candidate.scope.organizationUnitId, candidate.scope.enterpriseId)
  assert.equal(candidate.scope.sampleFrame, candidate.subject.name)
  assert.equal(candidate.object.literal.denominator, fact.denominator)
  assert.match(candidate.anchors[0].unitValueRow, /Ball Bonding Equipment.*\n44\.8/)
  assert.deepEqual(candidate.anchors[0].unitValueLocator, source.locator)
  const residual = { ...fact, subject: 'All Others', value: '3.3', valueQuote: '3.3 %' }
  const residualResult = normalizeFactoryFacts({
    ...input, statistics: [residual],
    facts: [{ evidenceId, enterprise: issuer.name, subject: issuer.name, subjectType: 'Enterprise',
      predicate: 'has_organization_unit', object: 'All Others', objectType: 'OrganizationUnit',
      time: 'FY2025', statement: '集团有其他分部', polarity: 'positive' }],
    evidence: [{ ...source, quote: source.quote + '\nAll Others   21671   3.3 %' }],
  })
  assert.equal(residualResult.candidates.length, 0)
  assert.equal(residualResult.deferred.length, 2)
  assert.ok(residualResult.deferred.every(row => row.reason.startsWith('混合剩余')))
  const old = normalizeFactoryFacts({ ...input, registryVersion: '1.2.0' })
  assert.equal(old.candidates.length, 0)
  assert.match(old.deferred[0].reason, /1\.2\.0/)
})

test('分部财务表逐列保留期间、分母和符号，模型超时仍返回已核表格', async () => {
  const quote = [
    'The following table reflects the net revenue by reportable segment:',
    '(dollar amounts in        2025        2024        $ Change        % Change',
    'thousands)           % of total     % of total net',
    '           Net Revenue    net    Net Revenue    revenue',
    'Ball Bonding Equipment   $ 90   revenue',
    '                           16.4 % $ 100    20.0 %  $ (10)  (10.0)%',
    'Wedge Bonding Equipment    110    20.0 %    100     20.0 %    10    10.0 %',
    'All Others                 350    63.6 %    300     60.0 %    50    16.7 %',
    'Total net revenue          550    100.0 %   500     100.0 %   50    10.0 %',
  ].join('\n')
  const targetScope = { name: '封测', terms: ['semiconductor assembly'] }
  const evidence = [{
    evidenceId: 'ev:segment-cols', issuer: { name: '甲封测' }, locator: { kind: 'pdf', page: 44 }, quote,
    context: [
      { id: 'scope-p4', kind: 'scope', locator: { kind: 'pdf', page: 4 },
        quote: 'Semiconductor assembly segments are Ball Bonding Equipment, Wedge Bonding Equipment and All Others.' },
      { id: 'currency-p51', kind: 'currency', locator: { kind: 'pdf', page: 51 },
        quote: 'The results use the reporting currency, the U.S. dollar.' },
    ],
  }]
  const rows = extractSegmentStatistics(evidence[0], targetScope)
  assert.equal(rows.length, 12)
  assert.deepEqual(rows.slice(0, 6).map(row => [row.table.column, row.time, row.value, row.unit]), [
    [1, 'FY2025', '90', 'USD thousand'], [2, 'FY2025', '16.4', '%'],
    [3, 'FY2024', '100', 'USD thousand'], [4, 'FY2024', '20.0', '%'],
    [5, 'FY2025', '-10', 'USD thousand'], [6, 'FY2025', '-10.0', '%'],
  ])
  assert.equal(rows[1].denominator, '集团净营收 550 千美元')
  assert.equal(rows[3].denominator, '集团净营收 500 千美元')
  assert.equal(rows[5].table.comparisonYear, '2024')
  assert.equal(overlapsSegmentStatistic({ ...rows[1], value: '16.40', valueQuote: '16.4 %' }, rows[1]), true)
  assert.equal(overlapsSegmentStatistic({ ...rows[1], subject: 'Wedge Bonding Equipment' }, rows[1]), false)
  assert.equal(extractSegmentStatistics({ ...evidence[0], context: evidence[0].context.slice(0, 1) }, targetScope).length, 0)
  assert.equal(extractSegmentStatistics({ ...evidence[0],
    quote: quote.replace('by reportable segment', 'by region') }, targetScope).length, 0)
  const misaligned = { ...evidence[0], quote: quote.replace('16.4 %', '19.4 %') }
  assert.equal(extractSegmentStatistics(misaligned, targetScope).length, 6)
  const result = await compileFactoryEvidence({ evidence, targetScope, executor: { async invoke() {
    throw Object.assign(new Error('timed out'), { code: 'DEADLINE_EXCEEDED' })
  } } })
  assert.equal(result.authoritative, false)
  assert.equal(result.candidates.length, 12)
  assert.equal(result.modelStageError.code, 'DEADLINE_EXCEEDED')
  assert.equal(result.candidates[0].anchors[0].table.currencyAnchor.locator.page, 51)
  assert.equal(result.candidates[5].anchors[0].table.comparisonQuote, '$ 100')
})

test('供应商审计结果按站点和维度分别保存，分母与审核状态取自原文', async () => {
  const line = (focus, items, performance, results = '') =>
    [focus.padEnd(20), items.padEnd(26), performance.padEnd(30), results].join('').trimEnd()
  const header = line('Focus', 'Key items', 'Performance indicators', 'Results')
  const quote = [
    '甲公司 ANNUAL REPORT 2025',
    'Social and environmental assessment in supply chain',
    header,
    line('RBA standards', 'human rights', 'policies', 'r   Site Alpha: 8/12 suppliers audited'),
    line('', 'safety', 'working environment', 'r   Site Beta: 13/13 suppliers audited'),
    line('Environmental', 'water use', 'monitoring system', 'r   Site Alpha: 8/12 suppliers audited'),
    line('management', 'energy use', 'improvement initiatives', 'r   Site Beta: 13/13 suppliers audited'),
    line('system', 'pollution', ''),
    line('Ethics', 'r   anti-bribery', 'policies', 'r   Site Alpha: 8/12 suppliers audited'),
    line('', 'r   reporting', 'mechanism', 'r   Site Beta: 13/13 suppliers audited'),
    line('Conflict mineral', 'compliance', 'confirmation', '37 suppliers'),
    '', '2026 target: 90% of suppliers pass their audit.',
  ].join('\n')
  const targetScope = { name: '半导体封装', terms: ['semiconductor assembly'] }
  const source = { evidenceId: 'ev:msa', issuer: { name: '甲公司' }, locator: { kind: 'pdf', page: 37 },
    quote, context: [{ id: 'scope-p4', kind: 'scope', locator: { kind: 'pdf', page: 4 },
      quote: 'The semiconductor assembly subsidiaries are Site Alpha and Site Beta.' }] }
  const stats = extractSupplierAuditStatistics(source, targetScope)
  assert.equal(stats.length, 6)
  assert.deepEqual(stats.map(row => [row.subject, row.table.focus, row.value, row.denominator]), [
    ['Site Alpha', 'RBA standards', '8', '12'], ['Site Beta', 'RBA standards', '13', '13'],
    ['Site Alpha', 'Environmental management system', '8', '12'], ['Site Beta', 'Environmental management system', '13', '13'],
    ['Site Alpha', 'Ethics', '8', '12'], ['Site Beta', 'Ethics', '13', '13'],
  ])
  assert.ok(stats.every(row => row.time === '2025' && row.table.periodQuote.includes('ANNUAL REPORT 2025')))
  assert.equal(overlapsSupplierAuditStatistic({ ...stats[0], unit: '%', value: '66.7', metric: 'audit coverage' }, stats[0]), true)
  assert.equal(overlapsSupplierAuditStatistic({ ...stats[0], valueQuote: '2026 target: 90%' }, stats[0]), false)
  assert.equal(extractSupplierAuditStatistics({ ...source, quote: quote.replace('8/12', '15/12') }, targetScope).length, 5)
  assert.equal(extractSupplierAuditStatistics({ ...source, context: [] }, targetScope).length, 0)
  const result = await compileFactoryEvidence({ evidence: [source], targetScope, executor: { async invoke() {
    throw Object.assign(new Error('timed out'), { code: 'DEADLINE_EXCEEDED' })
  } } })
  assert.equal(result.modelStageError.code, 'DEADLINE_EXCEEDED')
  const coverage = result.candidates.filter(row => row.claimType === 'statistical')
  const items = result.candidates.filter(row => row.expression?.template_id === 'supplier_assessment_item')
  assert.equal(new Set(coverage.map(row => row.id)).size, 6)
  assert.ok(items.some(row => row.expression.slots.focus === 'Ethics' &&
    row.expression.slots.column === 'Key items' && row.expression.slots.item === 'anti-bribery'))
  assert.deepEqual(coverage[0].object.literal, { value: '8', unit: 'suppliers', denominator: '12' })
  assert.equal(coverage[0].anchors[0].table.focus, 'RBA standards')
  assert.equal(coverage[2].anchors[0].table.focus, 'Environmental management system')
  assert.ok(coverage.every(row => row.scopeAnchors[0].locator.page === 4))
})

test('供应商政策限定于原件报告范围并始终要求人审', async () => {
  const source = {
    evidenceId: 'ev:policy', issuer: { name: '甲封测' }, locator: { kind: 'pdf', page: 37 },
    quote: [
      '甲封测 ANNUAL REPORT 2025', 'Sustainability Statement',
      'As outlined, we require our suppliers to commit to compliance with our Group Supplier Code of Conduct and',
      'Ethics, upholding standards including, but not limited to:',
      'r       applicable laws', 'r       labor and human rights', 'Next report section.',
      'Site Alpha: 8/12 suppliers audited', 'Site Beta: 13/13 suppliers audited',
    ].join('\n'),
    context: [
      { id: 'boundary-p24', kind: 'document-boundary', locator: { kind: 'pdf', page: 24 },
        quote: 'Organizational boundary\nThis statement covers the following businesses in its scope:\n甲一  Suzhou  Site Alpha\n甲二  Ipoh  Site Beta' },
      { id: 'scope-p4', kind: 'scope', locator: { kind: 'pdf', page: 4 },
        quote: 'Our semiconductor assembly businesses are Site Alpha and Site Beta.' },
    ],
  }
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const targetScope = { name: '封测', terms: ['semiconductor assembly'] }
  const result = await compileFactoryEvidence({ evidence: [source], targetScope, executor })
  assert.equal(result.candidates.length, 3)
  assert.equal(result.candidates[0].expression.slots.subject, 'suppliers')
  assert.equal(result.candidates[0].expression.slots.relation, 'requires_commitment')
  assert.equal(result.candidates[1].expression.slots.subject, 'Group Supplier Code of Conduct and Ethics')
  assert.equal(result.candidates[1].expression.slots.relation, 'lists_standard')
  assert.ok(result.candidates.every(row => row.claimType === 'normative' &&
    row.modality === 'required' && row.humanReviewRequired && row.anchors[0].boundary.locator.page === 24))
  assert.deepEqual(result.candidates[0].scope.namedSites, ['Site Alpha', 'Site Beta'])
  const withoutBoundary = await compileFactoryEvidence({ evidence: [{ ...source, context: source.context.slice(1) }],
    targetScope, executor })
  assert.equal(withoutBoundary.candidates.length, 0)
})

test('培训清单绑定报告范围，课程主题不被编译成已达成的能力', async () => {
  const evidence = [{
    evidenceId: 'ev:curriculum', issuer: { name: '甲封测' }, locator: { kind: 'pdf', page: 55 },
    quote: '甲封测 ANNUAL REPORT 2025\nSustainability Statement\nTraining and education\nThe training curriculum covers key areas including machinery and equipment, quality, and health and safety.',
    context: [
      { kind: 'document-boundary', id: 'boundary-p24', locator: { kind: 'pdf', page: 24 },
        quote: 'Organizational boundary\nThis statement covers the following businesses in its scope:\n甲一  Suzhou  Site Alpha\n甲二  Ipoh  Site Beta' },
      { kind: 'scope', id: 'scope-p4', locator: { kind: 'pdf', page: 4 },
        quote: 'Our semiconductor assembly businesses are Site Alpha and Site Beta.' },
    ],
  }]
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const targetScope = { name: '封测', terms: ['semiconductor assembly'] }
  const result = await compileFactoryEvidence({ evidence, targetScope, executor })
  assert.deepEqual(result.candidates.map(row => row.expression.slots.topic), ['machinery and equipment', 'quality', 'health and safety'])
  assert.ok(result.candidates.every(row => row.expression.template_id === 'training_curriculum_topic' &&
    row.scope.namedSites.length === 2 && row.anchors[0].boundary.locator.page === 24))
  const narrowed = await compileFactoryEvidence({ targetScope, executor, evidence: [{
    ...evidence[0], context: [evidence[0].context[0], { ...evidence[0].context[1], quote: 'Site Alpha does semiconductor assembly.' }],
  }] })
  assert.equal(narrowed.candidates.length, 0)
})

test('栏式技术披露可复开原栏，量产预期保持可能模态', async () => {
  const left = [
    'Within Wedge Bonding, we released the Demo-A which', 'supports demanding power semiconductor manufacturing.',
    'These solutions support various manufacturing operations.',
    'This is the description of the original report for review.',
    'Our note refers to a series of advanced packaging transitions.',
    'Additionally, we recently shipped our first HBM system',
    'in the December quarter and continue to anticipate',
    'vertical wire will enter high-volume production in late',
    'calendar year 2026, providing separate paths to market.',
    'This statement applies to the disclosed technology only.',
  ]
  const quote = left.map((line, i) => line.padEnd(69) + 'Side column text ' + (i + 1) + ' with unrelated detail').join('\n')
  const { buildFactoryTextViews } = await import('../../../../src/core/factory-layout-views.mjs')
  const views = buildFactoryTextViews(quote)
  assert.equal(views.length, 2)
  const source = { quote, textViews: views, evidenceId: 'ev:tech', issuer: { name: '甲封测' },
    locator: { kind: 'pdf', page: 4 }, context: [
      { id: 'scope-p13', kind: 'scope', locator: { kind: 'pdf', page: 13 },
        quote: 'Wedge Bonding Equipment serves semiconductor assembly businesses.' },
    ] }
  const targetScope = { name: '封测', terms: ['semiconductor assembly', 'advanced packaging'] }
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const result = await compileFactoryEvidence({ evidence: [source], targetScope, executor })
  assert.ok(result.candidates.some(row => row.expression.slots.action === 'introduced' &&
    row.expression.slots.object === 'Demo-A' && row.scopeAnchors[0].localLocator.page === 4))
  const outlook = result.candidates.find(row => row.expression.slots.action === 'projected_production')
  assert.equal(outlook.modality, 'possible')
  assert.equal(outlook.scopeAnchors[0].textView.id, 'left-column')
  assert.match(outlook.scope.reportedTime, /2026/)
})

test('技术收购估算绑定交易时点和货币，不把金额分配给发行人整体', async () => {
  const quote = [
    'On January 31, 2025, 甲封测 acquired from Example its automated test equipment technology for a total purchase price of 17.6 million Euros, equivalent to $18.3 million, subject to customary adjustments.',
    "Thereafter the results have been included in 甲封测's Semiconductor Test segment from the date of acquisition.",
    "As of the acquisition date, the purchase price allocation was goodwill of $1.3 million. The fair values of the tangible and identifiable intangible assets acquired and liabilities assumed are based on management's estimates and assumptions.",
  ].join('\n')
  const evidence = [{
    evidenceId: 'ev:trade', issuer: { name: '甲封测' }, locator: { kind: 'pdf', page: 63 }, quote,
    context: [{ kind: 'currency', id: 'currency-p12', locator: { kind: 'pdf', page: 12 },
      quote: 'Our financial statements are denominated in U.S. dollars.' }],
  }]
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const result = await compileFactoryEvidence({ evidence, executor, targetScope: { name: '测试', terms: ['Semiconductor Test'] } })
  assert.deepEqual(result.candidates.map(row => row.object.literal.value), ['18.3', '1.3'])
  assert.ok(result.candidates.every(row => row.scope.reportedTime === 'January 31, 2025' &&
    row.scope.sampleFrame.includes('Example') && row.periodKind === 'estimate' && row.modality === 'possible'))
  assert.equal(result.candidates[0].anchors[0].table.originalAmount, '17.6 million')
})

test('供应策略覆盖目标保留周期和分母，冲突矿产确认不等同于合规判定', async () => {
  const { extractSupplierProgram } = await import('../../../../src/core/factory-supplier-policy.mjs')
  const source = { quote: [
    'Conflict mineral management    Confirmation of compliance from',
    'management                                     37 suppliers',
    'We have a group of 34 shared key direct material suppliers, with whom our direct material spending comprises 85% of the Group’s total direct material procurement.',
    'Our supply chain strategy aims to cover 80% of the 34 suppliers every 2-3 years.',
  ].join('\n') }
  const { statistics } = extractSupplierProgram(source, { boundary: 'bound' })
  assert.equal(statistics.length, 4)
  const target = statistics.find(row => row.periodKind === 'forecast')
  assert.equal(target.value, '80')
  assert.equal(target.denominator, '34 家共享关键直接材料供应商')
  assert.equal(target.cadence, '2-3 years')
  assert.equal(statistics.find(row => row.value === '37').metric, '已收到冲突矿产合规确认的供应商家数')
  assert.equal(extractSupplierProgram(source, null).statistics.length, 0)
})

test('职位列示用具名档案和业务段定位上下文，财务职位及无档案职位不迁入业务范围', async () => {
  const { buildPositionEvidence } = await import('../../../../src/core/factory-position-evidence.mjs')
  const quote = [
    '2. Remuneration to President and Vice Presidents', 'Year 2025 (Unit: NT$ thousands; %)',
    'Executive Vice President     Jane Rivera', 'Vice President   Alice Chen     40,947',
    'Executive Vice President     Peter Rivera',
  ].join('\n')
  const column = (left, right) => left.padEnd(50) + right
  const pages = [
    { page: 28, text: quote },
    { page: 21, text: [
      column('', 'Nationality        Gender    appointed'),
      column('Executive Vice President,', 'R.O.C.'),
      column('North Operation Manufacturing Center', ''),
      column('Jane Rivera', ''),
      column('Vice President, Finance &', 'R.O.C.'),
      column('Accounting Management Center', ''),
      column('Alice Chen', ''),
    ].join('\n') },
    { page: 109, text: 'Main Business Contents\nCompany provides assembly and testing services.\nBusiness groups report to the Operation Manufacturing Center.' },
  ]
  const targetScope = { name: '封测', terms: ['assembly and testing'] }
  const locator = { kind: 'pdf', page: 28 }
  const context = buildPositionEvidence(pages, locator, quote, targetScope)
  assert.deepEqual(context.map(row => [row.person, row.profile.locator.page, row.business.locator.page]), [['Jane Rivera', 21, 109]])
  assert.equal(buildPositionEvidence(pages.slice(0, 2), locator, quote, targetScope).length, 0)
  assert.equal(buildPositionEvidence([...pages, { ...pages[1], page: 22 }], locator, quote, targetScope).length, 0)
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const result = await compileFactoryEvidence({ targetScope, executor,
    evidence: [{ evidenceId: 'ev:positions', issuer: { name: '甲封测' }, locator, quote, context }] })
  assert.equal(result.candidates.length, 1)
  const [candidate] = result.candidates
  assert.equal(candidate.expression.slots.person, 'Jane Rivera')
  assert.equal(candidate.expression.slots.report_year, '2025')
  assert.equal(candidate.expression.slots.position, 'Executive Vice President')
  assert.equal(candidate.anchors[0].businessScope.locator.page, 109)
  assert.equal(candidate.scope.validFrom, undefined)
})

test('相同列头和未完结句允许索引下一页续文，但续文不免除范围门禁', () => {
  const header = 'Implementation Status\nAssessment Item    Summary Explanation\n'
  const quote = header + 'Environmental governance and sustainability'
  const next = header + 'goals for the production process.'
  const locator = { kind: 'pdf', page: 48 }
  const targetScope = { name: '封测', terms: ['packaging and testing'] }
  const context = buildFactoryContext([{ page: 48, text: quote }, { page: 49, text: next }], locator, quote, targetScope)
  assert.deepEqual(context.map(row => [row.kind, row.locator.page]), [['continuation', 49]])
  const terminated = buildFactoryContext([{ page: 48, text: quote + '.' }, { page: 49, text: next }], locator, quote + '.', targetScope)
  assert.equal(terminated.length, 0)
  const result = normalizeFactoryFacts({ facts: [{ evidenceId: 'ev:48', enterprise: '甲测试',
    subject: '甲测试', subjectType: 'Enterprise', predicate: 'has_organization_unit',
    object: 'Environmental governance', objectType: 'OrganizationUnit', time: '2025', polarity: 'positive',
    statement: '发行人有环境治理部门', relevanceQuote: 'Environmental governance and sustainability',
    scopeEntity: 'Environmental governance', scopeContextId: 'continuation-p49' }],
    gaps: [], evidence: [{ evidenceId: 'ev:48', issuer: { name: '甲测试' }, locator, quote, context }], targetScope })
  assert.equal(result.candidates.length, 0)
})

test('生产治理同时依赖局部披露、同表续文和业务证明，认证保留原年份口径', async () => {
  const director = 'Assessment Item    Implementation Status    Summary Explanation'
  const quote = [
    director, '3. Environmental Issues',
    '       (1) PTI has established an environmental management system based on the',
    '           characteristics of our industry.',
    '           OHSAS 18001 (now ISO 45001) occupational safety and health management system in 2004.',
    '           Environmental, safety and', '-48-',
  ].join('\n')
  const scope = { name: '封测', terms: ['packaging and testing'] }
  const locator = { kind: 'pdf', page: 48 }
  const continuation = director + '\nsustainability goals are reviewed for the PTI production process.'
  const pages = [
    { page: 48, text: quote }, { page: 49, text: continuation },
    { page: 88, text: 'Business Scope\nThe Company primarily provides Integrated Circuit (IC)\npackaging and testing services.' },
  ]
  const context = buildFactoryContext(pages, locator, quote, scope)
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const source = { evidenceId: 'ev:gov', issuer: { name: '甲' }, quote, locator, context }
  const result = await compileFactoryEvidence({ evidence: [source], executor, targetScope: scope })
  assert.equal(result.candidates.length, 2)
  const certification = result.candidates.find(row => row.expression.slots.practice === 'occupational_safety_certification')
  assert.equal(certification.scope.reportedTime, '2004')
  assert.match(certification.statements[1], /OHSAS 18001/)
  assert.equal(certification.anchors[0].scopeProof.locator.page, 88)
  assert.equal(certification.anchors[0].scopeProof.continuation.locator.page, 49)
  const unscoped = await compileFactoryEvidence({ evidence: [{ ...source,
    context: buildFactoryContext(pages.slice(0, 2), locator, quote, scope) }], executor, targetScope: scope })
  assert.equal(unscoped.candidates.length, 0)
})

test('产品应用和财务分部列报不自动转为企业行业分类或组织隶属', () => {
  const targetScope = { name: '封测', terms: ['advanced packaging', 'semiconductor test'] }
  const quote = 'Segment products support advanced packaging transitions. The results have been included in the Semiconductor Test segment.'
  const evidence = [{ evidenceId: 'ev:typing', issuer: { name: '甲' }, quote }]
  const base = { evidenceId: 'ev:typing', enterprise: '甲', time: '2025', statement: '披露范围', polarity: 'positive' }
  const results = normalizeFactoryFacts({ gaps: [], evidence, targetScope, facts: [
    { ...base, subject: '甲', subjectType: 'Enterprise', predicate: 'classified_as', object: 'advanced packaging',
      objectType: 'Industry', relevanceQuote: 'Segment products support advanced packaging transitions.' },
    { ...base, subject: 'AET', subjectType: 'OrganizationUnit', predicate: 'part_of', object: 'Semiconductor Test',
      objectType: 'OrganizationUnit', relevanceQuote: 'The results have been included in the Semiconductor Test segment.' },
  ] })
  assert.equal(results.candidates.length, 0)
  assert.match(results.deferred[0].reason, /归类/)
  assert.match(results.deferred[1].reason, /列报/)
})

test('培训实践保留披露范围与重点，不把能力发展重点写成成效', async () => {
  const { extractWorkforcePractices } = await import('../../../../src/core/factory-training-curriculum.mjs')
  const quote = [
    '甲 ANNUAL REPORT 2025', 'Sustainability Statement', 'Training and education',
    'We strive to maintain our culture through providing skills training and career development programs.',
    'We encourage ongoing employee engagement initiatives.',
    'Our learning and development approach focuses on strengthening technical competencies.',
  ].join('\n')
  const source = { evidenceId: 'ev:training-practice', issuer: { name: '甲' }, locator: { kind: 'pdf', page: 55 }, quote,
    context: [
      { id: 'boundary-p24', kind: 'document-boundary', locator: { kind: 'pdf', page: 24 },
        quote: 'Organizational boundary\nThis statement covers the following businesses in its scope:\n甲一   Suzhou   Site Alpha' },
      { id: 'scope-p4', kind: 'scope', locator: { kind: 'pdf', page: 4 },
        quote: 'Site Alpha provides semiconductor assembly services.' },
    ] }
  const scope = { name: '封测', terms: ['semiconductor assembly'] }
  const practices = extractWorkforcePractices(source, scope)
  assert.deepEqual(practices.map(row => row.kind), ['career_development_practice', 'employee_engagement_practice', 'training_focus'])
  assert.match(practices.at(-1).quote, /focuses on/)
  assert.ok(practices.every(row => row.sites.join(',') === 'Site Alpha'))
})

test('集团当年排放用报告范围证明，业务介绍不能代替范围且比较年度不能沿用', async () => {
  const targetScope = { name: '封测', terms: ['assembly and test'] }
  const title = 'Example Group Sustainability Report 2025'
  const boundary = { page: 3, text: [
    title + '   1', 'About This Report',
    'Example Group and entities under its operational control present this report.',
    'Reporting Scope', 'The report covers the calendar year from 1 January to December 31, 2025.',
    'It includes data and information from the following Example business entities',
    'unless otherwise noted: Example Singapore Ltd. and Example Shanghai Ltd.',
  ].join('\n') }
  const business = { page: 8, text: [
    title + '   6', 'About Example Group',
    'Example Group specializes in manufacturing assembly and test services for semiconductor chips.',
  ].join('\n') }
  const row = 'Scope 3 Emissions    271,895    313,185'
  const table = { page: 29, text: [
    title + '   27', 'Scope 3 GHG emissions', 'Emissions (tCO2e)    2024    2025', row,
    'Our current Scope 3 inventory covers Categories 1 to 9, as presented above.',
  ].join('\n') }
  const locator = { kind: 'pdf', page: 29 }
  const source = { evidenceId: 'ev:emissions', issuer: { name: 'Example Group' }, locator, quote: row }
  const fact = { evidenceId: 'ev:emissions', enterprise: 'Example Group', subject: 'Example Group', subjectType: 'Enterprise',
    metric: 'Scope 3 GHG emissions (total)', value: '313185', unit: 'tCO2e', time: '2025',
    denominator: 'not applicable (absolute emissions)', periodKind: 'historical', sampleFrame: 'Example Group as reported',
    statement: 'Example Group total Scope 3 emissions in 2025 were 313,185 tCO2e.', relevanceQuote: row, valueQuote: row,
    basisQuote: 'Emissions (tCO2e)    2024    2025', scopeContextId: 'scope-p8', scopeEntity: 'Example Group' }
  const compile = (pages, statistic) => normalizeFactoryFacts({ facts: [], statistics: [statistic], gaps: [],
    evidence: [{ ...source, context: buildFactoryContext(pages, locator, row, targetScope) }], targetScope })
  const pages = [boundary, business, table]
  const candidate = compile(pages, fact).candidates[0]
  const withContext = { ...source, context: buildFactoryContext(pages, locator, row, targetScope) }
  const deadline = { async invoke() { throw Object.assign(new Error('deadline'), { code: 'DEADLINE_EXCEEDED' }) } }
  const retained = await compileFactoryEvidence({ evidence: [withContext], executor: deadline, targetScope })
  assert.deepEqual(retained.candidates.map(item => item.id), [candidate.id])
  assert.equal(retained.modelStageError.code, 'DEADLINE_EXCEEDED')
  await assert.rejects(() => compileFactoryEvidence({ evidence: [{ ...withContext, quote: 'an unrelated sentence' }],
    executor: deadline, targetScope }), /deadline/)

  assert.equal(candidate?.object.literal.value, '313185')
  assert.equal(candidate.scopeAnchors[0].reportingBoundary.locator.page, 3)
  assert.equal(candidate.scopeAnchors[0].industryEvidence.locator.page, 8)
  assert.equal(candidate.anchors[0].basisLocator.page, 29)
  const rowLabel = compile(pages, { ...fact, subject: 'Scope 3 Emissions', subjectType: 'Activity' }).candidates[0]
  assert.deepEqual(rowLabel, candidate)
  assert.equal(compile([business, table], fact).candidates.length, 0)
  assert.equal(compile([boundary, table], fact).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, time: '2024', value: '271895' }).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, value: '271895' }).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, unit: 'kgCO2e' }).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, subject: 'Example Shanghai Ltd.', subjectType: 'OrganizationUnit' }).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, metric: 'Scope 1 emissions' }).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, metric: 'Scope 3 emissions intensity' }).candidates.length, 0)
  assert.equal(compile(pages, { ...fact, periodKind: 'forecast' }).candidates.length, 0)
  const sectorText = 'Our semiconductor assembly and test operations.'
  const tableWithSector = { ...table, text: table.text + '\n' + sectorText }
  const fallback = normalizeFactoryFacts({ facts: [], statistics: [{ ...fact, relevanceQuote: sectorText }], gaps: [],
    evidence: [{ ...source, quote: tableWithSector.text,
      context: buildFactoryContext([business, tableWithSector], locator, tableWithSector.text, targetScope) }], targetScope })
  assert.equal(fallback.candidates.length, 0)
  assert.match(fallback.deferred[0].reason, /集团排放表/)
  assert.equal(compile([boundary, business, { ...table, text: table.text + '\nScope 3 excludes the Shanghai site.' }], fact).candidates.length, 0)
})

test('待核草稿保留原件和条件，无法复开的引文不会进入草稿或候选', async () => {
  const source = { evidenceId: 'ev:flood', rawHash: 'sha256:' + 'f'.repeat(64),
    locator: { kind: 'pdf', page: 40 },
    quote: 'Based on our qualitative assessment, coastal floods are only material to our operations in China.',
    context: [{ id: 'assessment', locator: { kind: 'pdf', page: 37 },
      quote: 'Manufacturing and head office sites in Singapore, China, Thailand and Indonesia.' }],
  }
  const proposal = { evidenceId: source.evidenceId, subject: 'Example Group', modality: 'conditional',
    statement: '定性评估认为沿海洪水仅对中国运营具有重大性。',
    conditions: '仅限定性评估涵盖的中国运营，未陈述灾害已发生。',
    sourceQuote: source.quote, contextId: 'assessment', contextQuote: source.context[0].quote,
    reason: '现有关系无法保留风险评估范围' }
  const executor = { async invoke({ schemaValidate, outputSchema }) {
    assert.ok(outputSchema.properties.drafts)
    const structured = { facts: [], statistics: [], gaps: [], drafts: [
      proposal, proposal, { ...proposal, sourceQuote: 'This quotation is fabricated in the fixture.' },
      { ...proposal, contextQuote: 'This supplemental citation does not occur on page 37.' },
      { ...proposal, evidenceId: 'ev:foreign' },
    ] }
    assert.ok(schemaValidate(structured))
    return { structured }
  } }
  const compiled = await compileFactoryEvidence({ evidence: [source], executor, callKey: 'draft-regression' })
  assert.equal(compiled.candidates.length, 0)
  assert.equal(compiled.drafts.length, 1)
  const [draft] = compiled.drafts
  assert.equal(draft.reviewStatus, 'pending')
  assert.equal(draft.publishable, false)
  assert.equal(draft.conditions, proposal.conditions)
  assert.deepEqual(draft.anchors.map(anchor => anchor.locator.page), [40, 37])
  assert.equal(compiled.deferred.filter(item => item.reason === '待核草稿引文无法复开').length, 3)
})

test('共享表值保持证据并退回单厂归属，同页其他统计继续编译', async () => {
  const tableEvidence = { locator: { kind: 'pdf', page: 43 }, bands: [{
    subjects: ['Fab A Ltd.', 'Fab B Ltd.'], values: [{ unit: 'MW', value: '12' }, { unit: 'kWh/year', value: '1,175.6' }],
  }] }
  const source = { evidenceId: 'ev:table', issuer: { name: 'Example Group' }, locator: tableEvidence.locator, tableEvidence,
    quote: 'Fabrication Assembly\nInstalled PV capacity in MW\nFab A Ltd.  12  1,175.6\nAssembly fan count 12' }
  const base = { evidenceId: source.evidenceId, enterprise: 'Example Group', subject: 'Fab A Ltd.', subjectType: 'OrganizationUnit',
    metric: 'Installed PV capacity', value: '12', unit: 'MW', denominator: 'absolute', time: '2024',
    periodKind: 'historical', sampleFrame: 'Fab A Ltd.', statement: 'Fab A installed 12 MW', valueQuote: 'Fab A Ltd.  12  1,175.6',
    basisQuote: 'Installed PV capacity in MW', relevanceQuote: 'Fabrication Assembly', scopeEntity: '', scopeContextId: '' }
  const other = { ...base, subject: 'Assembly', subjectType: 'BusinessCapability', metric: 'Fan count', unit: 'count',
    sampleFrame: 'Assembly', valueQuote: 'Assembly fan count 12', basisQuote: 'Fabrication Assembly', statement: 'Assembly has 12 fans' }
  const executor = { async invoke({ schemaValidate }) {
    const structured = { facts: [], statistics: [base, { ...base, value: '12.0' }, other], gaps: [] }
    assert.ok(schemaValidate(structured))
    return { structured }
  } }
  const output = await compileFactoryEvidence({ evidence: [source], executor, callKey: 'shared-table',
    targetScope: { name: 'Assembly', terms: ['Assembly'] } })
  assert.equal(output.tableEvidence[0].bands[0].subjects.length, 2)
  assert.deepEqual(output.candidates.map(row => row.metric), ['Fan count'])
  assert.equal(output.deferred.filter(row => /共享范围/.test(row.reason)).length, 2)
})

test('待核草稿可沿同页单一文字块复开，但不能跨栏拼接或引用异页', async () => {
  const { collectEvidenceDrafts } = await import('../../../../src/core/factory-evidence-drafts.mjs')
  const locator = { kind: 'pdf', page: 66 }
  const quote = 'Production moved gradually to the new facility.'
  const block = { locator, text: quote, boxCentipoints: [11, 22, 33, 44], textHash: 'sha256:' + 'c'.repeat(64) }
  const source = { evidenceId: 'ev:sections', locator, rawHash: 'sha256:' + 'b'.repeat(64),
    quote: 'Production moved gradually reporting overview to the new facility.', groundedTextBlocks: [block] }
  const draft = { evidenceId: source.evidenceId, sourceQuote: quote, subject: 'Example', modality: 'reported',
    statement: '生产逐步迁至新厂', conditions: '未披露', reason: '生产迁移需要独立核验', contextId: '', contextQuote: '' }
  const read = (blocks, row = draft) =>
    collectEvidenceDrafts([row], [{ ...source, groundedTextBlocks: blocks }])
  const result = read([block]).drafts[0]
  assert.equal(result.publishable, false)
  assert.equal(result.reviewStatus, 'pending')
  assert.deepEqual(result.anchors[0].boxCentipoints, block.boxCentipoints)
  assert.equal(result.anchors[0].textHash, block.textHash)
  assert.equal(read([{ ...block, locator: { kind: 'pdf', page: 67 } }]).drafts.length, 0)
  assert.equal(read([{ ...block, text: 'Production moved gradually' }, { ...block, text: 'to the new facility.' }]).drafts.length, 0)
  assert.equal(read([block], { ...draft, sourceQuote: 'Production moved quickly to the new facility.' }).drafts.length, 0)
})

test('待核草稿的独立裁决使用草稿 ID，同时校验每条决定且不更改可发布标志', async () => {
  const { verifyFactoryDrafts } = await import('../../../../src/core/factory-compile-entry.mjs')
  const draft = { id: 'draft:flood', subject: 'Factory Group', statement: 'Floods may disrupt operations',
    conditions: 'Scenario assessment', modality: 'conditional', anchors: [{ locator: { kind: 'pdf', page: 40 }, quote: 'Assessment text' }],
    publishable: false }
  const executor = { async invoke(call) {
    assert.equal(call.role, 'verifier')
    assert.ok(call.prompt.includes('Scenario assessment'))
    assert.equal(call.schemaValidate({ decisions: [{ id: 'claim:other', outcome: 'supported', reason: 'wrong ID' }] }), false)
    const row = { id: draft.id, subject: 'supported', scope: 'insufficient', modality: 'supported',
      quote: 'Assessment text', reason: '该评估引文没有交代具体适用场址' }
    assert.equal(call.schemaValidate({decisions: [{ ...row, reason: '占位' }]}), false)
    assert.equal(call.schemaValidate({decisions: [{ ...row, quote: 'Uncited assessment text' }]}), false)
    const structured = { decisions: [row] }
    assert.ok(call.schemaValidate(structured))
    return { structured }
  } }
  const decisions = await verifyFactoryDrafts({ drafts: [draft], executor, callKey: 'draft-test' })
  assert.equal(decisions[0].outcome, 'insufficient')
  assert.equal(draft.publishable, false)
})

test('光伏披露统计保留共享站点、表内合计和报告年度，拒绝未经证明的站点范围', async () => {
  const locator = { kind: 'pdf', page: 43 }
  const rawHash = 'sha256:' + 'b'.repeat(64)
  const sites = Array.from({ length: 8 }, (_, i) => 'Fab ' + i + ' Ltd.')
  const siteProof = { kind: 'photovoltaic-boundary', locator: { kind: 'pdf', page: 6 },
    quote: '8 existing plants: ' + sites.join(', ') }
  const industry = { kind: 'photovoltaic-industry', locator: { kind: 'pdf', page: 5 },
    quote: 'Example Group is a provider of integrated circuit manufacturing with packaging and final testing.' }
  const tableEvidence = { locator, originalHash: rawHash, heading: '2024 Environmental, Social, and Governance (ESG) Report',
    plantCount: 8, dpi: 144, bands: [
      { subjects: sites, total: false, status: 'Under construction',
        values: [{ label: 'Installed PV Capacity', value: '12', unit: 'MW', boxPx: [10, 20, 30, 40] }] },
      { subjects: [], total: true, status: '/',
        values: [
          { label: 'Installed PV Capacity', value: '38.132', unit: 'MW', boxPx: [10, 30, 30, 50] },
          { label: 'Estimated Carbon Reduction', value: '8,229', unit: 'tons of CO₂ equivalent/year', boxPx: [10, 30, 30, 50] },
        ] },
    ] }
  const source = { evidenceId: 'ev:pv', issuer: { name: 'Example Group' }, rawHash, locator, tableEvidence,
    quote: '2024 Environmental, Social, and Governance (ESG) Report', context: [industry, siteProof] }
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const targetScope = { name: 'Packaging', terms: ['packaging'] }
  const compile = evidence => compileFactoryEvidence({ evidence: [evidence], executor, targetScope })
  const output = await compile(source)
  assert.deepEqual(output.candidates.map(row => row.expression.slots.aggregation), ['shared_sites', 'table_total', 'table_total'])
  assert.ok(output.candidates.every(row => row.modality === 'possible' && row.scope.reportedTime === null))
  assert.ok(output.candidates.every(row => row.expression.slots.report_year === '2024' &&
    row.scope.namedSites.length === 8 && row.anchors[0].siteBoundaries[0].locator.page === 6))
  assert.equal((await compile({ ...source, context: [industry, { ...siteProof,
    quote: '8 existing plants: ' + sites.slice(0, 7).join(', ') }] })).candidates.length, 0)
  assert.equal((await compile({ ...source, context: [siteProof] })).candidates.length, 0)
})

test('定性风险保留评估范围和情景，不把相邻栏文字或预测当作已发生事实', async () => {
  const title = 'Example Group Sustainability Report 2025'
  const region = {
    page: 37, text: [title, 'Qualitative Scenario Analysis',
      'Locations'.padEnd(48) + 'Manufacturing and head office sites in',
      'This is unrelated narrative'.padEnd(48) + 'Singapore, China, Thailand and Indonesia'].join('\n'),
  }
  const industry = { page: 8, text: [title,
    'Example Group specializes in the provision of manufacturing assembly and test services for semiconductor chips.'].join('\n') }
  const text = 'Based on our qualitative assessment, coastal floods are only material to our operations in China, while river floods are material to China,\n    and Thailand, with flash floods presenting risk across all in-scope sites.'
  const local = { page: 40, text: [title, 'Climate Risks   Potential Business and Financial Risks', text].join('\n') }
  const locator = { kind: 'pdf', page: 40 }
  const targetScope = { name: '封测', terms: ['assembly and test'] }
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const compile = pages => compileFactoryEvidence({ evidence: [{
    evidenceId: 'ev:risk', issuer: { name: 'Example Group' }, locator, quote: text,
    context: buildFactoryContext(pages, locator, text, targetScope),
  }], executor, targetScope })
  const valid = (await compile([region, industry, local])).candidates
  assert.deepEqual(valid.map(c => c.expression.slots.affected_regions),
    [['China'], ['China', 'Thailand'], ['Singapore', 'China', 'Thailand', 'Indonesia']])
  assert.ok(valid.every(c => c.modality === 'possible' && c.scope.reportedTime === null && c.anchors[0].assessmentBoundary.locator.page === 37))
  assert.equal((await compile([industry, local])).candidates.length, 0)
  assert.equal((await compile([{ ...region, text: region.text.replace('2025', '2024') }, industry, local])).candidates.length, 0)
})

test('附加叙述编译需逐字绑定原文，并独立核准事实和范围', async () => {
  const { compileFactoryInputs } = await import('../../../../src/core/factory-compiler.mjs')
  const quote = 'During the demonstration, Example Group introduced an advanced packaging inspection platform for its two named assembly lines in 2025.'
  const src = { evidenceId: 'ev:grounded', issuer: { name: 'Example Group' }, locator: { kind: 'pdf', page: 10 },
    rawHash: 'sha256:' + 'a'.repeat(64), quote }
  const row = { category: 'operation_event', actor: 'Example Group', action: 'introduced',
    object: 'an advanced packaging inspection platform', modality: 'actual', quote, period: '2025' }
  const executor = { async invoke(call) {
    let structured
    if (call.callKey.includes(':narrative-verify:')) {
      const rows = JSON.parse(call.prompt.slice(call.prompt.indexOf('{"targetScope":'))).rows
      structured = { decisions: rows.map(p => ({ index: p.index, support: 'supported', scope: p.modality === 'possible' ? 'insufficient' : 'supported',
        reason: '原句明确列示具名主体及其技术事件' })) }
    } else if (call.callKey.includes(':narrative:')) {
      structured = { proposals: [row, { ...row, modality: 'possible' }, { ...row, action: 'manufactures' }, { ...row, period: '2024' }] }
    } else structured = { facts: [], statistics: [], gaps: [] }
    assert.ok(call.schemaValidate(structured))
    return { structured }
  } }
  const args = { evidence: [src], executor, targetScope: { name: '封测', terms: ['advanced packaging'] }, callKey: 'grounded' }
  assert.equal((await compileFactoryInputs(args)).candidates.length, 0)
  const result = await compileFactoryInputs({ ...args, groundedNarratives: true })
  assert.equal(result.candidates.length, 1)
  assert.equal(result.candidates[0].anchors[0].quote, quote)
  assert.equal(result.candidates[0].modality, 'actual')
  assert.deepEqual(result.narrativeStages.map(({ proposed, anchored, supported }) => [proposed, anchored, supported]), [[4, 2, 1]])
})

test('K03 对照回执要求空库隔离以及相同研究任务和用量上限', async t => {
  const { auditK03Pairs } = await import('../../../../experiments/v0.5/k03/audit-pairs.mjs')
  const folder = mkdtempSync(join(tmpdir(), 'k03-paired-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const arm = (name, maxCalls = 3, predicateRegistryVersion = '1.3.0') => {
    const database = join(folder, name + '.sqlite')
    const store = openStore(database)
    const workspaceId = 'workspace:' + name
    const runId = 'run:' + name
    const now = '2026-12-02T00:00:00.000Z'
    try {
      bootstrapGenesis(store.db, { workspaceId, runId, taskId: 'task:' + name, now, predicateRegistryVersion,
        spec: { original_request: '同一研究任务', budget_json: JSON.stringify({ max_model_calls: maxCalls }) } })
      store.db.prepare("UPDATE runs SET state='completed', ended_at=? WHERE run_id=?").run(now, runId)
    } finally {
      store.close()
    }
    return { database, workspaceId, runId }
  }
  const continuous = { ...arm('continuous'), baseline: 'release:genesis' }
  const control = arm('control')
  const round = { id: 'K03-01', continuousRunId: continuous.runId, isolated: control }
  const result = auditK03Pairs({ continuous, rounds: [round] })
  assert.equal(result.pairs[0].tokenDifference, 0)
  assert.ok(result.pairs[0].continuous.delta.unchanged)
  assert.throws(() => auditK03Pairs({ continuous, rounds: [{ ...round, isolated: continuous }] }), /独立工作区/)
  assert.throws(() => auditK03Pairs({ continuous, rounds: [{ ...round, isolated: arm('mismatch', 4) }] }), /budget/)
  assert.throws(() => auditK03Pairs({ continuous, rounds: [{ ...round, isolated: arm('mismatch-registry', 3, '1.2.0') }] }), /predicateRegistryVersion/)
})

test('报告实绩和目标分开，专项排放口径及水耗复核不得从普遍报告范围推断', async () => {
  const { extractPerformanceComparisons } = await import('../../../../src/core/factory-reported-performance.mjs')
  const locator = { kind: 'pdf', page: 30 }
  const quote = [
    'Sustainability Performance Highlights',
    '• Missed our target of 15% reduction in GHG emission intensity - FY2025: 3.0% reduction',
    '• Exceeded our target of 80% reduction in water consumption intensity by 82% reduction',
    '• Recycled 65% of hazardous waste compared to a target of 55%',
    'Our Environmental Management Approach',
  ].join('\n')
  const proof = (kind, page, citation) => ({ kind, locator: { kind: 'pdf', page }, quote: citation })
  const scope = proof('performance-perimeter', 3, 'Example Group. Report for the financial year ended 31 December 2025.')
  const industry = proof('performance-industry', 4, 'Example Group provides semiconductor assembly and test services.')
  const energy = proof('performance-energy-perimeter', 5, 'Includes all entities included in the consolidated accounting group.')
  const water = proof('performance-water-confirmation', 6, 'In FY2025, we achieved a 82% reduction in water consumption intensity.')
  const rows = (...extra) => extractPerformanceComparisons({ issuer: { name: 'Example Group' }, locator, quote,
    context: [proof('performance-local', 30, quote), scope, industry, ...extra] })
  const basis = (name, value, page, extra = '') => proof('performance-baseline', page, [
    'FY2020     FY2023     FY2024     FY2025',
    name,
    'Reduction against FY2020**     baseline     9% reduction     8% reduction     ' + value + '% reduction',
    extra,
  ].join('\n'))
  const ghg = basis('GHG Emissions Intensity*', '3', 7, 'Scope 1 & 2 emissions intensity reduction in FY2025')
  const baselineWater = basis('Water Consumption Intensity', '82', 8)
  assert.deepEqual(rows(energy, water, ghg, baselineWater).map(r => [r.value, r.target, r.boundary.locator.page]), [
    ['3.0', '15', 5], ['82', '80', 3], ['65', '55', 3],
  ])
  assert.deepEqual(rows().map(r => r.metric), ['hazardous waste recycling'])
  assert.deepEqual(rows({ ...water, quote: water.quote.replace('2025', '2024') }).map(r => r.metric), ['hazardous waste recycling'])
})

test('并排安全培训分别保留，维修人员的必修要求与作业许可制度分别计候选', async () => {
  const locator = { kind: 'pdf', page: 70 }
  const title = 'Example Group Sustainability Report 2025'
  const row = (left, right) => left.padEnd(79) + right
  const quote = [
    title + '   68',
    row('Foundational Safety Training for All', 'Job-Specific and Hazard-Based Training'),
    row('  • New Employee Induction: Covers essential safety rules', '  • Machine Safety: Covers safe operation'),
    row('       before beginning work', '       and guarding of equipment'),
    row('  • Contractor Induction: Training before commencing work', '  • Electrical Safety: Required for'),
    row('', '       maintenance personnel, managed through the PTW system'),
  ].join('\n')
  const proof = (kind, page, body) => ({ kind, locator: { kind: 'pdf', page },
    quote: title + '\n' + body })
  const context = [{ kind: 'safety-local', locator, quote },
    proof('safety-manufacturing-perimeter', 69, 'Across our facilities in Thailand and Indonesia, all individuals entering our production environment receive guidance.'),
    proof('safety-industry', 8, 'We specialize in manufacturing assembly and test services.')]
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const compile = context => compileFactoryEvidence({ evidence: [{ evidenceId: 'ev:proof', issuer: { name: 'Example Group' }, locator, quote, context }],
    executor, targetScope: { name: 'Packaging test', terms: ['assembly and test'] } })
  const good = (await compile(context)).candidates
  assert.equal(good.length, 5)
  assert.equal(good.filter(row => row.claimType === 'normative' && row.humanReviewRequired).length, 1)
  assert.ok(good.some(row => row.expression.slots.reported_detail === 'managed through the PTW system'))
  assert.ok(good[0].expression.slots.reported_detail.endsWith('before beginning work'))
  assert.ok(good.every(row => row.scope.reportedTime === null && row.scope.namedRegions.join() === 'Thailand,Indonesia'))
  assert.equal((await compile(context.slice(0, 1))).candidates.length, 0)
})

test('发行人指代只用于可定位的原文作业；财务与其他主体不沿用发行人业务范围', async () => {
  const { compileFactoryInputs } = await import('../../../../src/core/factory-compiler.mjs')
  const issuer = { name: 'Example Group' }
  const work = 'We install production equipment before accepting the next packaged product batch for each line.'
  const unrelated = 'We review shareholder dividends and production equipment spending in the same corporate meeting.'
  const quote = [work, unrelated].join('\n')
  const source = { evidenceId: 'ev:issuer', rawHash: 'sha256:' + 'c'.repeat(64), locator: { kind: 'pdf', page: 10 }, issuer, quote,
    context: [{ kind: 'operating-profile', locator: { kind: 'pdf', page: 5 }, line: 'Example Group provides semiconductor assembly',
      quote: 'Example Group provides semiconductor assembly and test services.' }] }
  const row = { actor: issuer.name, category: 'operation_event', action: 'install', object: 'production equipment',
    modality: 'actual', quote: work, period: '' }
  const executor = { async invoke(call) {
    let structured
    if (call.callKey.includes(':narrative-verify:')) {
      const { rows } = JSON.parse(call.prompt.slice(call.prompt.indexOf('{"targetScope":')))
      assert.equal(rows.length, 1)
      assert.equal(rows[0].attribution, source.context[0].quote)
      structured = { decisions: [{ index: rows[0].index, support: 'supported', scope: 'supported', reason: '原句在同一报告中明确谈到本集团作业' }] }
    } else if (call.callKey.includes(':narrative:')) structured = { proposals: [
      row, { ...row, actor: 'Other Company' },
      { ...row, action: 'review', object: 'shareholder dividends and production equipment spending', quote: unrelated },
    ] }
    else structured = { facts: [], statistics: [], gaps: [] }
    assert.ok(call.schemaValidate(structured))
    return { structured }
  } }
  const options = { executor, targetScope: { name: '封测', terms: ['assembly and test'] }, callKey: 'issuer-test', groundedNarratives: true }
  const result = await compileFactoryInputs({ ...options, evidence: [source] })
  assert.equal(result.candidates.length, 1)
  assert.equal(result.candidates[0].anchors[0].attribution.locator.page, 5)
  assert.equal((await compileFactoryInputs({ ...options, evidence: [{ ...source, context: [] }] })).candidates.length, 0)
})

test('示意图须有同页范围核验才进入候选，保留后续视觉审核', async () => {
  const { compileDiagramCandidates } = await import('../../../../src/core/factory-compiler.mjs')
  const locator = { kind: 'pdf', page: 23 }
  const source = { evidenceId: 'ev:diagram', issuer: { name: 'Example Group' }, locator, rawHash: 'sha256:' + 'd'.repeat(64) }
  const base = { evidenceId: source.evidenceId, rawHash: source.rawHash, locator, title: 'Innovation Ecosystem',
    relations: [{ zone: 'middle', label: 'POC Centres', reason: '文字引线连至黄色中圈，已复开源图' }] }
  const valid = { ...base, scopeProof: { locator, text: 'Related business paragraph', reason: '图示和封装创新工作同属一段报告' } }
  assert.equal(compileDiagramCandidates([base], [source]).length, 0)
  assert.equal(compileDiagramCandidates([{ ...valid, scopeProof: { locator: { ...locator, page: 25 } } }], [source]).length, 0)
  const out = compileDiagramCandidates([valid], [source])
  assert.equal(out.length, 1)
  assert.equal(out[0].expression.slots.region, 'middle')
  assert.equal(out[0].modalityOfEvidence, 'figure')
  assert.ok(out[0].requiredVisualReview)
})

test('计数组件拆分保留母体和括号限定，数字逗号和例示不误拆', async () => {
  const { splitCountedDisclosure } = await import('../../../../src/core/factory-counted-disclosures.mjs')
  const input = 'a research network comprising one laboratory (first of its kind, in China), one research workstation, and three platforms, including A and B'
  const parts = splitCountedDisclosure(input)
  assert.deepEqual(parts.map(row => row.object), [
    'one laboratory (first of its kind, in China)', 'one research workstation', 'three platforms, including A and B',
  ])
  assert.ok(parts.every(row => row.objectContext === 'a research network comprising'))
  assert.deepEqual(splitCountedDisclosure('a report including one program, two sites'), [])
  assert.deepEqual(splitCountedDisclosure('a design comprising one module (price 1,000 units), assorted spare parts'), [])
  assert.deepEqual(splitCountedDisclosure('a structure comprising one module (example, two devices'), [])
})

test('组织归属与任职条件需要两端关系原文，真实组织句保留', async () => {
  const { checkStructuralRelation } = await import('../../../../src/core/factory-structural-relations.mjs')
  const source = { evidenceId: 'ev:relation', locator: {kind: 'pdf', page: 4}, issuer: {name: 'Example Group'},
    quote: 'The Example Group holds a wholly-owned subsidiary Facility A. Facility A receives water from Unit B. Manager Wei lists testing in Skills and expertise.' }
  const fact = { predicate: 'has_organization_unit', subject: 'Example Group', subjectType: 'Enterprise', object: 'Facility A',
    relationQuote: 'The Example Group holds a wholly-owned subsidiary Facility A.' }
  assert.equal(checkStructuralRelation(source,fact).anchor.quote, fact.relationQuote)
  assert.match(checkStructuralRelation(source, { ...fact, predicate: 'part_of', subject: 'Unit B',
    relationQuote:'Facility A receives water from Unit B.' }).reason, /明确组织/)
  assert.match(checkStructuralRelation(source, { ...fact, predicate: 'requires_competency', subject: 'Manager Wei', object: 'testing',
    relationQuote:'Manager Wei lists testing in Skills and expertise.' }).reason, /岗位要求/)
  assert.match(checkStructuralRelation(source, { ...fact, predicate: 'has_position', subjectType: 'OrganizationUnit' }).reason, /同名组织单元/)
})

test('具名高管表将兼职、个人专长和首次任命日期分开', async () => {
  const layout = (a, b, c, d) => a.padEnd(46) + b.padEnd(48) + c.padEnd(21) + d
  const text = [
    layout('List of executives', 'Position', 'appointment', 'Skills and expertise'),
    layout('1. Mr. Example Manager', 'Executive Vice President,', '29 Apr 2022', 'Electronic Components,'),
    layout('Gender: Male', 'Chief Operating Officer', '', 'Strategic Management,'),
    layout('Age: 61', 'for Semiconductor and', '', 'Leadership'),
    layout('', 'Chief Marketing Officer', '', ''),
    layout('2. Ms. Other Manager', 'Chief Operating Officer', '3 May 2024', 'Corporate Administration'),
    layout('', 'for General Services', '', ''),
  ].join('\n')
  const locator = { kind: 'pdf', page: 10 }
  const pages = [
    { page: 1, text: 'Example Microelectronics Public Company Limited\nAnnual Report 2025' },
    { page: 3, text: 'Example provides integrated circuit (IC) assembly and test services.' },
    { page: 10, text },
  ]
  const targetScope = { name: '封测', terms: ['assembly and test'] }
  const executor = { async invoke() { return { structured: { facts: [], statistics: [], gaps: [] } } } }
  const run = pages => compileFactoryEvidence({ evidence: [{ evidenceId: 'ev:roster', issuer: {name: 'Example Microelectronics'},
    locator, quote: text, context: buildFactoryContext(pages, locator, text, targetScope) }], executor, targetScope })
  const result = await run(pages)
  assert.equal(result.candidates.length, 4)
  assert.ok(result.candidates.every(c => c.expression.slots.person === 'Example Manager' &&
    c.scope.disclosureYear === '2025' && c.scope.reportedTime === null && !JSON.stringify(c.expression).includes('29 Apr 2022')))
  assert.deepEqual(result.candidates.find(c=>c.expression.template_id==='reported_person_expertise').expression.slots.skills,
    ['Electronic Components', 'Strategic Management', 'Leadership'])
  assert.equal((await run(pages.slice(1))).candidates.length, 0)
})

test('K03 下一轮接续已完成的基线，同一输入重放且空库互不复用', async t => {
  const { stageK03Round } = await import('../../../../experiments/v0.5/k03/stage-round.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'k03-stage-'))
  const warm = openStore(join(dir, 'warm.sqlite'))
  const cold = openStore(join(dir, 'cold.sqlite'))
  t.after(() => { warm.close(); cold.close(); rmSync(dir, { recursive: true, force: true }) })
  const now = '2026-12-02T00:00:01.000Z'
  bootstrapGenesis(warm.db, { workspaceId: 'workspace:K03', runId: 'run:foundation', taskId: 'task:foundation', now })
  const config = {
    workspaceId: 'workspace:K03', taskId: 'task:next', runId: 'run:next', mode: 'continuous',
    basisReleaseId: 'release:genesis', previousRunId: 'run:foundation',
    request: '验证同一行业知识是否复用', questions: ['哪个实体能复用？'], targetScope: { industry: 'OSAT' },
    budget: { max_units: 1, max_model_calls: 2, max_agent_invocations: 2 }, modelConfig: { model: 'fixture', temperature: 0.1 },
    versions: { ontologyVersion: '1.0.0', predicateRegistryVersion: '1.3.0', policyVersion: 'policy:default' },
  }
  assert.throws(() => stageK03Round(warm.db, config, now), /已完成/)
  assert.equal(warm.db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE task_id='task:next'").get().n, 0)
  warm.db.prepare("UPDATE runs SET state='completed' WHERE run_id='run:foundation'").run()
  assert.throws(() => stageK03Round(warm.db, { ...config, versions: { ...config.versions, predicateRegistryVersion: '1.2.0' } }, now), /基线不同/)
  assert.equal(stageK03Round(warm.db, config, now).replayed, false)
  assert.equal(stageK03Round(warm.db, config, now).replayed, true)
  assert.throws(() => stageK03Round(warm.db, { ...config, request: '改变题目' }, now), /冲突/)
  const isolated = { ...config, workspaceId: 'workspace:cold', mode: 'isolated', previousRunId: null }
  assert.throws(() => stageK03Round(cold.db, { ...isolated, versions: null }, now), /明确冻结/)
  assert.equal(stageK03Round(cold.db, isolated, now).replayed, false)
  assert.equal(stageK03Round(cold.db, isolated, now).replayed, true)
  assert.throws(() => stageK03Round(warm.db, isolated, now), /独立 SQLite/)
  const model = db => db.prepare("SELECT model_config_json AS cfg FROM runs WHERE run_id='run:next'").get().cfg
  assert.equal(model(warm.db), model(cold.db))
})

test('已复开的草稿先映射经营事件，再独立核查范围与语气', async () => {
  const { compileFactoryNarratives } = await import('../../../../src/core/factory-compiler.mjs')
  const quote = 'Example Plant plans to expand advanced packaging operations when customer qualifications are complete.'
  const source = { evidenceId: 'ev:draft-map', rawHash: 'sha256:' + 'a'.repeat(64), locator: { kind: 'pdf', page: 22 },
    issuer: { name: 'Example' }, quote: quote + ' Another disclosure.' }
  const draft = { id: 'draft:example', rawHash: source.rawHash, evidenceId: source.evidenceId, subject: 'Example Plant',
    modality: 'forecast', conditions: 'when customer qualifications are complete', statement: quote,
    anchors: [{ locator: source.locator, quote }] }
  const proposal = { draftIndex: 0, category: 'operation_event', actor: 'Example Plant', action: 'plans to expand',
    object: 'advanced packaging operations when customer qualifications are complete', modality: 'possible', quote, period: '' }
  const stages = []
  const compile = async (changes, scope = 'supported') => compileFactoryNarratives({
    evidence: [source], drafts: [draft], draftOnly: true, targetScope: { name: '封测', terms: ['advanced packaging'] },
    callKey: 'draft-test', executor: { async invoke(options) {
      stages.push(options.role)
      const structured = options.role === 'compiler' ? { proposals: [{ ...proposal, ...changes }] }
        : { decisions: [{ index: 0, support: 'supported', scope, reason: '原句保留了客户认证的条件和扩展计划的语气。' }] }
      assert.ok(options.schemaValidate(structured))
      return { structured }
    } },
  })
  const good = await compile({})
  assert.deepEqual(stages, ['compiler', 'verifier'])
  assert.equal(good.candidates[0].sourceDraftId, draft.id)
  assert.equal(good.candidates[0].modality, 'possible')
  assert.equal(good.candidates[0].expression.slots.qualification, 'when customer qualifications are complete')
  assert.equal((await compile({ qualification: 'after final customer approval' })).candidates.length, 0)
  assert.equal((await compile({ modality: 'actual' })).candidates.length, 0)
  assert.equal((await compile({ quote: quote.slice(0, -12) })).candidates.length, 0)
  assert.equal((await compile({}, 'insufficient')).candidates.length, 0)
})

test('草稿只对缺业务范围的具名主体定向查一次，并把复开位置留给核验', async () => {
  const { compileFactoryNarratives } = await import('../../../../src/core/factory-compiler.mjs')
  const quote = 'North Plant operates the new qualification line for all of its incoming products.'
  const source = { issuer: { name: 'Example' }, evidenceId: 'ev:scope', locator: { kind: 'pdf', page: 6 },
    rawHash: 'sha256:' + 'd'.repeat(64), quote: quote + ' A separate paragraph follows.' }
  const draft = { id: 'draft:scope', rawHash: source.rawHash, evidenceId: source.evidenceId, modality: 'reported',
    conditions: '未披露', subject: 'North Plant', statement: quote, anchors: [{ locator: source.locator, quote }] }
  const proof = { locator: { kind: 'pdf', page: 29 }, quote: 'North Plant manages the semiconductor packaging line.' }
  const calls = []
  const args = { evidence: [source], draftOnly: true, drafts: [draft], callKey: 'scope-test',
    targetScope: { name: '封测', terms: ['semiconductor packaging'] }, lookupScope(id, actor, draftId) {
      calls.push([id, actor, draftId])
      return proof
    }, executor: { async invoke(call) {
      const structured = call.role === 'compiler' ? { proposals: [{ draftIndex: 0, quote, actor: 'North Plant',
        category: 'reported_practice', modality: 'actual', action: 'operates', object: 'the new qualification line for all of its incoming products', period: '' }] }
        : { decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '具名工厂与原文所述经营范围已逐项核对。' }] }
      if (call.role === 'verifier') assert.ok(call.prompt.includes(proof.quote))
      assert.ok(call.schemaValidate(structured))
      return { structured }
    } } }
  assert.equal((await compileFactoryNarratives({ ...args, lookupScope: undefined })).candidates.length, 0)
  const result = await compileFactoryNarratives(args)
  assert.deepEqual(calls, [[source.evidenceId, 'North Plant', draft.id]])
  assert.deepEqual(result.candidates[0].anchors[0].scopeAnchor, proof)
})

test('共同设施的平行能力按属性保留两主体，分别对应和分句陈述维持原主体', async () => {
  const { sharedCapabilitySubjects } = await import('../../../../src/core/factory-shared-subject.mjs')
  const actors = ['North Plant', 'South Plant']
  const rows = quote => actors.flatMap(actor => [
    { actor, category: 'technical_capability', action: 'are equipped with', object: 'automation', quote },
    { actor, category: 'technical_capability', action: 'designed with', object: 'efficient layouts', quote },
  ])
  const explicit = rows('North Plant and South Plant are equipped with automation and designed with efficient layouts.')
  assert.deepEqual(sharedCapabilitySubjects(explicit).map(row => row.actor), Array(4).fill(actors.join(' and ')))
  for (const q of [
    'North Plant and South Plant are equipped with automation and designed with efficient layouts, respectively.',
    'North Plant is equipped with automation and South Plant is designed with efficient layouts.',
    'North Plant and South Plant are equipped with automation but only South Plant is designed with efficient layouts.',
  ]) assert.deepEqual(sharedCapabilitySubjects(rows(q)), rows(q))
  assert.deepEqual(sharedCapabilitySubjects(explicit.slice(0, 2)), explicit.slice(0, 2))
})


test('无草稿时不暴露 draftIndex，传入 draftIndex 被 schemaValidate 拒收', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const source = {
    evidenceId: 'ev:no-draft', issuer: { name: 'Example Co' }, locator: { kind: 'pdf', page: 5 },
    rawHash: 'sha256:' + 'e'.repeat(64),
    quote: 'Example Co operates semiconductor assembly and test lines in Penang and invests in process improvement.',
  }
  let seenSchema = null
  let validateResult = null
  const executor = {
    async invoke(call) {
      seenSchema = call.outputSchema
      validateResult = call.schemaValidate({
        proposals: [{
          category: 'reported_practice', actor: 'Example Co', action: 'invests in',
          object: 'process improvement', modality: 'actual', quote: source.quote, period: '', draftIndex: 0,
        }],
      })
      return { structured: { proposals: [] } }
    },
  }
  await compileGroundedNarratives({
    evidence: [source], targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'no-draft-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(seenSchema.properties.proposals.items.properties.draftIndex, undefined)
  assert.equal(validateResult, false)
})

test('qualification 大小写与分号拆分可通过，非原文注释与实态计划词被拒收', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const quote1 = 'Supported by continuing process qualifications, Example Co executes assembly and test ramp-up with a focus on yield.'
  const quote2 = 'Example Co plans to expand assembly and test capacity next year.'
  const source = {
    evidenceId: 'ev:qual-check', issuer: { name: 'Example Co' }, locator: { kind: 'pdf', page: 6 },
    rawHash: 'sha256:' + 'f'.repeat(64),
    quote: quote1 + ' ' + quote2,
  }
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [
              {
                category: 'operation_event', actor: 'Example Co', action: 'executes',
                object: 'assembly and test ramp-up', modality: 'actual', quote: quote1, period: '',
                qualification: 'supported by continuing process qualifications; with a focus on yield',
              },
              {
                category: 'operation_event', actor: 'Example Co', action: 'executes',
                object: 'assembly and test ramp-up', modality: 'actual', quote: quote1, period: '',
                qualification: '非原文解释备注',
              },
              {
                category: 'operation_event', actor: 'Example Co', action: 'plans to expand',
                object: 'assembly and test capacity', modality: 'actual', quote: quote2, period: '',
              },
            ],
          },
        }
      }
      return {
        structured: {
          decisions: call.prompt.includes('index') ? [{ index: 0, support: 'supported', scope: 'supported', reason: '原文逐字支持且保留了全部条件限定。' }] : [],
        },
      }
    },
  }
  const result = await compileGroundedNarratives({
    evidence: [source], targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'qual-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.stages[0].anchored, 1)
  assert.equal(result.stages[0].bindingRefusals.missing_qualification, 2)
  assert.equal(result.candidates.length, 1)
})

test('内部部门同块相邻句含范围词可通过，缺范围词仍被 business_scope 拒收', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const blockWithScope = {
    locator: { kind: 'pdf', page: 8 },
    textHash: 'sha256:' + '1'.repeat(64),
    boxCentipoints: [0, 0, 100, 100],
    text: 'The Patent Department monitors patent filings monthly. The Engineering Center leads assembly and test qualification.',
  }
  const blockWithoutScope = {
    locator: { kind: 'pdf', page: 8 },
    textHash: 'sha256:' + '2'.repeat(64),
    boxCentipoints: [0, 120, 100, 220],
    text: 'The Patent Department monitors patent filings monthly across global jurisdictions.',
  }
  const makeRun = async (block) => {
    const source = {
      evidenceId: 'ev:dept-scope', issuer: { name: 'Example Co' }, locator: { kind: 'pdf', page: 8 },
      rawHash: 'sha256:' + '3'.repeat(64),
      quote: block.text + ' ' + 'Example Co provides packaging services.',
      groundedTextBlocks: [block],
      context: [],
    }
    const executor = {
      async invoke(call) {
        if (call.role === 'compiler') {
          return {
            structured: {
              proposals: [{
                category: 'role_activity', actor: 'The Patent Department', action: 'monitors',
                object: 'patent filings', modality: 'actual',
                quote: 'The Patent Department monitors patent filings monthly', period: '',
              }],
            },
          }
        }
        return { structured: { decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '同块相邻句明确绑定业务范围。' }] } }
      },
    }
    return compileGroundedNarratives({
      evidence: [source], targetScope: { name: '封测', terms: ['assembly and test'] },
      executor, callKey: 'dept-scope-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
    })
  }
  // 含范围词的块：blockText 需包含 actor 与 targetScope；仅当同块有范围词时通过
  const scopedBlock = {
    ...blockWithScope,
    text: 'The Patent Department monitors patent filings monthly for semiconductor assembly and test operations.',
  }
  // 把 quote 设为不含范围词的前半句，验证由同块相邻句补齐范围
  const passRun = await compileGroundedNarratives({
    evidence: [{
      evidenceId: 'ev:dept-pass', issuer: { name: 'Example Co' }, locator: { kind: 'pdf', page: 8 },
      rawHash: 'sha256:' + '4'.repeat(64),
      quote: scopedBlock.text + ' Additional text to exceed minimum length for compilation.',
      groundedTextBlocks: [scopedBlock],
      context: [],
    }],
    targetScope: { name: '封测', terms: ['assembly and test'] },
    executor: {
      async invoke(call) {
        if (call.role === 'compiler') {
          return {
            structured: {
              proposals: [{
                category: 'role_activity', actor: 'The Patent Department', action: 'monitors',
                object: 'patent filings', modality: 'actual',
                quote: 'The Patent Department monitors patent filings', period: '',
              }],
            },
          }
        }
        return { structured: { decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '同块相邻句明确绑定封测业务范围。' }] } }
      },
    },
    callKey: 'dept-pass', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(passRun.candidates.length, 1)
  assert.equal(passRun.candidates[0].anchors[0].scopeAnchor.textHash, scopedBlock.textHash)
  const failRun = await makeRun(blockWithoutScope)
  assert.equal(failRun.candidates.length, 0)
  assert.equal(failRun.stages[0].bindingRefusals.business_scope, 1)
})

test('发行人研发与成本管理可通过报告运营画像绑定，分红等禁区仍被拒收', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const source = {
    evidenceId: 'ev:issuer-work', issuer: { name: 'Example Co' }, locator: { kind: 'pdf', page: 9 },
    rawHash: 'sha256:' + '5'.repeat(64),
    quote: 'Example Co regularly reviews cost management strategies. Example Co declared shareholder dividend distribution.',
    context: [{
      kind: 'operating-profile', locator: { kind: 'pdf', page: 2 },
      line: 'Example Co provides semiconductor assembly and test services.',
      quote: 'Example Co provides semiconductor assembly and test services.',
    }],
  }
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [
              {
                category: 'reported_practice', actor: 'Example Co', action: 'regularly reviews',
                object: 'cost management strategies', modality: 'actual',
                quote: 'Example Co regularly reviews cost management strategies.', period: '',
              },
              {
                category: 'operation_event', actor: 'Example Co', action: 'declared',
                object: 'shareholder dividend distribution', modality: 'actual',
                quote: 'Example Co declared shareholder dividend distribution.', period: '',
              },
            ],
          },
        }
      }
      return { structured: { decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '发行人成本管理活动由报告运营范围支持。' }] } }
    },
  }
  const result = await compileGroundedNarratives({
    evidence: [source], targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'issuer-work-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.stages[0].anchored, 1)
  assert.equal(result.stages[0].bindingRefusals.business_scope, 1)
  assert.equal(result.candidates.length, 1)
})

test('独立核验按每批至多5条拆分且单批超时不影响其余批次候选', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const items = Array.from({ length: 7 }, (_, i) => ({
    category: 'reported_practice',
    actor: 'Example Co',
    action: `operates line ${i + 1}`,
    object: 'assembly and test production',
    modality: 'actual',
    quote: `Example Co operates line ${i + 1} for assembly and test production.`,
    period: '',
  }))
  const source = {
    evidenceId: 'ev:verify-batch',
    issuer: { name: 'Example Co' },
    locator: { kind: 'pdf', page: 10 },
    rawHash: 'sha256:' + '7'.repeat(64),
    quote: items.map(item => item.quote).join(' '),
  }
  const verifyCalls = []
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') return { structured: { proposals: items } }
      const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      verifyCalls.push({ callKey: call.callKey, count: payload.rows.length })
      if (call.callKey.endsWith(':batch:0')) {
        const err = new Error('timeout')
        err.code = 'DEADLINE_EXCEEDED'
        throw err
      }
      return {
        structured: {
          decisions: payload.rows.map(row => ({
            index: row.index, support: 'supported', scope: 'supported', reason: '第2批两条均由原文及封测范围明确支持。',
          })),
        },
      }
    },
  }
  const result = await compileGroundedNarratives({
    evidence: [source], targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'batch-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.deepEqual(verifyCalls, [
    { callKey: 'batch-test:narrative-verify:ev:verify-batch:batch:0', count: 5 },
    { callKey: 'batch-test:narrative-verify:ev:verify-batch:batch:1', count: 2 },
  ])
  assert.equal(result.candidates.length, 2)
  assert.deepEqual(result.stages.find(s => s.phase === 'verify'), {
    evidenceId: 'ev:verify-batch', phase: 'verify', batch: 0, error: 'DEADLINE_EXCEEDED',
  })
})

test('原生 segmentedExtraction 按1800字分段调用且单段失败保留其余段候选', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const block0 = {
    locator: { kind: 'pdf', page: 11 },
    textHash: 'sha256:' + '8'.repeat(64),
    boxCentipoints: [0, 0, 100, 100],
    text: 'Example Co operates semiconductor assembly and test lines in Penang. ' + 'A'.repeat(1800),
  }
  const block1 = {
    locator: { kind: 'pdf', page: 11 },
    textHash: 'sha256:' + '9'.repeat(64),
    boxCentipoints: [0, 120, 100, 220],
    text: 'Example Co invests in advanced packaging process improvement.',
  }
  const source = {
    evidenceId: 'ev:seg-extract',
    issuer: { name: 'Example Co' },
    locator: { kind: 'pdf', page: 11 },
    rawHash: 'sha256:' + 'a'.repeat(64),
    quote: block0.text + '\n' + block1.text,
    groundedTextBlocks: [block0, block1],
  }
  const compilerCalls = []
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        compilerCalls.push(call.callKey)
        if (call.callKey.endsWith(':part:0')) {
          const err = new Error('timeout')
          err.code = 'DEADLINE_EXCEEDED'
          throw err
        }
        return {
          structured: {
            proposals: [{
              category: 'reported_practice', actor: 'Example Co', action: 'invests in',
              object: 'advanced packaging process improvement', modality: 'actual',
              quote: block1.text, period: '',
            }],
          },
        }
      }
      return {
        structured: {
          decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '第2段提议由原文与封测业务范围支持。' }],
        },
      }
    },
  }
  const result = await compileGroundedNarratives({
    evidence: [source], targetScope: { name: '封测', terms: ['assembly and test', 'packaging'] },
    executor, callKey: 'seg-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
    segmentedExtraction: true,
  })
  assert.deepEqual(compilerCalls, [
    'seg-test:narrative:ev:seg-extract:part:0',
    'seg-test:narrative:ev:seg-extract:part:1',
  ])
  assert.equal(result.candidates.length, 1)
  assert.deepEqual(result.stages.find(s => s.phase === 'propose'), {
    evidenceId: 'ev:seg-extract', phase: 'propose', part: 0, error: 'DEADLINE_EXCEEDED',
  })
})

test('extractDocumentProfile 保留可物理复开的前页档案，丢弃伪造引文与错误页码', async () => {
  const { extractDocumentProfile, documentProfileContext } = await import('../../../../src/core/factory-document-profile.mjs')
  const pages = [
    { page: 1, text: 'Example Tech Berhad ("ETB") Annual Report 2025' },
    { page: 4, text: 'Principal Activities: ETB specializes in semiconductor assembly and test services.' },
    { page: 18, text: 'Reporting Boundary: This report covers Plant North and Plant South operations.' },
  ]
  const executor = {
    async invoke(call) {
      const structured = {
        aliases: [
          { alias: 'ETB', page: 1, quote: 'Example Tech Berhad ("ETB") Annual Report 2025' },
          { alias: 'FAKE', page: 1, quote: 'Example Tech Berhad ("FAKE") fabricated quote' },
          { alias: 'ETB', page: 99, quote: 'Example Tech Berhad ("ETB") Annual Report 2025' },
        ],
        businessActivities: [
          { summary: 'semiconductor assembly and test', page: 4, quote: 'ETB specializes in semiconductor assembly and test services.' },
          { summary: 'fabricated activity', page: 4, quote: 'Nonexistent sentence on page 4.' },
        ],
        reportingBoundaries: [
          { scope: 'manufacturing sites', sites: ['Plant North', 'Plant Ghost'], page: 18, quote: 'This report covers Plant North and Plant South operations.' },
        ],
      }
      assert.ok(call.schemaValidate(structured))
      return { structured }
    },
  }
  const profile = await extractDocumentProfile({
    pages, issuerName: 'Example Tech Berhad',
    targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'doc-profile-test',
  })
  assert.equal(profile.aliases.length, 1)
  assert.equal(profile.aliases[0].alias, 'ETB')
  assert.equal(profile.businessActivities.length, 1)
  assert.deepEqual(profile.reportingBoundaries[0].sites, ['Plant North'])
  const ctxEntries = documentProfileContext(profile, { name: '封测', terms: ['assembly and test'] })
  assert.deepEqual(ctxEntries.map(e => e.kind), [
    'document-profile-alias', 'document-profile-business', 'document-profile-boundary',
  ])
  assert.equal(ctxEntries[0].locator.page, 1)
})

test('DocumentProfile 别名与业务档案取代静态词表拦截，分红禁区与无档案仍拒收', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const { documentProfileContext } = await import('../../../../src/core/factory-document-profile.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const profileCtx = documentProfileContext({
    aliases: [{ alias: 'ETB', page: 1, quote: 'Example Tech Berhad ("ETB") Annual Report 2025' }],
    businessActivities: [{ summary: 'assembly and test', page: 4, quote: 'ETB specializes in semiconductor assembly and test services.' }],
    reportingBoundaries: [],
  }, { name: '封测', terms: ['assembly and test'] })
  const validQuote = 'ETB invests in start-ups with cutting-edge innovations for next-generation customers.'
  const dividendQuote = 'ETB declared shareholder dividend distribution for FY2025.'
  const source = {
    evidenceId: 'ev:doc-profile-bind', issuer: { name: 'Example Tech Berhad' },
    locator: { kind: 'pdf', page: 23 }, rawHash: 'sha256:' + 'b'.repeat(64),
    quote: validQuote + ' ' + dividendQuote,
    context: profileCtx,
  }
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [
              {
                category: 'reported_practice', actor: 'ETB', action: 'invests in',
                object: 'start-ups with cutting-edge innovations', modality: 'actual',
                quote: validQuote, period: '',
              },
              {
                category: 'operation_event', actor: 'ETB', action: 'declared',
                object: 'shareholder dividend distribution', modality: 'actual',
                quote: dividendQuote, period: '',
              },
            ],
          },
        }
      }
      return {
        structured: {
          decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: 'ETB 别名与主营业务均由文档档案原句支持。' }],
        },
      }
    },
  }
  const withProfile = await compileGroundedNarratives({
    evidence: [source], targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'doc-profile-bind', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(withProfile.stages[0].anchored, 1)
  assert.equal(withProfile.stages[0].bindingRefusals.business_scope, 1)
  assert.equal(withProfile.candidates.length, 1)

  const withoutProfile = await compileGroundedNarratives({
    evidence: [{ ...source, context: [] }], targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'doc-profile-none', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(withoutProfile.candidates.length, 0)
})

test('selectProfilePages 截断超长目录页以覆盖前12页，且核验 attribution 自动附带报告标识引文', async () => {
  const { selectProfilePages, documentProfileContext } = await import('../../../../src/core/factory-document-profile.mjs')
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const pages = Array.from({ length: 12 }, (_, i) => ({
    page: i + 1,
    text: i === 1 ? 'WHAT’S INSIDE\n' + 'TOC '.repeat(2500) : `Page ${i + 1} summary text for Example Tech Berhad.`,
  }))
  const selected = selectProfilePages(pages)
  assert.equal(selected.length, 12)
  assert.ok(selected[1].text.length <= 600)
  assert.equal(selected[10].page, 11)

  const ctx = documentProfileContext({
    aliases: [{ alias: 'ETB', page: 1, quote: 'Example Tech Berhad | Annual Report 2025' }],
    businessActivities: [{ summary: 'assembly and test', page: 4, quote: 'Assembly and Testing of Integrated Circuits' }],
    reportingBoundaries: [],
  }, { name: '封测', terms: ['assembly and test'] })
  const quote = 'We work closely with customers to co-develop new products and refine process design.'
  let verifierPayload = null
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [{
              category: 'reported_practice', actor: 'Example Tech Berhad', action: 'work closely with',
              object: 'customers to co-develop new products', modality: 'actual', quote, period: '',
            }],
          },
        }
      }
      verifierPayload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return {
        structured: {
          decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '附带报告标识引文后可共同支持主体归因与业务范围。' }],
        },
      }
    },
  }
  const result = await compileGroundedNarratives({
    evidence: [{
      evidenceId: 'ev:id-attach', issuer: { name: 'Example Tech Berhad' },
      locator: { kind: 'pdf', page: 23 }, rawHash: 'sha256:' + 'c'.repeat(64),
      quote: quote + ' Additional context padding for length requirement.',
      context: ctx,
    }],
    targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'id-attach-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 1)
  assert.ok(verifierPayload.rows[0].attribution.includes('Example Tech Berhad | Annual Report 2025'))
  assert.ok(verifierPayload.rows[0].attribution.includes('Assembly and Testing of Integrated Circuits'))
  assert.equal(result.candidates[0].anchors[0].scopeAnchor.quote, 'Assembly and Testing of Integrated Circuits')
})

test('doclingToTextBlocks 与 doclingToTableGrids 剥离页眉并还原阅读块与二维网格', async () => {
  const { doclingToTextBlocks, doclingToTableGrids } = await import('../../../../src/core/factory-docling-adapter.mjs')
  const rawHash = 'sha256:' + 'd'.repeat(64)
  const doc = {
    texts: [
      { content_layer: 'furniture', label: 'page_header', text: 'UTAC Sustainability Report 2025', prov: [{ page_no: 29, bbox: { l: 10, t: 10, r: 100, b: 20 } }] },
      { content_layer: 'body', label: 'section_header', text: 'Scope 3 GHG emissions', prov: [{ page_no: 29, bbox: { l: 30, t: 500, r: 200, b: 485 } }] },
      { content_layer: 'body', label: 'text', text: 'Our Scope 3 inventory covers Categories 1 to 9.', prov: [{ page_no: 29, bbox: { l: 30, t: 40, r: 400, b: 20 } }] },
    ],
    tables: [{
      prov: [{ page_no: 29, bbox: { l: 35, t: 478, r: 465, b: 21 } }],
      data: {
        num_rows: 2,
        num_cols: 3,
        grid: [
          [
            { text: 'Emissions (tCO2e)', column_header: true, row_header: false, bbox: { l: 45, t: 80, r: 160, b: 95 } },
            { text: '2024', column_header: true, row_header: false, bbox: { l: 200, t: 80, r: 260, b: 95 } },
            { text: '2025', column_header: true, row_header: false, bbox: { l: 300, t: 80, r: 360, b: 95 } },
          ],
          [
            { text: 'Category 1', column_header: false, row_header: true, bbox: { l: 45, t: 120, r: 160, b: 135 } },
            { text: '199,475', column_header: false, row_header: false, bbox: { l: 200, t: 120, r: 260, b: 135 } },
            { text: '233,225', column_header: false, row_header: false, bbox: { l: 300, t: 120, r: 360, b: 135 } },
          ],
        ],
      },
    }],
  }
  const blocks = doclingToTextBlocks(doc, rawHash, 29)
  assert.equal(blocks.length, 1)
  assert.ok(!blocks[0].text.includes('UTAC Sustainability Report'))
  assert.ok(blocks[0].text.includes('Scope 3 GHG emissions'))
  const grids = doclingToTableGrids(doc, rawHash, 29)
  assert.equal(grids.length, 1)
  assert.equal(grids[0].title, 'Scope 3 GHG emissions')
  assert.deepEqual(grids[0].columnHeaders, ['Emissions (tCO2e)', '2024', '2025'])
  assert.equal(grids[0].rows[0].rowHeader, 'Category 1')
  assert.equal(grids[0].rows[0].cells[1].text, '199,475')
})

test('compileGenericTables 通用编译双年度数值表与描述性文字表', async () => {
  const { compileGenericTables } = await import('../../../../src/core/factory-generic-table.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const rawHash = 'sha256:' + 'e'.repeat(64)
  const tables = [
    {
      tableIndex: 0, page: 29, rawHash, title: 'Scope 3 GHG emissions',
      numRows: 2, numCols: 3, columnHeaders: ['Emissions (tCO2e)', '2024', '2025'],
      rows: [{
        rowIndex: 1, rowHeader: 'Category 1',
        cells: [
          { colIndex: 0, colHeader: 'Emissions (tCO2e)', text: 'Category 1', bbox: [0, 0, 10, 10] },
          { colIndex: 1, colHeader: '2024', text: '199,475', bbox: [10, 0, 20, 10] },
          { colIndex: 2, colHeader: '2025', text: '233,225', bbox: [20, 0, 30, 10] },
        ],
      }],
    },
    {
      tableIndex: 1, page: 55, rawHash, title: 'R&D Platforms',
      numRows: 2, numCols: 2, columnHeaders: ['R&D Platforms', 'Platform Positioning and Functions'],
      rows: [{
        rowIndex: 1, rowHeader: 'National Engineering Laboratory',
        cells: [
          { colIndex: 0, colHeader: 'R&D Platforms', text: 'National Engineering Laboratory', bbox: [0, 0, 10, 10] },
          { colIndex: 1, colHeader: 'Platform Positioning and Functions', text: 'Provides core support for advanced packaging technologies.', bbox: [10, 0, 20, 10] },
        ],
      }],
    },
  ]
  const evidence = [
    {
      evidenceId: 'ev:t29', issuer: { name: 'Example Group' }, locator: { kind: 'pdf', page: 29 }, rawHash,
      quote: 'Example Group provides semiconductor assembly and test services. Scope 3 inventory.',
    },
    {
      evidenceId: 'ev:t55', issuer: { name: 'Example Group' }, locator: { kind: 'pdf', page: 55 }, rawHash,
      quote: 'Example Group provides semiconductor assembly and test services. R&D Platforms.',
    },
  ]
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        if (call.callKey.includes('t0')) {
          return {
            structured: {
              proposals: [
                { rowIndex: 1, colIndex: 1, subject: 'Example Group', attribute: 'Scope 3 Category 1 emissions', value: '199,475', unit: 'tCO2e', period: '2024', modality: 'actual', quote: '199,475' },
                { rowIndex: 1, colIndex: 2, subject: 'Example Group', attribute: 'Scope 3 Category 1 emissions', value: '233,225', unit: 'tCO2e', period: '2025', modality: 'actual', quote: '233,225' },
              ],
            },
          }
        }
        return {
          structured: {
            proposals: [
              { rowIndex: 1, colIndex: 1, subject: 'National Engineering Laboratory', attribute: 'provides', value: 'core support for advanced packaging technologies', unit: '', period: '', modality: 'actual', quote: 'Provides core support for advanced packaging technologies.' },
            ],
          },
        }
      }
      const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return {
        structured: {
          decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '单元格与表头完全一致且符合封测业务范围。' })),
        },
      }
    },
  }
  const result = await compileGenericTables({
    tables, evidence, targetScope: { name: '封测', terms: ['assembly and test', 'packaging'] },
    executor, callKey: 'generic-tbl-ok', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 3)
  assert.ok(result.candidates.every(c => c.modalityOfEvidence === 'table'))
})

test('compileGenericTables 确定性拦截编造数字、编造年份与越界坐标', async () => {
  const { compileGenericTables } = await import('../../../../src/core/factory-generic-table.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const rawHash = 'sha256:' + 'f'.repeat(64)
  const tables = [{
    tableIndex: 0, page: 29, rawHash, title: 'Scope 3',
    numRows: 2, numCols: 2, columnHeaders: ['Category', '2025'],
    rows: [{
      rowIndex: 1, rowHeader: 'Category 1',
      cells: [
        { colIndex: 0, colHeader: 'Category', text: 'Category 1' },
        { colIndex: 1, colHeader: '2025', text: '233,225' },
      ],
    }],
  }]
  const evidence = [{
    evidenceId: 'ev:t-neg', issuer: { name: 'Example Group' }, locator: { kind: 'pdf', page: 29 }, rawHash,
    quote: 'Example Group provides assembly and test services.',
  }]
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [
              { rowIndex: 1, colIndex: 1, subject: 'Example Group', attribute: 'Category 1', value: '999,999', unit: 'tCO2e', period: '2025', modality: 'actual', quote: '233,225' },
              { rowIndex: 1, colIndex: 1, subject: 'Example Group', attribute: 'Category 1', value: '233,225', unit: 'tCO2e', period: '2024', modality: 'actual', quote: '233,225' },
              { rowIndex: 9, colIndex: 1, subject: 'Example Group', attribute: 'Category 1', value: '233,225', unit: 'tCO2e', period: '2025', modality: 'actual', quote: '233,225' },
            ],
          },
        }
      }
      throw new Error('verifier should not be called when all rows fail physical checks')
    },
  }
  const result = await compileGenericTables({
    tables, evidence, targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'generic-tbl-neg', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 0)
  assert.deepEqual(result.stages[0].bindingRefusals, {
    value_not_in_cell: 1,
    period_not_grounded: 1,
    cell_out_of_bounds: 1,
  })
})

test('compileGenericTables 支持 rowHeader+colHeader+cell.text 复开与分号拆分 qualification', async () => {
  const { compileGenericTables } = await import('../../../../src/core/factory-generic-table.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const rawHash = 'sha256:' + 'a'.repeat(64)
  const tables = [{
    tableIndex: 0, page: 29, rawHash, title: 'Scope 3 GHG emissions',
    numRows: 2, numCols: 2, columnHeaders: ['Emissions', '2024'],
    rows: [{
      rowIndex: 1, rowHeader: 'Category 3 (Market-based)',
      cells: [
        { colIndex: 0, colHeader: 'Emissions', text: 'Category 3 (Market-based)' },
        { colIndex: 1, colHeader: '2024', text: '38,211' },
      ],
    }],
  }]
  const evidence = [{
    evidenceId: 'ev:triple', issuer: { name: 'Example Group' }, locator: { kind: 'pdf', page: 29 }, rawHash,
    quote: 'Example Group provides assembly and test services.',
  }]
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [{
              rowIndex: 1, colIndex: 1, subject: 'Example Group', attribute: 'Category 3 emissions',
              value: '38,211', unit: 'tCO2e', period: '2024', modality: 'actual',
              quote: 'Category 3 (Market-based) 2024 38,211',
              qualification: 'Market-based; Scope 3 GHG emissions',
            }],
          },
        }
      }
      return { structured: { decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '列头、行头与单元格数值均准确匹配。' }] } }
    },
  }
  const result = await compileGenericTables({
    tables, evidence, targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'triple-test', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 1)
})

test('compileFactoryInputs 端到端集成 Docling + DocumentProfile + GenericTableCompiler 且跳过旧自由抽取', async () => {
  const { compileFactoryInputs } = await import('../../../../src/core/factory-compiler.mjs')
  const rawHash = 'sha256:' + 'b'.repeat(64)
  const doclingDoc = {
    texts: [
      { content_layer: 'furniture', label: 'page_header', text: 'Header Noise', prov: [{ page_no: 29, bbox: { l: 0, t: 0, r: 10, b: 10 } }] },
      { content_layer: 'body', label: 'section_header', text: 'Operations & Scope 3', prov: [{ page_no: 29, bbox: { l: 10, t: 400, r: 200, b: 380 } }] },
      { content_layer: 'body', label: 'text', text: 'Example Tech Berhad ("ETB") operates semiconductor assembly and test lines.', prov: [{ page_no: 29, bbox: { l: 10, t: 360, r: 400, b: 340 } }] },
    ],
    tables: [{
      prov: [{ page_no: 29, bbox: { l: 10, t: 300, r: 400, b: 100 } }],
      data: {
        num_rows: 2, num_cols: 2,
        grid: [
          [{ text: 'Category', column_header: true, row_header: false }, { text: '2025', column_header: true, row_header: false }],
          [{ text: 'Category 1', column_header: false, row_header: true }, { text: '233,225', column_header: false, row_header: false }],
        ],
      },
    }],
  }
  const documentProfile = {
    aliases: [{ alias: 'ETB', page: 1, quote: 'Example Tech Berhad ("ETB") Annual Report 2025' }],
    businessActivities: [{ summary: 'assembly and test', page: 2, quote: 'ETB provides semiconductor assembly and test services.' }],
    reportingBoundaries: [],
  }
  const calls = []
  const executor = {
    async invoke(call) {
      calls.push(call.callKey)
      if (call.callKey.includes(':narrative:')) {
        return {
          structured: {
            proposals: [{
              category: 'reported_practice', actor: 'ETB', action: 'operates',
              object: 'semiconductor assembly and test lines', modality: 'actual',
              quote: 'Example Tech Berhad ("ETB") operates semiconductor assembly and test lines.', period: '',
            }],
          },
        }
      }
      if (call.callKey.includes(':table:')) {
        return {
          structured: {
            proposals: [{
              rowIndex: 1, colIndex: 1, subject: 'ETB', attribute: 'Scope 3 Category 1 emissions',
              value: '233,225', unit: 'tCO2e', period: '2025', modality: 'actual',
              quote: 'Category 1 2025 233,225',
            }],
          },
        }
      }
      const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return {
        structured: {
          decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '端到端集成测试中原文及范围均完整支持。' })),
        },
      }
    },
  }
  const result = await compileFactoryInputs({
    evidence: [{
      evidenceId: 'ev:e2e', issuer: { name: 'Example Tech Berhad' },
      locator: { kind: 'pdf', page: 29 }, rawHash,
      quote: 'Example Tech Berhad ("ETB") operates semiconductor assembly and test lines. Padding to exceed min length.',
      doclingDoc,
    }],
    documentProfile,
    targetScope: { name: '封测', terms: ['assembly and test'] },
    executor,
    callKey: 'e2e-int',
    groundedNarratives: true,
    skipLegacyFreeExtraction: true,
  })
  assert.equal(result.candidates.length, 2)
  assert.ok(calls.some(k => k.includes(':narrative:')))
  assert.ok(calls.some(k => k.includes(':table:')))
  assert.ok(!calls.some(k => !k.includes(':narrative') && !k.includes(':table')))
  assert.equal(result.narrativeStages.length, 1)
  assert.equal(result.tableStages.length, 1)
})

test('selectProfilePages 压缩版面空白、收集跨页简称片段并兼容 extractDocumentProfile 原页物理复开', async () => {
  const { selectProfilePages, extractDocumentProfile } = await import('../../../../src/core/factory-document-profile.mjs')
  const pad = ' '.repeat(120)
  const paddedP11 = Array.from({ length: 55 }, (_, i) =>
    i === 10
      ? `Director Profile${pad}Example Tech Berhad (“ETB”) appointed a new CEO in 2025.${pad}Semiconductor assembly.`
      : `Column A item ${i}${pad}Column B item ${i}`
  ).join('\n')
  assert.ok(paddedP11.length > 6000)
  const pages = Array.from({ length: 16 }, (_, i) => ({
    page: i + 1,
    text: i === 10 ? paddedP11 : `Overview page ${i + 1} content.`,
  }))
  pages.push({
    page: 17,
    text: 'Sustainability Scope\nExample Tech Berhad (“ETB” or “the Group”) provides OSAT packaging and testing.',
  })
  pages.push({
    page: 34,
    text: 'Corporate Governance\nThe Board of Example Tech Berhad (“ETB” or “the Company”) oversees risk.',
  })

  const selected = selectProfilePages(pages, { issuerName: 'Example Tech Berhad' })
  const p11Entry = selected.find(item => item.page === 11)
  assert.ok(p11Entry)
  assert.ok(p11Entry.text.length > 600)
  assert.match(p11Entry.text, /ETB/)
  assert.ok(selected.some(item => item.page === 17 && item.text.includes('“ETB” or “the Group”')))
  assert.ok(selected.some(item => item.page === 34 && item.text.includes('“ETB” or “the Company”')))

  // Verify deduplication: p17 already fits within the boundary slice, so it should appear only once.
  assert.equal(selected.filter(item => item.page === 17).length, 1)

  const profile = await extractDocumentProfile({
    pages,
    issuerName: 'Example Tech Berhad',
    targetScope: { name: '封测', terms: ['assembly', 'OSAT'] },
    callKey: 'profile-compact-test',
    executor: {
      async invoke({ prompt }) {
        const payload = JSON.parse(prompt.slice(prompt.indexOf('{')))
        const compactedP11 = payload.pages.find(p => p.page === 11).text
        assert.ok(compactedP11.includes('Example Tech Berhad (“ETB”)'))
        return {
          structured: {
            aliases: [{ alias: 'ETB', page: 11, quote: 'Example Tech Berhad (“ETB”) appointed a new CEO in 2025.' }],
            businessActivities: [{ summary: 'OSAT packaging and testing', page: 17, quote: 'Example Tech Berhad (“ETB” or “the Group”) provides OSAT packaging and testing.' }],
            reportingBoundaries: [],
          },
        }
      },
    },
  })
  assert.equal(profile.aliases.length, 1)
  assert.equal(profile.aliases[0].alias, 'ETB')
  assert.equal(profile.aliases[0].page, 11)
  assert.equal(profile.businessActivities.length, 1)
})

test('extractDocumentProfile 自动展开复合括号多别名并收录超1500字业务范围片段', async () => {
  const { selectProfilePages, extractDocumentProfile } = await import('../../../../src/core/factory-document-profile.mjs')
  const filler = 'Sustainability overview paragraph. '.repeat(60)
  const pages = Array.from({ length: 16 }, (_, i) => ({ page: i + 1, text: `Overview ${i + 1}` }))
  pages.push({
    page: 17,
    text: `${filler}\nThe Group is a leading Outsourced Semiconductor Assembly and Test (“OSAT”) provider.\nExample Tech Berhad (“ETB” or “the Group”) operates regional facilities.`,
  })
  pages.push({
    page: 34,
    text: 'The Board of Directors (“the Board”) of Example Tech Berhad (“ETB” or “the Company”) oversees compliance.',
  })

  const targetScope = { name: '封测', terms: ['Outsourced Semiconductor Assembly and Test', 'OSAT'] }
  const selected = selectProfilePages(pages, { issuerName: 'Example Tech Berhad', targetScope })
  assert.ok(selected.some(item => item.page === 17 && item.text.includes('OSAT')))

  const profile = await extractDocumentProfile({
    pages,
    issuerName: 'Example Tech Berhad',
    targetScope,
    callKey: 'profile-expand-test',
    executor: {
      async invoke() {
        return {
          structured: {
            aliases: [
              { alias: 'the Group', page: 17, quote: 'Example Tech Berhad (“ETB” or “the Group”) operates regional facilities.' },
              { alias: 'the Board', page: 34, quote: 'The Board of Directors (“the Board”) of Example Tech Berhad (“ETB” or “the Company”) oversees compliance.' },
            ],
            businessActivities: [
              { summary: 'OSAT provider', page: 17, quote: 'The Group is a leading Outsourced Semiconductor Assembly and Test (“OSAT”) provider.' },
            ],
            reportingBoundaries: [],
          },
        }
      },
    },
  })
  const aliasNames = profile.aliases.map(a => a.alias)
  assert.ok(aliasNames.includes('ETB'))
  assert.ok(aliasNames.includes('the Group'))
  assert.ok(aliasNames.includes('the Company'))
  // "the Board" should NOT have been expanded into an extra alias beyond what was passed,
  // and no non-issuer parenthetical was added.
  assert.equal(profile.aliases.filter(a => a.page === 17).map(a => a.alias).sort().join(','), 'ETB,the Group')
})

test('doclingToTableGrids 传播表内分段子标题并拒绝损坏数字列头与纯财务附注表', async () => {
  const { doclingToTableGrids } = await import('../../../../src/core/factory-docling-adapter.mjs')
  const { compileGenericTables, hasCorruptedNumericHeaders, isExcludedFinancialTable } = await import('../../../../src/core/factory-generic-table.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const rawHash = 'sha256:' + 'c'.repeat(64)

  const doclingDoc = {
    texts: [
      { content_layer: 'body', label: 'section_header', text: 'Site Operational Metrics', prov: [{ page_no: 10, bbox: { l: 10, t: 500, r: 300, b: 480 } }] },
    ],
    tables: [{
      prov: [{ page_no: 10, bbox: { l: 10, t: 450, r: 400, b: 100 } }],
      data: {
        num_rows: 5, num_cols: 2,
        grid: [
          [{ text: 'Metric', column_header: true, row_header: false }, { text: '2025', column_header: true, row_header: false }],
          [{ text: 'Site Alpha', column_header: false, row_header: true }, { text: '', column_header: false, row_header: false }],
          [{ text: 'Yield rate', column_header: false, row_header: true }, { text: '99.2%', column_header: false, row_header: false }],
          [{ text: 'Site Beta', column_header: false, row_header: true }, { text: '', column_header: false, row_header: false }],
          [{ text: 'Yield rate', column_header: false, row_header: true }, { text: '98.5%', column_header: false, row_header: false }],
        ],
      },
    }],
  }

  const grids = doclingToTableGrids(doclingDoc, rawHash, 10)
  assert.equal(grids.length, 1)
  assert.equal(grids[0].rows.length, 2)
  assert.equal(grids[0].rows[0].sectionHeader, 'Site Alpha')
  assert.equal(grids[0].rows[1].sectionHeader, 'Site Beta')

  assert.equal(hasCorruptedNumericHeaders(["Total RM'000", '289,889 6,121', '296,010']), true)
  assert.equal(hasCorruptedNumericHeaders(['Emissions (tCO2e)', '2024', '2025']), false)
  assert.equal(isExcludedFinancialTable({ title: '13. DEFERRED TAX LIABILITIES', columnHeaders: ['col_0', 'AT 1.1.2024'], rows: [] }), true)
  assert.equal(isExcludedFinancialTable({ title: 'Scope 3 GHG emissions', columnHeaders: ['Emissions', '2024', '2025'], rows: [] }), false)

  const corruptedTable = {
    tableIndex: 1, page: 10, rawHash, title: 'PPE Note',
    numRows: 2, numCols: 3, columnHeaders: ["Total RM'000", '289,889 6,121', '296,010'],
    rows: [{ rowIndex: 1, rowHeader: 'Land', cells: [{ colIndex: 0, colHeader: "Total RM'000", text: 'Land' }] }],
  }
  const excludedTable = {
    tableIndex: 2, page: 10, rawHash, title: 'NOTES TO THE FINANCIAL STATEMENTS',
    numRows: 2, numCols: 2, columnHeaders: ['Item', '2025'],
    rows: [{ rowIndex: 1, rowHeader: 'Deferred tax', cells: [{ colIndex: 0, colHeader: 'Item', text: 'Deferred tax' }] }],
  }

  let verifyPayload = null
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        assert.ok(call.callKey.includes(':t0'))
        return {
          structured: {
            proposals: [{
              rowIndex: 2, colIndex: 1, subject: 'Example Group', attribute: 'Yield rate',
              value: '99.2', unit: '%', period: '2025', modality: 'actual',
              quote: 'Site Alpha Yield rate 2025 99.2%', qualification: 'Site Alpha',
            }],
          },
        }
      }
      verifyPayload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return {
        structured: {
          decisions: [{ index: 0, support: 'supported', scope: 'supported', reason: '分段子标题 Site Alpha 与单元格数值均完整支持。' }],
        },
      }
    },
  }
  const result = await compileGenericTables({
    tables: [grids[0], corruptedTable, excludedTable],
    evidence: [{
      evidenceId: 'ev:sec-guard', issuer: { name: 'Example Group' },
      locator: { kind: 'pdf', page: 10 }, rawHash,
      quote: 'Example Group provides semiconductor assembly and test services.',
    }],
    targetScope: { name: '封测', terms: ['assembly and test'] },
    executor, callKey: 'sec-guard', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 1)
  assert.equal(verifyPayload.rows[0].sectionHeader, 'Site Alpha')
  assert.equal(result.stages[1].skipped, 'corrupted_column_headers')
  assert.equal(result.stages[2].skipped, 'excluded_financial_table')
})

test('compileGenericTables 支持冒号或竖线分隔的表格引文复开并拦截伪造词元', async () => {
  const { compileGenericTables } = await import('../../../../src/core/factory-generic-table.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const rawHash = 'sha256:' + 'd'.repeat(64)
  const tables = [{
    tableIndex: 0, page: 43, rawHash, title: 'Renewable Energy Utilization',
    numRows: 2, numCols: 3, columnHeaders: ['8 Plants', 'Project Status', 'Installed PV Capacity (MW)'],
    rows: [{
      rowIndex: 1, rowHeader: 'JCET (Chuzhou) Co., Ltd.',
      cells: [
        { colIndex: 0, colHeader: '8 Plants', text: 'JCET (Chuzhou) Co., Ltd.' },
        { colIndex: 1, colHeader: 'Project Status', text: 'Grid-connected' },
        { colIndex: 2, colHeader: 'Installed PV Capacity (MW)', text: '5' },
      ],
    }],
  }]
  const evidence = [{
    evidenceId: 'ev:pv-fmt', issuer: { name: 'JCET Group Co., Ltd.' }, locator: { kind: 'pdf', page: 43 }, rawHash,
    quote: 'JCET provides semiconductor assembly and testing.',
  }]
  const executor = {
    async invoke(call) {
      if (call.role === 'compiler') {
        return {
          structured: {
            proposals: [
              {
                rowIndex: 1, colIndex: 2, subject: 'JCET (Chuzhou) Co., Ltd.', attribute: 'Installed PV Capacity',
                value: '5', unit: 'MW', period: '', modality: 'actual',
                quote: 'JCET (Chuzhou) Co., Ltd.: 5',
              },
              {
                rowIndex: 1, colIndex: 1, subject: 'JCET (Chuzhou) Co., Ltd.', attribute: 'Project Status',
                value: 'Grid-connected', unit: '', period: '', modality: 'actual',
                quote: 'Project Status | Grid-connected',
              },
              {
                rowIndex: 1, colIndex: 2, subject: 'JCET (Chuzhou) Co., Ltd.', attribute: 'Installed PV Capacity',
                value: '5', unit: 'MW', period: '', modality: 'actual',
                quote: 'Fabricated Plant: 5',
              },
            ],
          },
        }
      }
      const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return {
        structured: {
          decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '表格引文片段及数值均在原表内复开。' })),
        },
      }
    },
  }
  const result = await compileGenericTables({
    tables, evidence, targetScope: { name: '封测', terms: ['assembly and testing'] },
    executor, callKey: 'pv-fmt', template, makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 2)
  assert.equal(result.stages[0].bindingRefusals.quote_not_reopened, 1)
})

test('compileGroundedNarratives 支持隐式发行人培训条目与ESG绩效高亮并拦截宏观市场句', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const rawHash = 'sha256:' + 'e'.repeat(64)
  const trainingQuote = 'New Employee Safety Induction: Covers fundamental safety rules, emergency evacuation procedures, and EHS policies.'
  const esgQuote = 'Missed our target of 15% reduction in GHG emission intensity - FY2025: 3.0% reduction'
  const macroQuote = 'Global semiconductor market grew 10% in 2025.'
  const dividendQuote = 'Proposed final dividend of 5 sen per share for shareholders.'
  const pageText = [trainingQuote, esgQuote, macroQuote, dividendQuote].join('\n')
  const evidence = [{
    evidenceId: 'ev:imp', issuer: { name: 'Example Tech' }, locator: { kind: 'pdf', page: 70 }, rawHash,
    quote: pageText,
    context: [
      { id: 'doc-profile-alias-p1-Example', kind: 'document-profile-alias', alias: 'Example', locator: { kind: 'pdf', page: 1 }, quote: 'Example Tech ("Example") Annual Report' },
      { id: 'doc-profile-business-p2-0', kind: 'document-profile-business', summary: 'OSAT', locator: { kind: 'pdf', page: 2 }, quote: 'Example Tech provides semiconductor assembly and test services.' },
    ],
  }]
  const executor = {
    async invoke(call) {
      if (call.callKey.includes(':narrative:')) {
        return {
          structured: {
            proposals: [
              { category: 'reported_practice', actor: 'Example Tech', action: 'Covers', object: 'fundamental safety rules, emergency evacuation procedures, and EHS policies', modality: 'actual', quote: trainingQuote, period: '' },
              { category: 'reported_practice', actor: 'Example Tech', action: 'Missed', object: 'target of 15% reduction in GHG emission intensity - FY2025: 3.0% reduction', modality: 'actual', quote: esgQuote, period: '' },
              { category: 'operation_event', actor: 'Example Tech', action: 'grew', object: '10% in 2025', modality: 'actual', quote: macroQuote, period: '2025' },
              { category: 'reported_practice', actor: 'Example Tech', action: 'Proposed', object: 'final dividend of 5 sen per share', modality: 'actual', quote: dividendQuote, period: '' },
            ],
          },
        }
      }
      const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return {
        structured: {
          decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '隐式发行人条目及业务范围均由文档档案支持。' })),
        },
      }
    },
  }
  const result = await compileGroundedNarratives({
    evidence,
    targetScope: { name: '封测', terms: ['assembly and test'] },
    executor,
    callKey: 'imp-test',
    template: { template_id: 'reported_operational_disclosure', version: '1.0.0' },
    makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
  })
  assert.equal(result.candidates.length, 2)
  assert.equal(result.stages[0].bindingRefusals.attribution, 2)
})

test('doclingToTableGrids 与 compileGenericTables 传播垂直合并单元格主体并拦截 ESOS 期权表及空洞系动词叙述', async () => {
  const { doclingToTableGrids } = await import('../../../../src/core/factory-docling-adapter.mjs')
  const { compileGenericTables, isExcludedFinancialTable } = await import('../../../../src/core/factory-generic-table.mjs')
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const template = { template_id: 'reported_operational_disclosure', version: '1.0.0' }
  const rawHash = 'sha256:' + 'f'.repeat(64)

  assert.equal(isExcludedFinancialTable({ title: "2. Information in Relation to Employees' Share Option Scheme", columnHeaders: ['ESOS I', 'Total'], rows: [] }), true)
  assert.equal(isExcludedFinancialTable({ title: '1. Audit and Non-Audit Fees', columnHeaders: ['Group', 'Company'], rows: [] }), true)

  const doclingDoc = {
    texts: [
      { content_layer: 'body', label: 'section_header', text: 'Solar PV Table', prov: [{ page_no: 43, bbox: { l: 10, t: 500, r: 300, b: 480 } }] },
    ],
    tables: [{
      prov: [{ page_no: 43, bbox: { l: 10, t: 450, r: 400, b: 100 } }],
      data: {
        num_rows: 4, num_cols: 3,
        grid: [
          [{ text: 'Plant', column_header: true, row_header: false }, { text: 'Status', column_header: true, row_header: false }, { text: 'Generation', column_header: true, row_header: false }],
          [{ text: 'Plant A', column_header: false, row_header: true }, { text: 'Active', column_header: false, row_header: false }, { text: '', column_header: false, row_header: false }],
          [{ text: 'Plant B', column_header: false, row_header: true }, { text: 'Active', column_header: false, row_header: false }, { text: '1,175.6', column_header: false, row_header: false }],
          [{ text: 'Plant C', column_header: false, row_header: true }, { text: 'Active', column_header: false, row_header: false }, { text: '', column_header: false, row_header: false }],
        ],
      },
    }],
  }
  const grids = doclingToTableGrids(doclingDoc, rawHash, 43)
  assert.deepEqual(grids[0].rows[1].cells[2].mergedRowHeaders, ['Plant A', 'Plant B', 'Plant C'])

  const tblResult = await compileGenericTables({
    tables: grids,
    evidence: [{ evidenceId: 'ev:merged', issuer: { name: 'Example Tech' }, locator: { kind: 'pdf', page: 43 }, rawHash, quote: 'Example Tech provides semiconductor assembly and test services.' }],
    targetScope: { name: '封测', terms: ['assembly and test'] },
    callKey: 'merged-row-test',
    template,
    makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
    executor: {
      async invoke(call) {
        if (call.role === 'compiler') {
          return {
            structured: {
              proposals: [
                { rowIndex: 2, colIndex: 2, subject: 'Plant B', attribute: 'Generation', value: '1,175.6', unit: 'kWh', period: '', modality: 'actual', quote: 'Plant B 1,175.6' },
                { rowIndex: 2, colIndex: 2, subject: 'Plant A, Plant B, Plant C', attribute: 'Generation', value: '1,175.6', unit: 'kWh', period: '', modality: 'actual', quote: 'Plant B 1,175.6' },
              ],
            },
          }
        }
        const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
        return { structured: { decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '完整列出合并行三厂主体。' })) } }
      },
    },
  })
  assert.equal(tblResult.candidates.length, 1)
  assert.equal(tblResult.stages[0].bindingRefusals.merged_row_subject_incomplete, 1)

  const q1 = 'In 2025, total Scope 1 and 2 emissions for UTAC Group were 181,060 tCO2e.'
  const q2 = 'Approximately 19% of our energy consumption was derived from renewable energy.'
  const q3 = 'Scope 1 emissions increased by 421 tCO2e while self-generated photovoltaic power reached 9,299.62 MWh and total green energy consumption totaled 139,741.62 MWh; Scope 3 inventory covers Categories 1 to 9 and growth was driven by higher consumption.'
  const narResult = await compileGroundedNarratives({
    evidence: [{
      evidenceId: 'ev:copula', issuer: { name: 'Example Tech' }, locator: { kind: 'pdf', page: 29 }, rawHash,
      quote: `${q1}\n${q2}\n${q3}\nExample Tech provides semiconductor assembly and test services.`,
      context: [{ id: 'doc-profile-business-p2-0', kind: 'document-profile-business', summary: 'OSAT', locator: { kind: 'pdf', page: 2 }, quote: 'Example Tech provides semiconductor assembly and test services.' }],
    }],
    targetScope: { name: '封测', terms: ['assembly and test'] },
    callKey: 'copula-guard',
    template,
    makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
    executor: {
      async invoke() {
        return {
          structured: {
            proposals: [
              { category: 'operation_event', actor: 'Example Tech', action: 'were', object: '181,060 tCO2e', modality: 'actual', quote: q1, period: '2025' },
              { category: 'reported_practice', actor: 'Example Tech', action: 'was derived from', object: 'renewable energy', modality: 'actual', quote: q2, period: '' },
              { category: 'operation_event', actor: 'Example Tech', action: 'increased by', object: '421 tCO2e', modality: 'actual', quote: q3, period: '' },
              { category: 'operation_event', actor: 'Example Tech', action: 'reached', object: '9,299.62 MWh', modality: 'actual', quote: q3, period: '' },
              { category: 'operation_event', actor: 'Example Tech', action: 'totaled', object: '139,741.62 MWh', modality: 'actual', quote: q3, period: '' },
              { category: 'reported_practice', actor: 'Example Tech', action: 'covers', object: 'Categories 1 to 9', modality: 'actual', quote: q3, period: '' },
              { category: 'operation_event', actor: 'Example Tech', action: 'was driven by', object: 'higher consumption', modality: 'actual', quote: q3, period: '' },
            ],
          },
        }
      },
    },
  })
  assert.equal(narResult.candidates.length, 0)
  assert.equal(narResult.stages[0].bindingRefusals.incomplete_spans, 7)
})

test('compileGroundedNarratives 支持 researchFocus 问题驱动定向抽取并保留严格校验', async () => {
  const { compileGroundedNarratives } = await import('../../../../src/core/factory-grounded-narrative.mjs')
  const { H } = await import('../../../../src/core/hashes.mjs')
  const { readFileSync } = await import('node:fs')
  const registry = JSON.parse(readFileSync(new URL('../../../../spec/v1/ontology/template-registry.json', import.meta.url), 'utf8'))
  const template = registry.templates.find(t => t.template_id === 'reported_operational_disclosure')
  const rawHash = H('raw', 'research-focus-test')
  const validQuote = 'Example Tech performs wafer probing and final package testing for automotive IC customers.'
  const bareQuote = 'In 2025, total testing volume reached 1,200 million units.'
  const seenPayloads = []
  const result = await compileGroundedNarratives({
    evidence: [{
      evidenceId: 'ev:focus',
      issuer: { name: 'Example Tech' },
      locator: { kind: 'pdf', page: 12 },
      rawHash,
      quote: `${validQuote}\n${bareQuote}\nExample Tech provides semiconductor assembly and test services.`,
      context: [{ id: 'ctx-1', kind: 'document-profile-business', summary: 'OSAT', locator: { kind: 'pdf', page: 2 }, quote: 'Example Tech provides semiconductor assembly and test services.' }],
    }],
    targetScope: { name: '封测', terms: ['assembly and test', 'wafer probing', 'package testing'] },
    researchFocus: {
      slotId: 'S-1',
      domain: '价值链与业务能力',
      question: '封测企业实际承担哪些测试环节？',
      acceptance: '定位到具体测试工序',
      counterQuestion: '是否全部外包',
    },
    callKey: 'focus-test',
    template,
    makeEntity: (name, type) => ({ entity_id: 'ent:' + name, name, type }),
    executor: {
      async invoke(call) {
        if (call.role === 'compiler') {
          assert.ok(call.prompt.startsWith('【问题驱动定向抽取】'))
          const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
          seenPayloads.push(payload)
          return {
            structured: {
              proposals: [
                { category: 'technical_capability', actor: 'Example Tech', action: 'performs', object: 'wafer probing and final package testing for automotive IC customers', modality: 'actual', quote: validQuote, period: '' },
                { category: 'operation_event', actor: 'Example Tech', action: 'reached', object: '1,200 million units', modality: 'actual', quote: bareQuote, period: '2025' },
              ],
            },
          }
        }
        const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
        assert.equal(payload.researchFocus[0].slotId, 'S-1')
        return {
          structured: {
            decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '原文直接说明发行人执行晶圆测试与成品测试。' })),
          },
        }
      },
    },
  })
  assert.equal(seenPayloads.length, 1)
  assert.equal(seenPayloads[0].researchFocus[0].slotId, 'S-1')
  assert.equal(seenPayloads[0].researchFocus[0].question, '封测企业实际承担哪些测试环节？')
  assert.equal(result.candidates.length, 1)
  assert.equal(result.stages[0].bindingRefusals.incomplete_spans, 1)
})

test('runFactoryCompiler 支持从 factory_plan 注入 researchFocus、启用 DocumentProfile 并结合 skipLegacyFreeExtraction 编译与重放', async t => {
  const { runFactoryCompiler } = await import('../../../../src/core/factory-compile-entry.mjs')
  const workspaceDir = mkdtempSync(join(tmpdir(), 'factory-compile-focus-'))
  const store = openStore(join(workspaceDir, 'test.sqlite'))
  t.after(() => { store.close(); rmSync(workspaceDir, { recursive: true }) })
  const { db } = store
  const workspace = { workspaceDir, db, workspaceId: 'workspace:focus', runId: 'run:focus' }
  bootstrapGenesis(db, {
    ...workspace,
    taskId: 'task:focus',
    now: new Date().toISOString(),
    spec: {
      original_request: '半导体封装测试能力',
      budget_json: JSON.stringify({ max_search_calls: 2, max_fetch_attempts: 2, max_model_calls: 12, max_agent_invocations: 12, max_units: 6 }),
    },
  })
  const unit = {
    domain: '流程体系',
    question: '发行人如何执行晶圆测试与封装流程？',
    query: 'Example OSAT wafer bumping testing',
    sourceStrategy: '发行人披露',
    acceptance: '说明测试工序',
    counterQuestion: '是否仅做设计',
  }
  const plan = await planFactoryRun({
    ...workspace,
    executor: { async invoke() { return { structured: { units: [unit] } } } },
  })
  const fullText = 'Example OSAT operates wafer bumping, wire bonding, and final IC testing lines in Suzhou for semiconductor assembly and test services.'
  const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const line1 = 'Example OSAT operates wafer bumping, wire bonding, and final IC'
  const line2 = 'testing lines in Suzhou for semiconductor assembly and test services.'
  const streamContent = `BT /F1 10 Tf 72 720 Td (${esc(line1)}) Tj 0 -14 Td (${esc(line2)}) Tj ET`
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'ascii')} >> stream\n${streamContent}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const obj of objs) { offsets.push(Buffer.byteLength(pdf, 'ascii')); pdf += obj }
  const xrefPos = Buffer.byteLength(pdf, 'ascii')
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  const pdfBuf = Buffer.from(pdf, 'ascii')
  await discoverFactoryEvidence({
    workspace,
    plan,
    budget: createBudgetLedger(workspace),
    policy: { domains: ['example.org'], rights: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' } },
    searchTransport: async () => [{ title: 'Example OSAT', url: 'https://example.org/osat.pdf' }],
    fetchTransport: async () => ({ status: 200, mime: 'application/pdf', body: pdfBuf }),
    screen: options => screenFactoryPassages({
      ...options,
      executor: {
        async invoke() {
          return {
            structured: {
              disposition: 'sufficient',
              passage: 0,
              issuerExcerpt: 'Example OSAT',
              reason: '原文直接说明发行人执行晶圆凸块与封装测试工序。',
              followUpTerms: [],
            },
          }
        },
      },
    }),
  })
  let calls = 0
  const executor = {
    async invoke(call) {
      calls++
      if (call.callKey?.startsWith('factory-profile:')) {
        return {
          structured: {
            aliases: [{ alias: 'Example OSAT', page: 1, quote: fullText }],
            businessActivities: [{ summary: 'Semiconductor assembly and test services', page: 1, quote: fullText }],
            reportingBoundaries: [],
          },
        }
      }
      if (call.role === 'compiler') {
        const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
        assert.equal(payload.researchFocus[0].slotId, plan.slots[0].slotId)
        assert.equal(payload.researchFocus[0].question, unit.question)
        return {
          structured: {
            proposals: [{
              category: 'operation_event',
              actor: 'Example OSAT',
              action: 'operates',
              object: 'wafer bumping, wire bonding, and final IC testing lines in Suzhou',
              modality: 'actual',
              quote: fullText,
              period: '',
            }],
          },
        }
      }
      if (call.role === 'verifier' && call.prompt.includes('独立核查每条披露')) {
        const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
        return { structured: { decisions: payload.rows.map(r => ({ index: r.index, support: 'supported', scope: 'supported', reason: '原文明确陈述封测产线与测试工序。' })) } }
      }
      const payload = JSON.parse(call.prompt.slice(call.prompt.indexOf('{')))
      return { structured: { decisions: payload.candidates.map(c => ({ id: c.id, outcome: 'supported', reason: '事实与封测产线原文一致。' })) } }
    },
  }
  const res1 = await runFactoryCompiler({
    workspace,
    executor,
    targetScope: { name: '封测', terms: ['semiconductor assembly and test', 'wafer bumping', 'IC testing'] },
    groundedNarratives: true,
    skipLegacyFreeExtraction: true,
    useDocumentProfile: true,
  })
  assert.equal(res1.candidates.length, 1)
  assert.equal(res1.decisions.length, 1)
  assert.equal(res1.decisions[0].outcome, 'supported')
  const callsAfterFirst = calls
  assert.ok(callsAfterFirst >= 4)
  const res2 = await runFactoryCompiler({
    workspace,
    executor,
    targetScope: { name: '封测', terms: ['semiconductor assembly and test', 'wafer bumping', 'IC testing'] },
    groundedNarratives: true,
    skipLegacyFreeExtraction: true,
    useDocumentProfile: true,
  })
  assert.equal(calls, callsAfterFirst)
  assert.equal(res2.candidateDigest, res1.candidateDigest)
})

test('publishFactoryCandidates 过滤并正式发布 supported 候选、导出 byte-equal 知识包且支持幂等重放', async t => {
  const { publishFactoryCandidates } = await import('../../../../src/core/factory-publish.mjs')
  const { exportKnowledgePack } = await import('../../../../src/core/knowledge-pack.mjs')
  const { H } = await import('../../../../src/core/hashes.mjs')
  const { createHash } = await import('node:crypto')
  const workspaceDir = mkdtempSync(join(tmpdir(), 'factory-publish-test-'))
  const store = openStore(join(workspaceDir, 'test.sqlite'))
  t.after(() => { store.close(); rmSync(workspaceDir, { recursive: true }) })
  const { db } = store
  const workspace = { workspaceDir, db, workspaceId: 'workspace:pub', runId: 'run:pub' }
  bootstrapGenesis(db, {
    ...workspace,
    taskId: 'task:pub',
    now: '2026-12-02T00:00:00Z',
    spec: { original_request: '半导体封装测试', budget_json: '{}' },
  })
  const text = 'Example OSAT operates wafer bumping in Suzhou.'
  const rights = JSON.stringify({ access_level: 'public', use_scope: 'redistributable', retention: 'full_text' })
  db.prepare(`INSERT INTO sources(source_id,workspace_id,source_family_id,origin,role,rights_json,created_at) VALUES(?,?,?,?,?,?,?)`)
    .run('src:pub1', workspace.workspaceId, 'fam:pub', 'public', 'primary', rights, '2026-12-02T00:00:00Z')
  db.prepare(`INSERT INTO snapshots(snapshot_id,workspace_id,source_id,retrieved_at,content_hash,mime,parser_name,parser_version,storage_ref,rights_snapshot_json) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run('snap:pub1', workspace.workspaceId, 'src:pub1', '2026-12-02T00:00:00Z', H('body', text), 'text/plain', 'fixture', '1.0', 'snapshots/pub1', rights)
  db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,original_text,extraction_method,research_run_id,status,requires_visual_review,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('ev:pub1', workspace.workspaceId, 'snap:pub1', 'pdf', '{"kind":"pdf","page":1}', 'sha256:' + createHash('sha256').update(text).digest('hex'), text, 'manual', workspace.runId, 'candidate', 0, '2026-12-02T00:00:00Z')

  const ent = { entity_id: 'ent:factory.example_osat', name: 'Example OSAT', entity_type: 'Enterprise' }
  const candidates = [
    {
      id: 'claim:factory.ok',
      enterprise: ent,
      expression: { kind: 'template', template_id: 'reported_operational_disclosure', slots: { slot_id: 'S-1', actor: 'Example OSAT', action: 'operates', object: 'wafer bumping' } },
      scope: { reportedTime: '2025', enterpriseId: ent.entity_id },
      claimType: 'descriptive',
      polarity: 'positive',
      modality: 'actual',
      evidenceIds: ['ev:pub1'],
      statements: [text],
    },
    {
      id: 'claim:factory.insuff',
      enterprise: ent,
      expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
      scope: { reportedTime: '2025', enterpriseId: ent.entity_id },
      claimType: 'descriptive',
      evidenceIds: ['ev:pub1'],
      statements: ['insufficient'],
    },
    {
      id: 'claim:factory.causal',
      enterprise: ent,
      expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
      scope: { reportedTime: '2025', enterpriseId: ent.entity_id },
      claimType: 'descriptive',
      causalClaim: true,
      humanReviewRequired: true,
      evidenceIds: ['ev:pub1'],
      statements: ['causal'],
    },
    {
      id: 'claim:factory.notime',
      enterprise: ent,
      expression: { kind: 'template', template_id: 'reported_operational_disclosure' },
      scope: { reportedTime: null, enterpriseId: ent.entity_id },
      claimType: 'descriptive',
      evidenceIds: ['ev:pub1'],
      statements: ['no time'],
    },
  ]
  const decisions = [
    { id: 'claim:factory.ok', outcome: 'supported', scopeReviewRequired: false },
    { id: 'claim:factory.insuff', outcome: 'insufficient', scopeReviewRequired: false },
    { id: 'claim:factory.causal', outcome: 'supported', scopeReviewRequired: false },
    { id: 'claim:factory.notime', outcome: 'supported', scopeReviewRequired: true },
  ]

  const res = publishFactoryCandidates({
    db,
    workspaceId: workspace.workspaceId,
    runId: workspace.runId,
    candidates,
    decisions,
    idempotencyKey: 'idem:k01-test-1',
    clock: () => '2026-12-02T01:00:00Z',
  })
  assert.equal(res.published, true)
  assert.equal(res.replayed, false)
  assert.ok(res.releaseId)
  assert.deepEqual(res.publishedClaimIds, ['claim:factory.ok'])
  assert.deepEqual(res.publishedEntityIds, ['ent:factory.example_osat'])
  assert.equal(res.skipped.length, 3)

  const replay = publishFactoryCandidates({
    db,
    workspaceId: workspace.workspaceId,
    runId: workspace.runId,
    candidates,
    decisions,
    idempotencyKey: 'idem:k01-test-1',
    clock: () => '2026-12-02T01:00:00Z',
  })
  assert.equal(replay.published, true)
  assert.equal(replay.replayed, true)
  assert.equal(replay.releaseId, res.releaseId)

  const pack1 = exportKnowledgePack({ db, workspaceId: workspace.workspaceId, releaseId: res.releaseId, slots: [{ slotId: 'S-1', required: true }] })
  const pack2 = exportKnowledgePack({ db, workspaceId: workspace.workspaceId, releaseId: res.releaseId, slots: [{ slotId: 'S-1', required: true }] })
  assert.equal(JSON.stringify(pack1), JSON.stringify(pack2))
  assert.equal(pack1.markdown, pack2.markdown)
  assert.equal(pack1.claims.length, 1)
  assert.equal(pack1.claims[0].claimId, 'claim:factory.ok')
})
