import { get, writable } from 'svelte/store'
import { character } from './character.js'

const STORAGE_KEY = 'dnd-character-sheet.notes.v1'

function readInitialNotes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && Array.isArray(saved.entries) && Array.isArray(saved.npcs)) {
      return { ...saved, places: Array.isArray(saved.places) ? saved.places : [] }
    }
  } catch (error) {
    console.warn('Could not restore campaign notes.', error)
  }

  // Migrate the current character's notes the first time the standalone journal opens.
  const currentCharacter = get(character)
  const legacy = currentCharacter?.notesData
  const hasLegacyText = typeof currentCharacter?.notes === 'string' && currentCharacter.notes.trim()
  if (legacy && Array.isArray(legacy.entries) && Array.isArray(legacy.npcs)
    && (legacy.entries.length > 0 || legacy.npcs.length > 0 || legacy.places?.length > 0 || !hasLegacyText)) {
    return { ...legacy, places: Array.isArray(legacy.places) ? legacy.places : [] }
  }
  return {
    entries: [],
    npcs: [],
    places: [],
    ...(hasLegacyText ? { legacyText: currentCharacter.notes } : {}),
  }
}

export const notesData = writable(readInitialNotes())

notesData.subscribe(value => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch (error) {
    console.warn('Could not save campaign notes.', error)
  }
})

export function updateNotesData(value) {
  notesData.set(value)
}

export function exportNotesJson(data) {
  const payload = {
    format: 'dnd-campaign-notes',
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: data,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'diario-campagna.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
