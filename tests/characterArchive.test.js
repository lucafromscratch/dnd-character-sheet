import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { get } from 'svelte/store'
import {
  CharacterConflict, editRecord, fetchCharacter, fullCharacter, idOf, initializeArchive, keepPending,
  listCards, listCharacters, readThumbnail, recordFor, recoveryKey, saveRecords,
} from '../src/lib/characterArchive.js'
import { readOriginal } from '../src/lib/portraitStorage.js'
import { inspectCharacterCatalog } from '../src/lib/characterCatalog.js'
import { encounters } from '../src/lib/mapLibrary.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { newEncounter } from '../src/lib/encounter.js'
import { readCustom, readPackages, PackageConflictError } from '../src/lib/data/packageStorage.js'
import {
  archiveBackup, archiveRows, changeArchive, publish, recentCharacters, refreshArchive, restoreBackup, restoreCharacter,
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
  it('mantiene recuperabile il salvataggio locale anche quando il JSON esterno richiederebbe correzioni', async () => {
    const sheet = { ...fixture(4), hp: { current: 15, max: 7 }, speed: '30' }
    data.set(active, JSON.stringify(sheet))
    await initializeArchive()
    const { sheet: saved } = await fetchCharacter('4')
    expect(saved).toMatchObject(sheet)
    expect((await restoreCharacter(saved)).hp.current).toBe(7)
    expect(JSON.parse(data.get(active))).toEqual(sheet)
  })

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
  it('tiene fuori dall’indice immagini, testi e mappe, conservando gli avvisi del catalogo', async () => {
    const text = 'privato'.repeat(5000)
    const portrait = 'data:image/jpeg;base64,/9j/AAAA'
    const sheet = { ...fixture(1), portrait, portraitOriginal: photo, notes: text, backstory: text,
      features: [{ id: 'mancante', source: 'class:lost', description: text }],
      equipment: [{ ref: 'unknown_item', description: text }], combat: { grid: { background: { src: text } } },
      spellcasting: { spells: [{ catalogId: 'lost_spell', description: text }] } }
    await saveRecords([insert(sheet)])
    const [card] = await listCards()
    expect(JSON.stringify(card).length).toBeLessThan(1000)
    expect(card.hasPortrait).toBe(true)
    expect(await readThumbnail('1')).toBe(portrait)
    expect(inspectCharacterCatalog(card.sheet).missing.map(r => r.id))
      .toEqual(inspectCharacterCatalog(sheet).missing.map(r => r.id))
    expect((await fullCharacter(card)).sheet.backstory).toBe(text)
    const copy = await changeArchive(card, 'duplicate', 'Copia')
    expect(copy.sheet.notes).toBe(text)
    expect(await readThumbnail(idOf(copy))).toBe(portrait)
    publish([await fullCharacter(card), copy])
    expect(get(archiveRows).filter(row => row.hasPortrait && !row.sheet.portrait)).toHaveLength(2)
    const removed = await editRecord(card, 'trash')
    await expect(fullCharacter(card)).rejects.toBeInstanceOf(CharacterConflict)
    await editRecord(removed, 'delete')
    expect(await readThumbnail('1')).toBeUndefined()
    expect(await listCards(['1'])).toEqual([])
    expect((await fullCharacter(copy)).sheet.combat).toEqual(sheet.combat)
  })

  it('applica notifiche sovrapposte, rimozioni e scritture locali solo agli ID interessati', async () => {
    const rows = await saveRecords([1, 2, 3].map(id => insert(fixture(id))))
    await refreshArchive()
    const before = get(archiveRows).find(row => idOf(row) === '3')
    await editRecord(rows[0], 'hide')
    await editRecord(await editRecord(rows[1], 'trash'), 'delete')
    const all = vi.spyOn(IDBObjectStore.prototype, 'getAll')
    const read = vi.spyOn(IDBObjectStore.prototype, 'get')
    const older = refreshArchive(['1', '2', '1'])
    const latest = refreshArchive(['1'])
    await Promise.all([older, latest])
    expect(all).not.toHaveBeenCalled()
    expect(read).toHaveBeenCalledTimes(3)
    expect(get(archiveRows).find(row => idOf(row) === '3')).toBe(before)
    expect(get(archiveRows).some(row => idOf(row) === '2')).toBe(false)
    expect(get(archiveRows).find(row => idOf(row) === '1').hidden).toBe(true)
    const scan = refreshArchive()
    const pending = refreshArchive(['1'])
    publish([], ['1'])
    await Promise.all([scan, pending])
    expect(get(archiveRows).map(idOf)).toEqual(['3'])
  })

  it('annulla anche la scheda se fallisce la scrittura dell’indice', async () => {
    const [row] = await saveRecords([insert(fixture(1))])
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
      if (this.name === 'characterCards') quota()
      return put.apply(this, args)
    })
    const change = recordFor({ ...row.sheet, name: 'Modifica', portraitOriginal: photo })
    await expect(saveRecords([{ record: change, expected: row.revision }])).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(await fetchCharacter('1')).toEqual(row)
    expect(await listCards()).toEqual([row])
    expect(await readOriginal(change.sheet.portraitKey)).toBeUndefined()
  })

  it('ignora il risultato superato da una lettura concorrente dell’archivio', async () => {
    await initializeArchive()
    const [row] = await saveRecords([insert(fixture(1))])
    const older = refreshArchive()
    const latest = refreshArchive()
    expect(await older).toBeUndefined()
    expect(await latest).toEqual([row])
    expect(get(archiveRows)).toEqual([row])
  })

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

  it('verifica tutto il backup e chiede una sola conferma prima di registrare le correzioni', async () => {
    await initializeArchive()
    const characters = [
      { sheet: fixture(1) },
      { sheet: { ...fixture(2), hp: { current: 13, max: 8 } } },
    ]
    const backup = { format: 'dnd-character-archive', version: 1, characters }
    const field = 'characters.1.sheet.hp.current'
    await expect(restoreBackup(backup)).rejects.toMatchObject({ name: 'SyntaxError', field })
    const approve = vi.fn(() => false)
    const broken = { sheet: { ...fixture(3), equipment: [{ id: 'x' }, { id: 'x' }] } }
    await expect(restoreBackup({ ...backup, characters: [...characters, broken] }, n => n, approve))
      .rejects.toMatchObject({ name: 'SyntaxError', field: 'characters.2.sheet.equipment.1.id' })
    expect(approve).not.toHaveBeenCalled()
    expect(await restoreBackup(backup, n => n, approve)).toBeNull()
    expect(approve).toHaveBeenCalledExactlyOnceWith([{ field, before: 13, after: 8 }])
    expect(await listCharacters()).toHaveLength(0)
    const rows = await restoreBackup(backup, n => n, () => true)
    expect(rows).toHaveLength(2)
    expect((await fetchCharacter('2')).sheet.hp.current).toBe(8)
    expect(characters[1].sheet.hp.current).toBe(13)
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

  it('copia solo i rami modificati senza alterare la scheda precedente o le scelte di un talento', async () => {
    store.updateCharacter({
      classes: [{ classId: 'fighter', level: 3 }],
      classGrants: [{ classId: 'fighter', abilities: { con: 1 }, savingThrowProfs: ['con'] }],
      features: [{ id: 'f', acquired: { increase: 1 }, benefits: { ability: 'con' } }],
      equipment: [{ id: 'a', qty: 1 }, { id: 'b', qty: 2 }],
    })
    const before = get(store.character)
    store.updateField('abilities.con', before.abilities.con + 2)
    const changed = get(store.character)
    expect(changed.equipment).toBe(before.equipment)
    expect(changed.classes).toBe(before.classes)
    expect(changed.hp.max).toBe(before.hp.max + 3)
    expect(before.classGrants[0].abilities).toEqual({ con: 1 })
    expect(changed.classGrants[0].abilities).toEqual({})
    expect(before.features[0].acquired.increase).toBe(1)
    expect(changed.features[0].acquired.increase).toBeUndefined()
    store.updateField('savingThrowProfs.con', true)
    expect(changed.classGrants[0].savingThrowProfs).toEqual(['con'])
    expect(get(store.character).classGrants[0].savingThrowProfs).toEqual([])
    store.updateField('equipment.0.qty', 8)
    const last = get(store.character)
    expect(last.equipment[0].qty).toBe(8)
    expect(changed.equipment[0].qty).toBe(1)
    expect(last.equipment[1]).toBe(changed.equipment[1])
    expect(last.hp).toBe(changed.hp)
    await store.flushCharacterSave()
    expect((await fetchCharacter(last.meta.id)).sheet.equipment).toEqual(last.equipment)
  })

  it('non sottrae di nuovo un bonus sostituito da una correzione manuale della scheda', async () => {
    const { removeClassPatch } = await import('../src/lib/classRemoval.js')
    store.updateCharacter({
      classes: [{ classId: 'fighter', level: 4 }, { classId: 'wizard', level: 1 }],
      classGrants: [{ classId: 'fighter', abilities: { str: 2 }, savingThrowProfs: ['str'], weaponMasteries: ['dagger'], languages: ['Elfico'] }],
      savingThrowProfs: { str: true }, weaponMasteries: ['dagger'], languages: 'Elfico',
    })
    store.updateField('abilities.str', 17)
    store.updateField('savingThrowProfs.str', false)
    store.updateField('savingThrowProfs.str', true)
    store.updateCharacter({ weaponMasteries: [], languages: '' })
    store.updateCharacter({ weaponMasteries: ['dagger'], languages: 'Elfico' })
    await store.flushCharacterSave()
    const saved = await fetchCharacter(get(store.character).meta.id)
    const patch = removeClassPatch(await restoreCharacter(saved.sheet), 'fighter')
    expect(patch.abilities.str).toBe(17)
    expect(patch.savingThrowProfs.str).toBe(true)
    expect(patch.weaponMasteries).toEqual(['dagger'])
    expect(patch.languages).toBe('Elfico')
  })

  it('rimuovere un attacco libera solo la mano che lo impugnava anche dopo il salvataggio', async () => {
    store.updateCharacter({
      hands: { left: 'attacks/a', right: 'equipment/a' },
      attacks: [{ id: 'a' }], equipment: [{ id: 'a' }],
    })
    store.removeArrayItem('attacks', 'a')
    await store.flushCharacterSave()
    const { sheet } = await fetchCharacter(get(store.character).meta.id)
    expect(sheet.hands).toEqual({ left: null, right: 'equipment/a' })
    expect(sheet.attacks).toEqual([])
  })

  it('ridurre una pila impugnata libera la mano in eccesso e a zero entrambe', async () => {
    store.updateCharacter({
      hands: { left: 'equipment/a', right: 'equipment/a' },
      equipment: [{ id: 'a', qty: 2 }],
    })
    store.updateArrayItem('equipment', 'a', { qty: 1 })
    expect(get(store.character).hands).toEqual({ left: null, right: 'equipment/a' })
    store.updateArrayItem('equipment', 'a', { qty: 0 })
    expect(get(store.character).hands).toEqual({ left: null, right: null })
  })

  it('accetta una sola conferma per versione anche con il salvataggio ancora in corso', async () => {
    const initial = get(store.character)
    const resources = { second_wind: { used: 1 } }
    expect(store.updateCharacter({ resources }, initial)).toBe(true)
    const changed = get(store.character)
    expect(store.updateCharacter({ resources: {} }, initial)).toBe(false)
    expect(store.updateCharacter({ resources }, initial)).toBe(false)
    expect(get(store.character)).toBe(changed)
    await store.flushCharacterSave()
    const saved = await fetchCharacter(initial.meta.id)
    expect(saved.sheet.resources).toEqual(resources)
    expect(store.updateCharacter({}, changed)).toBe(false)
    expect(store.updateCharacter(null, changed)).toBe(false)
    await store.flushCharacterSave()
    expect(await fetchCharacter(initial.meta.id)).toEqual(saved)
  })

  it('scarta il consumo di uno slot proposto prima della sincronizzazione del tavolo', async () => {
    const initial = get(store.character)
    const row = await fetchCharacter(initial.meta.id)
    const damaged = { ...row.sheet, hp: { ...initial.hp, current: 1 } }
    const [saved] = await saveRecords([{ record: recordFor(damaged), expected: row.revision }])
    store.publishTableChange({ row: saved, previous: row.revision })
    const spend = { spellcasting: { ...initial.spellcasting, slots: { 1: { used: 1 } } } }
    expect(store.updateCharacter(spend, initial)).toBe(false)
    expect(get(store.character).hp.current).toBe(1)
    expect(await fetchCharacter(initial.meta.id)).toEqual(saved)
    expect(store.updateCharacter(spend, get(store.character))).toBe(true)
    await store.flushCharacterSave()
    expect((await fetchCharacter(initial.meta.id)).sheet).toMatchObject({ ...spend, hp: damaged.hp })
  })

  it('annulla le correzioni prima della scelta di sostituzione e rispetta le modifiche durante la conferma', async () => {
    const current = get(store.character)
    const before = await listCharacters()
    const input = { ...current, hp: { current: 15, max: 7 }, name: 'Importata' }
    const choose = vi.fn(() => 'replace')
    const decline = vi.fn(() => false)
    expect(await store.importCharacterJson(input, choose)).toBeNull()
    expect(await store.importCharacterJson(input, choose, undefined, decline)).toEqual({ cancelled: true })
    expect(decline).toHaveBeenCalledExactlyOnceWith([{ field: 'hp.current', before: 15, after: 7 }])
    expect(choose).not.toHaveBeenCalled()
    expect(get(store.character)).toBe(current)
    expect(await listCharacters()).toEqual(before)
    await expect(store.importCharacterJson(input, async () => {
      store.updateCharacter({ name: 'Modifica locale' })
      return 'replace'
    }, undefined, () => true)).rejects.toBeInstanceOf(CharacterConflict)
    await store.flushCharacterSave()
    expect(get(store.character).name).toBe('Modifica locale')
    expect((await listCharacters()).map(row => row.sheet.name)).toEqual(['Modifica locale'])
  })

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
