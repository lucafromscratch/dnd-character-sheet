import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { get } from 'svelte/store'
import {
  CharacterConflict, editRecord, fetchCharacter, idOf, initializeArchive, keepPending,
  listCharacters, recordFor, recoveryKey, saveRecords,
} from '../src/lib/characterArchive.js'
import { readOriginal } from '../src/lib/portraitStorage.js'
import { encounters } from '../src/lib/mapLibrary.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { newEncounter } from '../src/lib/encounter.js'
import { readCustom, readPackages, PackageConflictError } from '../src/lib/data/packageStorage.js'
import {
  archiveBackup, archiveRows, changeArchive, recentCharacters, refreshArchive, restoreBackup, restoreCharacter,
} from '../src/stores/archive.js'

const active = 'dnd-character-sheet.character.v1'
const recent = 'dnd-character-sheet.recent-characters.v1'
const photo = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(120000)
const fixture = id => ({ name: 'Eroe ' + id, meta: { id: String(id), updatedAt: Number(id) } })
const insert = sheet => ({ record: recordFor(sheet), expected: null })
const data = new Map()
const quota = () => { throw new DOMException('No space', 'QuotaExceededError') }

beforeEach(() => {
  data.clear()
  vi.stubGlobal('localStorage', {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
    key: i => [...data.keys()][i],
    get length() { return data.size },
  })
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('window', new EventTarget())
  archiveRows.set([])
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function oldDatabase(name, store, records) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('dnd-character-sheet.' + name, 1)
    req.onupgradeneeded = () => {
      const table = req.result.createObjectStore(store)
      for (const [key, value] of Object.entries(records)) table.put(value, key)
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => { req.result.close(); resolve() }
  })
}

describe('Migrazione dei salvataggi', () => {
  it('mantiene catalogo, originali e copie discordanti, senza duplicare al riavvio', async () => {
    await oldDatabase('packages', 'catalog', { installed: { revision: 3, packages: ['book'] }, custom: { revision: 2, library: 'modelli' } })
    await oldDatabase('portraits', 'originals', { original: photo })
    const current = { ...fixture(1), portraitKey: 'original' }
    data.set(active, JSON.stringify(current))
    data.set(recent, JSON.stringify([current, fixture(1), fixture(2), current, { id: 3, name: 'Antico' }]))
    const original = new Map(data)
    const result = await initializeArchive()
    expect(result.active).toBe('1')
    expect(result.rows).toHaveLength(4)
    expect(result.rows.filter(row => row.recovered)).toHaveLength(1)
    expect(await initializeArchive()).toEqual(result)
    expect((await restoreCharacter((await fetchCharacter('1')).sheet)).portraitOriginal).toBe(photo)
    expect((await fetchCharacter('3')).sheet.name).toBe('Antico')
    expect(await readPackages()).toEqual({ revision: 3, packages: ['book'] })
    expect(await readCustom()).toEqual({ revision: 2, library: 'modelli' })
    await editRecord(await editRecord(await fetchCharacter('1'), 'trash'), 'delete')
    expect((await initializeArchive()).rows).toHaveLength(3)
    expect(await readOriginal('original')).toBe(photo)
    expect(data).toEqual(original)
  })

  it('mantiene leggibili le altre schede se una copia o una bozza è danneggiata', async () => {
    data.set(active, '{rotto')
    data.set(recent, JSON.stringify([null, { classes: [null] }, fixture(1)]))
    data.set(recoveryKey, 'null')
    const result = await initializeArchive()
    expect(result.warning).toBe(true)
    expect(result.rows.map(idOf)).toEqual(['1'])
    expect(data.get(active)).toBe('{rotto')
    expect(data.get(recoveryKey)).toBe('null')
  })

  it('non segna la migrazione come riuscita se la lettura o la scrittura fallisce', async () => {
    data.set(active, JSON.stringify(fixture(1)))
    data.set(recent, JSON.stringify([fixture(2)]))
    vi.spyOn(localStorage, 'getItem').mockImplementationOnce(() => { throw new Error('Denied') })
    await expect(initializeArchive()).rejects.toThrow()
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(quota)
    await expect(initializeArchive()).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(await listCharacters()).toHaveLength(0)
    expect((await initializeArchive()).rows).toHaveLength(2)
  })

  it('recupera un diario incorporato da una vecchia importazione errata insieme alle modifiche alla scheda', async () => {
    const diary = { entries: [{ title: 'Porto' }] }
    data.set(active, JSON.stringify({ ...fixture(4), hp: { current: 3 }, format: 'dnd-campaign-notes', notes: diary }))
    const { rows } = await initializeArchive()
    expect(await restoreCharacter(rows[0].sheet)).toMatchObject({ hp: { current: 3 }, notesData: diary })
  })
})

