import { v4 as uuid } from 'uuid'
import { read, transaction } from './data/browserStorage.js'
import { indexCharacter, thumbnailKey } from './data/archiveIndex.js'
import { putCustom } from './data/packageStorage.js'
import { isStoredSheet } from './characterTransfer.js'
import { isPortraitOriginal } from './portrait.js'

const stores = ['characters', 'characterCards', 'characterOriginals', 'archive']
const currentKey = 'dnd-character-sheet.character.v1'
const recentKey = 'dnd-character-sheet.recent-characters.v1'
const recoveryPrefix = 'dnd-character-sheet.pending.v2.'
export class CharacterConflict extends Error {}
export const idOf = row => row.sheet.meta.id
export const validId = id => typeof id === 'string' && id.trim().length > 0
const order = (a, b) => b.opened - a.opened

export function legacyFiles() {
  const drafts = pendingKeys().map(key => localStorage.getItem(key))
  return { current: localStorage.getItem(currentKey), recent: localStorage.getItem(recentKey), drafts }
}

// Never rewrite either v1 value. One malformed file must not hide the other.
// The active copy wins the original ID, divergent snapshots get independent IDs.
export function legacyArchive() {
  const rows = []
  const seen = new Map()
  let warning = false
  let blocked = false
  let active = null
  function parse(key) {
    try {
      const value = localStorage.getItem(key)
      if (value != null) return JSON.parse(value)
    } catch (error) {
      warning = true
      if (!(error instanceof SyntaxError)) blocked = true
    }
  }
  function include(sheet, current = false) {
    // Older builds sometimes persisted an imported diary inside a real sheet.
    // Preserve both the character fields and the campaign in the legacy notes slot.
    if (sheet?.format === 'dnd-campaign-notes' && sheet.meta && sheet.hp && sheet.notes?.entries) {
      const { format, notes, ...fields } = sheet
      sheet = { ...fields, notes: '', notesData: notes }
      warning = true
    }
    if (!isStoredSheet(sheet)) {
      warning = true
      return
    }
    const original = sheet.meta?.id ?? sheet.id
    let id = validId(original) ? original : Number.isSafeInteger(original) ? String(original) : uuid()
    const signature = JSON.stringify(sheet)
    const signatures = seen.get(id) ?? new Set()
    if (signatures.has(signature)) return
    const recovered = signatures.size > 0
    seen.set(id, signatures.add(signature))
    if (recovered) id = uuid()
    if (current) active = id
    rows.push({
      sheet: { ...sheet, meta: { ...sheet.meta, id } },
      opened: current ? Date.now() : Number(sheet.meta?.updatedAt) || 0,
      revision: uuid(), recovered,
    })
  }
  const current = parse(currentKey)
  const recent = parse(recentKey)
  if (current != null) include(current, true)
  if (Array.isArray(recent)) recent.forEach(sheet => include(sheet))
  else if (recent != null) warning = true
  return { rows: rows.sort(order), active, warning, blocked }
}

// Originals are immutable. Duplication can share one until its last reference
// disappears. The legacy portrait store is never modified.
async function release(db, key) {
  if (key && !await read(db.characters.index('portrait').count(key))) db.characterOriginals.delete(key)
}

export function recordFor(value, revision = uuid(), opened = Date.now()) {
  const { portraitOriginal, ...sheet } = value
  const record = { sheet, revision, opened }
  if (portraitOriginal && !sheet.portraitKey) {
    sheet.portraitKey = uuid()
    record.image = portraitOriginal
  }
  return record
}

async function write(db, record, previous) {
  const { image, ...row } = record
  if (image) db.characterOriginals.add(image, row.sheet.portraitKey)
  if (previous) db.characters.put(row)
  else db.characters.add(row)
  indexCharacter(db, row, previous)
  const old = previous?.sheet.portraitKey
  if (old && old !== row.sheet.portraitKey) await release(db, old)
  return row
}

async function checked(store, id, revision) {
  const previous = await read(store.get(id))
  if ((previous?.revision ?? null) !== revision) throw new CharacterConflict()
  return previous
}

// Atomic for a single edit, an explicitly confirmed replacement or an entire
// archive import. Metadata and originals cannot outlive an aborted operation.
export function saveRecords(changes, { active, library } = {}) {
  return transaction(library ? [...stores, 'catalog'] : stores, 'readwrite', async db => {
    const rows = await saveRecordsIn(db, changes)
    if (library) await putCustom(db.catalog, library.revision, library.library)
    if (active) db.archive.put(active, 'active')
    return rows
  })
}

export async function saveRecordsIn(db, changes) {
  const rows = []
  for (const { record, expected, source } of changes) {
    if (source) await checked(db.characterCards, idOf(source), source.revision)
    // The card is updated under the same lock as the sheet. No need to
    // deserialize the previous biography, inventory or battle map to save.
    const previous = await checked(db.characterCards, idOf(record), expected)
    if (previous?.hasPortrait && record.sheet.portrait) {
      previous.sheet.portrait = await read(db.archive.get(thumbnailKey(idOf(record))))
    }
    rows.push(await write(db, record, previous))
  }
  return rows
}

export function listCharacters() {
  return transaction(['characters'], 'readonly', async db => (await read(db.characters.getAll())).sort(order))
}

export function listCards(ids) {
  return transaction(['characterCards'], 'readonly', async ({ characterCards }) => {
    const rows = ids
      ? await Promise.all(ids.map(id => read(characterCards.get(id))))
      : await read(characterCards.getAll())
    return rows.filter(Boolean).sort(order)
  })
}

