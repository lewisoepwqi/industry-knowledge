import { appendEvent } from './store.mjs'
import { createArtifactStore } from './artifact-store.mjs'
import { createReferenceWorkflow } from './reference-workflow.mjs'
import { createResearchRunner } from './research-runner.mjs'
import { permitsEvidence } from './evidence-access.mjs'
import { H } from './hashes.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })

export function createResearchEntry({ db, workspaceId, workspaceDir, runId, executor, referenceWorkflow = false }) {
  const store = createArtifactStore({ db, workspaceId, workspaceDir, runId })
  const workflow = referenceWorkflow ? createReferenceWorkflow({ db, workspaceId, workspaceDir, runId }) : null
  const specForRun = db.prepare(`
    SELECT s.questions_json, s.spec_revision, s.target_scope_json, s.budget_json, r.base_release_id
      FROM research_specs s JOIN runs r
        ON r.workspace_id=s.workspace_id AND r.task_id=s.task_id AND r.spec_revision=s.spec_revision
     WHERE r.workspace_id=? AND r.run_id=?`)
  const evidenceForRun = db.prepare(`
    SELECT e.evidence_id, e.snapshot_id, e.locator_json, e.original_text, e.quote_hash,
           sn.uri, sn.published_at, sn.content_hash, sn.rights_snapshot_json, s.rights_json,
           b.content_hash AS raw_hash
      FROM evidence e
      JOIN snapshots sn ON sn.snapshot_id=e.snapshot_id AND sn.workspace_id=e.workspace_id
      JOIN sources s ON s.source_id=sn.source_id AND s.workspace_id=sn.workspace_id
      JOIN artifact_blobs b ON b.blob_id=sn.blob_id
     WHERE e.workspace_id=? AND e.research_run_id=? AND s.origin='public'
       AND e.status IN ('candidate','admitted') AND e.requires_visual_review=0
       AND e.original_text IS NOT NULL AND e.quote_hash IS NOT NULL
     ORDER BY e.evidence_id`)

  function inputs() {
    const spec = specForRun.get(workspaceId, runId)
    if (!spec) throw err('RUN_NOT_FOUND', '配置的研究运行不存在')
    const questions = JSON.parse(spec.questions_json)
    if (!Array.isArray(questions) || !questions.length || questions.some(q => typeof q !== 'string' || !q.trim())) {
      throw err('INVALID_RESEARCH_SPEC', '研究运行须有明确的必答问题')
    }
    const slots = questions.map((question, index) => ({
      slotId: 'S-' + (index + 1), question, scope: JSON.parse(spec.target_scope_json),
    }))
    const evidence = evidenceForRun.all(workspaceId, runId)
      .filter(row => permitsEvidence(JSON.parse(row.rights_json)) && permitsEvidence(JSON.parse(row.rights_snapshot_json)))
      .map(row => ({
        evidenceId: row.evidence_id, snapshotId: row.snapshot_id, sourceUrl: row.uri, publishedAt: row.published_at,
        locator: JSON.parse(row.locator_json), quote: row.original_text, quoteHash: row.quote_hash,
        rawHash: row.raw_hash, parsedHash: row.content_hash,
      }))
    const digest = H('research_draft_input', { ...spec, slots, evidence })
    return { slots, evidence, digest }
  }

  function checkpointId(step) {
    return `art:research-draft:${workspaceId}:${runId}:${step}`
  }

  function read(step) {
    const id = checkpointId(step)
    const row = db.prepare('SELECT 1 FROM stage_artifacts WHERE artifact_id=? AND workspace_id=? AND run_id=?')
      .get(id, workspaceId, runId)
    return row ? JSON.parse(store.getArtifact(id).payload.toString('utf8')) : null
  }

  function save(step, stage, data) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const previous = read(step)
      if (previous && previous.digest !== data.digest) throw err('RESEARCH_INPUTS_CHANGED', '研究输入已与初次运行不同')
      if (!previous) {
        const artifactId = checkpointId(step)
        store.putArtifact({
          artifactId, artifactType: 'research_draft_' + step, stage, payload: JSON.stringify(data),
          producer: { role: 'research_runner' },
        })
        appendEvent(db, {
          workspaceId, runId, eventType: 'research_draft_checkpoint', actor: 'core',
          payload: { artifactId, step, digest: data.digest },
        })
      }
      db.exec('COMMIT')
      return previous ?? data
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  async function execute({ parent, signal } = {}) {
    const { slots, evidence, digest } = inputs()
    const checkInputs = () => {
      if (inputs().digest !== digest) throw err('RESEARCH_INPUTS_CHANGED', '研究权限或输入已变化')
    }
    save('inputs', 'planning', { digest, slotIds: slots.map(slot => slot.slotId), evidenceIds: evidence.map(row => row.evidenceId) })
    workflow?.begin({ digest, slots, evidence })
    const existing = read('result')
    if (existing) {
      workflow?.finishResearch()
      return existing.value
    }
    const runner = createResearchRunner({
      executor: {
        async invoke(options) {
          checkInputs()
          const step = options.role
          const existingStep = read(step)
          if (existingStep) return existingStep.value
          const output = await executor.invoke(workflow ? {
            ...options, unitId: workflow.unitId, onAdmission: workflow.startUnit,
          } : options)
          checkInputs()
          const value = { structured: output.structured, usage: output.usage ?? null }
          return save(step, step === 'researcher' ? 'researching' : 'verifying', { digest, value }).value
        },
      },
    })
    const value = await runner.runDraft({ slots, evidence, callKey: 'research-draft:' + runId, parent, signal })
    checkInputs()
    const output = save('result', workflow ? 'researching' : 'assessing', { digest, value }).value
    workflow?.finishResearch()
    return output
  }

  return { execute }
}
