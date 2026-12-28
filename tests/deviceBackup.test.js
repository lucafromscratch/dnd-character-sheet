import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { read, transaction } from '../src/lib/data/browserStorage.js'
import { readCustom, saveCustom, savePackages, readPackages } from '../src/lib/data/packageStorage.js'
import { fetchCharacter, listCharacters, recordFor, saveRecords } from '../src/lib/characterArchive.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { emptyCustom, linkCustom, makeModel } from '../src/lib/customContent.js'
import { readOriginal } from '../src/lib/portraitStorage.js'
import { journalTransferIn } from '../src/lib/journalArchive.js'
import { normalizeCampaign } from '../src/lib/journal.js'
import { encounters, masterLibrary, monsters, saveMap } from '../src/lib/mapLibrary.js'
import { blankCreature } from '../src/lib/creatures.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { newEncounter, encounterChange } from '../src/lib/encounter.js'
import { exportDeviceBackup, previewDeviceBackup, BackupChanged, MissingOriginal } from '../src/stores/deviceBackup.js'

const fresh = () => vi.stubGlobal('indexedDB', new IDBFactory())
beforeEach(() => {
  fresh()
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const photo = 'data:image/jpeg;base64,/9j/AAAA'
const copyName = name => name + ' (copia)'
const archive = fn => transaction(['archive'], 'readwrite', db => fn(db.archive))
const journal = () => archive(store => journalTransferIn(store, ''))
const exported = async () => JSON.parse(JSON.stringify(await exportDeviceBackup()))

async function fixture() {
  const library = emptyCustom()
  const item = makeModel('items', { name: 'Sfera' }, 'orb')
  library.data.items.push(item)
  library.data.traits.push(makeModel('traits', { name: 'Mai usato' }, 'unused'))
  await saveCustom(0, library)
  await savePackages(0, [{ id: 'secret-book', body: 'private-manual' }])
  const sheet = { ...defaultCharacter(), name: 'Nora', portraitOriginal: photo, portrait: photo,
    equipment: [linkCustom({ id: 'w', name: 'Sfera', qty: 1 }, 'items', item)] }
  sheet.meta.id = 'nora'
  await saveRecords([
    { record: { ...recordFor(sheet), hidden: true }, expected: null },
    { record: { ...recordFor(defaultCharacter()), trashedAt: 123 }, expected: null },
  ])
  await archive(async store => {
    store.put({ token: 'secret-token' }, 'tableSheet:local')
    store.put('secret-key', 'private')
    store.put('unfinished', 'editorDraft:wizard:test')
    const transfer = await journalTransferIn(store, '')
    transfer.append([
      normalizeCampaign({ id: 'sea', name: 'Mare', entries: [{ title: 'Porto' }] }),
      normalizeCampaign({ id: 'cave', name: 'Grotta', entries: [
        { id: 'a', title: 'Sala', body: '[[Porta]]', links: ['b'], clues: [{ id: 'c', text: 'Chiave' }] },
        { id: 'b', title: 'Porta' },
      ] }),
    ], 'cave')
  })
  const grid = { ...newGrid(12, 9), name: 'Guado', tiles: { 3: 'wall' } }
  await saveMap(grid)
  const creature = { ...blankCreature(), name: 'Ombra' }
  await monsters.save(creature)
  await encounters.save(encounterChange(newEncounter('Il ponte', grid), 'add', {
    creature: { ...creature, binding: 'local-credential', sheetId: 'nora' },
  }))
  return exported()
}

describe('Backup generale', () => {
  it('trasferisce le quattro raccolte e il ritratto originale, senza manuali, bozze o credenziali', async () => {
    const file = await fixture()
    expect(JSON.stringify(file)).not.toMatch(/secret-|private-manual|local-credential|sheetId|binding|portraitKey|unfinished/)
    expect(file.master.encounters[0].encounter.participants[0].name).toBe('Ombra')
    fresh()
    const preview = await previewDeviceBackup(file)
    expect(await listCharacters()).toHaveLength(0)
    expect((await journal()).value).toBeUndefined()
    expect((await readCustom()).revision).toBe(0)
    expect(await masterLibrary()).toEqual([[], [], []])
    expect(preview.repairs).toEqual([])
    expect(preview.counts).toMatchObject({
      characters: { total: 2, duplicates: 0 }, campaigns: { total: 2 }, homebrew: { total: 2 },
      encounters: { total: 1 }, monsters: { total: 1 }, maps: { total: 1 },
    })
    await preview.restore(false, copyName)
    const nora = await fetchCharacter('nora')
    expect(nora.hidden).toBe(true)
    expect(await readOriginal(nora.sheet.portraitKey)).toBe(photo)
    expect((await listCharacters()).some(r => r.trashedAt === 123)).toBe(true)
    expect((await readCustom()).library.data.traits[0].name).toBe('Mai usato')
    expect((await readPackages()).packages).toEqual([])
    expect((await journal()).value).toEqual({ activeId: 'cave', campaigns: file.journals.campaigns })
    expect((await masterLibrary()).map(rows => rows.length)).toEqual([1, 1, 1])
    expect(await archive(store => read(store.get('tableSheet:local')))).toBeUndefined()
    const again = await previewDeviceBackup(file)
    for (const row of Object.values(again.counts)) expect(row.total).toBe(row.duplicates)
    expect(again.collisions).toContain('Nora')
    expect(again.collisions).toContain('Grotta')
    await again.restore(false, copyName)
    expect(await listCharacters()).toHaveLength(2)
    expect((await journal()).value.campaigns).toHaveLength(2)
    await again.restore(true, copyName)
    expect((await listCharacters()).map(row => row.sheet.name)).toContain('Nora (copia)')
    expect((await journal()).value.campaigns).toHaveLength(4)
    expect((await journal()).value.activeId).toBe('cave')
    expect((await masterLibrary()).map(rows => rows.length)).toEqual([2, 2, 2])
    expect((await readCustom()).revision).toBe(1)
  })

  it('salva i modelli in conflitto con ID distinti e ricollega le schede senza modificare i manuali', async () => {
    const file = await fixture()
    fresh()
    const local = emptyCustom()
    local.data.items.push(makeModel('items', { name: 'Sfera locale' }, 'orb'))
    await saveCustom(0, local)
    await savePackages(0, [{ id: 'mio' }])
    const plan = await previewDeviceBackup(file)
    await plan.restore(false, copyName)
    const rows = (await readCustom()).library.data.items
    expect(rows.map(r => r.name)).toEqual(['Sfera locale', 'Sfera'])
    expect((await fetchCharacter('nora')).sheet.equipment[0].customRef.id).toBe(rows[1].id)
    expect((await readPackages()).packages).toEqual([{ id: 'mio' }])
    const again = await previewDeviceBackup(file)
    expect(again.counts.homebrew.duplicates).toBe(2)
  })

  it.each([
    ['versione sconosciuta', f => f.version++],
    ['versione Master futura', f => f.master.version++],
    ['archivio incompleto', f => delete f.journals],
    ['scheda vuota', f => f.characters[0].sheet = {}],
    ['ritratto non valido', f => f.characters[0].sheet.portraitOriginal = 'file:///photo'],
    ['personaggio duplicato nel file', f => f.characters.push(f.characters[0])],
    ['campagna duplicata nel file', f => f.journals.campaigns.push(f.journals.campaigns[0])],
    ['nota danneggiata', f => f.journals.campaigns[1].entries.push(null)],
    ['modello non valido', f => f.homebrew.data.items[0].name = ''],
    ['raccolta Homebrew assente', f => delete f.homebrew.data.traits],
    ['mappa non valida', f => f.master.maps[0].grid.tiles[999] = 'wall'],
    ['scontro non valido', f => f.master.encounters[0].encounter.activeId = 'missing'],
  ])('rifiuta prima della scrittura un file con %s', async (_, breakFile) => {
    const file = await fixture()
    fresh()
    breakFile(file)
    await expect(previewDeviceBackup(file)).rejects.toThrow()
    expect(await listCharacters()).toHaveLength(0)
    expect((await journal()).value).toBeUndefined()
    expect((await readCustom()).revision).toBe(0)
    expect(await masterLibrary()).toEqual([[], [], []])
  })

  it('annulla schede, immagini, Homebrew e campagne se manca spazio per l’ultimo scontro', async () => {
    const file = await fixture()
    fresh()
    const plan = await previewDeviceBackup(file)
    const add = IDBObjectStore.prototype.add
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (value, key) {
      if (key?.startsWith('masterEncounter:')) throw new DOMException('Full', 'QuotaExceededError')
      return add.apply(this, arguments)
    })
    await expect(plan.restore(false, copyName)).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(await listCharacters()).toEqual([])
    expect(await transaction(['characterOriginals'], 'readonly', db => read(db.characterOriginals.count()))).toBe(0)
    expect((await journal()).value).toBeUndefined()
    expect(await masterLibrary()).toEqual([[], [], []])
    expect((await readCustom()).revision).toBe(0)
  })

  it('invalida l’anteprima se un’altra finestra ha scritto dopo la lettura', async () => {
    const file = await fixture()
    fresh()
    const plan = await previewDeviceBackup(file)
    await saveMap({ ...newGrid(), name: 'Locale' })
    await expect(plan.restore(false, copyName)).rejects.toBeInstanceOf(BackupChanged)
    expect((await masterLibrary())[0].map(r => r.grid.name)).toEqual(['Locale'])
    expect(await listCharacters()).toEqual([])
  })

  it('legge il Diario precedente senza inizializzarlo e lo conserva al ripristino', async () => {
    const raw = JSON.stringify({ activeId: 'old', campaigns: [{ id: 'old', name: 'Isola', entries: [{ title: 'Ritorno' }] }] })
    vi.stubGlobal('localStorage', {
      getItem: key => key === 'dnd-character-sheet.notes.v2' ? raw : null,
    })
    const input = { format: 'dnd-campaign-notes', version: 2, notes: { id: 'other', name: 'Porto', entries: [] } }
    const plan = await previewDeviceBackup(input)
    expect((await exported()).journals.activeId).toBe('old')
    expect(await archive(store => read(store.count()))).toBe(0)
    await plan.restore(false, copyName)
    expect((await journal()).value.campaigns.map(c => c.name)).toEqual(['Isola', 'Porto'])
    expect((await journal()).value.activeId).toBe('old')
  })

  it('non consuma un recupero di emergenza durante l’anteprima o un ripristino fallito', async () => {
    const file = await fixture()
    const before = await archive(store => read(store.get('journals')))
    const key = 'dnd-character-sheet.notes.pending.v1.window'
    const draft = JSON.stringify({
      revision: 'pending', base: before.revision, activeId: 'sea', ids: before.ids,
      campaigns: [{ id: 'sea', name: 'Ultima battuta', entries: [] }],
    })
    const removeItem = vi.fn()
    vi.stubGlobal('localStorage', { length: 1, key: () => key, getItem: () => draft, removeItem })
    const plan = await previewDeviceBackup(file)
    expect((await exported()).journals.campaigns[0].name).toBe('Ultima battuta')
    expect(await archive(store => read(store.get('journals')))).toEqual(before)
    expect(removeItem).not.toHaveBeenCalled()
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError') })
    await expect(plan.restore(true, copyName)).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(removeItem).not.toHaveBeenCalled()
    await plan.restore(true, copyName)
    expect(removeItem).toHaveBeenCalledWith(key)
    expect((await archive(store => read(store.get('journalCampaign:sea')))).name).toBe('Ultima battuta')
  })

  it('non esporta una falsa copia completa se il ritratto originale manca', async () => {
    await saveRecords([{ record: recordFor({ ...defaultCharacter(), portraitKey: 'missing' }), expected: null }])
    await expect(exportDeviceBackup()).rejects.toBeInstanceOf(MissingOriginal)
  })

  it('legge gli archivi precedenti e mostra le correzioni prima di confermare', async () => {
    const plan = await previewDeviceBackup({ format: 'dnd-character-archive', version: 1,
      characters: [{ sheet: { name: 'Aria', meta: { id: 'a' }, hp: { max: 8, current: 13 } } }] })
    expect(plan.repairs).toEqual([{ field: 'characters.0.hp.current', before: 13, after: 8 }])
    expect(await listCharacters()).toEqual([])
    await plan.restore(false, copyName)
    expect((await fetchCharacter('a')).sheet.hp.current).toBe(8)
    for (const version of [1, 2]) {
      const diary = await previewDeviceBackup({ format: 'dnd-campaign-notes', version, notes: { entries: [{ title: 'V' + version }] } })
      await diary.restore(false, copyName)
    }
    expect((await journal()).value.campaigns.map(c => c.entries[0].title)).toEqual(['V1', 'V2'])
    const master = await previewDeviceBackup((await exported()).master)
    expect(master.counts.maps.total).toBe(0)
  })
})
