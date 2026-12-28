import { v4 as uuid } from 'uuid'
import { read, transaction } from './data/browserStorage.js'

const prefix = kind => 'editorDraft:' + kind + ':'
const emergency = kind => 'dnd-character-sheet.' + prefix(kind)
const access = (mode, action) => transaction(['archive'], mode, ({ archive }) => action(archive))
const identified = draft => typeof draft?.id === 'string' && draft.id &&
  typeof draft.revision === 'string' && draft.revision && Number.isFinite(draft.updatedAt)

// A second editor may have resumed the same revision. Fork its work instead
// of replacing a newer draft, even if the original has since been deleted.
async function put(archive, kind, { draft, expected, writing }) {
  const key = prefix(kind) + draft.id
  const current = await read(archive.get(key))
  if (current?.revision === draft.revision) return current
  if (current?.revision !== expected && (!writing || current?.revision !== writing)) {
    const fork = await read(archive.get(prefix(kind) + draft.revision))
    if (fork?.revision === draft.revision) return fork
    const copy = { ...draft, id: fork ? uuid() : draft.revision }
    archive.add(copy, prefix(kind) + copy.id)
    return copy
  }
  archive.put(draft, key)
  return draft
}

export function removeDraft(kind, draft) {
  return access('readwrite', async archive => {
    const key = prefix(kind) + draft.id
    const current = await read(archive.get(key))
    if (current?.revision !== draft.revision) return false
    archive.delete(key)
    return true
  })
}

function pendingKeys(kind) {
  const keys = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(emergency(kind))) keys.push(key)
    }
  } catch { /* IndexedDB is independent of localStorage. */ }
  return keys
}

export async function listDrafts(kind) {
  let failed = false
  for (const key of pendingKeys(kind)) {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const pending = JSON.parse(raw)
      const draft = pending?.draft
      if (draft?.version !== 1 || !draft.value || !identified(draft)) throw new Error('Invalid draft')
      await access('readwrite', archive => put(archive, kind, pending))
      if (localStorage.getItem(key) === raw) localStorage.removeItem(key)
    } catch { failed = true } // Keep the emergency copy for the next opening.
  }
  const start = prefix(kind)
  const range = IDBKeyRange.bound(start, start + '\uffff')
  const [keys, records] = await access('readonly', archive =>
    Promise.all([read(archive.getAllKeys(range)), read(archive.getAll(range))]))
  const rows = records.filter((row, i) => identified(row) && start + row.id === keys[i])
  return { rows: rows.sort((a, b) => b.updatedAt - a.updatedAt), failed: failed || rows.length !== records.length }
}

export function draftWriter(kind, restored, status) {
  const fallback = emergency(kind) + uuid()
  let saved = restored
  let pending, writing, running
  let emergencyWritten = false

  function clearEmergency() {
    if (!emergencyWritten) return
    try { localStorage.removeItem(fallback); emergencyWritten = false } catch { /* keep the copy */ }
  }
  async function drain() {
    try {
      status('saving')
      while (pending) {
        writing = pending
        if (writing.value === null) {
          if (saved) await removeDraft(kind, saved)
          saved = null
          if (pending === writing) pending = null
          continue
        }
        const batch = { draft: writing, expected: saved?.revision }
        saved = await access('readwrite', archive => put(archive, kind, batch))
        if (pending === writing) pending = null
        else pending.id = saved.id
      }
      clearEmergency()
      status(saved ? 'saved' : '')
      return true
    } catch (error) {
      status(error?.name === 'QuotaExceededError' ? 'quota' : 'failed')
      return false
    } finally { running = writing = null }
  }
  function flush() {
    if (running) return running
    if (!pending) return Promise.resolve(true)
    running = drain()
    return running
  }
  function update(value) {
    if (value === null && !pending && !saved) return Promise.resolve(true)
    pending = { id: saved?.id ?? pending?.id ?? uuid(), revision: uuid(), version: 1, updatedAt: Date.now(), value }
    return flush()
  }
  function suspend(event) {
    if (!pending?.value) return
    try {
      localStorage.setItem(fallback, JSON.stringify({ draft: pending, expected: saved?.revision, writing: writing?.revision }))
      emergencyWritten = true
    } catch {
      if (event?.type === 'beforeunload') {
        event.preventDefault()
        event.returnValue = true
      }
    }
  }
  async function discard() {
    await running
    pending = null
    clearEmergency()
    if (saved) await removeDraft(kind, saved)
    saved = null
    status('')
  }
  return { update, flush, suspend, discard }
}
