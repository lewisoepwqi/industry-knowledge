import { containsExcerpt, matchesFactoryScope, normalizedExcerpt } from './factory-statistics.mjs'
import { issuerOperatingProfile, printedIssuerAliases } from './factory-operating-profile.mjs'
import { H } from './hashes.mjs'

const ROWS_PER_BATCH = 8
const MAX_BATCH_CHARS = 2000
const VERIFY_BATCH_SIZE = 5
const modalities = ['actual', 'possible']
const outcomes = ['supported', 'insufficient', 'contradicted']
const stringFields = ['subject', 'attribute', 'value', 'unit', 'period', 'quote']
const nonblank = value => typeof value === 'string' && value.trim().length > 0

const recoverable = error => ['DEADLINE_EXCEEDED', 'AGENT_PROVIDER_FAILED', 'INVALID_SCHEMA',
  'BUDGET_EXHAUSTED', 'PROVIDER_RECONCILIATION_REQUIRED'].includes(error?.code)

const strings = keys => Object.fromEntries(keys.map(key => [key, { type: 'string' }]))
const extractionSchema = {
  type: 'object',
  required: ['proposals'],
  additionalProperties: false,
  properties: {
    proposals: {
      type: 'array',
      items: {
        type: 'object',
        required: ['rowIndex', 'colIndex', ...stringFields, 'modality'],
        additionalProperties: false,
        properties: {
          rowIndex: { type: 'integer' },
          colIndex: { type: 'integer' },
          ...strings(stringFields),
          modality: { type: 'string', enum: modalities },
          qualification: { type: 'string' },
        },
      },
    },
  },
}

const reviewSchema = {
  type: 'object',
  required: ['decisions'],
  additionalProperties: false,
  properties: {
    decisions: {
      type: 'array',
      items: {
        type: 'object',
        required: ['index', 'support', 'scope', 'reason'],
        additionalProperties: false,
        properties: {
          index: { type: 'integer' },
          support: { type: 'string', enum: outcomes },
          scope: { type: 'string', enum: outcomes },
          reason: { type: 'string' },
        },
      },
    },
  },
}

const numericTokens = text => (String(text).replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? [])

