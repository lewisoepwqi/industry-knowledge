import { H, scopeHash } from './hashes.mjs'

const err = (code, message) => Object.assign(new Error(message), { code })
const entityRef = ({ entity_id, entity_type }) => ({ entity_id, entity_type })
const specified = value => ({ status: 'specified', values: [value] })

function evidenceVersion(evidence) {
  return H('reference_evidence', {
    id: evidence.evidenceId,
    snapshot: evidence.snapshotId,
    published_at: evidence.publishedAt,
    locator: evidence.locator ?? null,
    raw_hash: evidence.rawHash ?? null,
    parsed_hash: evidence.parsedHash ?? null,
    quote_hash: evidence.quoteHash ?? null,
  })
}

export function compileReferenceCandidate({ definition, evidence, findings, predicates, runId, recordedAt }) {
  const { id, slotId, enterprise, subject, object, predicate, evidenceId } = definition
  const verified = findings.find(item => item.slotId === slotId && item.evidence.some(ref =>
    ref.evidenceId === evidenceId && evidenceVersion(ref) === evidenceVersion(evidence)))
  if (!verified || evidence.evidenceId !== evidenceId) {
    throw err('REFERENCE_EVIDENCE_UNVERIFIED', `该证据版本未出现在已核验草案槽 ${slotId}`)
  }
  const registered = predicates.find(entry => entry.id === predicate)
  if (enterprise.entity_type !== 'Enterprise' || registered?.status !== 'active' ||
      !registered.domain.includes(subject.entity_type) || !registered.range.includes(object.entity_type) ||
      !registered.allowed_claim_types.includes('descriptive')) {
    throw err('REFERENCE_PREDICATE_INVALID', '谓词须在当前注册表允许该主语、宾语及主张类型')
  }
  const date = evidence.publishedAt
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err('REFERENCE_DATE_INVALID', '缺少明确披露日期')
  const scope = {
    scope_id: `scope:reference-v04.${id}`, schema_version: '1.0.0', scope_kind: 'enterprise',
    dimensions: {
      enterprise: specified(enterprise.entity_id),
      industry: { status: 'unknown' }, archetype: { status: 'unknown' }, jurisdiction: { status: 'unknown' },
    },
    conditions: { all_of: [], any_of: [], exclusions: [] },
    valid_time: { status: 'specified', valid_from: date, valid_to: date, knowledge_cutoff: date },
    exclusions: ['范围限该企业在该披露中的组织安排，不推断当前组织、职能权限或同业适用性。'],
  }
  const claim = {
    claim_id: `claim:reference-v04.${id}`, revision: 1, schema_version: '1.0.0',
    claim_type: 'descriptive',
    expression: { kind: 'triple', subject: entityRef(subject), predicate, object: entityRef(object) },
    polarity: 'positive', modality: 'actual', causal_claim: false,
    scope_id: scope.scope_id, scope_hash: scopeHash(scope),
    derivation: { method: 'direct_extraction', premises: [], research_run_id: runId },
    lifecycle: { status: 'candidate', maturity: 'K0', recorded_at: recordedAt },
    release_kind: 'reference',
  }
  return {
    claim, scope, entities: [...new Map([enterprise, subject, object].map(entity => [entity.entity_id, entity])).values()],
    evidence,
  }
}
