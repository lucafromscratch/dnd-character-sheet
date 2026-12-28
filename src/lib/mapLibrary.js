// @ts-check
/** @import { MasterEntry, MasterPayload, MasterRecord, MapCard, BattleGrid } from './models' */
/** @typedef {Pick<MasterEntry, 'id' | 'revision'>} Revision */
/** @typedef {{maps: Copy<'grid'>[], monsters: Copy<'creature'>[], encounters: Copy<'encounter'>[]}} Library */
/** @template {keyof MasterPayload} K
 * @typedef {Pick<MasterPayload, K> & {updatedAt: number}} Copy
 */
import { v4 as uuid } from 'uuid'
import { read, transaction } from './data/browserStorage.js'
import { encounterCards, indexMaster, mapCards } from './data/archiveIndex.js'
import { normalizeGrid } from './battleGrid.js'

// Maps, creature templates and encounters each own a key range. Revision
// checks happen inside the same transaction as the write, including deletion.
export class MapConflict extends Error {}

/** @param {IDBObjectStore} archive
 * @param {string} prefix
 */
async function listIn(archive, prefix) {
  const records = await read(archive.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')))
  return records.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** @template {keyof MasterPayload} K
 * @param {string} prefix
 * @param {K} field
 * @param {string} [cards]
 */
function collection(prefix, field, cards) {
  /** @param {string} id
   * @param {IDBObjectStore} [store]
   * @returns {Promise<MasterRecord<K> | undefined>}
   */
  function get(id, store) {
    /** @param {IDBObjectStore} archive */
    const lookup = archive => read(archive.get(prefix + id))
    return store ? lookup(store) : transaction(['archive'], 'readonly', ({ archive }) => lookup(archive))
  }
  /** @param {IDBObjectStore} archive
   * @returns {Promise<MasterRecord<K>[]>}
   */
  const recordsIn = archive => listIn(archive, prefix)
  const list = () => transaction(['archive'], 'readonly', ({ archive }) => recordsIn(archive))
  /** @param {IDBObjectStore} archive
   * @param {Copy<K>} row
   */
  function addCopy(archive, row) {
    const id = uuid()
    const record = { id, [field]: row[field], revision: uuid(), updatedAt: row.updatedAt }
    archive.add(record, prefix + id)
    if (cards) indexMaster(archive, record)
  }
  /** @param {MasterPayload[K] | null} value
   * @param {Revision | null} [original]
   * @param {(db: Record<'archive' | 'characters', IDBObjectStore>) => Promise<void>} [updateLink]
   */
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
        if (cards) archive.delete(cards + id)
        return null
      }
      const payload = /** @type {Pick<MasterPayload, K>} */ ({ [field]: value })
      const record = { id, ...payload, revision: uuid(), updatedAt: Date.now() }
      archive.put(record, key)
      if (cards) indexMaster(archive, record)
      return record
    })
  }
  /** @param {Revision} record */
  const remove = record => write(null, record)
  return { get, list, recordsIn, addCopy, save: write, remove }
}

const maps = collection('masterMap:', 'grid', mapCards)
export const encounters = collection('masterEncounter:', 'encounter', encounterCards)
export const monsters = collection('masterMonster:', 'creature')
export const listMaps = maps.list
export const deleteMap = maps.remove

export const listMapCards = () => transaction(['archive'], 'readonly', ({ archive }) => listIn(archive, mapCards))

export function masterOverview() {
  return transaction(['archive'], 'readonly', ({ archive }) =>
    Promise.all([listIn(archive, mapCards), listIn(archive, encounterCards), monsters.recordsIn(archive)]))
}

/** @param {Revision} card */
export async function mapForCard(card) {
  const record = await maps.get(card.id)
  if (!record || record.revision !== card.revision) throw new MapConflict()
  return record
}

/** @param {MapCard} card */
export async function previewGrid(card) {
  if (card.grid) return (await mapForCard(card)).grid
  const record = await encounters.get(card.id)
  if (!record || record.revision !== card.revision) throw new MapConflict()
  return record.encounter.grid
}

// Read one consistent snapshot even if a different tab is editing a session.
export function masterLibrary() {
  return transaction(['archive'], 'readonly', ({ archive }) => masterLibraryIn(archive))
}

/** @param {IDBObjectStore} archive */
export function masterLibraryIn(archive) {
  return Promise.all([maps.recordsIn(archive), encounters.recordsIn(archive), monsters.recordsIn(archive)])
}

/** @param {Library} data */
export function addMasterCopies(data) {
  return transaction(['archive'], 'readwrite', ({ archive }) => addMasterCopiesIn(archive, data))
}

/** @param {IDBObjectStore} archive
 * @param {Library} data
 */
export function addMasterCopiesIn(archive, data) {
  for (const row of data.maps) maps.addCopy(archive, row)
  for (const row of data.monsters) monsters.addCopy(archive, row)
  for (const row of data.encounters) encounters.addCopy(archive, row)
}

/** @param {BattleGrid} grid
 * @param {Revision | null} [original]
 */
export function saveMap(grid, original = null) {
  const clean = normalizeGrid(grid)
  if (!clean?.name?.trim() || (grid.background && !clean.background)) throw new Error('Invalid map')
  clean.name = clean.name.trim()
  return maps.save(clean, original)
}
