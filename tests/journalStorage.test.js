import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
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
const open = () => import('../src/stores/notes.js')

beforeEach(() => {
  vi.resetModules()
  storage.clear()
  storage.set(oldKey, initial)
  vi.stubGlobal('localStorage', {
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
    editCampaign(c => updateItem(c, 'entries', 'a', { title: 'Indagini' }))
    editCampaign(c => updateItem(c, 'entries', 'a', { body: 'Una lettera' }))
    expect(storage.get(oldKey)).toBe(initial)
    vi.resetModules()
    const { journals } = await open()
    expect(get(journals).campaigns[0].entries[0]).toMatchObject({ title: 'Indagini', body: 'Una lettera' })
  })

  it('separa la campagna selezionata dalle altre anche dopo la riapertura', async () => {
    const { journals, saveJournals, editCampaign } = await open()
    const next = normalizeCampaign({ name: 'Isola' })
    saveJournals({ campaigns: [...get(journals).campaigns, next], activeId: next.id })
    editCampaign(c => ({ ...c, name: 'Porto' }))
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
    const { editCampaign, notesProblem } = await open()
    storage.set(savedKey, 'altra scheda')
    editCampaign(c => ({ ...c, name: 'Scontro' }))
    expect(get(notesProblem)).toBe('conflict')
    expect(storage.get(savedKey)).toBe('altra scheda')
  })

  it('mantiene i dati in memoria per esportarli se il browser esaurisce lo spazio', async () => {
    const { editCampaign, journals, notesProblem } = await open()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    editCampaign(c => ({ ...c, name: 'Appunti da esportare' }))
    expect(get(notesProblem)).toBe('saveError')
    expect(get(journals).campaigns[0].name).toBe('Appunti da esportare')
    expect(storage.get(oldKey)).toBe(initial)
  })
})

describe('Ripristino dei diari', () => {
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
    expect(saveJournals({ campaigns: [...campaigns, copy], activeId: copy.id }, { importing: true })).toBe(true)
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
    storage.set(savedKey, 'Modifiche esterne')
    expect(saveJournals({ campaigns: [...old.campaigns, campaign], activeId: campaign.id }, { importing: true })).toBe(false)
    expect(get(journals)).toEqual(old)
    expect(storage.get(savedKey)).toBe('Modifiche esterne')
  })
})
