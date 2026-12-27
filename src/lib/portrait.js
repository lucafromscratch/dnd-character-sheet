// Keep the profile crop small for archive lists. The original is stored separately.
const MAX_LENGTH = 96 * 1024
export const PORTRAIT_SIZE = 768
export const MAX_ORIGINAL_BYTES = 12 * 1024 * 1024
const MAX_BASE64_LENGTH = Math.ceil(MAX_ORIGINAL_BYTES / 3) * 4
// The print frame is 180 × 202.5 pt. These pixel dimensions give 320 dpi.
export const SHEET_PORTRAIT = { width: 800, height: 900 }

export function isRaster(value) {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0 || match[2].length > MAX_BASE64_LENGTH) return false
  const signature = { jpeg: '/9j/', png: 'iVBORw0KGgo', webp: 'UklGR' }
  return match[2].startsWith(signature[match[1]])
}

export function isPortrait(value) {
  return typeof value === 'string' && value.length <= MAX_LENGTH && isRaster(value)
}

export function isPortraitOriginal(value) {
  return typeof value === 'string' && value.length <= MAX_BASE64_LENGTH + 'data:image/jpeg;base64,'.length && isRaster(value)
}

export function portraitFrame(frame) {
  if (!frame || ![frame.x, frame.y, frame.zoom].every(Number.isFinite)) return null
  const { x, y, zoom } = frame
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 && zoom >= 1 && zoom <= 4 ? { x, y, zoom } : null
}

export function portraitCrop(width, height, zoom, centerX, centerY) {
  const size = Math.min(width, height) / zoom
  const left = Math.max(0, Math.min(width - size, centerX - size / 2))
  const top = Math.max(0, Math.min(height - size, centerY - size / 2))
  return { left, top, size }
}

export function renderPortrait(canvas, image, crop) {
  const size = Math.max(1, Math.min(PORTRAIT_SIZE, Math.round(crop.size)))
  if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.fillStyle = '#242036'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, crop.left, crop.top, crop.size, crop.size, 0, 0, canvas.width, canvas.height)
}

export function encodePortrait(canvas) {
  for (const quality of [0.87, 0.72, 0.54]) {
    const data = canvas.toDataURL('image/jpeg', quality)
    if (isPortrait(data)) return data
  }
  // Detailed images can exceed the storage budget even after compression.
  if (canvas.width > 320) {
    const smaller = document.createElement('canvas')
    smaller.width = smaller.height = canvas.width > 512 ? 512 : 320
    const context = smaller.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(canvas, 0, 0, smaller.width, smaller.height)
    return encodePortrait(smaller)
  }
  throw new Error('Portrait encoding failed')
}
