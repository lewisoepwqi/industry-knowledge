// Split a small, explicit list of counted components without inventing
// separate subjects or dropping the enclosing structure/qualification.
const count = /^(?:one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+[A-Za-z]/i

function commaOffsets(text) {
  let nesting = 0
  const offsets = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') nesting++
    if (text[i] === ')') {
      nesting--
      if (nesting < 0) return []
    }
    if (text[i] === ',' && nesting === 0) offsets.push(i)
  }
  return nesting === 0 ? offsets : []
}

export function splitCountedDisclosure(object) {
  const marker = /\b(?:comprising|consisting of)\s+(?=(?:one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+)/i.exec(object)
  if (!marker) return []
  const start = marker.index + marker[0].length
  const rest = object.slice(start)
  if (!count.test(rest)) return []
  const boundaries = commaOffsets(rest).filter(index =>
    count.test(rest.slice(index + 1).trimStart().replace(/^and\s+/i, '')))
  if (!boundaries.length || boundaries.length > 8) return []
  const fragments = [0, ...boundaries.map(index => index + 1)].map((offset, i) =>
    rest.slice(offset, boundaries[i] ?? rest.length).trim().replace(/^and\s+/i, ''))
  if (fragments.some(item => !count.test(item) || item.length > 450)) return []
  return fragments.map(item => ({ object: item, objectContext: object.slice(0, start).trim() }))
}
