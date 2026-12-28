import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { get } from 'svelte/store'
import { newGrid } from '../src/lib/battleGrid.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { fetchCharacter, recordFor, saveRecords } from '../src/lib/characterArchive.js'
import { openLinkedEncounter, prepareLink, syncLinkedSheet } from '../src/lib/tableSheet.js'
import { encounterChange, newEncounter } from '../src/lib/encounter.js'
import { createEncounterSession } from '../src/lib/encounterSession.ts'
import { encounters } from '../src/lib/mapLibrary.js'

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function setup() {
  const creature = { ...blankCreature('hero'), name: 'Mira', sheetId: 'sheet', binding: 'local' }
  const state = encounterChange(newEncounter('Ponte', newGrid(8)), 'add', { creature })
  const initial = await encounters.save(state)
  const id = state.participants[0].id
  const options = {
    commit: vi.fn(), failed: vi.fn(), copyName: vi.fn(async () => null),
    approve: vi.fn(async () => true), online: vi.fn(() => true),
  }
  const session = createEncounterSession(initial, options)
  const damage = () => session.apply('health', { id, amount: -3 }, id)
  const command = { op: 'command', id, version: initial.revision }
  const offer = { ...command, kind: 'offer', profile: { ...blankCreature('hero'), name: 'Nora' } }
  return { session, options, initial, id, damage, command, offer }
}

async function linked() {
  const { session, options, initial, id, damage } = await setup()
  const c = { ...defaultCharacter(), name: 'Lia', hp: { current: 11, max: 14, temp: 0 } }
  const [row] = await saveRecords([{ record: recordFor(c), expected: null }])
  const sources = {}
  const profile = fromSheet(c, undefined, sources)
  const owner = 'master/' + initial.id
  const link = prepareLink(owner, row, c, profile, sources)
  const creature = { ...profile, binding: link.binding }
  const connect = () => session.apply('edit', { id, creature, replaceProfile: true }, id, link)
  const latest = () => get(session).record
  const hero = () => latest().encounter.participants[0]
  const sync = () => syncLinkedSheet('master/' + latest().id, hero(), undefined, latest().revision)
  const sheet = async () => (await fetchCharacter(c.meta.id)).sheet
  return { session, options, id, damage, c, row, owner, link, connect, latest, hero, sync, sheet }
}

