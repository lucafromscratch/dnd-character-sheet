import { PDFDocument, grayscale } from 'pdf-lib'
import { get } from 'svelte/store'
import { t } from '../i18n/index.js'
import { isPortraitOriginal, SHEET_PORTRAIT } from './portrait.js'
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

async function embedPortrait(doc, src) {
  if (!isPortraitOriginal(src)) return null
  const jpeg = src.startsWith('data:image/jpeg;')
  if (typeof Image === 'undefined') {
    if (jpeg) return doc.embedJpg(src)
    // Outside the browser pdf-lib can read complete PNGs, but not WebP.
    if (!src.startsWith('data:image/png;')) return null
    const bytes = atob(src.split(',')[1])
    if (bytes.slice(12, 16) !== 'IHDR' || bytes.slice(-8, -4) !== 'IEND') return null
    return doc.embedPng(src)
  }

  // The browser applies camera orientation. Fit the entire photo, independently
  // of the profile zoom, and avoid embedding a multi-megabyte original in the PDF.
  const image = new Image()
  image.src = src
  await image.decode()
  const scale = Math.min(1, SHEET_PORTRAIT.width / image.naturalWidth, SHEET_PORTRAIT.height / image.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  if (jpeg) return doc.embedJpg(canvas.toDataURL('image/jpeg', 0.94))
  return doc.embedPng(canvas.toDataURL('image/png'))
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
      const y = A4[1] - item.y
      if (item.type === 'image') {
        // A damaged portrait in an imported file must not block the rest of the sheet.
        const image = await embedPortrait(doc, item.src).catch(() => null)
        if (!image?.width || !image.height) continue
        const { width, height } = image.scaleToFit(item.width, item.height)
        page.drawImage(image, {
          x: x + (item.width - width) / 2, y: y - (item.height + height) / 2, width, height,
        })
        continue
      }
      const color = grayscale(item.color)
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
