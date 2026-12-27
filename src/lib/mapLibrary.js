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
  async function list() {
    const records = await transaction(['archive'], 'readonly', ({ archive }) =>
      read(archive.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))))
    return records.sort((a, b) => b.updatedAt - a.updatedAt)
  }
  function write(value, original) {
    const id = original?.id ?? uuid()
    const key = prefix + id
    return transaction(['archive'], 'readwrite', async ({ archive }) => {
      const stored = await read(archive.get(key))
      if (stored?.revision !== original?.revision) throw new MapConflict()
      if (value === null) {
        archive.delete(key)
        return
      }
      const record = { id, [field]: value, revision: uuid(), updatedAt: Date.now() }
      archive.put(record, key)
      return record
    })
  }
  return { get, list, save: write, remove: record => write(null, record) }
}

const maps = collection('masterMap:', 'grid')
export const encounters = collection('masterEncounter:', 'encounter')
export const monsters = collection('masterMonster:', 'creature')
export const listMaps = maps.list
export const deleteMap = maps.remove

export function saveMap(grid, original = null) {
  const clean = normalizeGrid(grid)
  if (!clean?.name?.trim() || (grid.background && !clean.background)) throw new Error('Invalid map')
  clean.name = clean.name.trim()
  return maps.save(clean, original)
}
