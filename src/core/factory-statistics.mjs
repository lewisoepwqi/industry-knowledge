const decimal = /^[-+]?\d+(?:\.\d+)?$/
const periods = ['historical', 'estimate', 'forecast']
export const statisticalFields = [
  'evidenceId', 'enterprise', 'subject', 'subjectType', 'metric', 'value', 'unit', 'denominator',
  'time', 'periodKind', 'sampleFrame', 'statement', 'valueQuote', 'basisQuote',
]

export function normalizedExcerpt(value) {
  return typeof value === 'string' ? value.normalize('NFKC').replace(/\s+/g, '').toLowerCase() : ''
}

export function containsExcerpt(source, excerpt) {
  const fragment = normalizedExcerpt(excerpt)
  return fragment.length > 0 && normalizedExcerpt(source).includes(fragment)
}

export function normalizeNumeric(value) {
  const normalized = value.normalize('NFKC').trim().replaceAll('−', '-')
  const bracketed = /^\((.*)\)$/.exec(normalized)
  const signed = bracketed ? '-' + bracketed[1] : normalized
  if (signed.includes(',') && !/^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(signed)) return null
  return signed.replaceAll(',', '')
}

export function canonicalDecimal(value) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.replace(/^\+/, ''))
  const whole = match[2].replace(/^0+(?=\d)/, '')
  const fraction = match[3]?.replace(/0+$/, '') ?? ''
  const number = whole + (fraction ? '.' + fraction : '')
  return number === '0' ? number : match[1] + number
}

export function matchesFactoryScope(source, excerpt, targetScope) {
  if (!targetScope) return true
  return containsExcerpt(source, excerpt) && targetScope.terms.some(term => containsExcerpt(excerpt, term))
}

// Candidates retain decimal text and the reported denominator. No currency,
// unit or time conversion takes place at extraction.
export function normalizeStatistic(fact, source) {
  const value = normalizeNumeric(fact.value)
  const basis = [{ locator: source.locator ?? null, quote: source.quote }, ...(source.context ?? []).filter(item => item.kind !== 'continuation')]
    .find(item => containsExcerpt(item.quote, fact.basisQuote))
  if (!value || !decimal.test(value) || !periods.includes(fact.periodKind) ||
      !containsExcerpt(source.quote, fact.valueQuote) || !basis ||
      [fact.unit, fact.denominator, fact.time, fact.sampleFrame].some(value => /^(unknown|未知|n\/a)$/i.test(value.trim()))) return null
  const number = canonicalDecimal(value)
  const reported = fact.valueQuote.match(/\([-+]?\d[\d,]*(?:\.\d+)?\)|[-+−]?\d[\d,]*(?:\.\d+)?/gu) ?? []
  if (!reported.map(normalizeNumeric).some(item => item && decimal.test(item) && canonicalDecimal(item) === number)) return null
  return {
    metric: fact.metric.normalize('NFKC').trim(),
    literal: { value: number, unit: fact.unit.trim(), denominator: fact.denominator.trim() },
    periodKind: fact.periodKind,
    sampleFrame: fact.sampleFrame.trim(),
    valueQuote: fact.valueQuote,
    basisQuote: fact.basisQuote,
    basisLocator: basis.locator,
  }
}

// A unit statistic must point to the named unit's row. Permit the immediate
// numeric continuation of a wrapped table row, but stop at a new row label.
export function findOrganizationValueRow(fact, quote) {
  const subject = normalizedExcerpt(fact.subject)
  if (subject.length < 2) return null
  const lines = quote.split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim()
    const [label] = line.split(/\s{2,}/, 1)
    if (normalizedExcerpt(label) !== subject) continue
    const next = lines[index + 1]?.trim() ?? ''
    const row = /^[$(+\-−\d]/u.test(next) ? line + '\n' + next : line
    if (containsExcerpt(row, fact.valueQuote)) return row
  }
  return null
}
