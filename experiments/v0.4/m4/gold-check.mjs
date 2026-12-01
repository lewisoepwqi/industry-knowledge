import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parsePdfBuffer, verifyQuote } from '../../../src/providers/parser.mjs'

const [input] = process.argv.slice(2)
const corpus = JSON.parse(readFileSync(new URL('./corpus.json', import.meta.url), 'utf8'))
const anchors = {
  JX: [[67, '资材部下设计划科、采购科和仓管科']],
  Q25: [[36, '经采购部经理审核、分管采购的副总经理批准']],
  Q26: [[42, '营销中心根据计划部评估的生产承接量接受客户订单'], [45, '由营销中心提交申请经审批后即达成合作意向']],
  TF: [[35, '运营中心根据业务中心的计划与各厂区共同制定月生产计划、周生产计划']],
  CR: [[14, '综合计划部根据销售计划制定生产计划'], [16, '客户提供封测代工需求计划，综合计划部依据产能情况评估计划承接量']],
  QC: [[133, '根据客户订单及销售预测，公司生产部门制定每月生产计划']],
}
const checks = corpus.flatMap(doc => {
  const raw = readFileSync(join(input, doc.file))
  const parsed = parsePdfBuffer(raw)
  const rawHash = 'sha256:' + createHash('sha256').update(raw).digest('hex')
  return anchors[doc.id].map(([page, quote]) => {
    const result = verifyQuote(parsed, { kind:'pdf', page }, quote)
    return { document: doc.id, page, url: doc.url + '#page=' + page, rawHash, matched: result.matched, quoteHash: result.normalizedQuoteHash }
  })
})
console.log(JSON.stringify(checks, null, 2))
if (checks.some(check => !check.matched)) process.exitCode = 1
