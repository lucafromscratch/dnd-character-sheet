import { v4 as uuid } from 'uuid'
import { get, writable } from 'svelte/store'
import { abilityMod } from '../lib/dndCalc.js'
import { languagesOf } from '../lib/proficiencies.js'
import { armorRecord, releaseHandsPatch, removeEquipmentPatch } from '../lib/sheetEntries.js'
import { calculateCharacterArmorClass } from '../lib/armorClass.js'
import { withCatalogReferences } from '../lib/characterCatalog.js'
import { defaultCharacter } from '../lib/characterModel.js'
import { prepareSheet } from '../lib/characterTransfer.js'
import { customLibrary } from './customLibrary.js'
import {
  applyLibrary, archiveProblem, archiveRows, changeArchive, commitImports, copySheet, exportCharacterJson,
  normalizeCharacter, publish, recentCharacters, refreshArchive, requireArchive, restoreCharacter, startArchive, watchArchive,
} from './archive.js'
import {
  CharacterConflict, clearPending, fetchCharacter, idOf, keepPending, leaveCharacter, recordFor, saveRecords,
} from '../lib/characterArchive.js'

export { defaultCharacter, normalizeCharacter, exportCharacterJson, recentCharacters }
export const character = writable(null)
export const saveStatus = writable('saved')

const withAutomaticArmorClass = value => value?.acMode === 'automatic'
  ? { ...value, ac: calculateCharacterArmorClass(value) }
  : value

const armorSlot = item => {
  const record = armorRecord(item)
  if (!record) return null
  return record.category === 'shields' ? 'shield' : 'body'
}

let revision = null
let loading = false
let pending
let writing
let running
let failed = false
let recoveryWritten = false

function display(value, version) {
  loading = true
  revision = version
  character.set(value)
  loading = false
}

const initial = await startArchive()
if (initial) {
  try {
    display(await restoreCharacter(initial.sheet), initial.revision)
  } catch {
    archiveProblem.set('legacyWarning')
  }
}

function rememberPending() {
  if (!pending) return true
  try {
    keepPending(pending, revision, writing?.revision)
    recoveryWritten = true
    return true
  } catch { return false }
}

// One writer per tab. Edits arriving during a commit are coalesced and always
// compare against the revision that actually committed, never a UI timestamp.
async function drain() {
  try {
    requireArchive()
    while (pending) {
      writing = pending
      const id = idOf(writing)
      const [row] = await saveRecords([{ record: writing, expected: revision }], { active: id })
      revision = row.revision
      publish([row])
      if (pending === writing) {
        pending = null
        if (writing.image) display({ ...get(character), portraitKey: row.sheet.portraitKey }, revision)
      }
    }
    if (recoveryWritten) clearPending()
    recoveryWritten = false
    saveStatus.set('saved')
    return true
  } catch (error) {
    failed = true
    saveStatus.set(error instanceof CharacterConflict ? 'conflict'
      : error?.name === 'QuotaExceededError' ? 'quota' : 'failed')
    return false
  } finally {
    writing = null
  }
}

export function flushCharacterSave() {
  if (running) return running
  if (!pending || failed) return Promise.resolve(!failed)
  saveStatus.set('saving')
  running = drain().finally(() => { running = null })
  return running
}

export function retrySave() {
  failed = false
  return flushCharacterSave()
}

export async function saveAsCopy(name) {
  const current = get(character)
  if (!current || running || !failed) return false
  // A concurrent replacement could have removed the former original.
  const copy = copySheet(current, name)
  if (copy.portraitOriginal) delete copy.portraitKey
  revision = null
  failed = false
  character.set(copy)
  return flushCharacterSave()
}

let first = true
character.subscribe(value => {
  if (first) { first = false; return }
  if (loading) return
  if (!value) {
    revision = null
    return
  }
  pending = recordFor(withCatalogReferences(value))
  if (!failed) void flushCharacterSave()
})

let library = get(customLibrary)
customLibrary.subscribe(next => {
  if (library === next) return
  library = next
  const current = get(character)
  if (current) character.set(applyLibrary(current, next))
})

export function canSyncCharacter(id, expected) {
  return get(character)?.meta.id !== id || (!pending && !failed && revision === expected)
}

