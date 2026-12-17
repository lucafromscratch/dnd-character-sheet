import { clean, join } from './layout.js'

// Two columns of flowing text, read from top to bottom. Keep short entries
// together and repeat the section and entry titles after a column break.
export function appendix(book, title, sections, tr) {
  const width = 256, top = 50, bottom = 799, sectionHeight = 24
  let page, column = 1, x, y = bottom
  function nextColumn() {
    column = 1 - column
    if (!column) {
      page = book.continuation(title)
      page.box(20, 20, 555, 790, title)
      page.line(297.5, 50, 297.5, 800)
    }
    x = 31 + column * 277
    y = top
  }
  function heading(value) {
    page.path('M' + x + ' ' + y + ' h3 v15 h-3 Z', true)
    page.text(value.toUpperCase(), x + 9, y + 11, width - 9, 9.2, 'label')
    page.bar(x, y + 17, width)
    y += sectionHeight
  }
  function lines(value, face, size, height) {
    if (!clean(value)) return []
    return book.wrap(value, width, size, face).map(line => ({ line, face, size, height }))
  }
  const height = rows => rows.reduce((sum, row) => sum + row.height, 0)
  function write(row) {
    page.text(row.line, x, y + row.size, width, row.size, row.face)
    y += row.height
  }
  for (const section of sections) {
    for (const [index, entry] of section.entries.entries()) {
      const names = lines(entry.name, 'bold', 11.2, 13.2)
      const metadata = lines(entry.meta, 'small', 8, 10.1)
      const body = lines(entry.description, 'body', 9.25, 11)
      const rows = [...names, ...metadata, ...body]
      const entryHeight = height(rows)
      const room = bottom - y - (index ? 0 : sectionHeight)
      // Avoid a lone title at the foot of the column. A long description
      // can start here if at least a few lines fit under its heading.
      const minimum = Math.min(entryHeight, Math.max(100, height(names) + height(metadata) + 35), 220)
      const move = room < minimum || (entryHeight > room && entryHeight < 210)
      if (move) nextColumn()
      if (!index || move) heading(section.heading)
      else page.line(x, y - 4.5, x + width, y - 4.5, 0.4, 0.7)
      for (const [i, row] of rows.entries()) {
        const lastPair = i === rows.length - 2 ? rows[i + 1].height : 0
        if (y + row.height + lastPair > bottom) {
          nextColumn()
          heading(section.heading)
          page.text(join(entry.name, tr('printPdf.continued')), x, y + 10, width, 10, 'bold')
          y += 14
        }
        write(row)
      }
      y += 9
    }
  }
  // Leave ruled space for additions made at the table, without adding paper.
  if (page && column === 0) {
    nextColumn()
    heading(tr('notes.body'))
    for (let baseline = y + 14; baseline < bottom; baseline += 15) page.line(x, baseline, x + width, baseline)
  }
}
