import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { openDatabase, read, transaction } from '../src/lib/data/browserStorage.js'
import { listCards, readThumbnail } from '../src/lib/characterArchive.js'
import { masterOverview, previewGrid } from '../src/lib/mapLibrary.js'

const name = 'dnd-character-sheet.packages'
const sheet = { meta: { id: 'hero' }, name: 'Lia', backstory: 'Il porto', portrait: 'miniatura' }
const grid = { name: 'Torre', size: 12, actor: 2, tiles: { 3: 'wall' } }

async function seedV2() {
  const request = indexedDB.open(name, 2)
  request.onupgradeneeded = () => {
    const db = request.result
    db.createObjectStore('catalog')
    db.createObjectStore('characterOriginals')
    const characters = db.createObjectStore('characters', { keyPath: 'sheet.meta.id' })
    characters.createIndex('portrait', 'sheet.portraitKey')
    characters.add({ sheet, opened: 4, revision: 'v1' })
    const archive = db.createObjectStore('archive')
    archive.add({ count: 1, warning: false }, 'migration')
    archive.add({ id: 'm', grid, revision: 'v2', updatedAt: 6 }, 'masterMap:m')
    archive.add({ id: 'e', revision: 'v3', updatedAt: 7,
      encounter: { grid, name: 'Partenza', round: 1, activeId: 'p', participants: [{ id: 'p', name: 'Lia' }] } },
    'masterEncounter:e')
    archive.add({ revision: 'v4', ids: [] }, 'journals')
  }
  const db = await read(request)
  db.close()
}

describe('Compatibilità IndexedDB', () => {
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('IDBKeyRange', IDBKeyRange)
    await seedV2()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('indicizza la versione 2 una sola volta e conserva dati e revisioni originali', async () => {
    const cursor = vi.spyOn(IDBObjectStore.prototype, 'openCursor')
    const db = await openDatabase()
    expect(db.version).toBe(3)
    db.close()
    expect(cursor).toHaveBeenCalledTimes(3)
    expect(await listCards()).toEqual([{ sheet: { meta: sheet.meta, name: 'Lia' },
      revision: 'v1', opened: 4, hasPortrait: true }])
    expect(await readThumbnail('hero')).toBe('miniatura')
    const [[map], [session]] = await masterOverview()
    expect(map.grid).not.toHaveProperty('tiles')
    expect(session).toMatchObject({ active: 'Lia', count: 1, revision: 'v3' })
    expect(await previewGrid(map)).toEqual(grid)
    expect(await previewGrid(session)).toEqual(grid)
    const originals = await transaction(['characters', 'archive'], 'readonly', db =>
      Promise.all([read(db.characters.get('hero')), read(db.archive.get('journals'))]))
    expect(originals).toEqual([{ sheet, opened: 4, revision: 'v1' }, { revision: 'v4', ids: [] }])
    expect(cursor).toHaveBeenCalledTimes(3)
  })

  it('se la migrazione si interrompe, riapre la versione precedente e permette di riprovare', async () => {
    const put = IDBObjectStore.prototype.put
    const fail = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
      const result = put.apply(this, args)
      if (this.name === 'characterCards') this.transaction.abort()
      return result
    })
    await expect(openDatabase()).rejects.toMatchObject({ name: 'AbortError' })
    fail.mockRestore()
    const previous = await read(indexedDB.open(name, 2))
    expect(previous.objectStoreNames.contains('characterCards')).toBe(false)
    const tx = previous.transaction(['characters', 'archive'], 'readonly')
    const [row, card] = await Promise.all([
      read(tx.objectStore('characters').get('hero')), read(tx.objectStore('archive').get('mapCard:m')),
    ])
    previous.close()
    expect(row.sheet).toEqual(sheet)
    expect(card).toBeUndefined()
    expect(await listCards(['hero'])).toHaveLength(1)
  })
})
