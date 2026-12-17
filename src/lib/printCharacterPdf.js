import { PDFDocument, grayscale } from 'pdf-lib'
import { get } from 'svelte/store'
import { t } from '../i18n/index.js'
import { A4, clean, fonts } from './pdf/layout.js'
import { characterSheet } from './pdf/sheet.js'

export function characterPdfFilename(character) {
  const tr = get(t)
  const name = clean(character.name).replace(/[^\p{L}\p{N}_-]+/gu, '_') || tr('printPdf.fileFallback')
  return name + '_' + tr('printPdf.fileSuffix') + '.pdf'
}

export async function createCharacterPdf(character, distanceUnit = 'ft', options) {
  return encodeSheetPdf(characterSheet(character, distanceUnit, options))
}

export async function encodeSheetPdf({ name, pages }) {
  const doc = await PDFDocument.create()
  doc.setTitle(name)
  doc.setCreator('Scheda personaggio 5E')
  const faces = Object.fromEntries(Object.entries(fonts).map(([key, face]) => [key, doc.embedStandardFont(face)]))
  for (const items of pages) {
    const page = doc.addPage(A4)
    for (const item of items) {
      const { x, size, thickness } = item
      const color = grayscale(item.color)
      const y = A4[1] - item.y
      switch (item.type) {
        case 'line':
          page.drawLine({ start: { x, y }, end: { x: item.x2, y: A4[1] - item.y2 }, thickness, color })
          break
        case 'path':
          page.drawSvgPath(item.d, { x: 0, y: A4[1], borderWidth: thickness, borderColor: color, color: item.filled ? color : undefined })
          break
        case 'circle':
          page.drawCircle({ x, y, size: item.r, color: item.filled ? color : grayscale(1), borderColor: color, borderWidth: 0.72 })
          break
        case 'text':
          page.drawText(item.value, { x, y, size, font: faces[item.face], color })
          break
      }
    }
  }
  return new Blob([await doc.save()], { type: 'application/pdf' })
}
