// @ts-check
import { upgradeArchiveIndexes } from './archiveIndex.js'

/** @typedef {'catalog' | 'characters' | 'characterCards' | 'characterOriginals' | 'archive'} StoreName */

// The catalog stays in its original store. Sheet imports can add Homebrew and
// portraits in the same transaction, including when a quota error aborts it.
/** @returns {Promise<IDBDatabase>} */
export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('dnd-character-sheet.packages', 3)
    let blocked = false
    request.onupgradeneeded = event => {
      const db = request.result
      if (event.oldVersion < 1) db.createObjectStore('catalog')
      if (event.oldVersion < 2) {
        const sheets = db.createObjectStore('characters', { keyPath: 'sheet.meta.id' })
        sheets.createIndex('portrait', 'sheet.portraitKey')
        db.createObjectStore('characterOriginals')
        db.createObjectStore('archive')
      }
      if (event.oldVersion < 3) {
        db.createObjectStore('characterCards', { keyPath: 'sheet.meta.id' })
        if (event.oldVersion === 2 && request.transaction) upgradeArchiveIndexes(request.transaction)
      }
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Database upgrade blocked'))
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

/** @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
export function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Inside the callback await only requests in this transaction. A successful
// request alone does not guarantee persistence (in particular on a full disk).
/** @template {StoreName} K
 * @template T
 * @param {K[]} stores
 * @param {'readonly' | 'readwrite'} mode
 * @param {(db: Record<K, IDBObjectStore>) => T | Promise<T>} action
 * @returns {Promise<T>}
 */
export async function transaction(stores, mode, action) {
  const db = await openDatabase()
  try {
    const tx = db.transaction(stores, mode)
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(undefined)
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'))
    })
    try {
      const selected = /** @type {Record<K, IDBObjectStore>} */ (Object.fromEntries(
        stores.map(name => [name, tx.objectStore(name)])))
      const result = await action(selected)
      await done
      return result
    } catch (error) {
      try { tx.abort() } catch { /* already aborted */ }
      await done.catch(() => {})
      throw error
    }
  } finally {
    db.close()
  }
}
