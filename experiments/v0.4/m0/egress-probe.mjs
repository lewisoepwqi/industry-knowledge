import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, bootstrapGenesis } from '../../../src/core/store.mjs'
import { createBudgetLedger } from '../../../src/core/budget.mjs'
import { createArtifactStore } from '../../../src/core/artifact-store.mjs'
import { createFetchProvider } from '../../../src/providers/fetch.mjs'

const workspaceDir = mkdtempSync(join(tmpdir(), 'ik-egress-probe-'))
const workspaceId = 'workspace:egress-probe'
const runId = 'run:egress-probe'
const { db, close } = openStore(join(workspaceDir, 'probe.sqlite'))
const rightsSnapshot = { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' }
try {
  bootstrapGenesis(db, { workspaceId, runId, taskId: 'task:egress-probe', now: new Date().toISOString(),
    spec: { budget_json: '{"max_fetch_attempts":6}' } })
  const options = { db, workspaceId, runId, budget: createBudgetLedger({ db, workspaceId }),
    artifactStore: createArtifactStore({ db, workspaceId, runId, workspaceDir }) }
  const qipai = 'https://static.cninfo.com.cn/finalpage/2025-11-20/1224814606.PDF'
  const juxin = 'https://pdf.dfcfw.com/pdf/H2_AN202412111641258264_1.pdf'
  const run = async (name, url, allowlist, limits = {}) => {
    try {
      const result = await createFetchProvider({ ...options, allowlist, ...limits })
        .fetch({ url, sourceId: 'src:' + name, rightsSnapshot, sourceMeta: {} })
      return { name, success: true, snapshotId: result.snapshotId, rawHash: result.rawHash, parsedHash: result.parsedHash,
        physicalPages: result.parsed.pages?.length, textAvailable: result.textAvailable }
    } catch (error) {
      return { name, success: false, code: error.code ?? null, message: error.message }
    }
  }
  const results = await Promise.all([
    run('default-deny', qipai, []),
    run('loopback-deny', 'http://127.0.0.1/', ['127.0.0.1']),
    run('dns-local-deny', 'http://localhost/', ['localhost']),
    run('byte-cap', qipai, ['static.cninfo.com.cn'], { maxBytes: 1024 }),
    run('deadline', juxin, ['pdf.dfcfw.com'], { timeoutMs: 1 }),
    run('redirect', 'http://www.sse.com.cn/disclosure/listedinfo/announcement/c/new/2021-06-17/688216_20210617_1_IiRQaFuR.pdf', ['www.sse.com.cn']),
    run('qipai', qipai, ['static.cninfo.com.cn']),
    run('juxin', juxin, ['pdf.dfcfw.com']),
  ])
  const ledger = db.prepare("SELECT subject,status,reserved_amount,settled_amount,usage_known FROM budget_ledger_v2").all()
  console.log(JSON.stringify({ workspaceDir, results, ledger }, null, 2))
  const result = Object.fromEntries(results.map(row => [row.name, row]))
  if (!result.juxin?.success || !result.qipai?.success || result['default-deny']?.code !== 'UNAUTHORIZED' ||
      result['loopback-deny']?.code !== 'UNAUTHORIZED' || result['byte-cap']?.code !== 'RESPONSE_TOO_LARGE' ||
      result.deadline?.code !== 'DEADLINE_EXCEEDED' || result.redirect?.code !== 'UNAUTHORIZED' ||
      result['dns-local-deny']?.code !== 'UNAUTHORIZED') process.exitCode = 1
} finally {
  close()
}
