import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { openStore } from '../../../src/core/store.mjs'
import { createArtifactStore } from '../../../src/core/artifact-store.mjs'
import { createImporter } from '../../../src/providers/importer.mjs'
import { H } from '../../../src/core/hashes.mjs'

const [workspacePath, sourcePath, taskId, output, attempt] = process.argv.slice(2)
const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'))
const task = cases.find(item => item.id === taskId)
if (!workspacePath || !sourcePath || !output || !task) throw new Error('Usage: node stage-task.mjs <workspace> <pdf-dir> <T1|T2|T3> <manifest>')
const workspaceDir = resolve(workspacePath)
const workspaceId = 'workspace:reference-v04'
const { db, close } = openStore(join(workspaceDir, 'reference.sqlite'))
const rights = { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' }
const qipaiRecent = 'https://static.cninfo.com.cn/finalpage/2026-09-09/1225553405.PDF'
const sources = {
  'juxin-2024': ['juxin', 'juxin.pdf', '2024-12-11', 'https://pdf.dfcfw.com/pdf/H2_AN202412111641258264_1.pdf', 67, '资材部下设计划科、采购科和仓管科'],
  'qipai-2025': ['qipai', 'qipai.pdf', '2025-11-20', 'https://static.cninfo.com.cn/finalpage/2025-11-20/1224814606.PDF', 36, '公司设置采购部、计划部等部门'],
  'qipai-2026-production': ['qipai-2026', 'qipai-2026.pdf', '2026-09-09', qipaiRecent, 42, '生产部根据计划部的指令安排生产'],
  'qipai-2026-context': ['qipai-2026', 'qipai-2026.pdf', '2026-09-09', qipaiRecent, 42,
    '（2）大批量生产环节\n产品满足大批量生产条件后，由客户提供具体封装测试需求计划，营销中心把需求计划传递给计划部'],
  'qipai-2026-cover': ['qipai-2026', 'qipai-2026.pdf', '2026-09-09', qipaiRecent, 1, '气派科技股份有限公司'],
  'qipai-2026-order': ['qipai-2026', 'qipai-2026.pdf', '2026-09-09', qipaiRecent, 42, '营销中心根据计划部评估的生产承接量接受客户订单'],
  'tongfu-2026-cover': ['tongfu', 'tongfu.pdf', '2026-06-05', 'https://disc.static.szse.cn/disc/disk03/finalpage/2026-06-05/b55ed89a-fa89-45b3-a299-4bb39651354a.PDF', 1, '通富微电子股份有限公司'],
  'qipai-2026-approval': ['qipai-2026', 'qipai-2026.pdf', '2026-09-09', qipaiRecent, 45, '由营销中心提交申请经审批后即达成合作意向'],
  'tongfu-2026': ['tongfu', 'tongfu.pdf', '2026-06-05', 'https://disc.static.szse.cn/disc/disk03/finalpage/2026-06-05/b55ed89a-fa89-45b3-a299-4bb39651354a.PDF', 35, '生管中心根据交货期要求对生产周期进行管理控制'],
}
const supplemental = attempt === 'context'
const suffix = supplemental ? '.context' : ''
const id = `task:m3.${taskId.toLowerCase()}${suffix}`
const now = new Date().toISOString()
const start = performance.now()
try {
  const basisReleaseId = db.prepare('SELECT release_id FROM current_release WHERE workspace_id=?').get(workspaceId).release_id
  const arms = {}
  for (const strategy of ['on_demand', 'hybrid']) {
    const runId = `run:m3.${taskId.toLowerCase()}${suffix}.${strategy}`
    const armTaskId = `${id}.${strategy}`
    const questions = task.slots.map(slot => slot.question)
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(`INSERT INTO tasks(task_id,workspace_id,original_request,decision_context_json,trigger_type,base_release_id,created_at,updated_at)
        VALUES(?,?,?,'{}','demand',?,?,?)`).run(armTaskId, workspaceId, questions.join('\n'), basisReleaseId, now, now)
      db.prepare(`INSERT INTO research_specs(task_id,spec_revision,workspace_id,trigger_type,original_request,decision_context_json,
        target_scope_json,knowledge_domains_json,questions_json,eligibility_json,source_policy_id,budget_json,review_policy_id,
        output_requirements_json,base_release_id,created_at) VALUES(?,1,?,'demand',?,'{}','{}','[]',?,'{}',
        'policy:public',?,'policy:default','[]',?,?)`).run(armTaskId, workspaceId, questions.join('\n'), JSON.stringify(questions),
        '{"max_units":1,"max_agent_invocations":4,"max_model_calls":4}', basisReleaseId, now)
      db.prepare('INSERT INTO runs(run_id,workspace_id,task_id,spec_revision,base_release_id,started_at) VALUES(?,?,?,1,?,?)')
        .run(runId, workspaceId, armTaskId, basisReleaseId, now)
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
    const artifactStore = createArtifactStore({ db, workspaceId, runId, workspaceDir })
    const candidates = {}
    const importer = createImporter({ db, workspaceId, runId, workspaceDir: resolve(sourcePath), artifactStore })
    const supplement = supplemental || taskId === 'T3' ? ['qipai-2026-context', 'qipai-2026-cover'] : []
    if (supplemental && taskId === 'T3') supplement.push('qipai-2026-order', 'tongfu-2026-cover')
    for (const key of new Set([...task.slots.flatMap(slot => slot.evidence), ...supplement])) {
      const [id, file, publishedAt, url, page, quote] = sources[key]
      const locator = { kind: 'pdf', page, ...(key === 'qipai-2026-context' ? { section: '（2）大批量生产环节' } : {}) }
      const imported = importer.importEvidence({ sourceId: 'src:' + id, sourceFamilyId: 'family:' + id.replace('-2026', ''),
        relativePath: file, origin: 'public', canonicalUri: url, publishedAt, rights, quote, locator })
      candidates[key] = { ...imported, sourceUrl: url, publishedAt, quote }
    }
    arms[strategy] = { runId, candidates }
  }
  const released = db.prepare("SELECT release_id FROM releases WHERE workspace_id=? ORDER BY seq").all(workspaceId)
  const manifest = { workspaceId, workspaceDir, task, protocolHash: H('m3_protocol', cases), basisReleaseId,
    releasesBefore: released.map(row => row.release_id), arms, initialStageMs: Math.round(performance.now() - start) }
  if (taskId === 'T2') {
    const company = { entity_id: 'ent:qipai', entity_type: 'Enterprise', name: '气派科技股份有限公司' }
    const department = { entity_id: 'unit:qipai.planning', entity_type: 'OrganizationUnit', name: '气派科技计划部' }
    manifest.definitions = [{ id: 'qipai-planning-department-2026', slotId: 'S-1',
      enterprise: company, subject: company, object: department, predicate: 'has_organization_unit',
      evidenceId: arms.hybrid.candidates[supplemental ? 'qipai-2026-context' : 'qipai-2026-production'].evidenceId }]
  }
  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'task.json'), JSON.stringify(manifest, null, 2) + '\n')
  if (manifest.definitions) writeFileSync(join(output, 'promotion.json'), JSON.stringify({
    workspaceDir, workspaceId, runId: arms.hybrid.runId, definitions: manifest.definitions,
  }, null, 2) + '\n')
} finally { close() }
