import test from 'node:test'
import assert from 'node:assert/strict'
import { compileReferenceCandidate } from '../../../../src/core/reference-compiler.mjs'

const identity = (entity_id, entity_type, name) => ({ entity_id, entity_type, name })
const subject = identity('ent:company', 'Enterprise', 'Example')
const object = identity('unit:company.plan', 'OrganizationUnit', 'Planning')
const predicate = { id: 'has_organization_unit', status: 'active', domain: ['Enterprise'], range: ['OrganizationUnit'], allowed_claim_types: ['descriptive'] }
const evidence = { evidenceId: 'ev:1', snapshotId: 'snap:1', publishedAt: '2025-11-20' }
const definition = { id: 'example', slotId: 'S-1', enterprise: subject, subject, object, predicate: predicate.id, evidenceId: evidence.evidenceId }
const args = { definition, evidence, predicates: [predicate], runId: 'run:example', recordedAt: '2026-12-01T00:00:00Z' }

test('compile a descriptive candidate only for the accepted evidence revision and historical disclosure', () => {
  assert.throws(() => compileReferenceCandidate({ ...args,
    findings: [{ slotId: 'S-1', evidence: [{ ...evidence, snapshotId: 'snap:other' }] }],
  }), { code: 'REFERENCE_EVIDENCE_UNVERIFIED' })
  const compiled = compileReferenceCandidate({ ...args, findings: [{ slotId: 'S-1', evidence: [evidence] }] })
  assert.equal(compiled.claim.lifecycle.status, 'candidate')
  assert.equal(compiled.scope.valid_time.valid_from, '2025-11-20')
  assert.equal(compiled.scope.valid_time.valid_to, '2025-11-20')
  assert.deepEqual(compiled.scope.dimensions.enterprise.values, [subject.entity_id])
  assert.equal(compiled.claim.expression.kind, 'triple')
})

test('a disclosure-day claim is incompatible with a later as-of date', async () => {
  const { matchScope } = await import('../../../../src/core/scope-match.mjs')
  const at = day => ({ dimensions: { enterprise: { status: 'specified', values: ['ent:company'] } },
    valid_time: { status: 'specified', valid_from: day, valid_to: day } })
  assert.equal(matchScope(at('2025-11-20'), at('2026-12-01')), 'incompatible')
  assert.equal(matchScope(at('2025-11-20'), at('2025-11-20')), 'exact')
  assert.equal(matchScope(at('2025-11-20'), { dimensions: at('2025-11-20').dimensions }), 'unknown')
})
