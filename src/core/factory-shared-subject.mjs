// Recognize explicit parallel capability statements, using the two named
// actors proposed for the very same wording and qualification.
export function sharedCapabilitySubjects(proposals) {
  const flat = value => value.trim().replace(/\s+/g, ' ')
  return proposals.map(row => {
    if (row.category !== 'technical_capability') return row
    const quote = flat(row.quote).replace(/[.]$/, '')
    if (/\b(?:respectively|except|only|whereas|but|not|either|or)\b|[;:.]/i.test(quote)) return row
    const parts = /^(.+?) are (?:both )?(.+)$/i.exec(quote)
    if (!parts) return row
    const names = parts[1].split(/ and /i)
    if (names.length !== 2 || !names.includes(flat(row.actor)) || names[0] === names[1]) return row
    const predicates = parts[2].split(/ and (?=(?:are )?(?:equipped with|designed with|configured for|fitted with)\b)/i)
    if (!predicates.every(part => /^(?:are )?(?:equipped with|designed with|configured for|fitted with)\b/i.test(part))) return row
    const wording = flat(row.action + ' ' + row.object).replace(/^are /i, '')
    if (!predicates.some(part => part.replace(/^are /i, '') === wording)) return row
    const peer = proposals.find(other => flat(other.actor) === names.find(name => name !== flat(row.actor)) &&
      other.quote === row.quote && other.category === row.category && other.action === row.action &&
      other.object === row.object && other.period === row.period && other.modality === row.modality &&
      other.qualification === row.qualification)
    return peer ? { ...row, actor: parts[1] } : row
  })
}
