// One ordered snapshot. Read and compare its revision inside the write transaction
// so a second tab cannot silently undo a change made since this page loaded.
import { read, transaction as run } from './browserStorage.js'
const KEY = 'installed'

export class PackageConflictError extends Error {}

async function transaction(mode, action, key = KEY) {
  return run(['catalog'], mode, async ({ catalog }) => {
    const snapshot = await read(catalog.get(key)) ?? { revision: 0, packages: [] }
    if (!Number.isSafeInteger(snapshot.revision) || (key === KEY && !Array.isArray(snapshot.packages))) {
      throw new Error('Invalid package storage format')
    }
    return action(snapshot, catalog)
  })
}

export function readPackages() {
  return transaction('readonly', snapshot => snapshot)
}

export function savePackages(revision, packages, disabled = []) {
  return transaction('readwrite', (current, store) => {
    if (revision !== current.revision) throw new PackageConflictError()
    store.put({ revision: revision + 1, packages, ...(disabled.length && { disabled }) }, KEY)
  })
}

// Separate key and revision. A custom edit never writes the installed manuals.
// Keep the original IndexedDB key so existing homebrew libraries remain available.
const CUSTOM = 'custom'
export async function customIn(store) {
  const stored = await read(store.get(CUSTOM))
  if (stored === undefined) return { revision: 0 }
  if (!Number.isSafeInteger(stored?.revision) || !stored.library) throw new Error('Invalid Homebrew storage')
  return stored
}

export function readCustom() {
  return transaction('readonly', ({ revision, library }) => ({ revision, library }), CUSTOM)
}

export async function putCustom(store, revision, library) {
  const current = await read(store.get(CUSTOM))
  if ((current?.revision ?? 0) !== revision) throw new PackageConflictError()
  store.put({ revision: revision + 1, library }, CUSTOM)
}

export function saveCustom(revision, library) {
  return run(['catalog'], 'readwrite', ({ catalog }) => putCustom(catalog, revision, library))
}