export function publishTableChange({ row, previous }) {
  if (get(character)?.meta.id === idOf(row) && canSyncCharacter(idOf(row), previous)) {
    display({ ...get(character), ...row.sheet }, row.revision)
  }
  publish([row], [], true)
}

// A table can run in a second tab beside an open sheet. Only reload a
// clean editor. Normal manual edits still follow the conflict workflow.
let tableRead = 0
watchArchive(async event => {
  const current = get(character)
  const table = event.data?.table
  const ids = table ?? event.data
  if (!current) return refreshArchive(Array.isArray(ids) ? ids : undefined)
  if (!Array.isArray(table) || !table.includes(current.meta.id) || pending || failed) return
  const request = ++tableRead
  let row
  try { row = await fetchCharacter(current.meta.id) }
  catch { archiveProblem.set('unavailable'); return }
  if (request === tableRead && row && !row.trashedAt && row.revision !== revision &&
      current === get(character) && !pending && !failed) {
    display({ ...current, ...row.sheet }, row.revision)
  }
})
window.addEventListener('pagehide', rememberPending)
window.addEventListener('beforeunload', event => {
  if (pending && (failed || !rememberPending())) {
    event.preventDefault()
    event.returnValue = true
  }
})

export async function openRecentCharacter(item) {
  if (get(character)) return
  const row = get(archiveRows).find(entry => idOf(entry) === item.meta.id)
  if (!row || row.trashedAt) throw new CharacterConflict()
  const opened = await changeArchive(row, 'open')
  const restored = await restoreCharacter(opened.sheet)
  if (!get(character)) display(restored, opened.revision)
}

// The caller must explicitly confirm discarding a failed edit.
export async function closeCharacter(discard = false) {
  const current = get(character)
  if (!current) return true
  if (!await flushCharacterSave() && !discard) return false
  try {
    await leaveCharacter(current.meta.id)
  } catch {
    if (!discard) return false
  }
  if (current.meta.id !== get(character)?.meta.id || (pending && !discard)) return false
  pending = null
  failed = false
  if (recoveryWritten) clearPending()
  recoveryWritten = false
  display(null, null)
  saveStatus.set('saved')
  await refreshArchive()
  return true
}

export function createBlankCharacter() {
  if (!get(character)) character.set(defaultCharacter())
}

// Every edit or table refresh replaces the sheet object. A delayed confirmation
// must still refer to that exact snapshot, even before IndexedDB has committed.
export function updateCharacter(updates, expected) {
  const c = get(character)
  if (!c || (expected !== undefined && expected !== c) || !updates || !Object.keys(updates).length) return false
  const next = { ...c, ...updates, meta: { ...c.meta, updatedAt: Date.now() } }
  // A proficiency removed in the editor and later re-added is a manual
  // choice. Class changes supply their own updated grant records.
  if (!updates.classGrants && c.classGrants?.length) {
    for (const field of ['armorProficiencies', 'weaponProficiencies', 'weaponMasteries', 'toolProficiencies', 'languages']) {
      if (updates[field] == null || updates[field] === c[field]) continue
      const key = value => field === 'languages' ? value.toLowerCase() : value
      const values = field === 'languages' ? languagesOf(updates.languages) : updates[field]
      const kept = new Set(values.map(key))
      next.classGrants = next.classGrants.map(row => row[field]
        ? { ...row, [field]: row[field].filter(id => kept.has(key(id))) } : row)
    }
  }
  character.set(withAutomaticArmorClass(next))
  return true
}

export async function savePortrait(portrait, portraitOriginal = '', portraitFrame = null) {
  const previous = get(character)
  if (!previous) return false
  const portraitKey = portraitOriginal && portraitOriginal === previous.portraitOriginal ? previous.portraitKey : undefined
  updateCharacter({ portrait, portraitOriginal, portraitFrame, portraitKey })
  return retrySave()
}

