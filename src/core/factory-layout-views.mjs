// Recognize a stable whitespace gutter in running text. Each alternate view
// carries the original column bounds so the quote can be reconstructed.
export function buildFactoryTextViews(quote) {
  const lines = quote.split(/\r?\n/)
  const width = Math.max(0, ...lines.map(line => line.length))
  const long = lines.filter(line => line.trim().length >= 50)
  if (width < 90 || long.length < 10) return []
  let split = null
  let best = 0
  for (let index = Math.floor(width * 0.35); index <= width * 0.65; index++) {
    const twoSides = long.filter(line => /[A-Za-z\p{Script=Han}]{2}/u.test(line.slice(0, index).trim()) &&
      /[A-Za-z\p{Script=Han}]{2}/u.test(line.slice(index).trim()))
    if (twoSides.length < 7) continue
    const gutters = twoSides.filter(line => /^\s{3}$/.test(line.slice(index - 1, index + 2)))
    const score = gutters.length / twoSides.length
    if (gutters.length < 7 || score < 0.85 || score <= best) continue
    split = index
    best = score
  }
  if (split === null) return []
  const columns = [lines.map(line => line.slice(0, split).trim()), lines.map(line => line.slice(split).trim())]
  return columns.map((rows, index) => ({
    id: index === 0 ? 'left-column' : 'right-column',
    kind: 'layout-column', fromColumn: index === 0 ? 0 : split, toColumn: index === 0 ? split : null,
    quote: rows.filter(Boolean).join('\n'),
  }))
}
