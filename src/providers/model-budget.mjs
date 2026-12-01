// Reserve at the DSH model stream boundary, where each child request has a
// runtime-assigned session id. A denied reservation never invokes next().
const metadataId = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,256}$/.test(value) ? value : null
const tokenCounts = usage => Object.fromEntries(
  ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'totalTokens']
    .filter(field => Number.isSafeInteger(usage?.[field]) && usage[field] >= 0)
    .map(field => [field, usage[field]]),
)
const error = (code, message) => Object.assign(new Error(message), { code })

export function createModelBudget() {
  const children = new Map()

  function track(sessionId, options) {
    if (children.has(sessionId)) throw error('MODEL_ACTIVATION_DUPLICATE', 'Model activation already tracked')
    const request = { ...options, sequence: 0, failure: null }
    children.set(sessionId, request)
    return {
      failure: () => request.failure,
      close: () => children.set(sessionId, null),
    }
  }

  async function* stream(options, next) {
    const { sessionId, signal } = options
    if (!children.has(sessionId)) {
      yield* next()
      return
    }
    const request = children.get(sessionId)
    if (!request) throw error('MODEL_ACTIVATION_CLOSED', 'The budgeted model activation has closed')
    if (request.failure) throw request.failure
    signal?.throwIfAborted()
    let reservation
    try {
      reservation = request.budget.reserve({
        runId: request.runId, unitId: request.unitId, subject: 'llm_call', amount: 1,
        callKey: `model:${request.activationKey}:${++request.sequence}`, usageKnown: false,
      })
      if (reservation.replayed) throw error('AGENT_RECONCILIATION_REQUIRED', 'A prior model request already has this key')
    } catch (err) {
      request.failure = err
      throw err
    }

    let completed = false
    const modelReceipt = {
      sessionId: metadataId(sessionId), provider: metadataId(options.provider), model: metadataId(options.model),
      providerRequestId: null, providerResponseId: null, finishKind: null, tokens: null,
    }
    try {
      for await (const chunk of next()) {
        if (chunk.type === 'usage') modelReceipt.tokens = tokenCounts(chunk.usage)
        if (chunk.type === 'finish') {
          modelReceipt.finishKind = metadataId(chunk.reason?.kind)
          modelReceipt.providerRequestId = metadataId(chunk.reason?.failure?.requestId)
          modelReceipt.providerResponseId = metadataId(chunk.replayState?.response?.responseId)
          completed = !['aborted', 'error'].includes(chunk.reason?.kind)
        }
        yield chunk
      }
    } finally {
      request.budget.settle({ ledgerId: reservation.ledgerId, actualAmount: 1, usageKnown: completed, modelReceipt })
    }
  }

  return { track, stream }
}
