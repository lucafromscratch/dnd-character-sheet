import srdAttribution from '../../public/ATTRIBUTION.txt?raw'
import { migrateLegacyCharacter } from '../lib/legacyMigration.js'
import { get, writable } from 'svelte/store'
import { abilityMod } from '../lib/dndCalc.js'
import { armorRecord } from '../lib/sheetEntries.js'
import { calculateCharacterArmorClass } from '../lib/armorClass.js'
import { withCatalogReferences } from '../lib/characterCatalog.js'
import { defaultCharacter, normalizeCharacter as normalizeSheet } from '../lib/characterModel.js'

import { customLibrary, replaceLibrary } from './customLibrary.js'
import { syncCustomCharacter } from '../lib/customContent.js'
import { exportSheet, importSheet } from '../lib/characterTransfer.js'

const CHARACTER_STORAGE_KEY = 'dnd-character-sheet.character.v1'
const RECENT_CHARACTERS_KEY = 'dnd-character-sheet.recent-characters.v1'

function applyLibrary(value, library) {
  if (!value) return null
  const next = syncCustomCharacter(value, library)
  if (next.acMode === 'automatic' && next.equipment.some(item => item?.customRef && item.equipped)) {
    next.ac = calculateCharacterArmorClass(next)
  }
  return next
}

function normalizeCharacter(value) {
  return applyLibrary(normalizeSheet(value), get(customLibrary))
}

function loadSavedCharacter() {
  try {
    const saved = localStorage.getItem(CHARACTER_STORAGE_KEY)
    if (!saved) return null
    return normalizeCharacter(JSON.parse(saved))
  } catch (error) {
    console.warn('Could not restore the saved character from this browser.', error)
    return null
  }
}

export const character = writable(loadSavedCharacter())

function loadRecentCharacters() {
  try {
    const saved = localStorage.getItem(RECENT_CHARACTERS_KEY)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(item => item && typeof item === 'object' && !Array.isArray(item))
  } catch (error) {
    console.warn('Could not restore recent characters from this browser.', error)
    return []
  }
}

// Keep inactive saves untouched on disk. Resolve their display IDs in memory.
const recentForDisplay = list => list.map(migrateLegacyCharacter)
export const recentCharacters = writable(recentForDisplay(loadRecentCharacters()))

const withAutomaticArmorClass = value => value?.acMode === 'automatic'
  ? { ...value, ac: calculateCharacterArmorClass(value) }
  : value

const armorSlot = item => {
  const record = armorRecord(item)
  if (!record) return null
  return record.category === 'shields' ? 'shield' : 'body'
}

// Inactive sheets resolve the current definitions on opening, without rewriting
// their save time, ordering, or campaign state when the library changes.
customLibrary.subscribe(library => {
  character.update(value => applyLibrary(value, library))
})

function saveRecentCharacters(list) {
  try {
    localStorage.setItem(RECENT_CHARACTERS_KEY, JSON.stringify(list))
    return true
  } catch (error) {
    console.warn('Could not save recent characters in this browser.', error)
    return false
  }
}

function addRecentCharacter(char) {
  if (!char || typeof char !== 'object') return
  const fresh = structuredClone(char)
  const id = fresh.meta?.id ?? fresh.id ?? `char-${Date.now()}`
  if (!Array.isArray(fresh.classes)) fresh.classes = []
  if (!Array.isArray(fresh.features)) fresh.features = []
  if (!fresh.meta) fresh.meta = {}
  fresh.meta.id = id
  fresh.meta.updatedAt = fresh.meta.updatedAt ?? Date.now()

  const next = [fresh, ...loadRecentCharacters().filter(item => (item.meta?.id ?? item.id) !== id)]
    .sort((a, b) => (b.meta?.updatedAt ?? 0) - (a.meta?.updatedAt ?? 0))
    .slice(0, 8)

  recentCharacters.set(recentForDisplay(next))
  return saveRecentCharacters(next)
}

export function removeRecentCharacter(id) {
  const next = loadRecentCharacters().filter(item => (item.meta?.id ?? item.id) !== id)
  recentCharacters.set(recentForDisplay(next))
  saveRecentCharacters(next)
}

let pendingCharacterSave
let characterSaveTimer

const persistCharacter = value => {
  try {
    if (value) {
      const saved = withCatalogReferences(value)
      localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(saved))
      return addRecentCharacter(saved)
    } else {
      localStorage.removeItem(CHARACTER_STORAGE_KEY)
    }
  } catch (error) {
    console.warn('Could not save the character in this browser.', error)
    return false
  }
}