describe('Archivio e transazioni', () => {
  it('conserva dieci originali, limita soltanto i recenti e libera la foto solo dopo l’ultima eliminazione', async () => {
    await initializeArchive()
    const changes = Array.from({ length: 10 }, (_, i) => insert({ ...fixture(i), portraitOriginal: photo }))
    changes.forEach((c, i) => { c.record.opened = i })
    await saveRecords(changes)
    await refreshArchive()
    expect(get(recentCharacters).map(c => c.meta.id)).toEqual(['9', '8', '7', '6', '5', '4', '3', '2'])
    const first = await fetchCharacter('0')
    const key = first.sheet.portraitKey
    expect(first.sheet).not.toHaveProperty('portraitOriginal')
    expect((await restoreCharacter(first.sheet)).portraitOriginal).toEqual(photo)
    const hidden = await changeArchive(await fetchCharacter('9'), 'hide')
    expect(get(recentCharacters).map(c => c.meta.id)).not.toContain('9')
    expect((await initializeArchive()).rows).toHaveLength(10)
    await changeArchive(hidden, 'open')
    expect(get(recentCharacters)[0].meta.id).toBe('9')
    await expect(changeArchive(first, 'delete')).rejects.toBeInstanceOf(CharacterConflict)
    const copy = await changeArchive(first, 'duplicate', 'Copia')
    const trash = await changeArchive(first, 'trash')
    const restored = await changeArchive(trash, 'restore')
    await changeArchive(await changeArchive(restored, 'trash'), 'delete')
    expect(await fetchCharacter('0')).toBeUndefined()
    expect(await readOriginal(key)).toBe(photo)
    await changeArchive(await changeArchive(copy, 'trash'), 'delete')
    expect(await readOriginal(key)).toBeUndefined()
  })

  it('ripristina anche il cestino e i ritratti, senza sostituire né applicare file parziali', async () => {
    await initializeArchive()
    const [first, second] = await saveRecords([insert({ ...fixture(1), portraitOriginal: photo }), insert(fixture(2))])
    await editRecord(first, 'hide')
    await editRecord(second, 'trash')
    const backup = JSON.parse(JSON.stringify(await archiveBackup()))
    await expect(restoreBackup({ ...backup, characters: [...backup.characters, {}] }, n => n)).rejects.toThrow()
    const bad = { sheet: { name: 'Test', skillProfSources: { acrobatics: 1 } } }
    await expect(restoreBackup({ ...backup, characters: [...backup.characters, bad] }, n => n))
      .rejects.toMatchObject({ name: 'SyntaxError', field: 'characters.2.sheet.skillProfSources.acrobatics' })
    expect(await listCharacters()).toHaveLength(2)
    const restored = await restoreBackup(backup, n => n + ' copia')
    expect((await listCharacters())).toHaveLength(4)
    expect((await fetchCharacter('1')).sheet.name).toBe('Eroe 1')
    expect(restored.find(r => r.trashedAt).sheet.name).toBe('Eroe 2 copia')
    const copy = restored.find(r => r.hidden)
    expect(copy.sheet.portraitKey).not.toBe(first.sheet.portraitKey)
    expect(await readOriginal(copy.sheet.portraitKey)).toBe(photo)
  })

  it('annulla le scritture di schede e immagini se la libreria cambia durante l’importazione', async () => {
    await initializeArchive()
    const change = insert({ ...fixture(1), portraitOriginal: photo })
    await expect(saveRecords([change], { active: '1', library: { revision: 4, library: {} } })).rejects.toBeInstanceOf(PackageConflictError)
    expect(await listCharacters()).toHaveLength(0)
    expect(await readOriginal(change.record.sheet.portraitKey)).toBeUndefined()
    expect((await initializeArchive()).active).toBeUndefined()
  })

  it('accetta un solo scrittore per revisione e impedisce di resuscitare una scheda eliminata', async () => {
    await initializeArchive()
    const [first] = await saveRecords([insert(fixture(1))])
    const update = name => saveRecords([{ record: recordFor({ ...first.sheet, name }), expected: first.revision }])
    const results = await Promise.allSettled([update('Una'), update('Due')])
    expect(results.filter(x => x.status === 'fulfilled')).toHaveLength(1)
    expect(results.find(x => x.status === 'rejected').reason).toBeInstanceOf(CharacterConflict)
    const now = await fetchCharacter('1')
    await editRecord(await editRecord(now, 'trash'), 'delete')
    await expect(update('Tre')).rejects.toBeInstanceOf(CharacterConflict)
    expect(await listCharacters()).toHaveLength(0)
  })

  it('recupera l’ultimo input durante una scrittura e separa una bozza obsoleta', async () => {
    await initializeArchive()
    const [first] = await saveRecords([insert(fixture(1))])
    const edit = name => recordFor({ ...first.sheet, name })
    const writing = edit('A')
    keepPending(edit('ABC'), first.revision, writing.revision)
    await saveRecords([{ record: writing, expected: first.revision }])
    expect((await initializeArchive()).rows[0].sheet.name).toBe('ABC')
    expect(data.has(recoveryKey)).toBe(false)
    keepPending(edit('XYZ'), first.revision)
    const { rows } = await initializeArchive()
    expect(rows.find(r => r.recovered).sheet.name).toBe('XYZ')
    expect((await fetchCharacter('1')).sheet.name).toBe('ABC')
    expect((await initializeArchive()).rows).toHaveLength(2)
  })
})

