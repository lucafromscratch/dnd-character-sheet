import srdAttribution from '../../public/ATTRIBUTION.txt?raw'
import { v4 as uuid } from 'uuid'
import { derived, get, writable } from 'svelte/store'
import { CharacterConflict, editRecord, fullCharacter, idOf, initializeArchive, legacyArchive, listCards, listCharacters, recordFor, saveRecords } from '../lib/characterArchive.js'
import { characterCard } from '../lib/data/archiveIndex.js'
import { normalizeCharacter as normalizeSheet } from '../lib/characterModel.js'
import { calculateCharacterArmorClass } from '../lib/armorClass.js'
import { syncCustomCharacter } from '../lib/customContent.js'
import { exportSheet, prepareSheet } from '../lib/characterTransfer.js'
import { migrateLegacyCharacter } from '../lib/legacyMigration.js'
import { readOriginal } from '../lib/portraitStorage.js'
import { customLibrary, prepareLibrary } from './customLibrary.js'

export const archiveProblem = writable('')
export const archiveRows = writable([])
export const recentRows = derived(archiveRows, rows =>
  rows.filter(row => !row.trashedAt && !row.hidden).slice(0, 8))
export const recentCharacters = derived(recentRows, rows => rows.map(row => migrateLegacyCharacter(row.sheet)))

export async function startArchive() {
  try {
    const { rows, active, warning } = await initializeArchive()
    const current = rows.find(row => idOf(row) === active && !row.trashedAt)
    archiveRows.set(current ? rows.map(row => row === current ? characterCard(row) : row) : rows)
    archiveProblem.set(warning ? 'legacyWarning' : '')
    return current
  } catch {
    // Never present a fallback snapshot as the current, writable archive.
    archiveProblem.set('unavailable')
    // A later read failure can also mark the archive unavailable. Only
    // these fallback rows still contain a complete sheet for offline export.
    archiveRows.set(legacyArchive().rows.map(row => ({ ...row, legacySnapshot: true })))
  }
}

export function requireArchive() {
  if (get(archiveProblem) === 'unavailable') throw new Error('Archive unavailable')
}

let scan
const requests = new Map()
let channel

function mergeCards(rows, changed) {
  archiveRows.update(old => [...rows, ...old.filter(row => !changed.has(idOf(row)))].sort((a, b) => b.opened - a.opened))
}

// A focus refresh covers missed notifications. Protect IDs updated after
// that scan began, including deletions, and order partial reads per ID.
export async function refreshArchive(ids) {
  const keys = ids && [...new Set(ids)]
  const request = new Set()
  if (keys) {
    for (const id of keys) {
      scan?.add(id)
      requests.set(id, request)
    }
  } else {
    scan = request
    requests.clear()
  }
  try {
    requireArchive()
    const rows = await listCards(keys)
    if (keys) {
      const changed = new Set(keys.filter(id => requests.get(id) === request))
      if (!changed.size) return
      const fresh = rows.filter(row => changed.has(idOf(row)))
      mergeCards(fresh, changed)
      return fresh
    }
    if (scan !== request) return
    if (!request.size) archiveRows.set(rows)
    else archiveRows.update(old => [
      ...rows.filter(row => !request.has(idOf(row))), ...old.filter(row => request.has(idOf(row))),
    ].sort((a, b) => b.opened - a.opened))
    return rows
  } catch {
    if (scan === request || keys?.some(id => requests.get(id) === request)) archiveProblem.set('unavailable')
  } finally {
    if (scan === request) scan = null
    if (keys) for (const id of keys) if (requests.get(id) === request) requests.delete(id)
  }
}

// Notify other windows only after commit. Revision checks also work in
// browsers without BroadcastChannel, including background tabs.
export function watchArchive(onChange) {
  try {
    if (typeof window.BroadcastChannel === 'function') {
      channel = new window.BroadcastChannel('dnd-character-sheet.archive')
      channel.onmessage = onChange
    }
  } catch { /* use the focus listener when messaging is restricted */ }
  window.addEventListener('focus', onChange)
  window.addEventListener('pageshow', onChange)
}

export function publish(rows, removed = [], fromTable = false) {
  const changed = new Set([...removed, ...rows.map(idOf)])
  for (const id of changed) {
    scan?.add(id)
    requests.delete(id)
  }
  mergeCards(rows.map(row => {
    const card = characterCard(row)
    // Reuse a single editor's crop, but never retain a whole backup's images.
    if (rows.length === 1 && row.sheet.portrait) card.sheet.portrait = row.sheet.portrait
    return card
  }), changed)
  channel?.postMessage(fromTable ? { table: [...changed] } : [...changed])
}

