import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createReferenceWorkflow } from '../../../../src/core/reference-workflow.mjs'
import { setup, WS, RUN, TASK } from '../p2a1/fixture.mjs'

test('the reference workflow derives durable research transitions and refuses an unbound verification stage', () => {
  const { db, close } = setup()
  const workspaceDir = mkdtempSync(join(tmpdir(), 'ik-reference-workflow-'))
  try {
    db.prepare('UPDATE research_specs SET budget_json=? WHERE task_id=?')
      .run('{"max_units":1,"max_agent_invocations":4,"max_model_calls":4}', TASK)
    const workflow = createReferenceWorkflow({ db, workspaceId: WS, runId: RUN, workspaceDir })
    assert.throws(() => workflow.freezeCandidate('sha256:untrusted'), { code: 'REFERENCE_WORKFLOW_STATE' })
    workflow.begin({ digest: 'sha256:' + 'a'.repeat(64), slots: [{ slotId: 'S-1', question: 'What is reported?' }], evidence: [{ evidenceId: 'ev:1' }] })
    assert.equal(workflow.state(), 'researching')
    assert.throws(() => workflow.finishResearch(), { code: 'REFERENCE_CHECKPOINT_MISSING' })
    assert.equal(db.prepare('SELECT status FROM units WHERE run_id=?').get(RUN).status, 'ready')
    assert.deepEqual(db.prepare('SELECT slot_id FROM answer_slots').all().map(row => row.slot_id), ['S-1'])
  } finally {
    close()
    rmSync(workspaceDir, { recursive: true, force: true })
  }
})

test('a repair preserves the original digest and requires a blocked verification for that digest', async () => {
  const { createArtifactStore } = await import('../../../../src/core/artifact-store.mjs')
  const { db, close } = setup()
  const workspaceDir = mkdtempSync(join(tmpdir(), 'ik-reference-repair-'))
  try {
    db.prepare("UPDATE runs SET state='compiling' WHERE run_id=?").run(RUN)
    db.prepare('UPDATE research_specs SET budget_json=? WHERE task_id=?')
      .run('{"max_model_calls":2,"max_agent_invocations":2}', TASK)
    const original = 'sha256:' + 'a'.repeat(64)
    const repaired = 'sha256:' + 'b'.repeat(64)
    const workflow = createReferenceWorkflow({ db, workspaceId: WS, runId: RUN, workspaceDir })
    workflow.freezeCandidate(original)
    assert.throws(() => workflow.freezeCandidate(repaired, original), { code: 'REFERENCE_REPAIR_UNAUTHORIZED' })
    createArtifactStore({ db, workspaceId: WS, runId: RUN, workspaceDir }).putArtifact({
      artifactId: `art:reference-verification:${RUN}:${original}`, artifactType: 'reference_verification', stage: 'verifying',
      payload: JSON.stringify({ inputDigest: original, decisions: [{ semantic: 'blocked', scope: 'blocked' }] }),
    })
    workflow.freezeCandidate(repaired, original)
    workflow.checkCandidate(repaired)
    assert.throws(() => workflow.checkCandidate(original), { code: 'REFERENCE_CHECKPOINT_MISSING' })
    assert.equal(db.prepare("SELECT COUNT(*) n FROM events WHERE json_extract(payload_json,'$.transition')='R09'").get().n, 1)
  } finally {
    close()
    rmSync(workspaceDir, { recursive: true, force: true })
  }
})