describe('Salvataggio automatico', () => {
  let store
  beforeEach(async () => {
    await initializeArchive()
    store = await import('../src/stores/character.js')
    store.createBlankCharacter()
    await store.flushCharacterSave()
  })
  afterEach(async () => { await store.closeCharacter(true) })

  it('associa la revisione alla modifica in coda e riprova dopo un movimento con gli stessi PF', async () => {
    const { createSheetSync, linkProfile } = await import('../src/stores/tableSheet.js')
    const { id } = get(store.character).meta
    const session = await encounters.save(newEncounter('A', newGrid(8)))
    const owner = 'master/' + session.id
    const hero = { ...await linkProfile(owner, await fetchCharacter(id)), id: 'hero', hp: 6 }
    const hit = await encounters.save({ ...session.encounter, participants: [hero] }, session)
    const moved = { ...hero, cell: 1 }
    const latest = await encounters.save({ ...hit.encounter, participants: [moved] }, hit)
    let revision = hit.revision
    const sync = createSheetSync(() => revision)
    sync.sync(owner, hero)
    revision = latest.revision
    await sync.settled()
    expect(get(sync)[hero.binding].state).toBe('syncOutdated')
    expect((await fetchCharacter(id)).sheet.hp.current).toBe(10)

    revision = hit.revision
    sync.sync(owner, hero, true)
    revision = latest.revision
    sync.sync(owner, moved)
    await sync.settled()
    expect(get(sync)[hero.binding].state).toBe('synced')
    expect((await fetchCharacter(id)).sheet.hp.current).toBe(6)
    expect(get(store.character).hp.current).toBe(6)
  })

  it('sospende la chiusura, mantiene il testo e riprova dopo un errore di quota', async () => {
    const original = get(store.character)
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(quota)
    store.updateCharacter({ name: 'Senza spazio' })
    expect(await store.closeCharacter()).toBe(false)
    expect(get(store.saveStatus)).toBe('quota')
    expect(get(store.character).name).toBe('Senza spazio')
    expect(get(recentCharacters)[0].name).toBe(original.name)
    expect((await fetchCharacter(original.meta.id)).sheet.name).toBe(original.name)
    store.updateCharacter({ backstory: 'Ancora qui' })
    expect(await store.retrySave()).toBe(true)
    expect(get(store.saveStatus)).toBe('saved')
    expect((await fetchCharacter(original.meta.id)).sheet).toMatchObject({ name: 'Senza spazio', backstory: 'Ancora qui' })
  })

  it('attende il commit degli ultimi input prima di tornare alla Home', async () => {
    const { id } = get(store.character).meta
    for (let i = 1; i <= 50; i++) store.updateCharacter({ backstory: 'Biografia ' + i })
    expect(get(store.saveStatus)).toBe('saving')
    expect(await store.closeCharacter()).toBe(true)
    expect(get(store.character)).toBeNull()
    expect((await initializeArchive()).active).toBeUndefined()
    expect((await fetchCharacter(id)).sheet.backstory).toBe('Biografia 50')
  })

  it('rileva una revisione esterna e salva le modifiche locali con un altro ID', async () => {
    const current = get(store.character)
    const { id } = current.meta
    const original = await fetchCharacter(id)
    await saveRecords([{ record: recordFor({ ...current, name: 'Altra finestra' }), expected: original.revision }])
    store.updateCharacter({ name: 'Locale' })
    expect(await store.flushCharacterSave()).toBe(false)
    expect(get(store.saveStatus)).toBe('conflict')
    expect(await store.saveAsCopy('Locale (copia)')).toBe(true)
    expect((await fetchCharacter(id)).sheet.name).toBe('Altra finestra')
    expect((await fetchCharacter(get(store.character).meta.id)).sheet.name).toBe('Locale (copia)')
  })

  it('rifiuta una scheda malformata prima di proporre la sostituzione o cambiare il personaggio attivo', async () => {
    const current = get(store.character)
    const before = await listCharacters()
    const choose = vi.fn(() => 'replace')
    const invalid = { ...current, name: 'Test', skillProfSources: { acrobatics: 1 } }
    expect(await store.importCharacterJson(JSON.stringify(invalid), choose)).toBeNull()
    expect(choose).not.toHaveBeenCalled()
    expect(get(store.character)).toBe(current)
    expect(await listCharacters()).toEqual(before)
  })

  it('rifiuta file estranei, annulla oppure copia e ricontrolla la revisione alla conferma', async () => {
    const current = get(store.character)
    const { id } = current.meta
    await store.closeCharacter()
    for (const input of [{ format: 'dnd-campaign-notes', version: 2, notes: { entries: [] } }, { campaigns: [] }, {}, { foo: 2 }]) {
      expect(await store.importCharacterJson(input)).toBeNull()
    }
    const input = { ...current, name: 'Importato' }
    expect(await store.importCharacterJson(input, () => 'cancel')).toEqual({ cancelled: true })
    expect(get(store.character)).toBeNull()
    expect(await listCharacters()).toHaveLength(1)
    await expect(store.importCharacterJson(input, async existing => {
      await saveRecords([{ record: recordFor({ ...current, name: 'Esterno' }), expected: existing.revision }])
      return 'replace'
    })).rejects.toBeInstanceOf(CharacterConflict)
    await store.importCharacterJson(input)
    expect(get(store.character).meta.id).not.toBe(id)
    expect((await fetchCharacter(id)).sheet.name).toBe('Esterno')
    expect(await listCharacters()).toHaveLength(2)
  })
})
