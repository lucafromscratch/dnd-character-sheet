import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { read, transaction } from '../src/lib/data/browserStorage.js'
import { JournalConflict, loadJournalArchive, storeJournalArchive } from '../src/lib/journalArchive.js'
import { importCampaign, normalizeCampaign, updateItem } from '../src/lib/journal.js'

vi.mock('../src/stores/character.js', async () => {
  const { writable } = await import('svelte/store')
  return { character: writable({ notes: 'Vecchio appunto' }) }
})

vi.mock('../src/i18n/index.js', async () => {
  const { readable } = await import('svelte/store')
  return { t: readable(key => key) }
})

const savedKey = 'dnd-character-sheet.notes.v2'
const oldKey = 'dnd-character-sheet.notes.v1'
const initial = JSON.stringify({ entries: [{ id: 'a', title: 'Prima sessione' }], npcs: [] })
const storage = new Map()
async function open() {
  const store = await import('../src/stores/notes.js')
  await store.loadJournals()
  return store
}
const manifest = () => transaction(['archive'], 'readonly', ({ archive }) => read(archive.get('journals')))

beforeEach(() => {
  vi.resetModules()
  storage.clear()
  storage.set(oldKey, initial)
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('localStorage', {
    get length() { return storage.size },
    key: i => [...storage.keys()][i],
    removeItem: key => storage.delete(key),
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Salvataggio del diario', () => {
  it('mantiene la copia precedente e salva due modifiche consecutive nella stessa campagna', async () => {
    const { editCampaign } = await open()
    expect(storage.has(savedKey)).toBe(false)
    const first = editCampaign(c => updateItem(c, 'entries', 'a', { title: 'Indagini' }))
    const second = editCampaign(c => updateItem(c, 'entries', 'a', { body: 'Una lettera' }))
    expect(await Promise.all([first, second])).toEqual([true, true])
    expect(storage.has(savedKey)).toBe(false)
    expect(storage.get(oldKey)).toBe(initial)
    vi.resetModules()
    const { journals } = await open()
    expect(get(journals).campaigns[0].entries[0]).toMatchObject({ title: 'Indagini', body: 'Una lettera' })
  })

  it('separa la campagna selezionata dalle altre anche dopo la riapertura', async () => {
    const { journals, saveJournals, editCampaign } = await open()
    const next = normalizeCampaign({ name: 'Isola' })
    saveJournals({ campaigns: [...get(journals).campaigns, next], activeId: next.id })
    await editCampaign(c => ({ ...c, name: 'Porto' }))
    vi.resetModules()
    const reloaded = get((await open()).journals)
    expect(reloaded.activeId).toBe(next.id)
    expect(reloaded.campaigns[1]).toMatchObject({ name: 'Porto', entries: [] })
    expect(reloaded.campaigns[0].entries[0].title).toBe('Prima sessione')
  })

  it('recupera gli appunti del personaggio solo in assenza di un diario', async () => {
    storage.delete(oldKey)
    const { journals } = await open()
    expect(get(journals).campaigns[0].entries[0].body).toBe('Vecchio appunto')
  })

  it('segnala un conflitto senza sovrascrivere le modifiche di un’altra scheda', async () => {
    const { editCampaign, notesProblem, journals } = await open()
    vi.resetModules()
    const other = await open()
    await other.editCampaign(c => ({ ...c, name: 'Altra scheda' }))
    expect(await editCampaign(c => ({ ...c, name: 'Scontro' }))).toBe(false)
    expect(get(notesProblem)).toBe('conflict')
    expect(get(journals).campaigns[0].name).toBe('Scontro')
    vi.resetModules()
    expect(get((await open()).journals).campaigns[0].name).toBe('Altra scheda')
  })

  it('mantiene i dati in memoria per esportarli se il browser esaurisce lo spazio', async () => {
    const { editCampaign, journals, notesProblem } = await open()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const original = await manifest()
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    expect(await editCampaign(c => ({ ...c, name: 'Appunti da esportare' }))).toBe(false)
    expect(await manifest()).toEqual(original)
    expect(get(notesProblem)).toBe('saveError')
    expect(get(journals).campaigns[0].name).toBe('Appunti da esportare')
    expect(storage.get(oldKey)).toBe(initial)
    expect(await editCampaign(c => c)).toBe(true)
    expect(get(notesProblem)).toBe('')
    vi.resetModules()
    expect(get((await open()).journals).campaigns[0].name).toBe('Appunti da esportare')
  })

  it('migra una sola volta tutte le campagne v2 e non richiede più localStorage', async () => {
    const a = normalizeCampaign({ id: 'a', name: 'Inizio' })
    const b = normalizeCampaign({ id: 'b', name: 'Porto', entries: [{ id: '1', body: '[[Molo]]' }, { id: '2', title: 'Molo' }] })
    const previous = JSON.stringify({ activeId: 'b', campaigns: [a, b] })
    storage.set(savedKey, previous)
    const { journals, saveJournals } = await open()
    expect(get(journals)).toEqual(JSON.parse(previous))
    expect(await manifest()).toMatchObject({ activeId: 'b', ids: ['a', 'b'] })
    expect(await saveJournals({ activeId: 'a', campaigns: [a] })).toBe(true)
    expect(await transaction(['archive'], 'readonly', ({ archive }) => read(archive.get('journalCampaign:b')))).toBeUndefined()
    expect(storage.get(savedKey)).toBe(previous)
    expect(storage.get(oldKey)).toBe(initial)
    vi.resetModules()
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(get((await open()).journals)).toEqual({ activeId: 'a', campaigns: [a] })
  })

  it('due aperture simultanee migrano la stessa copia con gli stessi identificativi', async () => {
    const [a, b] = await Promise.all([loadJournalArchive(), loadJournalArchive()])
    expect(a.revision).toBeTruthy()
    expect(b).toEqual(a)
    expect(a.value.campaigns).toHaveLength(1)
  })

  it('modificando una campagna non riscrive il contenuto delle altre', async () => {
    const { journals, saveJournals, editCampaign } = await open()
    const next = normalizeCampaign({ name: 'Isola' })
    await saveJournals({ campaigns: [...get(journals).campaigns, next], activeId: next.id })
    const put = vi.spyOn(IDBObjectStore.prototype, 'put')
    await editCampaign(c => ({ ...c, name: 'Porto' }))
    expect(put.mock.calls.map(([, key]) => key)).toEqual(['journalCampaign:' + next.id, 'journals'])
  })

  it('un indice incompleto non fa riapparire una vecchia copia al posto dei dati recenti', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { editCampaign } = await open()
    await editCampaign(c => ({ ...c, name: 'Recente' }))
    const index = await manifest()
    await transaction(['archive'], 'readwrite', ({ archive }) => archive.delete('journalCampaign:' + index.activeId))
    vi.resetModules()
    const { notesProblem, journals } = await open()
    expect(get(notesProblem)).toBe('loadError')
    expect(get(journals)).toBeNull()
    expect(await manifest()).toEqual(index)
  })

  it('non migra parzialmente campagne danneggiate e permette di riprovare', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = JSON.stringify({ campaigns: [normalizeCampaign(), { entries: [null] }] })
    storage.set(savedKey, bad)
    const { journals, notesProblem, loadJournals } = await open()
    expect(get(notesProblem)).toBe('loadError')
    expect(get(journals)).toBeNull()
    expect(storage.get(savedKey)).toBe(bad)
    expect(await manifest()).toBeUndefined()
    storage.delete(savedKey)
    await loadJournals()
    expect(get(journals).campaigns[0].entries[0].title).toBe('Prima sessione')
  })

  it('lascia leggibile la copia precedente se la transazione di migrazione fallisce', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    const { journals, notesProblem, saveJournals } = await open()
    expect(get(notesProblem)).toBe('saveError')
    expect(get(journals).campaigns[0].entries[0].title).toBe('Prima sessione')
    expect(await manifest()).toBeUndefined()
    expect(storage.get(oldKey)).toBe(initial)
    expect(await saveJournals(get(journals))).toBe(true)
    expect((await manifest()).activeId).toBe(get(journals).activeId)
  })
})

