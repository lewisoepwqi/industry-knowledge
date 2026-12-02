import { H } from './hashes.mjs'

const MAX_BLOCK_CHARS = 1600
const nonblank = value => typeof value === 'string' && value.trim().length > 0

function toCentipoints(bbox) {
  if (!bbox || typeof bbox.l !== 'number') return null
  return [
    Math.round(bbox.l * 100),
    Math.round(bbox.t * 100),
    Math.round(bbox.r * 100),
    Math.round(bbox.b * 100),
  ]
}

/**
 * Convert a DoclingDocument JSON into grounded narrative text blocks for a
 * given physical page, stripping furniture headers/footers and keeping reading order.
 */
export function doclingToTextBlocks(doclingDoc, rawHash, page) {
  const items = (doclingDoc?.texts ?? []).filter(item =>
    item?.content_layer === 'body' &&
    item?.prov?.[0]?.page_no === page &&
    nonblank(item?.text)
  )
  const blocks = []
  let current = null

  const flush = () => {
    if (!current) return
    const text = current.parts.join('\n').trim()
    if (text) {
      blocks.push({
        locator: { kind: 'pdf', page },
        rawHash,
        textHash: H('docling_text_block', [rawHash, page, text]),
        boxCentipoints: current.box,
        text,
      })
    }
    current = null
  }

  for (const item of items) {
    const clean = item.text.trim()
    const box = toCentipoints(item.prov[0].bbox)
    const isHeading = item.label === 'section_header' || item.label === 'title'
    if (isHeading) {
      flush()
      current = { parts: [clean], len: clean.length, box }
      continue
    }
    if (current && current.len + clean.length + 1 <= MAX_BLOCK_CHARS) {
      current.parts.push(clean)
      current.len += clean.length + 1
    } else {
      flush()
      current = { parts: [clean], len: clean.length, box }
    }
  }
  flush()
  return blocks
}

/**
 * Convert DoclingDocument tables on a physical page into normalized 2D table grids
 * with column headers, row headers, cell coordinates, and nearby section title.
 */
export function doclingToTableGrids(doclingDoc, rawHash, page) {
  const headings = (doclingDoc?.texts ?? []).filter(item =>
    item?.content_layer === 'body' &&
    item?.prov?.[0]?.page_no === page &&
    (item.label === 'section_header' || item.label === 'title') &&
    nonblank(item?.text)
  )
  const tables = (doclingDoc?.tables ?? []).filter(tbl => tbl?.prov?.[0]?.page_no === page && tbl?.data)

  return tables.map((tbl, tableIndex) => {
    const data = tbl.data
    const numRows = data.num_rows ?? data.grid?.length ?? 0
    const numCols = data.num_cols ?? data.grid?.[0]?.length ?? 0
    const grid = data.grid ?? Array.from({ length: numRows }, (_, r) =>
      Array.from({ length: numCols }, (_, c) => {
        const cell = (data.table_cells ?? []).find(x => x.start_row_offset_idx === r && x.start_col_offset_idx === c)
        return cell ?? { text: '', column_header: r === 0, row_header: c === 0, bbox: null }
      })
    )

    const headerRowIndices = []
    for (let r = 0; r < grid.length; r++) {
      if (grid[r].some(cell => cell?.column_header)) headerRowIndices.push(r)
    }
    if (!headerRowIndices.length && grid.length > 0) headerRowIndices.push(0)
    const headerSet = new Set(headerRowIndices)

    const columnHeaders = Array.from({ length: numCols }, (_, c) => {
      const parts = headerRowIndices
        .map(r => (grid[r]?.[c]?.text ?? '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
      return [...new Set(parts)].join(' / ') || `col_${c}`
    })

    const rowHeaderByGridRow = new Map()
    for (let r = 0; r < grid.length; r++) {
      if (headerSet.has(r)) continue
      const rowCells = grid[r] ?? []
      const rowHeaderCell = rowCells.find(cell => cell?.row_header && nonblank(cell.text)) ?? rowCells[0]
      rowHeaderByGridRow.set(r, (rowHeaderCell?.text ?? '').replace(/\s+/g, ' ').trim())
    }

    const rows = []
    let currentSection = ''
    for (let r = 0; r < grid.length; r++) {
      if (headerSet.has(r)) continue
      const rowCells = grid[r] ?? []
      const rowHeader = rowHeaderByGridRow.get(r) ?? ''
      const cells = rowCells.map((cell, colIndex) => {
        const text = (cell?.text ?? '').replace(/\s+/g, ' ').trim()
        let mergedRowHeaders
        if ((cell?.row_span ?? 1) > 1) {
          const rStart = cell.start_row_offset_idx ?? r
          const rEnd = cell.end_row_offset_idx ?? (rStart + cell.row_span)
          const collected = []
          for (let ri = rStart; ri < rEnd; ri++) {
            const rh = rowHeaderByGridRow.get(ri)
            if (rh && !collected.includes(rh)) collected.push(rh)
          }
          if (collected.length > 1) mergedRowHeaders = collected
        } else if (nonblank(text) && /\d/.test(text) && colIndex > 0) {
          const prevNonEmpty = (grid[r - 1] ?? []).filter(c => nonblank(c?.text)).length
          const nextNonEmpty = (grid[r + 1] ?? []).filter(c => nonblank(c?.text)).length
          const prevRh = rowHeaderByGridRow.get(r - 1)
          const nextRh = rowHeaderByGridRow.get(r + 1)
          const prevText = (grid[r - 1]?.[colIndex]?.text ?? '').trim()
          const nextText = (grid[r + 1]?.[colIndex]?.text ?? '').trim()
          if (prevNonEmpty >= 2 && nextNonEmpty >= 2 &&
              prevRh && nextRh && prevRh !== rowHeader && nextRh !== rowHeader && prevRh !== nextRh &&
              prevText === '' && nextText === '') {
            mergedRowHeaders = [prevRh, rowHeader, nextRh]
          }
        }
        return {
          colIndex,
          colHeader: columnHeaders[colIndex] ?? `col_${colIndex}`,
          text,
          ...(mergedRowHeaders ? { mergedRowHeaders } : {}),
          bbox: toCentipoints(cell?.bbox),
        }
      })
      const nonEmptyTexts = [...new Set(cells.map(c => c.text).filter(Boolean))]
      if (!nonEmptyTexts.length) continue
      if (numCols >= 2 && nonEmptyTexts.length === 1 && nonEmptyTexts[0].length >= 2 &&
          nonEmptyTexts[0].length <= 80 && !/^[-—–\d,.\-%() ]+$/.test(nonEmptyTexts[0])) {
        currentSection = nonEmptyTexts[0]
        continue
      }
      rows.push({ rowIndex: r, ...(currentSection ? { sectionHeader: currentSection } : {}), rowHeader, cells })
    }

    const tableTop = tbl.prov?.[0]?.bbox?.t
    let title = ''
    if (headings.length) {
      const nearest = headings
        .filter(h => typeof tableTop !== 'number' || (h.prov?.[0]?.bbox?.b ?? 0) >= tableTop - 5)
        .at(-1) ?? headings[0]
      title = nearest.text.trim()
    }

    return {
      tableIndex,
      page,
      rawHash,
      title,
      numRows,
      numCols,
      columnHeaders,
      rows,
      bbox: toCentipoints(tbl.prov?.[0]?.bbox),
    }
  })
}
