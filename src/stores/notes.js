import { get, writable } from 'svelte/store'
import { character } from './character.js'
import { t } from '../i18n/index.js'
import { JournalConflict, loadJournalArchive, storeJournalArchive } from '../lib/journalArchive.js'

export const notesProblem = writable('')
export const journals = writable(null)
let opening
let committed
let pending = Promise.resolve()
let dirty = false
if (typeof window !== 'undefined') window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault()
    event.returnValue = true
  }
})

export function loadJournals() {
  if (opening) return opening
  notesProblem.set('')
  opening = loadJournalArchive(get(character), get(t)('notes.importedTitle')).then(result => {
    committed = result
    journals.set(result.value)
    if (result.error) {
      console.warn('Could not migrate campaign journals.', result.error)
      notesProblem.set('saveError')
    }
  }).catch(error => {
    console.warn('Could not restore campaign journals.', error)
    opening = null
    notesProblem.set('loadError')
  })
  return opening
}

export function saveJournals(next, { importing = false } = {}) {
  if (!committed) return Promise.resolve(false)
  // Edits stay exportable on failure. Only publish imports after commit.
  if (!importing) {
    dirty = true
    journals.set(next)
  }
  // Serialize revisions without delaying typing or publishing a stale editor
  // snapshot when a previous transaction finishes.
  pending = pending.then(async () => {
    try {
      committed = await storeJournalArchive(committed, next)
      if (importing) journals.set(next)
      if (get(journals) === next) dirty = false
      notesProblem.set('')
      return true
    } catch (error) {
      if (error instanceof JournalConflict) notesProblem.set('conflict')
      else {
        console.warn('Could not save campaign journals.', error)
        notesProblem.set('saveError')
      }
      return false
    }
  })
  return pending
}

export function editCampaign(edit) {
  const current = get(journals)
  return saveJournals({ ...current, campaigns: current.campaigns.map(c => c.id === current.activeId ? edit(c) : c) })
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
