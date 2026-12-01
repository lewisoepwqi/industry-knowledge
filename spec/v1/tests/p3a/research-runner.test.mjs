import test from 'node:test'
import assert from 'node:assert/strict'
import { createResearchRunner } from '../../../../src/core/research-runner.mjs'

const evidence = [{ evidenceId: 'ev:1', snapshotId: 'snap:1', quote: 'The company lists a planning department.', locator: { kind: 'pdf', page: 5 } }]
const slots = [{ slotId: 'S-1', question: 'Which company unit is listed?' }]

test('on-demand runner checks references, preserves frozen slots and keeps drafts out of publication', async () => {
  const calls = []
  const executor = {
    async invoke(args) {
      calls.push(args)
      return args.role === 'researcher' ? {
        structured: {
          findings: [
            { slotId: 'S-1', statement: 'A planning department is listed.', evidenceIds: ['ev:1'] },
            { slotId: 'S-1', statement: 'It approves orders.', evidenceIds: ['ev:missing'] },
            { slotId: 'S-new', statement: 'A new question.', evidenceIds: ['ev:1'] },
          ],
          questions: ['Who approves orders?'],
        },
      } : { structured: { supported: [0] } }
    },
  }
  const runner = createResearchRunner({ executor })
  const result = await runner.runDraft({ slots, evidence, callKey: 'run:pilot' })
  assert.deepEqual(calls.map(c => c.presetId), ['ik-researcher', 'ik-verifier'])
  assert.deepEqual(result.frozenSlotIds, ['S-1'])
  assert.equal(result.findings.length, 1)
  assert.equal(result.findings[0].evidence[0].locator.page, 5)
  assert.deepEqual(result.backlog, ['Who approves orders?'])
  assert.equal(result.authoritative, false)
})

test('a persisted research step survives verifier failure and the completed draft replays after reopening', async () => {
  const { openStore, bootstrapGenesis } = await import('../../../../src/core/store.mjs')
  const { createResearchEntry } = await import('../../../../src/core/research-entry.mjs')
  const { createImporter } = await import('../../../../src/providers/importer.mjs')
  const { createArtifactStore } = await import('../../../../src/core/artifact-store.mjs')
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const workspaceDir = mkdtempSync(join(tmpdir(), 'ik-research-entry-'))
  const workspaceId = 'workspace:research'
  const runId = 'run:research'
  const now = new Date().toISOString()
  const dbPath = join(workspaceDir, 'knowledge.sqlite')
  let store = openStore(dbPath)
  const calls = []
  let failVerifier = true
  const executor = {
    async invoke({ role }) {
      calls.push(role)
      if (role === 'researcher') return {
        structured: { findings: [{ slotId: 'S-1', statement: 'A planning department is listed.', evidenceIds: ['ev:1'] }], questions: [] },
      }
      if (failVerifier) throw Object.assign(new Error('verifier unavailable before dispatch'), { code: 'PROVIDER_UNAVAILABLE' })
      return { structured: { supported: [0] } }
    },
  }
  try {
    bootstrapGenesis(store.db, { workspaceId, taskId: 'task:research', runId, now,
      spec: { questions_json: JSON.stringify(['Which unit is listed?']), budget_json: '{"max_agent_invocations":4}' } })
    const quote = 'The company lists a planning department.'
    writeFileSync(join(workspaceDir, 'notice.txt'), quote)
    const artifactStore = createArtifactStore({ db: store.db, workspaceDir, workspaceId, runId })
    const importer = createImporter({ db: store.db, workspaceDir, workspaceId, runId, artifactStore })
    const snapshot = importer.importFile({ relativePath: 'notice.txt', sourceId: 'src:1', sourceFamilyId: 'fam:1',
      origin: 'public', rights: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' } })
    store.db.prepare(`INSERT INTO evidence(evidence_id,workspace_id,snapshot_id,locator_kind,locator_json,quote_hash,
      original_text,extraction_method,research_run_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run('ev:1', workspaceId, snapshot.snapshotId, 'text', '{"kind":"text"}', snapshot.parsedHash,
        quote, 'text_extraction', runId, 'candidate', now)
    const execute = () => createResearchEntry({ db: store.db, workspaceId, workspaceDir, runId, executor }).execute()
    await assert.rejects(execute(), { code: 'PROVIDER_UNAVAILABLE' })

    store.close()
    store = openStore(dbPath)
    failVerifier = false
    const draft = await execute()
    assert.equal(draft.authoritative, false)
    assert.equal(draft.findings[0].evidence[0].snapshotId, snapshot.snapshotId)
    assert.deepEqual(calls, ['researcher', 'verifier', 'verifier'])
    assert.deepEqual(await execute(), draft)
    assert.deepEqual(calls, ['researcher', 'verifier', 'verifier'])
    store.db.prepare("UPDATE sources SET rights_json='{}' WHERE source_id='src:1'").run()
    await assert.rejects(execute(), { code: 'RESEARCH_INPUTS_CHANGED' })
  } finally {
    store.close()
    rmSync(workspaceDir, { recursive: true, force: true })
  }
})

test('approved file import records only quote-verified candidate evidence and replays the same citation', async () => {
  const { createImporter } = await import('../../../../src/providers/importer.mjs')
  const { createArtifactStore } = await import('../../../../src/core/artifact-store.mjs')
  const { setup, WS, RUN } = await import('../p2a1/fixture.mjs')
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const workspaceDir = mkdtempSync(join(tmpdir(), 'ik-approved-import-'))
  const { db, close } = setup()
  try {
    writeFileSync(join(workspaceDir, 'notice.txt'), 'The filing lists a planning department.')
    const artifactStore = createArtifactStore({ db, workspaceDir, workspaceId: WS, runId: RUN })
    const importer = createImporter({ db, workspaceDir, workspaceId: WS, runId: RUN, artifactStore })
    const input = { sourceId: 'src:notice', sourceFamilyId: 'family:notice', relativePath: 'notice.txt',
      origin: 'public', rights: { access_level: 'public', use_scope: 'local_copy', retention: 'full_text' },
      locator: { kind: 'text' }, quote: 'lists a planning department' }
    assert.throws(() => importer.importEvidence({ ...input, quote: 'reports to the COO' }), { code: 'QUOTE_UNVERIFIED' })
    const imported = importer.importEvidence(input)
    const replay = importer.importEvidence(input)
    assert.equal(imported.status, 'candidate')
    assert.equal(replay.snapshotId, imported.snapshotId)
    assert.equal(replay.evidenceId, imported.evidenceId)
  } finally {
    close()
    rmSync(workspaceDir, { recursive: true, force: true })
  }
})