describe('sessione Master', () => {
  it('la copia di uno scontro sincronizzato è indipendente anche dopo più annullamenti', async () => {
    const { connect, session, latest, hero, damage, options, sheet, sync, owner } = await linked()
    await connect()
    await session.apply('initiative', { id: hero().id, value: 15 }, hero().id)
    const original = await encounters.save({ ...latest().encounter, name: 'Originale' }, latest())
    options.copyName.mockResolvedValueOnce('Copia')
    expect(await damage()).toBe(true)
    expect(hero().hp).toBe(8)
    expect(hero()).not.toHaveProperty('binding')
    expect(hero()).not.toHaveProperty('sheetId')
    expect((await sheet()).hp.current).toBe(11)
    expect(await sync()).toBeNull()
    for (let i = 0; i < 2; i++) {
      expect(await session.undo()).not.toBeNull()
      expect(latest().encounter.name).toBe('Copia')
      expect(hero().binding).toBeUndefined()
      expect(hero().sheetId).toBeUndefined()
    }
    expect(await openLinkedEncounter(original.id)).toEqual(original)
    expect(await syncLinkedSheet(owner, original.encounter.participants[0], undefined, original.revision)).toEqual({ name: 'Lia' })
  })

  it('scollega, libera la scheda e permette di ricollegarla senza riscrivere i vecchi PF', async () => {
    const { connect, session, latest, hero, damage, sheet, sync, c, owner, row, id } = await linked()
    expect(await connect()).toBe(true)
    const old = hero()
    expect(await session.apply('add', { creature: { ...old } }, id)).toBe(false)
    await damage()
    await sync()
    expect((await sheet()).hp.current).toBe(8)
    expect(await session.disconnect(old)).toBe(false)
    expect(await session.disconnect(hero())).toBe(true)
    expect((await openLinkedEncounter(latest().id)).encounter.participants[0].sheetId).toBeUndefined()
    await session.undo()
    expect(hero().hp).toBe(11)
    expect(hero().binding).toBeUndefined()
    expect(await syncLinkedSheet(owner, old, undefined, latest().revision)).toBeNull()
    const fresh = await fetchCharacter(row.sheet.meta.id)
    const sources = {}
    const profile = fromSheet(fresh.sheet, undefined, sources)
    const link = prepareLink(owner, fresh, fresh.sheet, profile, sources)
    const creature = { ...profile, binding: link.binding }
    expect(await session.apply('edit', { id, creature, replaceProfile: true }, id, link)).toBe(true)
    expect(hero()).toMatchObject({ id, sheetId: c.meta.id, hp: 8 })
    await damage()
    await sync()
    expect((await sheet()).hp.current).toBe(5)
    await session.undo()
    await sync()
    expect((await sheet()).hp.current).toBe(8)
    await session.undo()
    expect(hero().binding).toBeUndefined()
    expect(await syncLinkedSheet(owner, { ...creature, id }, undefined, latest().revision)).toBeNull()
  })

  it('ripara vecchie copie senza revocare il collegamento dello scontro originale', async () => {
    const { connect, latest, session, hero, sync, damage, sheet, options } = await linked()
    await connect()
    const copy = await encounters.save(latest().encounter)
    expect((await openLinkedEncounter(copy.id)).encounter.participants[0].binding).toBeUndefined()
    const stale = createEncounterSession(copy, options)
    expect(await stale.disconnect(copy.encounter.participants[0])).toBe(true)
    expect((await openLinkedEncounter(latest().id)).encounter.participants[0].binding).toBe(hero().binding)
    await damage()
    await sync()
    expect((await sheet()).hp.current).toBe(8)
    expect(get(session).canUndo).toBe(true)
  })

  it('non collega una scheda modificata durante la conferma e lascia intatto lo scontro', async () => {
    const { c, row, connect, latest, options, sheet } = await linked()
    const original = latest()
    await saveRecords([{ record: recordFor({ ...c, name: 'Aggiornata' }), expected: row.revision }])
    expect(await connect()).toBe(false)
    expect(options.failed).toHaveBeenCalledWith('link')
    expect(await encounters.get(original.id)).toEqual(original)
    expect((await sheet()).name).toBe('Aggiornata')
  })

  it('ripristina anche il collegamento se manca spazio per salvare lo scollegamento', async () => {
    const { connect, latest, session, hero, damage, sync, sheet } = await linked()
    await connect()
    const original = latest()
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    expect(await session.disconnect(hero())).toBe(false)
    expect(await openLinkedEncounter(original.id)).toEqual(original)
    await damage()
    await sync()
    expect((await sheet()).hp.current).toBe(8)
  })

  it('la copia creata annullando non riattiva il profilo remoto di un giocatore', async () => {
    const { session, options, offer, id, damage } = await setup()
    offer.profile.binding = crypto.randomUUID()
    expect(await session.receive(offer, id)).toBe(true)
    await damage()
    const current = get(session).record
    await encounters.save(current.encounter, current)
    options.copyName.mockResolvedValueOnce('Ponte 2')
    const restored = await session.undo()
    expect(restored.state.participants[0]).not.toHaveProperty('binding')
    expect(restored.state.name).toBe('Ponte 2')
    await session.undo()
    const [pawn] = get(session).record.encounter.participants
    expect(pawn.sheetId).toBeUndefined()
    expect(pawn.binding).toBeUndefined()
    expect((await encounters.get(current.id)).encounter.participants[0].binding).toBe(offer.profile.binding)
  })

  it('pubblica solo la revisione salvata e annulla insieme stato e selezione', async () => {
    const { session, options, initial, damage, id } = await setup()
    const pending = damage()
    expect(get(session)).toEqual({ record: initial, busy: true, canUndo: false })
    expect(options.commit).not.toHaveBeenCalled()
    expect(await damage()).toBe(false)
    expect(await pending).toBe(true)
    const saved = await encounters.get(initial.id)
    expect(saved.revision).not.toBe(initial.revision)
    expect(saved.encounter.participants[0].hp).toBe(7)
    expect(get(session)).toEqual({ record: saved, busy: false, canUndo: true })
    expect(options.commit).toHaveBeenCalledExactlyOnceWith(saved)

    expect(await session.undo()).toEqual({ state: initial.encounter, selectedId: id })
    const restored = await encounters.get(initial.id)
    expect(restored.encounter).toEqual(initial.encounter)
    expect(restored.revision).not.toBe(saved.revision)
    expect(get(session)).toEqual({ record: restored, busy: false, canUndo: false })
    expect(options.commit).toHaveBeenLastCalledWith(restored)
    expect(await session.undo()).toBeNull()
  })

  it('permette di riprovare un annullamento dopo un errore di scrittura', async () => {
    const { session, options, damage } = await setup()
    await damage()
    const before = get(session)
    vi.spyOn(encounters, 'save').mockRejectedValueOnce(new Error('quota'))
    expect(await session.undo()).toBeNull()
    expect(get(session)).toEqual(before)
    expect(options.failed).toHaveBeenCalledExactlyOnceWith('save')
    expect(options.commit).toHaveBeenCalledOnce()
    expect(await session.undo()).not.toBeNull()
    expect(get(session).canUndo).toBe(false)
  })

  it('conserva una modifica già salvata anche se la pubblicazione al tavolo fallisce', async () => {
    const { session, options, initial, damage } = await setup()
    options.commit.mockImplementationOnce(() => { throw new Error('offline') })
    expect(await damage()).toBe(true)
    const saved = await encounters.get(initial.id)
    expect(saved.encounter.participants[0].hp).toBe(7)
    expect(get(session)).toEqual({ record: saved, busy: false, canUndo: true })
    expect(options.failed).toHaveBeenCalledExactlyOnceWith('publish')
    await session.undo()
    expect(get(session).record.encounter).toEqual(initial.encounter)
  })

  it('in caso di conflitto lascia intatta la revisione più recente anche se si sceglie una copia', async () => {
    const { session, options, initial, damage } = await setup()
    const other = await encounters.save({ ...initial.encounter, name: 'Nuovo ponte' }, initial)
    expect(await damage()).toBe(false)
    expect(get(session)).toEqual({ record: initial, busy: false, canUndo: false })
    expect(options.commit).not.toHaveBeenCalled()

    options.copyName.mockResolvedValueOnce('Copia')
    expect(await damage()).toBe(true)
    const copy = get(session).record
    expect(copy.id).not.toBe(initial.id)
    expect(copy.encounter.name).toBe('Copia')
    expect(copy.encounter.participants[0].hp).toBe(7)
    expect(options.commit).toHaveBeenCalledExactlyOnceWith(copy)
    expect(await encounters.get(other.id)).toEqual(other)
    expect(await encounters.get(copy.id)).toEqual(copy)
    expect(options.failed).not.toHaveBeenCalled()
  })

  it('mantiene le ultime 40 modifiche senza perdere la prima iniziativa salvata', async () => {
    const { session, id } = await setup()
    for (let value = 1; value <= 41; value++) {
      expect(await session.apply('initiative', { id, value }, id)).toBe(true)
    }
    for (let i = 0; i < 40; i++) expect(await session.undo()).not.toBeNull()
    expect(get(session).record.encounter.participants[0].initiative).toBe(1)
    expect(await session.undo()).toBeNull()
  })

  it('ricontrolla connessione e revisione dopo la conferma del profilo', async () => {
    const { session, options, offer, id, damage } = await setup()
    expect(await session.receive({ ...offer, profile: {} }, id)).toBe(false)
    expect(options.approve).not.toHaveBeenCalled()
    options.online.mockReturnValueOnce(false)
    expect(await session.receive(offer, id)).toBe(false)
    expect(options.commit).not.toHaveBeenCalled()
    options.approve.mockImplementationOnce(async () => damage())
    expect(await session.receive(offer, id)).toBe(false)
    expect(get(session).record.encounter.participants[0]).toMatchObject({ name: 'Mira', hp: 7 })
    expect(await session.receive(offer, id)).toBe(false)
    expect(options.approve).toHaveBeenCalledTimes(2)
    expect(options.commit).toHaveBeenCalledOnce()
  })

  it('accetta un profilo remoto senza conservare il collegamento alla scheda locale', async () => {
    const { session, offer, id, initial } = await setup()
    offer.profile.sheetId = 'altra-scheda'
    expect(await session.receive(offer, id)).toBe(true)
    const [hero] = (await encounters.get(initial.id)).encounter.participants
    expect(hero).toMatchObject({ name: 'Nora', id })
    expect(hero.sheetId).toBeUndefined()
    expect(hero.binding).toBeUndefined()
    await session.undo()
    expect(get(session).record.encounter.participants[0].sheetId).toBe('sheet')
  })

  it('applica i permessi del giocatore anche per il cambio turno e scarta i comandi ripetuti', async () => {
    const { session, command, id } = await setup()
    await session.apply('place', { id, cell: 0 }, id)
    await session.apply('initiative', { id, value: 10 }, id)
    await session.apply('start', {}, id)
    const next = { ...command, version: get(session).record.revision, kind: 'next' }
    expect(await session.receive({ ...next, kind: 'health', amount: -3 }, id)).toBe(false)
    expect(await session.receive({ ...next, id: 'altra-pedina' }, id)).toBe(false)
    expect(await session.receive(next, id)).toBe(true)
    expect(await session.receive(next, id)).toBe(false)
    expect(get(session).record.encounter.round).toBe(2)
  })
})
