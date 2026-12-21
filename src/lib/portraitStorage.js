import { v4 as uuid } from 'uuid'

// Original files can be larger than the entire localStorage quota. Each new
// upload gets a fresh key so a failed save cannot overwrite the previous photo.
function transaction(mode, action) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('dnd-character-sheet.portraits', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('originals')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction('originals', mode)
        const result = action(tx.objectStore('originals'))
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

export async function storeOriginal(original) {
  const key = uuid()
  await transaction('readwrite', store => store.add(original, key))
  return key
}

export function readOriginal(key) {
  return transaction('readonly', store => store.get(key))
}

export function discardOriginal(key) {
  return transaction('readwrite', store => store.delete(key)).catch(error => {
    console.warn('Could not remove the unused portrait.', error)
  })
}
