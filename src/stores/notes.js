import { get, writable } from 'svelte/store'
import { character } from './character.js'
import { t } from '../i18n/index.js'
import { normalizeCampaign } from '../lib/journal.js'

const STORAGE_KEY = 'dnd-character-sheet.notes.v2'
const LEGACY_KEY = 'dnd-character-sheet.notes.v1'
export const notesProblem = writable('')
let lastSaved
let dirty = false
if (typeof window !== 'undefined') window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault()
    event.returnValue = true
  }
})

function load() {
  const title = get(t)('notes.importedTitle')
  try {
    lastSaved = localStorage.getItem(STORAGE_KEY)
    if (lastSaved !== null) {
      const saved = JSON.parse(lastSaved)
      if (!saved?.campaigns?.length) throw new Error('Empty journal archive')
      const campaigns = saved.campaigns.map(c => normalizeCampaign(c, title))
      const activeId = campaigns.find(c => c.id === saved.activeId)?.id || campaigns[0].id
      return { campaigns, activeId }
    }
    // Leave v1 intact. Only the first edit writes the new archive.
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null')
    const current = get(character)
    const source = legacy ?? current?.notesData ?? {}
    const empty = !source.entries?.length && !source.npcs?.length && !source.places?.length
    const campaign = normalizeCampaign(!legacy && empty ? { ...source, legacyText: current?.notes } : source, title)
    return { campaigns: [campaign], activeId: campaign.id }
  } catch (error) {
    console.warn('Could not restore campaign journals.', error)
    lastSaved = undefined
    notesProblem.set('loadError')
    const campaign = normalizeCampaign()
    return { campaigns: [campaign], activeId: campaign.id }
  }
}

export const journals = writable(load())

export function saveJournals(next, { importing = false } = {}) {
  // Edits must remain exportable on failure. An imported file is already a
  // backup, so publish it only if the entire archive was written.
  if (!importing) {
    dirty = true
    journals.set(next)
  }
  if (lastSaved === undefined) return false
  try {
    if (localStorage.getItem(STORAGE_KEY) !== lastSaved) {
      notesProblem.set('conflict')
      return false
    }
    const value = JSON.stringify(next)
    localStorage.setItem(STORAGE_KEY, value)
    lastSaved = value
    dirty = false
    if (importing) journals.set(next)
    notesProblem.set('')
    return true
  } catch (error) {
    console.warn('Could not save campaign journals.', error)
    notesProblem.set('saveError')
    return false
  }
}

export function editCampaign(edit) {
  const current = get(journals)
  saveJournals({ ...current, campaigns: current.campaigns.map(c => c.id === current.activeId ? edit(c) : c) })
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
