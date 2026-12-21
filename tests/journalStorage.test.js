import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { normalizeCampaign, updateItem } from '../src/lib/journal.js'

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