/** Update a nested field by dot-path, e.g. 'hp.current' or 'abilities.str'. */
export function updateField(path, value) {
  character.update(c => {
    if (!c) return c
    const parts = path.split('.')
    // Copy only the edited path. Other branches can be shared with the
    // previous snapshot, including a save still waiting for IndexedDB.
    const next = { ...c, meta: { ...c.meta } }
    let target = next
    for (const key of parts.slice(0, -1)) {
      const branch = target[key]
      target[key] = Array.isArray(branch) ? [...branch] : { ...branch }
      target = target[key]
    }
    target[parts[parts.length - 1]] = value

    // A manually entered score replaces the entire previous total, including
    // any ASI. Later increases can still be attributed to their own class.
    const [field, id] = parts
    if (field === 'abilities' && value !== c.abilities[id]) {
      next.classGrants = (c.classGrants ?? []).map(row => {
        if (row.abilities?.[id] == null) return row
        const { [id]: removed, ...abilities } = row.abilities
        return { ...row, abilities }
      })
      next.features = c.features.map(feature => {
        if (!feature.acquired || feature.benefits?.ability !== id) return feature
        const { increase, ...acquired } = feature.acquired
        return { ...feature, acquired }
      })
    }
    if (field === 'savingThrowProfs' && value !== c.savingThrowProfs[id]) {
      next.classGrants = (c.classGrants ?? []).map(row => row.savingThrowProfs?.includes(id)
        ? { ...row, savingThrowProfs: row.savingThrowProfs.filter(key => key !== id) } : row)
    }

    // Constitution modifier changes adjust maximum HP for every level already gained.
    if (path === 'abilities.con') {
      const conDelta = abilityMod(Number(value)) - abilityMod(Number(c.abilities.con))
      const levels = (c.classes || []).reduce((sum, entry) => sum + entry.level, 0)
      if (conDelta !== 0 && levels > 0) {
        const hpDelta = conDelta * levels
        const max = Math.max(1, c.hp.max + hpDelta)
        next.hp = { ...c.hp, max, current: Math.min(max, Math.max(0, c.hp.current)) }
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
  const c = get(character)
  if (!c) return
  const patch = field === 'equipment' ? removeEquipmentPatch(c, id) : {
    [field]: c[field].filter(i => i.id !== id),
    ...(field === 'attacks' && releaseHandsPatch(c, field, { id })),
  }
  updateCharacter(patch, c)
}

export function updateArrayItem(field, id, updates) {
  const c = get(character)
  const selected = c?.[field].find(item => item.id === id)
  if (!selected) return
  const changed = { ...selected, ...updates }
  let items = c[field].map(item => item.id === id ? { ...item, ...updates } : item)
  if (field === 'equipment' && updates.equipped === true) {
    const selectedSlot = armorSlot(changed)
    if (selectedSlot) {
      items = items.map(item => item.id !== id && armorSlot(item) === selectedSlot ? { ...item, equipped: false } : item)
    }
  }
  const hands = field === 'equipment' && updates.qty != null ? releaseHandsPatch(c, field, selected, updates.qty) : {}
  updateCharacter({ [field]: items, ...hands }, c)
}

export async function importCharacterJson(json, choose, copyName = name => name, confirmRepairs) {
  const input = typeof json === 'string' ? JSON.parse(json) : json
  const current = get(customLibrary)
  const result = prepareSheet(input, current)
  if (!result.sheet || (result.repairs.length && !confirmRepairs)) return null
  const original = get(character)
  if (result.repairs.length && !await confirmRepairs(result.repairs)) return { cancelled: true }
  if (!await flushCharacterSave()) throw new CharacterConflict()
  let next = applyLibrary(result.sheet, result.library)
  const existing = await fetchCharacter(next.meta.id)
  let expected = null
  if (existing) {
    const decision = choose ? await choose(existing, next) : 'copy'
    if (decision === 'replace') expected = existing.revision
    else if (decision === 'copy') next = copySheet(next, copyName(next.name))
    else return { cancelled: true }
  }
  if (current !== get(customLibrary) || original !== get(character)) throw new CharacterConflict()
  next = { ...next, meta: { ...next.meta, updatedAt: Date.now() } }
  const record = recordFor(next)
  const changes = []
  if (expected !== null) {
    // Keep the previous version recoverable. Both writes and the revision
    // check share one transaction, including references to the original photo.
    const previous = recordFor(copySheet(existing.sheet, existing.sheet.name))
    previous.trashedAt = Date.now()
    changes.push({ record: previous, expected: null })
  }
  changes.push({ record, expected })
  const rows = await commitImports(changes, result.library, next.meta.id)
  const row = rows.at(-1)
  if (record.image) next.portraitKey = row.sheet.portraitKey
  display(next, row.revision)
  return { conflicts: result.conflicts }
}