const EXCLUDED_FINANCIAL_TABLE = /\b(?:notes to the financial statements|deferred tax|recognised in profit or loss|translation reserve|accumulated depreciation|carrying amount|statement of financial position|balance sheet|cash flow statement|profitability ratio|interest coverage ratio|total debts to total equity|average cash cycle|earnings per share|shareholder(?:s['’])? equity|dividend(?:s)? per share|employees['’]?\s+share\s+option|share\s+option\s+scheme|esos|audit\s+and\s+non-audit\s+fees)\b|财务报表附注|財務報表附註|递延所得税|遞延所得稅|资产负债表|資產負債表|现金流量表|現金流量表|股权激励|股權激勵|股票期权|股票期權/i

/**
 * Detect corrupted Docling column headers where numeric/total rows were misaligned
 * into column headers (distinct from valid 4-digit comparison year headers).
 */
export function hasCorruptedNumericHeaders(columnHeaders) {
  const nonPlaceholder = (columnHeaders ?? [])
    .map(h => String(h ?? '').trim())
    .filter(h => h.length > 0 && !/^col_\d+$/.test(h))
  if (!nonPlaceholder.length) return false
  let corruptedCount = 0
  for (const h of nonPlaceholder) {
    const withoutYears = h.replace(/\b(?:19|20)\d{2}\b/g, '').trim()
    const hasAmount = /\b\d{1,3}(?:,\d{3})+\b|\(\d[\d,.]*\)/.test(withoutYears)
    const onlyNonYearNumeric = /^[\d,.\-%()/\s]+$/.test(withoutYears) && /\d/.test(withoutYears)
    if (hasAmount || onlyNonYearNumeric) corruptedCount++
  }
  return corruptedCount >= 2 && corruptedCount * 2 >= nonPlaceholder.length
}

/**
 * Detect pure financial-statement note or accounting-ratio tables that are
 * out of scope for operational/ESG/capacity extraction.
 */
export function isExcludedFinancialTable(table) {
  const sample = [
    table?.title ?? '',
    ...(table?.columnHeaders ?? []),
    ...(table?.rows ?? []).slice(0, 6).map(r => r?.rowHeader ?? ''),
  ].join(' ')
  return EXCLUDED_FINANCIAL_TABLE.test(sample)
}

function resolveScopeAnchor(source, targetScope, reportProfile, rowText) {
  if (targetScope && matchesFactoryScope(rowText, rowText, targetScope)) {
    return { locator: source.locator, quote: rowText }
  }
  if (targetScope && source.quote && matchesFactoryScope(source.quote, source.quote, targetScope)) {
    return { locator: source.locator, quote: source.quote.slice(0, 600) }
  }
  if (reportProfile) return reportProfile
  const scopeCtx = (source.context ?? []).find(item => item.kind === 'scope' && item.locator &&
    (!targetScope || matchesFactoryScope(item.quote, item.quote, targetScope)))
  return scopeCtx ? { locator: scopeCtx.locator, quote: scopeCtx.quote } : null
}

/**
 * Compile normalized 2D table grids (from Docling) into verified table candidates
 * without table-specific regexes, enforcing physical cell/value/year grounding.
 */
export async function compileGenericTables({ tables, evidence, targetScope, executor, parent, signal, callKey, timeoutMs = 100000, template, makeEntity }) {
  if (!tables?.length || !evidence?.length || !template || !targetScope) {
    return { candidates: [], stages: [] }
  }
  const sourceByPage = new Map(evidence.map(ev => [ev.locator?.page, ev]))
  const candidates = new Map()
  const stages = []
  let budgetExhausted = false

  for (const table of tables) {
    const source = sourceByPage.get(table.page)
    if (!source?.issuer?.name || !/^sha256:[a-f0-9]{64}$/.test(source.rawHash ?? '')) continue

    if (hasCorruptedNumericHeaders(table.columnHeaders)) {
      stages.push({ evidenceId: source.evidenceId, tableIndex: table.tableIndex, skipped: 'corrupted_column_headers', proposed: 0, anchored: 0, supported: 0, bindingRefusals: {} })
      continue
    }
    if (isExcludedFinancialTable(table)) {
      stages.push({ evidenceId: source.evidenceId, tableIndex: table.tableIndex, skipped: 'excluded_financial_table', proposed: 0, anchored: 0, supported: 0, bindingRefusals: {} })
      continue
    }

    const docAliases = (source.context ?? []).filter(item =>
      item.kind === 'document-profile-alias' && item.locator && nonblank(item.alias) && nonblank(item.quote))
    const aliases = [...printedIssuerAliases(source, source.issuer.name), ...docAliases]
    const identityAnchor = aliases.find(r => containsExcerpt(r.quote, source.issuer.name)) ?? aliases[0] ?? null
    const docBusiness = (source.context ?? []).find(item =>
      item.kind === 'document-profile-business' && item.locator && nonblank(item.quote) &&
      matchesFactoryScope(item.quote, item.quote, targetScope)) ?? null
    const reportProfile = issuerOperatingProfile(source, source.issuer.name) ?? docBusiness

    const rowMap = new Map(table.rows.map(r => [r.rowIndex, r]))
    const rowBatches = []
    let currentBatch = []
    let currentChars = 0
    for (const r of table.rows) {
      const rowChars = JSON.stringify(r).length
      if (currentBatch.length && (currentBatch.length >= ROWS_PER_BATCH || currentChars + rowChars > MAX_BATCH_CHARS)) {
        rowBatches.push(currentBatch)
        currentBatch = []
        currentChars = 0
      }
      currentBatch.push(r)
      currentChars += rowChars
    }
    if (currentBatch.length) rowBatches.push(currentBatch)

    const proposals = []
    for (const [partIndex, batchRows] of rowBatches.entries()) {
      const partKey = rowBatches.length === 1
        ? `${callKey}:table:${source.evidenceId}:t${table.tableIndex}`
        : `${callKey}:table:${source.evidenceId}:t${table.tableIndex}:part:${partIndex}`
      try {
        const { structured } = await executor.invoke({
          role: 'compiler',
          presetId: 'ik-researcher',
          parent,
          signal,
          callKey: partKey,
          timeoutMs,
          outputSchema: extractionSchema,
          schemaValidate: value => Array.isArray(value?.proposals) && value.proposals.length <= 40 &&
            value.proposals.every(row =>
              Number.isInteger(row?.rowIndex) && Number.isInteger(row?.colIndex) &&
              stringFields.every(k => typeof row?.[k] === 'string' && row[k].length <= 1800) &&
              [row.subject, row.attribute, row.value, row.quote].every(nonblank) &&
              modalities.includes(row.modality) &&
              (row.qualification === undefined || typeof row.qualification === 'string' && row.qualification.length <= 1800)),
          prompt: '从给出的二维表格网格中提取全部明确披露的原子事实（每格或每项指标一条）。每个单元格必须绑定精确的 rowIndex 和 colIndex。若表有多个年度对比列（如 2024、2025），请为每个有效年度列分别提取独立事实并在 period 填入对应年份；若无明确年份则 period 留空，严禁编造年份。value 必须逐字保留单元格原值（不可四舍五入或换算）；unit 保留表头/表注中的单位（无则留空）；quote 复制支撑该事实的单元格或同行原文。预计/计划/在建状态填 possible，其余填 actual。有前提或范围限定（如 Market-based、联合共建、区域限定）时，qualification 只填表格原文逐字短语；没有则留空，不要在 qualification 写解释或备注。若行带有 sectionHeader（如表内分段标题 Group / Company / 厂区名），必须在 subject 或 qualification 中明确保留该分段主体/口径，严禁将母公司或单厂区数据混同为集团整体。若单元格带有 mergedRowHeaders（表示该数值属于多行合并单元格的合计值），严禁归属于单一一行/单厂，必须在 subject 或 qualification 中完整列出全部合并行主体。' +
            JSON.stringify({
              targetScope,
              issuer: source.issuer.name,
              tableTitle: table.title,
              columnHeaders: table.columnHeaders,
              rows: batchRows,
              pageContext: (source.quote ?? '').slice(0, 1200),
            }),
        })
        proposals.push(...structured.proposals)
      } catch (error) {
        if (signal?.aborted || !recoverable(error)) throw error
        stages.push({ evidenceId: source.evidenceId, tableIndex: table.tableIndex, phase: 'propose', part: partIndex, error: error.code })
        if (error.code === 'BUDGET_EXHAUSTED') { budgetExhausted = true; break }
      }
    }
    if (budgetExhausted) break

    const boundRecords = new Map()
    const bindingRefusals = {}
    const refuse = reason => { bindingRefusals[reason] = (bindingRefusals[reason] ?? 0) + 1 }

    for (const row of proposals) {
      const rowObj = rowMap.get(row.rowIndex)
      const cell = rowObj?.cells?.find(c => c.colIndex === row.colIndex)
      if (!rowObj || !cell || !nonblank(cell.text)) {
        refuse('cell_out_of_bounds')
        continue
      }
      const valueNums = numericTokens(row.value)
      const cellNums = new Set(numericTokens(cell.text))
      if (valueNums.length && !valueNums.every(n => cellNums.has(n))) {
        refuse('value_not_in_cell')
        continue
      }
      if (cell.mergedRowHeaders?.length > 1 && valueNums.length > 0) {
        const subjectAndQual = [row.subject, row.qualification].filter(Boolean).join(' ')
        if (!cell.mergedRowHeaders.every(h => containsExcerpt(subjectAndQual, h))) {
          refuse('merged_row_subject_incomplete')
          continue
        }
      }
      const rowText = rowObj.cells.map(c => c.text).filter(Boolean).join(' ')
      const pairText = `${rowObj.rowHeader} ${cell.text}`.trim()
      const tripleText = [rowObj.sectionHeader, rowObj.rowHeader, cell.colHeader, cell.text].filter(Boolean).join(' ')
      const tableHaystack = [rowObj.sectionHeader, ...(cell.mergedRowHeaders ?? []), rowText, cell.colHeader, table.title].filter(Boolean).join(' ')
      const quoteParts = row.quote.split(/\s*[:：|—–-]\s*/).map(part => part.trim()).filter(Boolean)
      const quoteReopened = containsExcerpt(rowText, row.quote) ||
        containsExcerpt(cell.text, row.quote) ||
        containsExcerpt(pairText, row.quote) ||
        containsExcerpt(tripleText, row.quote) ||
        (quoteParts.length > 1 && quoteParts.every(part => containsExcerpt(tableHaystack, part)))
      if (!quoteReopened) {
        refuse('quote_not_reopened')
        continue
      }
      if (nonblank(row.period)) {
        const years = row.period.match(/\b(?:19|20)\d{2}\b/g) ?? []
        const yearContext = [cell.colHeader, rowObj.sectionHeader, rowObj.rowHeader, cell.text, table.title].join(' ')
        if (!years.length || !years.every(y => yearContext.includes(y))) {
          refuse('period_not_grounded')
          continue
        }
      }
      const qualHaystack = [rowObj.sectionHeader, ...(cell.mergedRowHeaders ?? []), rowText, table.title, cell.colHeader].filter(Boolean).join(' ')
      if (nonblank(row.qualification) && !row.qualification.split(/\s*[;；]\s*/).filter(Boolean).every(part => containsExcerpt(qualHaystack, part))) {
        refuse('missing_qualification')
        continue
      }
      const scopeAnchor = resolveScopeAnchor(source, targetScope, reportProfile, [table.title, rowText].join(' '))
      if (!scopeAnchor) {
        refuse('business_scope')
        continue
      }
      const id = 'table:factory.' + H('generic_table_row', [
        source.rawHash, source.locator, table.tableIndex, row.rowIndex, row.colIndex,
        normalizedExcerpt(row.subject), normalizedExcerpt(row.attribute), normalizedExcerpt(row.value), row.period, row.modality,
      ]).slice(7)
      if (!boundRecords.has(id)) {
        boundRecords.set(id, { row, rowObj, cell, scopeAnchor })
      }
    }

    const receipt = {
      evidenceId: source.evidenceId,
      tableIndex: table.tableIndex,
      proposed: proposals.length,
      anchored: boundRecords.size,
      supported: 0,
      bindingRefusals,
    }
    stages.push(receipt)
    if (!boundRecords.size) continue

    const boundList = [...boundRecords.values()]
    const verifyBatches = []
    for (let offset = 0; offset < boundList.length; offset += VERIFY_BATCH_SIZE) {
      verifyBatches.push(boundList.slice(offset, offset + VERIFY_BATCH_SIZE))
    }

    for (const [batchIndex, batch] of verifyBatches.entries()) {
      const verifyKey = verifyBatches.length === 1
        ? `${callKey}:table-verify:${source.evidenceId}:t${table.tableIndex}`
        : `${callKey}:table-verify:${source.evidenceId}:t${table.tableIndex}:batch:${batchIndex}`
      try {
        const verdict = await executor.invoke({
          role: 'verifier',
          presetId: 'ik-verifier',
          parent,
          signal,
          callKey: verifyKey,
          timeoutMs,
          outputSchema: reviewSchema,
          schemaValidate: value => Array.isArray(value?.decisions) && value.decisions.length === batch.length &&
            new Set(value.decisions.map(item => item?.index)).size === batch.length &&
            value.decisions.every(item => Number.isInteger(item?.index) && item.index >= 0 && item.index < batch.length &&
              outcomes.includes(item.support) && outcomes.includes(item.scope) &&
              nonblank(item.reason) && item.reason.trim().length >= 12),
          prompt: '独立核查每条表格抽取事实。只依据给出的 tableTitle、rowHeader、colHeader、cellText 与 scopeQuote 判断。检查主体归属、指标名称、数值、单位、年份（不可跨列混用比较年度）、模态以及是否属于目标封测业务范围。分别裁决 support 与 scope。' +
            JSON.stringify({
              targetScope,
              rows: batch.map(({ row, rowObj, cell, scopeAnchor }, index) => {
                const scopeQuote = scopeAnchor.quote && identityAnchor?.quote && !containsExcerpt(scopeAnchor.quote, source.issuer.name)
                  ? `[Report identity p.${identityAnchor.locator?.page ?? '?'}] ${identityAnchor.quote}\n[Scope] ${scopeAnchor.quote}`
                  : scopeAnchor.quote
                return {
                  index,
                  tableTitle: table.title,
                  ...(rowObj.sectionHeader ? { sectionHeader: rowObj.sectionHeader } : {}),
                  ...(cell.mergedRowHeaders?.length ? { mergedRowHeaders: cell.mergedRowHeaders } : {}),
                  rowHeader: rowObj.rowHeader,
                  colHeader: cell.colHeader,
                  cellText: cell.text,
                  ...row,
                  scopeQuote,
                }
              }),
            }),
        })

        for (const decision of verdict.structured.decisions) {
          if (decision.support !== 'supported' || decision.scope !== 'supported') continue
          const { row, rowObj, cell, scopeAnchor } = batch[decision.index]
          const expression = {
            kind: 'template',
            template_id: template.template_id,
            template_version: template.version,
            slots: {
              issuer: source.issuer.name,
              actor: row.subject,
              action: row.attribute,
              object: [row.value, row.unit].filter(Boolean).join(' '),
              category: 'generic_table',
              period: row.period || 'unknown',
              ...(row.qualification ? { qualification: row.qualification } : {}),
            },
          }
          const enterprise = makeEntity(source.issuer.name, 'Enterprise', '')
          const id = 'claim:factory.' + H('generic_table_claim', [source.rawHash, expression, row.modality]).slice(7)
          if (candidates.has(id)) continue
          const stmt = [row.subject, row.period, row.attribute, row.value, row.unit].filter(Boolean).join(' ') +
            (row.qualification ? ` (${row.qualification})` : '')
          candidates.set(id, {
            id,
            enterprise,
            expression,
            scope: { reportedTime: row.period || null, enterpriseId: enterprise.entity_id },
            claimType: 'descriptive',
            modality: row.modality,
            polarity: 'positive',
            modalityOfEvidence: 'table',
            evidenceIds: [source.evidenceId],
            statements: [stmt],
            anchors: [{
              evidenceId: source.evidenceId,
              locator: source.locator,
              quote: row.quote,
              rawHash: source.rawHash,
              scopeAnchor,
              tableIndex: table.tableIndex,
              rowIndex: row.rowIndex,
              colIndex: row.colIndex,
              rowHeader: rowObj.rowHeader,
              colHeader: cell.colHeader,
              ...(cell.bbox ? { boxCentipoints: cell.bbox } : {}),
            }],
            tableReview: { outcome: 'supported', reason: decision.reason },
          })
          receipt.supported++
        }
      } catch (error) {
        if (signal?.aborted || !recoverable(error)) throw error
        stages.push({
          evidenceId: source.evidenceId,
          tableIndex: table.tableIndex,
          phase: 'verify',
          ...(verifyBatches.length > 1 ? { batch: batchIndex } : {}),
          error: error.code,
        })
        if (error.code === 'BUDGET_EXHAUSTED') { budgetExhausted = true; break }
      }
    }
    if (budgetExhausted) break
  }

  return { candidates: [...candidates.values()], stages }
}
