// The current sheet and the eight recent sheets share the browser's storage quota.
// Keep only a cropped raster, never the source file, an external URL or an SVG.
const MAX_LENGTH = 96 * 1024
export const PORTRAIT_SIZE = 320

export function isPortrait(value) {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return false
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) return false
  const signature = { jpeg: '/9j/', png: 'iVBORw0KGgo', webp: 'UklGR' }
  return match[2].startsWith(signature[match[1]])
}

export function portraitCrop(width, height, zoom, centerX, centerY) {
  const size = Math.min(width, height) / zoom
  const left = Math.max(0, Math.min(width - size, centerX - size / 2))
  const top = Math.max(0, Math.min(height - size, centerY - size / 2))
  return { left, top, size }
}

export function renderPortrait(canvas, image, crop) {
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
  throw new Error('Portrait encoding failed')
}
