import { Encodings, Font, FontNames } from '@pdf-lib/standard-fonts'
import { format } from '../../i18n/index.js'

// All coordinates are in points from the top left. The printable area allows
// a 7 mm margin on A4, with a separate running footer for loose sheets.
export const A4 = [595.28, 841.89]
export const fonts = {
  body: FontNames.TimesRoman,
  bold: FontNames.TimesRomanBold,
  label: FontNames.HelveticaBold,
  small: FontNames.Helvetica,
}
const encodable = char => Encodings.WinAnsi.canEncodeUnicodeCodePoint(char.codePointAt(0))
const ink = 0.09
const rule = 0.62
export const join = (...parts) => parts.filter(v => v != null && v !== '').join(' · ')
export const clean = value => String(value ?? '').trim()

export function createBook(name, tr) {
  const pages = []
  const continuations = []
  // A corrupt source may already contain the Unicode replacement character.
  // Keep the gap visible without requiring a system font for that placeholder.
  const printable = value => clean(value).normalize('NFC').replace(/\s+/gu, ' ').replace(/−/g, '-').replace(/\uFFFD/g, '?')
  const metrics = Object.fromEntries(Object.entries(fonts).map(([key, face]) => [key, Font.load(face)]))

  // PDF standard fonts use advance widths without pair kerning in drawText.
  const widths = new Map()
  function measure(value, size, face = 'body') {
    let units = 0
    for (const c of value) {
      const key = face + c
      if (!widths.has(key)) {
        const glyph = encodable(c) && Encodings.WinAnsi.encodeUnicodeCodePoint(c.codePointAt(0))
        widths.set(key, glyph ? metrics[face].getWidthOfGlyph(glyph.name) : 1000)
      }
      units += widths.get(key)
    }
    return units * size / 1000
  }

  function wrap(value, w, size, face = 'body') {
    const lines = []
    for (const paragraph of clean(value).split(/\r?\n/)) {
      let line = ''
      for (const word of printable(paragraph).split(' ')) {
        const next = line ? line + ' ' + word : word
        if (measure(next, size, face) <= w) {
          line = next
          continue
        }
        if (line) lines.push(line)
        line = ''
        for (const c of word) {
          if (measure(line + c, size, face) > w) {
            lines.push(line)
            line = ''
          }
          line += c
        }
      }
      lines.push(line)
    }
    return lines
  }

  const extra = []
  function addExtra(title, value) {
    if (clean(value)) extra.push({ title, value })
  }

  function page(title, target = pages) {
    const items = []
    target.push(items)
    function text(value, x, y, w, size = 9, face = 'body', align = 'left', overflow = '') {
      let s = printable(value)
      if (!s) return
      const length = measure(s, size, face)
      if (length > w) {
        size = Math.max(Math.min(size, 6.7), w * size / length)
        if (measure(s, size, face) > w + 0.01) {
          if (overflow) addExtra(overflow, value)
          s = wrap(s, w - measure('…', size, face), size, face)[0] + '…'
        }
      }
      const dx = (w - measure(s, size, face)) * (align === 'center' ? 0.5 : align === 'right' ? 1 : 0)
      items.push({ type: 'text', value: s, x: x + dx, y, size, face, width: measure(s, size, face), color: face === 'small' ? 0.26 : ink })
    }
    const mid = (value, x, y, w, size = 9, face = 'bold', overflow) => text(value, x, y, w, size, face, 'center', overflow)
    const line = (x, y, x2, y2, thickness = 0.45, color = rule) =>
      items.push({ type: 'line', x, y, x2, y2, thickness, color })
    const bar = (x, y, w) => line(x, y, x + w, y, 0.75, ink)
    const path = (d, filled = false) => items.push({ type: 'path', d, color: ink, thickness: filled ? 0.3 : 0.9, filled })
    const image = (src, x, y, width, height) => items.push({ type: 'image', src, x, y, width, height })
    function box(x, y, w, h, heading, radius = 4) {
      const right = x + w, bottom = y + h, r = radius
      path(`M${x+r} ${y} H${right-r} Q${right} ${y} ${right} ${y+r} V${bottom-r} Q${right} ${bottom} ${right-r} ${bottom} H${x+r} Q${x} ${bottom} ${x} ${bottom-r} V${y+r} Q${x} ${y} ${x+r} ${y} Z`)
      if (heading) {
        mid(heading.toUpperCase(), x + 5, y + 14.5, w - 10, 10.6)
        bar(x + 6, y + 20, w - 12)
      }
    }
    function dot(x, y, state = 0, r = 3) {
      items.push({ type: 'circle', x, y, r, color: ink, filled: Boolean(state) })
      if (state === 2) items.push({ type: 'circle', x, y, r: r * 0.48, color: 1, filled: true })
    }
    function field(label, value, x, y, w, size = 10) {
      text(value, x + 1, y - 2.5, w - 2, size, 'bold', 'left', label)
      line(x, y, x + w, y)
      text(label.toUpperCase(), x + 1, y + 7.5, w - 2, 6.4, 'small')
    }
    function stat(label, value, x, y, w) {
      box(x, y, w, 44)
      mid(label.toUpperCase(), x + 3, y + 11, w - 6, 8)
      box(x + (w - 54) / 2, y + 16, 54, 23, '', 11.5)
      mid(value, x + (w - 48) / 2, y + 32, 48, 14)
    }
    function ruled(label, value, x, y, w, h) {
      box(x, y, w, h, label)
      const n = Math.floor((h - 25) / 13)
      const rows = []
      const rest = []
      for (const paragraph of clean(value).split(/\r?\n/)) {
        if (rows.length === n) {
          rest.push(paragraph)
          continue
        }
        const lines = wrap(paragraph, w - 16, 10)
        const available = n - rows.length
        rows.push(...lines.slice(0, available))
        if (lines.length > available) rest.push(lines.slice(available).join(' '))
      }
      for (let i = 0; i < n; i++) {
        const baseline = y + 33 + i * 13
        text(rows[i], x + 8, baseline, w - 16, 10)
        line(x + 6, baseline + 2.5, x + w - 6, baseline + 2.5)
      }
      addExtra(label, rest.join('\n'))
    }
    text(name, 20, 824, 200, 8, 'bold')
    mid(title.toUpperCase(), 220, 824, A4[0] - 440, 7, 'label')
    return { text, mid, line, bar, path, image, box, dot, field, stat, ruled }
  }

  // Flow long free text and item notes into lined sheets, retaining headings
  // when a section spans more than one page.
  function appendNotes() {
    let sheet
    let row = 0
    for (const { title, value } of extra) {
      const lines = wrap(value, 533, 10)
      for (let i = 0; i < lines.length; i++) {
        if (!sheet || row >= 56 || (!i && row === 55)) {
          sheet = page(tr('printPdf.notes'))
          sheet.box(20, 20, 555, 790, tr('printPdf.notes'))
          row = 0
          for (let j = 0; j < 56; j++) sheet.line(28, 58 + j * 13.5, 567, 58 + j * 13.5)
        }
        if (!row || !i) sheet.text(title, 31, 55 + row++ * 13.5, 533, 9.5, 'bold')
        sheet.text(lines[i], 31, 55 + row++ * 13.5, 533, 10)
      }
    }
  }

  function finish() {
    // Keep the four main sheets together, even for double-sided printing.
    pages.push(...continuations)
    appendNotes()
    pages.forEach((items, index) => {
      const value = printable(format(tr('printPdf.pageOf'), { page: index + 1, total: pages.length }))
      const width = measure(value, 7, 'small')
      items.push({ type: 'text', value, x: 575 - width, y: 824, size: 7, width, face: 'small', color: 0.26 })
    })
    const needsSystemFonts = pages.some(items => items.some(item =>
      item.type === 'text' && [...item.value].some(char => !encodable(char))))
    return { name, pages, needsSystemFonts }
  }
  return { page, continuation: title => page(title, continuations), measure, wrap, addExtra, finish }
}