export function applyLibrary(value, library) {
  if (!value) return null
  const next = syncCustomCharacter(value, library)
  if (next.acMode === 'automatic' && next.equipment.some(item => item?.customRef && item.equipped)) {
    next.ac = calculateCharacterArmorClass(next)
  }
  return next
}

export function normalizeCharacter(value) {
  return applyLibrary(normalizeSheet(value), get(customLibrary))
}

export async function restoreCharacter(saved) {
  let original = saved.portraitOriginal
  if (saved.portraitKey) {
    try { original = await readOriginal(saved.portraitKey) ?? original } catch { /* use crop */ }
  }
  const sheet = normalizeCharacter({ ...saved, portraitOriginal: original })
  if (!sheet) throw new Error('Invalid character')
  if (saved.portraitKey) {
    sheet.portraitKey = saved.portraitKey
    if (!sheet.portraitOriginal) sheet.portraitFrame = saved.portraitFrame
  }
  return sheet
}

export function copySheet(sheet, name) {
  const now = Date.now()
  return { ...sheet, name, meta: { ...sheet.meta, id: uuid(), createdAt: now, updatedAt: now } }
}

export async function changeArchive(row, action, name) {
  requireArchive()
  if (action === 'duplicate') {
    const copy = recordFor(copySheet((await fullCharacter(row)).sheet, name))
    const result = await saveRecords([{ record: copy, expected: null, source: row }])
    publish(result)
    return result[0]
  }
  const next = await editRecord(row, action)
  publish(next ? [next] : [], [idOf(row)])
  return next
}

export function downloadJson(value, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function exportCharacterJson(char) {
  downloadJson(exportSheet(char, get(customLibrary), srdAttribution), (char.name || 'character').replace(/\s+/g, '_') + '.json')
}

export const archiveFormat = 'dnd-character-archive'
export async function archiveBackup(allowMissing = () => false) {
  requireArchive()
  const rows = await listCharacters()
  const characters = []
  const missing = []
  const library = get(customLibrary)
  for (const { sheet, trashedAt, opened, hidden } of rows) {
    const restored = await restoreCharacter(sheet)
    if (sheet.portraitKey && !restored.portraitOriginal) missing.push(sheet.name)
    characters.push({ sheet: exportSheet(restored, library, srdAttribution), trashedAt, opened, hidden })
  }
  if (missing.length && !await allowMissing(missing)) return null
  return { format: archiveFormat, version: 1, exportedAt: new Date().toISOString(), characters }
}

export async function commitImports(changes, next, active) {
  requireArchive()
  const library = next === get(customLibrary) ? null : prepareLibrary(next)
  const rows = await saveRecords(changes, { active, library })
  library?.publish()
  publish(rows)
  return rows
}

// A backup is always additive. Reusing the sheet importer preserves per-sheet
// model conflicts while all rows (including the trash) commit together.
export async function restoreBackup(input, copyName, confirmRepairs) {
  if (input?.format !== archiveFormat || input.version !== 1 || !Array.isArray(input.characters) ||
      !input.characters.length) throw new SyntaxError('Invalid archive')
  const ids = new Set((await listCards()).map(idOf))
  const changes = []
  const original = get(customLibrary)
  let library = original
  const repairs = []
  for (const item of input.characters) {
    const result = prepareSheet(item?.sheet, library)
    const prefix = 'characters.' + changes.length + '.sheet.'
    if (!result.sheet || (result.repairs.length && !confirmRepairs)) {
      const error = new SyntaxError('Invalid character')
      const field = result.invalid ?? result.repairs[0].field
      if (field) error.field = prefix + field
      throw error
    }
    for (const change of result.repairs) repairs.push({ ...change, field: prefix + change.field })
    library = result.library
    let sheet = applyLibrary(result.sheet, library)
    if (ids.has(sheet.meta.id)) sheet = copySheet(sheet, copyName(sheet.name))
    ids.add(sheet.meta.id)
    const record = recordFor(sheet)
    if (Number.isFinite(item.opened)) record.opened = item.opened
    if (Number.isFinite(item.trashedAt)) record.trashedAt = item.trashedAt
    record.hidden = item.hidden === true
    changes.push({ record, expected: null })
  }
  if (repairs.length && !await confirmRepairs(repairs)) return null
  if (original !== get(customLibrary)) throw new CharacterConflict()
  return commitImports(changes, library)
}
