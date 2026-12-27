import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { get } from 'svelte/store'
import { newGrid } from '../src/lib/battleGrid.js'
import { blankCreature } from '../src/lib/creatures.js'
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

describe('sessione Master', () => {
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
