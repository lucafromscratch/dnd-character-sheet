import { isRaster, MAX_ORIGINAL_BYTES } from './portrait.js'

// Keep an immutable raster in the encounter snapshot so a saved sheet remains
// usable after the template is changed, deleted or opened on another device.
const maxLength = 1400000

export function validBackground(bg) {
  if (!bg || typeof bg.src !== 'string' || bg.src.length > maxLength) return null
  const { src, x, y, width, height, opacity, ratio } = bg
  if (!isRaster(src)) return null
  if (![x, y, width, height, opacity, ratio].every(Number.isFinite) ||
      width <= 0 || height <= 0 || width > 220 || height > 220 || ratio <= 0 ||
      Math.abs(x) > 250 || Math.abs(y) > 250 || opacity < 0 || opacity > 1) return null
  return { src, ratio, x, y, width, height, opacity }
}

export function fitBackground({ src, ratio, opacity = 1 }, columns, rows, stretch = false) {
  const width = stretch ? columns : Math.min(columns, rows * ratio)
  const height = stretch ? rows : width / ratio
  return { src, ratio, opacity, x: (columns - width) / 2, y: (rows - height) / 2, width, height }
}

export async function importMapImage(file) {
  if (!file?.size || file.size > MAX_ORIGINAL_BYTES || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error('Unsupported map image')
  }
  const bitmap = await createImageBitmap(file)
  try {
    const ratio = bitmap.width / bitmap.height
    const canvas = document.createElement('canvas')
    for (const limit of [2560, 1920, 1280, 960]) {
      const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const src = canvas.toDataURL('image/webp', 0.88)
      if (src.length <= maxLength && isRaster(src)) return { src, ratio }
    }
    throw new Error('Map image exceeds the storage budget')
  } finally { bitmap.close() }
}
