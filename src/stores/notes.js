import { v4 as uuid } from 'uuid'
import { get, writable } from 'svelte/store'
import { character } from './character.js'
import { t } from '../i18n/index.js'
import { clearJournalDraft, keepJournalDraft, JournalConflict, loadJournalArchive, storeJournalArchive } from '../lib/journalArchive.js'

export const notesProblem = writable('')
export const journals = writable(null)
let opening
let committed
let batch
let writing
let importing = false
let dirty = false

function suspend() {
  flushJournals()
  if (!dirty) return true
  if (get(notesProblem) === 'conflict') return false
  try {
    if (batch) batch.revision ??= uuid()
    keepJournalDraft(committed, writing, batch, get(journals))
    return true
  } catch { return false }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', suspend)
  window.addEventListener('beforeunload', event => {
    if (!suspend() || (dirty && get(notesProblem))) {
      event.preventDefault()
      event.returnValue = true
    }
  })
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend()
})

export function loadJournals() {
  if (opening) return opening
  notesProblem.set('')
  const tr = get(t)
  opening = loadJournalArchive(get(character), tr('notes.importedTitle'), tr('notes.recoveredName')).then(result => {
    committed = result
    journals.set(result.value)
    if (result.error) {
      console.warn('Could not migrate campaign journals.', result.error)
      notesProblem.set('saveError')
    }
    if (result.warning) notesProblem.set(result.warning)
  }).catch(error => {
    console.warn('Could not restore campaign journals.', error)
    opening = null
    notesProblem.set('loadError')
  })
  return opening
}

async function commit(next, revision) {
  try {
    committed = await storeJournalArchive(committed, next, revision)
    if (get(journals) === next) {
      dirty = false
      clearJournalDraft()
    }
    notesProblem.set('')
    return true
  } catch (error) {
    if (error instanceof JournalConflict) {
      clearJournalDraft()
      notesProblem.set('conflict')
    } else {
      console.warn('Could not save campaign journals.', error)
      notesProblem.set('saveError')
    }
    return false
  }
}

// At most one transaction and one replaceable snapshot. All callers in a
// batch observe the result of the same transaction, including quota errors.
export function flushJournals() {
  if (!batch) return writing?.promise ?? Promise.resolve(!dirty)
  const current = batch
  clearTimeout(current.timer)
  if (!writing) {
    current.revision ??= uuid()
    writing = current
    batch = null
    commit(current.value, current.revision).then(saved => {
      writing = null
      current.resolve(saved)
      if (batch) flushJournals()
    })
  }
  return current.promise
}

function schedule(next, immediate) {
  if (!committed || importing) return Promise.resolve(false)
  if (get(notesProblem) === 'conflict') {
    journals.set(next)
    return Promise.resolve(false)
  }
  dirty = true
  if (!batch) {
    let resolve
    const promise = new Promise(done => { resolve = done })
    batch = { promise, resolve, timer: setTimeout(flushJournals, 150) }
  }
  batch.revision = null
  batch.value = next
  const result = batch.promise
  journals.set(next)
  if (immediate) flushJournals()
  return result
}

export async function saveJournals(next, options = {}) {
  if (!options.importing) return schedule(next, true)
  if (!committed || importing || get(notesProblem) === 'conflict') return false
  // Imports run in isolation and are visible only after a successful commit.
  importing = true
  try {
    if (!await flushJournals()) return false
    if (!await commit(next, uuid())) return false
    journals.set(next)
    return true
  } finally { importing = false }
}

export function editCampaign(edit) {
  const current = get(journals)
  const campaigns = current.campaigns.map(c => c.id === current.activeId ? edit(c) : c)
  return schedule({ ...current, campaigns }, false)
}

export function exportNotesJson(campaign) {
  const payload = {
    format: 'dnd-campaign-notes', version: 2,
    exportedAt: new Date().toISOString(), notes: campaign,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = (campaign.name || 'diario-campagna').replace(/[^\p{L}\d._-]+/gu, '-') + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
