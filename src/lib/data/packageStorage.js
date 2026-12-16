// One ordered snapshot. Read and compare its revision inside the write transaction
// so a second tab cannot silently undo a change made since this page loaded.
const DB_NAME = 'dnd-character-sheet.packages'
const STORE = 'catalog'
const KEY = 'installed'

export class PackageConflictError extends Error {}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    let blocked = false
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Package database upgrade blocked'))
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

async function transaction(mode, action) {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const store = tx.objectStore(STORE)
      const request = store.get(KEY)
      let result
      let failure
      request.onsuccess = () => {
        try {
          const snapshot = request.result ?? { revision: 0, packages: [] }
          if (!Number.isSafeInteger(snapshot.revision) || !Array.isArray(snapshot.packages)) {
            throw new Error('Invalid package storage format')
          }
          result = action(snapshot, store)
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
      tx.onabort = () => reject(failure ?? tx.error)
      // A successful put can still be rolled back, for example on quota errors.
      tx.oncomplete = () => resolve(result)
    })
  } finally {
    db.close()
  }
}

export function readPackages() {
  return transaction('readonly', snapshot => snapshot)
}

export function savePackages(revision, packages) {
  return transaction('readwrite', (current, store) => {
    if (revision !== current.revision) throw new PackageConflictError()
    store.put({ revision: revision + 1, packages }, KEY)
  })
}
