import { read, transaction } from './data/browserStorage.js'

// V1 images are read-only. Legacy sheets and their originals must remain
// usable even after a migrated character changes portrait or is deleted.
function readLegacy(key) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('dnd-character-sheet.portraits', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('originals')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction('originals', 'readonly')
        const result = tx.objectStore('originals').get(key)
        tx.oncomplete = () => resolve(result.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function readOriginal(key) {
  try {
    const image = await transaction(['characterOriginals'], 'readonly',
      ({ characterOriginals }) => read(characterOriginals.get(key)))
    if (image != null) return image
  } catch { /* the old store may still be accessible in read-only mode */ }
  return readLegacy(key)
}