describe('Scritture ravvicinate e recupero del Diario', () => {
  const prefix = 'dnd-character-sheet.notes.pending.v1.'
  const pending = () => [...storage.keys()].find(key => key.startsWith(prefix))
  const rename = name => c => ({ ...c, name })
  beforeEach(() => vi.stubGlobal('window', new EventTarget()))

  it('pubblica subito le modifiche, ma scrive una sola volta per gruppo anche durante un salvataggio', async () => {
    const { journals, editCampaign, flushJournals } = await open()
    const put = vi.spyOn(IDBObjectStore.prototype, 'put')
    const edits = [editCampaign(rename('A')), editCampaign(rename('AB'))]
    expect(get(journals).campaigns[0].name).toBe('AB')
    expect(put).not.toHaveBeenCalled()
    flushJournals()
    edits.push(editCampaign(rename('ABC')), editCampaign(rename('ABCD')))
    expect(pending()).toBeUndefined()
    expect(await Promise.all(edits)).toEqual([true, true, true, true])
    expect(put.mock.calls.filter(([, key]) => key.startsWith('journalCampaign:')).map(([c]) => c.name)).toEqual(['AB', 'ABCD'])
    expect((await loadJournalArchive()).value).toEqual(get(journals))
  })

  it('conserva il testo dell’intero gruppo se fallisce la scrittura e permette di riprovare', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { journals, editCampaign, flushJournals, saveJournals, notesProblem } = await open()
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    const edits = [editCampaign(rename('A')), editCampaign(rename('AB'))]
    expect(await flushJournals()).toBe(false)
    expect(await Promise.all(edits)).toEqual([false, false])
    expect(get(notesProblem)).toBe('saveError')
    expect(get(journals).campaigns[0].name).toBe('AB')
    expect(await saveJournals(get(journals))).toBe(true)
    expect((await loadJournalArchive()).value).toEqual(get(journals))
  })

  it('recupera l’ultima modifica se solo la prima transazione è arrivata su disco', async () => {
    const { editCampaign, flushJournals } = await open()
    const first = editCampaign(rename('Porto'))
    flushJournals()
    const second = editCampaign(rename('Porto Nuovo'))
    window.dispatchEvent(new Event('pagehide'))
    const draft = storage.get(pending())
    const put = IDBObjectStore.prototype.put
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (value, id) {
      if (value.name === 'Porto Nuovo') throw new Error('Interruzione')
      return put.call(this, value, id)
    })
    expect(await first).toBe(true)
    expect(await second).toBe(false)
    expect((await manifest()).revision).toBe(JSON.parse(draft).writing)
    vi.restoreAllMocks()
    vi.resetModules()
    const reloaded = await open()
    expect(get(reloaded.journals).campaigns[0].name).toBe('Porto Nuovo')
    expect((await loadJournalArchive()).value).toEqual(get(reloaded.journals))
    expect(pending()).toBeUndefined()
  })

  it('non riscrive un gruppo già confermato prima della riapertura', async () => {
    const { editCampaign } = await open()
    const saving = editCampaign(rename('Porto'))
    window.dispatchEvent(new Event('beforeunload'))
    const copy = storage.get(pending())
    expect(await saving).toBe(true)
    expect(pending()).toBeUndefined()
    const original = await manifest()
    storage.set(prefix + 'last-tab', copy)
    vi.resetModules()
    expect(get((await open()).journals).campaigns[0].name).toBe('Porto')
    expect(await manifest()).toEqual(original)
    expect(pending()).toBeUndefined()
  })

  it('salva la bozza superata come copia senza sovrascrivere una revisione esterna', async () => {
    const { journals } = await open()
    const { campaigns, activeId } = get(journals)
    const draft = { base: (await manifest()).revision, revision: 'bozza', activeId, ids: [activeId], campaigns: campaigns.map(rename('Bozza')) }
    vi.resetModules()
    await (await open()).editCampaign(rename('Esterno'))
    storage.set(prefix + 'other', JSON.stringify(draft))
    vi.resetModules()
    const restored = await open()
    expect(get(restored.notesProblem)).toBe('recovered')
    const result = get(restored.journals)
    expect(result.activeId).toBe(activeId)
    expect(result.campaigns[0].name).toBe('Esterno')
    expect(result.campaigns[1].name).toContain('Bozza')
    expect(result.campaigns[1].id).not.toBe(activeId)
    expect(pending()).toBeUndefined()
    vi.resetModules()
    expect(get((await open()).journals)).toEqual(result)
  })

  it('ignora le copie danneggiate e recupera soltanto la campagna modificata', async () => {
    const { journals, saveJournals, editCampaign } = await open()
    const extra = normalizeCampaign({ name: 'Isola' })
    await saveJournals({ campaigns: [...get(journals).campaigns, extra], activeId: extra.id })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Interruzione') })
    const edit = editCampaign(rename('Mare'))
    window.dispatchEvent(new Event('pagehide'))
    expect(await edit).toBe(false)
    expect(JSON.parse(storage.get(pending())).campaigns.map(c => c.name)).toEqual(['Mare'])
    const broken = prefix + 'broken'
    storage.set(broken, '{')
    vi.resetModules()
    const restored = await open()
    expect(get(restored.notesProblem)).toBe('recoveryError')
    expect(get(restored.journals)).toEqual(get(journals))
    expect(storage.get(broken)).toBe('{')
    expect((await manifest()).activeId).toBe(extra.id)
  })

  it('lascia leggibile l’archivio e conserva la bozza se manca spazio durante il recupero', async () => {
    const { journals } = await open()
    const original = get(journals)
    const { activeId, campaigns } = original
    const draft = { base: (await manifest()).revision, revision: 'bozza', activeId, ids: [activeId], campaigns: campaigns.map(rename('Porto')) }
    storage.set(prefix + 'last-tab', JSON.stringify(draft))
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    vi.resetModules()
    const failed = await open()
    expect(get(failed.notesProblem)).toBe('recoveryError')
    expect(get(failed.journals)).toEqual(original)
    expect(await manifest()).toMatchObject({ revision: draft.base })
    expect(pending()).toBeDefined()
    vi.resetModules()
    expect(get((await open()).journals).campaigns[0].name).toBe('Porto')
    expect(pending()).toBeUndefined()
  })

  it('chiede conferma prima di uscire se la copia di emergenza non è disponibile', async () => {
    const { editCampaign } = await open()
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Quota') })
    const saving = editCampaign(rename('Appunti'))
    const close = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(close)
    expect(close.defaultPrevented).toBe(true)
    expect(await saving).toBe(true)
    const saved = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(saved)
    expect(saved.defaultPrevented).toBe(false)
  })

  it('salva la digitazione prima di importare e non inserisce nella bozza importazioni non confermate', async () => {
    const { editCampaign, journals, saveJournals } = await open()
    const edit = editCampaign(rename('Appunti'))
    const next = normalizeCampaign({ name: 'Isola' })
    const save = saveJournals({ campaigns: [...get(journals).campaigns, next], activeId: next.id }, { importing: true })
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(storage.get(pending())).campaigns.map(c => c.name)).toEqual(['Appunti'])
    expect(get(journals).campaigns).toHaveLength(1)
    expect(await edit).toBe(true)
    expect(await save).toBe(true)
    expect(get(journals).campaigns.map(c => c.name)).toEqual(['Appunti', 'Isola'])
    expect((await loadJournalArchive()).value).toEqual(get(journals))
  })
})

