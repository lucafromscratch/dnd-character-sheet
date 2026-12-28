import { v4 as uuid } from 'uuid'
import { read, transaction } from './data/browserStorage.js'
import { normalizeGrid } from './battleGrid.js'

// Maps, creature templates and encounters each own a key range. Revision
// checks happen inside the same transaction as the write, including deletion.
export class MapConflict extends Error {}

function collection(prefix, field) {
  function get(id, store) {
    const lookup = archive => read(archive.get(prefix + id))
    return store ? lookup(store) : transaction(['archive'], 'readonly', ({ archive }) => lookup(archive))
  }
  async function recordsIn(archive) {
    const records = await read(archive.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')))
    return records.sort((a, b) => b.updatedAt - a.updatedAt)
  }
  const list = () => transaction(['archive'], 'readonly', ({ archive }) => recordsIn(archive))
  function addCopy(archive, row) {
    const id = uuid()
    archive.add({ id, [field]: row[field], revision: uuid(), updatedAt: row.updatedAt }, prefix + id)
  }
  function write(value, original, updateLink) {
    const id = original?.id ?? uuid()
    const key = prefix + id
    // A personal sheet link and the encounter that uses it must commit together.
    return transaction(updateLink ? ['archive', 'characters'] : ['archive'], 'readwrite', async db => {
      const { archive } = db
      const stored = await read(archive.get(key))
      if (stored?.revision !== original?.revision) throw new MapConflict()
      if (updateLink) await updateLink(db)
      if (value === null) {
        archive.delete(key)
        return
      }
      const record = { id, [field]: value, revision: uuid(), updatedAt: Date.now() }
      archive.put(record, key)
      return record
    })
  }
  return { get, list, recordsIn, addCopy, save: write, remove: record => write(null, record) }
}

const maps = collection('masterMap:', 'grid')
export const encounters = collection('masterEncounter:', 'encounter')
export const monsters = collection('masterMonster:', 'creature')
export const listMaps = maps.list
export const deleteMap = maps.remove

// Read one consistent snapshot even if a different tab is editing a session.
export function masterLibrary() {
  return transaction(['archive'], 'readonly', ({ archive }) => masterLibraryIn(archive))
}

export function masterLibraryIn(archive) {
  return Promise.all([maps.recordsIn(archive), encounters.recordsIn(archive), monsters.recordsIn(archive)])
}

export function addMasterCopies(data) {
  return transaction(['archive'], 'readwrite', ({ archive }) => addMasterCopiesIn(archive, data))
}

export function addMasterCopiesIn(archive, data) {
  for (const row of data.maps) maps.addCopy(archive, row)
  for (const row of data.monsters) monsters.addCopy(archive, row)
  for (const row of data.encounters) encounters.addCopy(archive, row)
}

export function saveMap(grid, original = null) {
  const clean = normalizeGrid(grid)
  if (!clean?.name?.trim() || (grid.background && !clean.background)) throw new Error('Invalid map')
  clean.name = clean.name.trim()
  return maps.save(clean, original)
}
