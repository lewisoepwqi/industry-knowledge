// Shared Host/Client Remote contribution for the owner-only configuration editor.
// The Host validates the complete Config before persistence; these codecs only
// describe the JSON boundary and deliberately avoid importing Host packages into
// the browser bundle.

const parseObject = value => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Expected a JSON object')
  return value
}

const parseString = value => {
  if (typeof value !== 'string') throw new TypeError('Expected a string')
  return value
}

const jsonCodec = (typeSymbol, parse = parseObject) => ({
  mode: 'strict',
  typeSymbol,
  create: () => ({ parse }),
})

const parameter = (name, typeSymbol, parse = parseObject) => ({
  name,
  wire: name,
  source: 'json',
  codec: jsonCodec(typeSymbol, parse),
})

const endpoint = (method, parameters, result, cancellation = false) => ({
  id: `dsh-industry-knowledge#industryConfig/${method}`,
  service: 'ikConfig',
  namespace: 'industryConfig',
  method,
  invocation: { kind: 'direct' },
  parameters,
  ...(cancellation ? { cancellation: { parameter: 'signal' } } : {}),
  result: jsonCodec(result),
})

export const IK_CONFIG_REMOTE = {
  package: 'dsh-industry-knowledge',
  descriptors: [
    endpoint('describe', [], 'IkConfigDescribe'),
    endpoint('validate', [parameter('config', 'IkConfigCandidate')], 'IkConfigValidation'),
    endpoint('testSearchEngine', [parameter('request', 'IkSearchProbeRequest')], 'IkSearchProbeResult', true),
    endpoint('initializeWorkspace', [
      parameter('request', 'IkWorkspaceInitRequest'),
    ], 'IkWorkspaceInitResult'),
    endpoint('autoSetup', [], 'IkConfigSaveResult', true),
    endpoint('save', [
      parameter('config', 'IkConfigCandidate'),
      parameter('revision', 'string', parseString),
    ], 'IkConfigSaveResult', true),
  ],
}