export function readThumbnail(id) {
  return transaction(['archive'], 'readonly', ({ archive }) => read(archive.get(thumbnailKey(id))))
}

export function fetchCharacter(id) {
  return transaction(['characters'], 'readonly', db => read(db.characters.get(id)))
}

export async function fullCharacter(card) {
  const row = card && await fetchCharacter(idOf(card))
  if (!row || row.revision !== card.revision) throw new CharacterConflict()
  return row
}

export function editRecord(row, action) {
  return transaction(stores, 'readwrite', async db => {
    const id = idOf(row)
    const previous = await checked(db.characters, id, row.revision)
    const next = { ...previous }
    if (action === 'open' && !next.trashedAt) {
      next.opened = Date.now()
      next.hidden = false
      db.archive.put(id, 'active')
    } else if (action === 'hide') {
      next.hidden = true
    } else if (action === 'trash' || action === 'restore') {
      next.revision = uuid()
      next.trashedAt = action === 'trash' ? Date.now() : null
      next.hidden = false
      if (action === 'restore') next.opened = Date.now()
      if (await read(db.archive.get('active')) === id) db.archive.delete('active')
    } else if (action === 'delete' && next.trashedAt) {
      db.characters.delete(id)
      db.characterCards.delete(id)
      db.archive.delete(thumbnailKey(id))
      await release(db, next.sheet.portraitKey)
      return null
    } else throw new CharacterConflict()
    db.characters.put(next)
    indexCharacter(db, next, previous)
    return next
  })
}

export function leaveCharacter(id) {
  return transaction(['archive'], 'readwrite', async db => {
    if (await read(db.archive.get('active')) === id) db.archive.delete('active')
  })
}

// A browser may cancel a pending IndexedDB transaction during pagehide.
// Retain a synchronous last edit only while a write is unfinished. Each
// document has a private key, so another tab can never overwrite its draft.
export const recoveryKey = recoveryPrefix + uuid()
export function keepPending(record, expected, writing) {
  localStorage.setItem(recoveryKey, JSON.stringify({ record, expected, writing }))
}

export function clearPending(key = recoveryKey) {
  try { localStorage.removeItem(key) } catch { /* storage disabled */ }
}

function pendingKeys() {
  const keys = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(recoveryPrefix)) keys.push(key)
    }
  } catch { /* the main archive is still available */ }
  return keys
}

async function recover(db, key) {
  const raw = localStorage.getItem(key)
  if (!raw) return
  const { record, expected, writing } = JSON.parse(raw) ?? {}
  if (!isStoredSheet(record?.sheet) || !validId(record.sheet.meta?.id) || !validId(record.revision) ||
      (expected !== null && !validId(expected)) || (writing != null && !validId(writing)) ||
      (record.image && !isPortraitOriginal(record.image))) throw new SyntaxError('Invalid recovery record')
  const id = idOf(record)
  const previous = await read(db.characters.get(id))
  if (previous?.revision !== record.revision) {
    const revision = previous?.revision ?? null
    if (revision !== expected && (!writing || revision !== writing)) {
      // A newer edit, trash or deletion in another tab must never be undone.
      record.sheet.meta.id = record.revision
      record.recovered = true
      if (await read(db.characters.get(idOf(record)))) return raw
    }
    // A canceled transaction may already have stored the same image key.
    if (record.image) record.sheet.portraitKey = uuid()
    await write(db, record, record.recovered ? null : previous)
    if (!record.recovered) db.archive.put(id, 'active')
  }
  return raw
}

export async function initializeArchive() {
  const cleanup = []
  let warning = await transaction(stores, 'readwrite', async db => {
    let migration = await read(db.archive.get('migration'))
    if (!migration) {
      const legacy = legacyArchive()
      if (legacy.blocked) throw new Error('Cannot read legacy saves')
      for (const row of legacy.rows) {
        const { portraitOriginal } = row.sheet
        if (isPortraitOriginal(portraitOriginal) && !row.sheet.portraitKey) {
          const key = uuid()
          db.characterOriginals.add(portraitOriginal, key)
          row.sheet.portraitKey = key
          delete row.sheet.portraitOriginal
        }
        db.characters.add(row)
        indexCharacter(db, row)
      }
      if (legacy.active) db.archive.put(legacy.active, 'active')
      migration = { warning: legacy.warning, count: legacy.rows.length }
      db.archive.add(migration, 'migration')
      if (await read(db.characters.count()) !== migration.count) throw new Error('Incomplete migration')
    }
    return migration.warning
  })
  for (const key of pendingKeys()) {
    // A single unreadable or oversized draft cannot block the rest of the archive.
    try {
      const raw = await transaction(stores, 'readwrite', db => recover(db, key))
      if (raw) cleanup.push([key, raw])
    } catch { warning = true }
  }
  const archive = await transaction(['characters', 'characterCards', 'archive'], 'readonly', async db => {
    const rows = (await read(db.characterCards.getAll())).sort(order)
    const active = await read(db.archive.get('active'))
    const index = rows.findIndex(row => idOf(row) === active && !row.trashedAt)
    if (index >= 0) rows[index] = await read(db.characters.get(active))
    return { rows, active, warning }
  })
  for (const [key, raw] of cleanup) {
    try { if (localStorage.getItem(key) === raw) clearPending(key) } catch { /* keep the recovery copy */ }
  }
  return archive
}
