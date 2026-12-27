import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { read, transaction } from '../src/lib/data/browserStorage.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { fitBackground } from '../src/lib/mapImage.js'
import { encounters, listMaps, monsters, saveMap } from '../src/lib/mapLibrary.js'
import { activeOf, encounterChange, newEncounter } from '../src/lib/encounter.js'
import { respond } from '../src/lib/liveTable.js'
import { changeGrip } from '../src/lib/tableHands.js'
import { exportMasterBackup, restoreMasterBackup } from '../src/lib/masterBackup.js'

const fresh = () => vi.stubGlobal('indexedDB', new IDBFactory())
beforeEach(() => {
  fresh()
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function library() {
  const grid = { ...newGrid(12, 8), name: 'Il guado', tiles: { 3: 'wall', 4: 'water' },
    background: fitBackground({ src: 'data:image/webp;base64,UklGRg==', ratio: 2, opacity: 0.6 }, 12, 8) }
  const creature = { ...blankCreature(), name: 'Ombra', notes: 'Segreto del Master',
    attacks: [{ name: 'Morso', damage: '1d6+3', hit: 4, range: 5, long: 5 }] }
  const c = defaultCharacter()
  c.name = 'Lia'
  c.equipment = [{ id: 'my-dagger', ref: 'dagger', name: 'Pugnale', qty: 1, equipped: true }]
  let state = newEncounter('Il ponte', grid)
  for (const [profile, cell, value] of [[{ ...fromSheet(c), binding: 'local-only' }, 12, 16], [creature, 14, 8]]) {
    state = encounterChange(state, 'add', { creature: profile })
    const { id } = state.participants.at(-1)
    state = encounterChange(state, 'place', { id, cell })
    state = encounterChange(state, 'initiative', { id, value })
  }
  state = encounterChange(state, 'start')
  state = encounterChange(state, 'health', { id: state.activeId, amount: -2 })
  state = encounterChange(state, 'promptReaction', { id: state.participants[1].id })
  const map = await saveMap(grid)
  const monster = await monsters.save(creature)
  const session = await encounters.save(state)
  await transaction(['archive'], 'readwrite', ({ archive }) => {
    archive.put({ secret: 'private' }, 'tableSheet:local-only')
    archive.put({ secret: 'private' }, 'journals')
    archive.put('private', 'active')
  })
  return { map, monster, session }
}

const exported = async () => JSON.parse(JSON.stringify(await exportMasterBackup()))

describe('Backup del Master', () => {
  it('mantiene setup, scontri conclusi, oggetti a terra e incantesimi personalizzati', async () => {
    const { session } = await library()
    const setup = newEncounter('Preparazione', newGrid())
    const play = respond(session.encounter, { id: session.encounter.interrupt.id, index: -1 })
    const state = changeGrip(play, { id: play.activeId, operation: 'drop', side: 'right', slot: 0 })
    const ended = encounterChange(state, 'finish')
    await encounters.save(setup)
    await encounters.save(ended)
    const spell = { key: '', name: 'Onda', level: 1, cost: 'action', atWill: true, range: 30, hit: 4, dc: 13,
      tier: 1, rounds: 1, custom: { shape: 'one', count: 1, radius: 5, dice: '2d6', damageType: 'cold' } }
    await monsters.save({ ...blankCreature(), name: 'Mago', spells: [spell] })
    const file = await exported()
    fresh()
    await restoreMasterBackup(file)
    const states = (await encounters.list()).map(r => r.encounter)
    expect(states.find(s => !s.round)).toEqual(setup)
    expect(states.find(s => s.finished).ground).toEqual(ended.ground)
    expect(ended.ground).toHaveLength(1)
    expect((await monsters.list()).find(r => r.creature.name === 'Mago').creature.spells).toEqual([spell])
  })

  it('trasporta mappe, mostri, turni e reazioni tra dispositivi senza riattivare i collegamenti', async () => {
    const { map, monster, session } = await library()
    const file = await exported()
    expect(file).toMatchObject({ format: 'dnd-master-backup', version: 1 })
    expect(JSON.stringify(file)).not.toMatch(/local-only|private|sheetId|binding/)
    expect(file.maps).toHaveLength(1)
    expect(file.monsters).toHaveLength(1)
    expect(file.encounters).toHaveLength(1)
    expect(activeOf((await encounters.get(session.id)).encounter).binding).toBe('local-only')
    fresh()
    file.encounters[0].encounter.participants[0].binding = 'injected'
    file.encounters[0].encounter.participants[0].sheetId = 'injected'
    await restoreMasterBackup(file)
    const [copy] = await listMaps()
    expect(copy.grid).toEqual(map.grid)
    expect(copy.updatedAt).toBe(map.updatedAt)
    expect((await monsters.list())[0].creature).toEqual(monster.creature)
    const [{ encounter: state }] = await encounters.list()
    expect(activeOf(state)).toMatchObject({ name: 'Lia', hp: 8, initiative: 16, cell: 12 })
    expect(activeOf(state).load[0].name).toBe('Pugnale')
    expect(activeOf(state)).not.toHaveProperty('binding')
    expect(activeOf(state)).not.toHaveProperty('sheetId')
    expect(state.grid).toEqual(map.grid)
    expect(state.interrupt).toEqual(session.encounter.interrupt)
    const next = respond(state, { id: state.interrupt.id, index: -1 })
    expect(activeOf(encounterChange(next, 'next', { id: next.activeId })).name).toBe('Ombra')
  })

  it('aggiunge copie con ID e revisioni indipendenti e lascia intatti gli altri archivi', async () => {
    const { map, monster, session } = await library()
    const file = await exported()
    const newer = await saveMap({ ...map.grid, name: 'Aggiornata' }, map)
    await restoreMasterBackup(file)
    for (const [existing, rows] of [[newer, await listMaps()], [monster, await monsters.list()], [session, await encounters.list()]]) {
      expect(rows).toHaveLength(2)
      expect(rows.find(r => r.id === existing.id)).toEqual(existing)
      expect(rows.find(r => r.id !== existing.id).revision).not.toBe(existing.revision)
    }
    expect(await transaction(['archive'], 'readonly', ({ archive }) => read(archive.get('active')))).toBe('private')
  })

  it('mostra il riepilogo prima di scrivere e rispetta l’annullamento', async () => {
    await library()
    const file = await exported()
    fresh()
    const cancel = vi.fn(async () => false)
    expect(await restoreMasterBackup(file, cancel)).toBe(false)
    expect(cancel).toHaveBeenCalledWith({ maps: 1, monsters: 1, encounters: 1 })
    expect(await listMaps()).toEqual([])
    expect(await monsters.list()).toEqual([])
    expect(await encounters.list()).toEqual([])
  })

  it('respinge file errati o corrotti anche nell’ultimo scontro senza ripristini parziali', async () => {
    await library()
    const file = await exported()
    fresh()
    for (const corrupt of [
      f => { f.format = 'dnd-character-backup' },
      f => { f.version = 2 },
      f => { delete f.monsters },
      f => { f.maps[0].grid.background.src = 'https://example.org/a.png' },
      f => { f.maps[0].grid.tiles[999] = 'door' },
      f => { f.monsters[0].creature.attacks[0].damage = 'bad' },
      f => { f.encounters[0].encounter.grid.actor = -1 },
      f => { f.encounters[0].encounter.activeId = 'missing' },
      f => { f.encounters[0].encounter.participants[1].id = f.encounters[0].encounter.activeId },
      f => { f.encounters[0].encounter.participants[1].cell = 12 },
      f => { f.encounters[0].encounter.participants[0].load = [null] },
      f => { f.encounters[0].encounter.interrupt.options = {} },
      f => { f.encounters[0].encounter.interrupt.resume = {} },
      f => { f.encounters[0].encounter.participants[0].changing = { slot: 500, remaining: 3, total: 5, don: true } },
      f => { f.encounters[0].encounter.lastStrike = { details: [{}] } },
    ]) {
      const bad = structuredClone(file)
      corrupt(bad)
      await expect(restoreMasterBackup(bad)).rejects.toThrow()
    }
    expect(await listMaps()).toEqual([])
    expect(await monsters.list()).toEqual([])
    expect(await encounters.list()).toEqual([])
  })

  it('annulla tutte le scritture se manca spazio durante il ripristino', async () => {
    await library()
    const file = await exported()
    fresh()
    const add = IDBObjectStore.prototype.add
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (value, key) {
      if (value.encounter) throw new Error('QuotaExceededError')
      return add.call(this, value, key)
    })
    await expect(restoreMasterBackup(file)).rejects.toThrow('QuotaExceededError')
    expect(await listMaps()).toEqual([])
    expect(await monsters.list()).toEqual([])
    expect(await encounters.list()).toEqual([])
  })
})