describe('Ripristino dei diari', () => {
  it('annulla anche la nuova campagna se il salvataggio dell’indice fallisce', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { journals, saveJournals } = await open()
    const original = get(journals)
    const campaign = normalizeCampaign({ name: 'Nuova' })
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (value, key) {
      if (key === 'journals') throw new Error('QuotaExceededError')
      return put.call(this, value, key)
    })
    const next = { campaigns: [...original.campaigns, campaign], activeId: campaign.id }
    expect(await saveJournals(next, { importing: true })).toBe(false)
    expect(get(journals)).toBe(original)
    expect(await transaction(['archive'], 'readonly', ({ archive }) => read(archive.get('journalCampaign:' + campaign.id)))).toBeUndefined()
    vi.resetModules()
    expect(get((await open()).journals)).toEqual(original)
  })

  it('importa una campagna separata mantenendo collegamenti, indizi, PNG e luoghi dopo il riavvio', async () => {
    const { journals, saveJournals } = await open()
    const { campaigns } = get(journals)
    const diary = {
      id: campaigns[0].id, name: 'Campagna',
      entries: [
        { id: 'a', title: 'Inizio', body: '[[Porto]]', links: ['b'], clues: [{ id: 'c', text: 'Lettera', done: true }] },
        { id: 'b', title: 'Porto' },
      ],
      npcs: [{ id: 'n', name: 'Mara', location: 'Porto' }], places: [{ id: 'p', name: 'Porto' }],
    }
    const copy = importCampaign({ format: 'dnd-campaign-notes', version: 2, notes: diary }, campaigns, 'Campagna')
    expect(copy.id).not.toBe(diary.id)
    expect(copy.name).toBe('Campagna (2)')
    expect(await saveJournals({ campaigns: [...campaigns, copy], activeId: copy.id }, { importing: true })).toBe(true)
    vi.resetModules()
    const result = get((await open()).journals)
    expect(result.campaigns[0]).toEqual(campaigns[0])
    expect(result.campaigns[1]).toEqual(copy)
    expect(result.campaigns[1].entries[0].references).toEqual([{ id: 'b', label: 'Porto' }])
    expect(storage.get(oldKey)).toBe(initial)
  })

  it('accetta la versione 1 e respinge i file non validi senza modifiche parziali', async () => {
    const { journals, saveJournals } = await open()
    const old = get(journals)
    const payload = { format: 'dnd-campaign-notes', version: 1, notes: JSON.parse(initial) }
    const campaign = importCampaign(payload, old.campaigns, 'Campagna')
    expect(campaign.entries[0].title).toBe('Prima sessione')
    for (const notes of [null, {}, { entries: [null] }, { entries: [{ id: 'x' }, { id: 'x' }] }, { npcs: [{ name: {} }] }]) {
      expect(importCampaign({ ...payload, notes }, old.campaigns, 'Campagna')).toBeNull()
    }
    vi.resetModules()
    await (await open()).editCampaign(c => ({ ...c, name: 'Modifiche esterne' }))
    expect(await saveJournals({ campaigns: [...old.campaigns, campaign], activeId: campaign.id }, { importing: true })).toBe(true)
    expect(get(journals).campaigns.map(c => c.name)).toEqual(['Modifiche esterne', campaign.name])
    vi.resetModules()
    expect(get((await open()).journals)).toEqual(get(journals))
  })
})

