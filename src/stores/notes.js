import { v4 as uuid } from 'uuid'
import { get, writable } from 'svelte/store'
import { character } from './character.js'
import { t } from '../i18n/index.js'
import {
  clearJournalDraft, keepJournalDraft, JournalConflict, journalSnapshot, loadJournalArchive,
  refreshJournalArchive, storeJournalArchive,
} from '../lib/journalArchive.js'

export const notesProblem = writable('')
export const journals = writable(null)
export const journalConflicts = writable([])
let opening
let committed
let batch
let writing
let importing = false
let dirty = false
let channel
let refreshPending = false
let refreshing = false

// Messages are invalidations, not data. Read the committed version and keep
// the local selection. Don’t replace an editor while its write is in flight.
export async function refreshJournals() {
  if (!committed?.revision) return
  refreshPending = true
  if (refreshing || dirty || importing) return
  refreshing = true
  try {
    while (refreshPending && !dirty && !importing) {
      refreshPending = false
      const before = committed
      const latest = await refreshJournalArchive(before, get(t)('notes.importedTitle'))
      if (before !== committed || dirty || importing) refreshPending = true
      else if (latest.revision !== before.revision) {
        committed = latest
        journals.set(latest.value)
      }
    }
  } catch (error) {
    console.warn('Could not refresh campaign journals.', error)
  } finally { refreshing = false }
}

function suspend() {
  flushJournals()
  if (!dirty) return true
  try {
    if (batch) batch.revision ??= uuid()
    keepJournalDraft(committed, writing, batch, get(journals))
    return true
  } catch { return false }
}

if (typeof window !== 'undefined') {
  try {
    if (typeof window.BroadcastChannel === 'function') {
      channel = new window.BroadcastChannel('dnd-character-sheet.journals')
      channel.onmessage = refreshJournals
    }
  } catch { /* Refresh on focus when messaging is restricted. */ }
  window.addEventListener('focus', refreshJournals)
  window.addEventListener('pageshow', refreshJournals)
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
  else refreshJournals()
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
    if (result.restored) notify()
  }).catch(error => {
    console.warn('Could not restore campaign journals.', error)
    opening = null
    notesProblem.set('loadError')
  })
  return opening
}

function notify() {
  try { channel?.postMessage(committed.revision) } catch { /* Already committed. */ }
}

export async function journalsImported() {
  await refreshJournals()
  try { channel?.postMessage('import') } catch { /* Refresh on focus. */ }
}

async function commit(next, revision, resolution) {
  try {
    const tr = get(t)
    const saved = await storeJournalArchive(committed, next, revision, {
      title: tr('notes.importedTitle'), resolution, suffix: tr('notes.localCopy'),
      confirmed: get(journalConflicts),
    })
    if (batch) {
      // The next batch was typed against our local snapshot. Keep its base
      // versions for untouched campaigns until that batch has been merged.
      committed = journalSnapshot(committed.revision ? committed : null, next, revision)
    } else {
      committed = saved
      journals.set(saved.value)
      dirty = false
      clearJournalDraft()
    }
    notify()
    journalConflicts.set([])
    notesProblem.set('')
    if (refreshPending) refreshJournals()
    return true
  } catch (error) {
    if (error instanceof JournalConflict) {
      journalConflicts.set(error.ids)
      notesProblem.set('conflict')
    } else {
      console.warn('Could not save campaign journals.', error)
      notesProblem.set(resolution ? 'conflict' : 'saveError')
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
    const old = get(journals)
    if (!await flushJournals()) return false
    const added = next.campaigns.filter(c => !old.campaigns.some(previous => previous.id === c.id))
    return await commit({ ...next, campaigns: [...committed.value.campaigns, ...added] }, uuid())
  } finally {
    importing = false
    if (refreshPending) refreshJournals()
  }
}

export async function resolveJournalConflict(resolution) {
  if (importing || writing || !['copy', 'remote'].includes(resolution) || get(notesProblem) !== 'conflict') return false
  importing = true
  try {
    return await commit(get(journals), uuid(), resolution)
  } finally {
    importing = false
    if (refreshPending) refreshJournals()
  }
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