const flushCharacterSave = () => {
  if (characterSaveTimer === undefined) return
  clearTimeout(characterSaveTimer)
  characterSaveTimer = undefined
  const value = pendingCharacterSave
  pendingCharacterSave = undefined
  return persistCharacter(value)
}

// Coalesce rapid edits into one storage write and always flush before navigation.
character.subscribe(value => {
  // A fast switch to another character must not discard the previous edit.
  if (pendingCharacterSave && pendingCharacterSave.meta?.id !== value?.meta?.id) flushCharacterSave()
  pendingCharacterSave = value
  clearTimeout(characterSaveTimer)
  characterSaveTimer = setTimeout(flushCharacterSave, 250)
})
window.addEventListener('pagehide', flushCharacterSave)

export { defaultCharacter, normalizeCharacter }

export function createBlankCharacter() {
  const next = defaultCharacter()
  character.set(next)
}

export function updateCharacter(updates) {
  character.update(c => c ? withAutomaticArmorClass({ ...c, ...updates, meta: { ...c.meta, updatedAt: Date.now() } }) : c)
}

// Check both copies immediately so a full storage quota is visible in the editor.
export function savePortrait(portrait) {
  const previous = get(character)
  if (!previous) return false
  updateCharacter({ portrait })
  if (flushCharacterSave()) return true
  character.set(previous)
  flushCharacterSave()
  return false
}

/** Update a nested field by dot-path, e.g. 'hp.current' or 'abilities.str'. */
export function updateField(path, value) {
  character.update(c => {
    if (!c) return c
    const parts = path.split('.')
    const next = structuredClone(c)
    let target = next
    for (let i = 0; i < parts.length - 1; i++) target = target[parts[i]]
    target[parts[parts.length - 1]] = value

    // Constitution modifier changes adjust maximum HP for every level already gained.
    if (path === 'abilities.con') {
      const conDelta = abilityMod(Number(value)) - abilityMod(Number(c.abilities.con))
      const levels = (c.classes || []).reduce((sum, entry) => sum + entry.level, 0)
      if (conDelta !== 0 && levels > 0) {
        const hpDelta = conDelta * levels
        next.hp.max = Math.max(1, next.hp.max + hpDelta)
        next.hp.current = Math.min(next.hp.max, Math.max(0, next.hp.current))
      }
    }
    if (path === 'ac') next.acMode = 'manual'
    next.meta.updatedAt = Date.now()
    return withAutomaticArmorClass(next)
  })
}

export function addArrayItem(field, item) {
  character.update(c => c ? withAutomaticArmorClass({ ...c, [field]: [...c[field], item], meta: { ...c.meta, updatedAt: Date.now() } }) : c)
}

export function removeArrayItem(field, id) {
  character.update(c => {
    if (!c) return c
    const next = { ...c, [field]: c[field].filter(i => i.id !== id), meta: { ...c.meta, updatedAt: Date.now() } }
    // Rimuovere l'oggetto dallo zaino lascia disponibile l'attacco separatamente.
    if (field === 'equipment') {
      next.attacks = c.attacks.map(attack => {
        if (attack.equipmentId !== id) return attack
        const { equipmentId, ...unlinked } = attack
        return unlinked
      })
    }
    return withAutomaticArmorClass(next)
  })
}

export function updateArrayItem(field, id, updates) {
  character.update(c => {
    if (!c) return c
    let items = c[field].map(item => item.id === id ? { ...item, ...updates } : item)
    if (field === 'equipment' && updates.equipped === true) {
      const selected = items.find(item => item.id === id)
      const selectedSlot = armorSlot(selected)
      if (selectedSlot) {
        items = items.map(item => item.id !== id && armorSlot(item) === selectedSlot ? { ...item, equipped: false } : item)
      }
    }
    return withAutomaticArmorClass({ ...c, [field]: items, meta: { ...c.meta, updatedAt: Date.now() } })
  })
}

export function exportCharacterJson(char) {
  const output = exportSheet(char, get(customLibrary), srdAttribution)
  const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${(char.name || 'character').replace(/\s+/g, '_')}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function importCharacterJson(jsonString) {
  const current = get(customLibrary)
  const result = importSheet(JSON.parse(jsonString), current)
  if (!result) return null
  const next = applyLibrary(result.sheet, result.library)
  if (result.library !== current) await replaceLibrary(result.library)
  character.set({ ...next, meta: { ...next.meta, updatedAt: Date.now() } })
  return { conflicts: result.conflicts }
}