describe('Revisioni indipendenti del Diario', () => {
  const a = normalizeCampaign({ id: 'a', name: 'Isola', entries: [{ id: 'x', title: 'Porto' }] })
  const b = normalizeCampaign({ id: 'b', name: 'Terra' })
  const initial = { campaigns: [a, b], activeId: 'a' }
  const rename = name => c => ({ ...c, name })
  const names = value => value.campaigns.map(c => c.name)
  const windows = async () => {
    const first = await open()
    vi.resetModules()
    return [first, await open()]
  }
  beforeEach(() => storage.set(savedKey, JSON.stringify(initial)))

  it('aggiorna solo la revisione della campagna scritta e combina salvataggi simultanei', async () => {
    const [left, right] = await Promise.all([loadJournalArchive(), loadJournalArchive()])
    const [one, two] = await Promise.all([
      storeJournalArchive(left, { campaigns: [rename('A1')(a), left.value.campaigns[1]], activeId: 'a' }),
      storeJournalArchive(right, { campaigns: [right.value.campaigns[0], rename('B1')(b)], activeId: 'b' }),
    ])
    const saved = await loadJournalArchive()
    expect(names(saved.value)).toEqual(['A1', 'B1'])
    expect(saved.revisions.get('a')).toBe(one.revision)
    expect(saved.revisions.get('b')).toBe(two.revision)
    expect(saved.indexRevision).toBe(two.revision)
    const last = await storeJournalArchive(saved, { ...saved.value, campaigns: [rename('A2')(a), saved.value.campaigns[1]] })
    expect(last.indexRevision).toBe(saved.indexRevision)
    expect(last.revisions.get('b')).toBe(saved.revisions.get('b'))
    await expect(storeJournalArchive(left, { ...left.value, campaigns: [a] })).rejects.toThrow(JournalConflict)
    expect(names((await loadJournalArchive()).value)).toEqual(['A2', 'B1'])
  })

  it('legge gli indici precedenti senza creare revisioni incompatibili tra finestre', async () => {
    await transaction(['archive'], 'readwrite', ({ archive }) => {
      archive.put({ activeId: 'a', ids: ['a', 'b'], revision: 'v1' }, 'journals')
      archive.put(a, 'journalCampaign:a')
      archive.put(b, 'journalCampaign:b')
    })
    const [left, right] = await windows()
    await left.editCampaign(rename('Nuova isola'))
    await right.saveJournals({ ...get(right.journals), activeId: 'b' })
    expect(await right.editCampaign(rename('Nuova terra'))).toBe(true)
    await left.refreshJournals()
    expect(names(get(left.journals))).toEqual(['Nuova isola', 'Nuova terra'])
    expect(get(left.journals).activeId).toBe('a')
    expect(get(right.journals).activeId).toBe('b')
    expect(new Map((await manifest()).revisions).size).toBe(2)
  })

  it('non perde inserimenti o eliminazioni esterne salvando un indice precedente', async () => {
    const left = await loadJournalArchive()
    const right = await loadJournalArchive()
    const extra = normalizeCampaign({ id: 'c', name: 'Luna' })
    await storeJournalArchive(left, { campaigns: [left.value.campaigns[0], extra], activeId: 'c' })
    const saved = await storeJournalArchive(right, { campaigns: [rename('Mare')(a), right.value.campaigns[1]], activeId: 'a' })
    expect(names(saved.value)).toEqual(['Mare', 'Luna'])
    expect(saved.value.activeId).toBe('a')
    expect((await manifest()).activeId).toBe('c')
  })

  it('un conflitto si risolve salvando la sola campagna modificata come copia indipendente', async () => {
    const [left, right] = await windows()
    await left.editCampaign(rename('Salvata'))
    expect(await right.editCampaign(rename('Locale'))).toBe(false)
    expect(get(right.journalConflicts)).toEqual(['a'])
    expect(await right.resolveJournalConflict('copy')).toBe(true)
    const result = get(right.journals)
    expect(names(result)).toEqual(['Salvata', 'Terra', 'Locale · notes.localCopy'])
    expect(result.activeId).toBe(result.campaigns[2].id)
    expect(result.campaigns[2].entries).toEqual(a.entries)
    expect(get(right.notesProblem)).toBe('')
    expect(await right.editCampaign(rename('Copia'))).toBe(true)
    expect(names((await loadJournalArchive()).value)).toEqual(['Salvata', 'Terra', 'Copia'])
  })

  it('usa la versione salvata solo per i conflitti e non resuscita una campagna eliminata', async () => {
    const [left, right] = await windows()
    await left.saveJournals({ campaigns: [get(left.journals).campaigns[1]], activeId: 'b' })
    expect(await right.saveJournals({ campaigns: [rename('Locale')(a), rename('Foresta')(b)], activeId: 'a' })).toBe(false)
    expect(await right.resolveJournalConflict('remote')).toBe(true)
    expect(names(get(right.journals))).toEqual(['Foresta'])
    expect(get(right.journals).activeId).toBe('b')
    expect((await loadJournalArchive()).value).toEqual(get(right.journals))
  })

  it('non scarta altri conflitti nati durante la conferma della risoluzione', async () => {
    const [left, right] = await windows()
    await left.editCampaign(rename('A1'))
    expect(await right.saveJournals({ campaigns: [rename('A2')(a), rename('B2')(b)], activeId: 'a' })).toBe(false)
    await left.saveJournals({ campaigns: [get(left.journals).campaigns[0], rename('B1')(b)], activeId: 'b' })
    expect(await right.resolveJournalConflict('remote')).toBe(false)
    expect(get(right.journalConflicts)).toEqual(['a', 'b'])
    expect(names(get(right.journals))).toEqual(['A2', 'B2'])
    expect(names((await loadJournalArchive()).value)).toEqual(['A1', 'B1'])
  })

  it('un aggiornamento esterno non sostituisce la digitazione in attesa di scrittura', async () => {
    const [left, right] = await windows()
    await left.editCampaign(rename('A1'))
    const editing = right.editCampaign(rename('A2'))
    await right.refreshJournals()
    expect(get(right.journals).campaigns[0].name).toBe('A2')
    await right.flushJournals()
    expect(await editing).toBe(false)
    expect(await right.resolveJournalConflict('remote')).toBe(true)
    expect(get(right.journals).campaigns[0].name).toBe('A1')
    expect(get(right.notesProblem)).toBe('')
  })

  it('recupera la bozza nella campagna originale se nel frattempo cambia solo un’altra campagna', async () => {
    const snapshot = await loadJournalArchive()
    const { keepJournalDraft } = await import('../src/lib/journalArchive.js')
    keepJournalDraft(snapshot, null, { revision: 'draft' },
      { campaigns: [rename('Mare')(a), snapshot.value.campaigns[1]], activeId: 'a' })
    await storeJournalArchive(snapshot, { campaigns: [snapshot.value.campaigns[0], rename('Costa')(b)], activeId: 'b' })
    const recovered = await loadJournalArchive()
    expect(names(recovered.value)).toEqual(['Mare', 'Costa'])
    expect(recovered.value.activeId).toBe('b')
    expect(recovered.warning).toBeUndefined()
    expect((await loadJournalArchive()).value).toEqual(recovered.value)
  })

  it('non riapplica una bozza già salvata dopo una scrittura su una campagna diversa', async () => {
    const snapshot = await loadJournalArchive()
    const { keepJournalDraft } = await import('../src/lib/journalArchive.js')
    const updated = { campaigns: [rename('Mare')(a), snapshot.value.campaigns[1]], activeId: 'a' }
    keepJournalDraft(snapshot, null, { revision: 'draft' }, updated)
    const next = await storeJournalArchive(snapshot, updated, 'draft')
    await storeJournalArchive(next, { campaigns: [next.value.campaigns[0], rename('Costa')(b)], activeId: 'b' })
    const before = await manifest()
    const recovered = await loadJournalArchive()
    expect(await manifest()).toEqual(before)
    expect(names(recovered.value)).toEqual(['Mare', 'Costa'])
    expect(recovered.value.activeId).toBe('b')
  })

  it('mantiene in memoria le modifiche in conflitto se fallisce la scrittura della copia', async () => {
    const [left, right] = await windows()
    await left.editCampaign(rename('A1'))
    expect(await right.editCampaign(rename('A2'))).toBe(false)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    expect(await right.resolveJournalConflict('copy')).toBe(false)
    expect(get(right.notesProblem)).toBe('conflict')
    expect(names(get(right.journals))).toEqual(['A2', 'Terra'])
    expect(names((await loadJournalArchive()).value)).toEqual(['A1', 'Terra'])
    expect(await right.resolveJournalConflict('copy')).toBe(true)
    expect(names((await loadJournalArchive()).value)).toEqual(['A1', 'Terra', 'A2 · notes.localCopy'])
  })
})
