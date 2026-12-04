// Shared Host/Client Remote contribution for page-based human review.
// The Host derives the reviewer from the Remote peer principal. The client
// never sends a reviewer identity or an identity-assurance claim.

const parseObject = value => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Expected a JSON object')
  return value
}

const jsonCodec = typeSymbol => ({
  mode: 'strict',
  typeSymbol,
  create: () => ({ parse: parseObject }),
})

export const IK_REVIEW_REMOTE = {
  package: 'dsh-industry-knowledge',
  descriptors: [{
    id: 'dsh-industry-knowledge#industryReview/decide',
    service: 'ikReview',
    namespace: 'industryReview',
    method: 'decide',
    invocation: { kind: 'direct' },
    parameters: [{
      name: 'request',
      wire: 'request',
      source: 'json',
      codec: jsonCodec('IkReviewRequest'),
    }],
    cancellation: { parameter: 'signal' },
    result: jsonCodec('IkReviewResult'),
  }],
}
