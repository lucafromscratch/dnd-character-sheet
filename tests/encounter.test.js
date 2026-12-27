import { afterEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { bestiary, blankCreature, fromSheet, validCreature } from '../src/lib/creatures.js'
import { activeOf, canPlace, encounterChange, encounterPaths, encounterTarget, footprint, newEncounter, ready, rollAttack } from '../src/lib/encounter.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { encounters, listMaps, MapConflict, monsters, saveMap } from '../src/lib/mapLibrary.js'

const catalog = bestiary(key => key.split('.').at(-1))
const monster = name => catalog.find(r => r.id === name).creature
const hero = { ...blankCreature('hero'), name: 'Aria', temp: 3 }
const empty = (tiles = {}) => newEncounter('Ponte', { ...newGrid(10, 6), name: 'Fiume', tiles })
const change = (s, type, input) => {
  const next = encounterChange(s, type, input, () => .5)
  expect(next, type).toBeTruthy()
  return next
}
const add = (s, creature, count = 1) => change(s, 'add', { creature, count })
const place = (s, index, cell) => change(s, 'place', { id: s.participants[index].id, cell })
const start = s => change(change(s, 'roll'), 'start')
const next = s => change(s, 'next', { id: s.activeId })
function scene(...members) {
  return members.reduce((s, [creature, cell], i) => place(add(s, creature), i, cell), empty())
}

describe('Bestiario e schede', () => {
  it('valida profili e formule, crea creature indipendenti e impedisce copie di una stessa scheda', () => {
    expect(catalog.every(r => validCreature(r.creature))).toBe(true)
    const wolf = monster('wolf')
    expect(encounterChange(empty(), 'add', { creature: wolf, count: 0 })).toBeNull()
    expect(validCreature({ ...wolf, attacks: [{ ...wolf.attacks[0], damage: '5d' }] })).toBe(false)
    expect(validCreature({ ...wolf, hp: 100 })).toBe(false)
    const c = defaultCharacter()
    c.abilities.dex = 16
    c.initiativeBonus = 2
    c.exhaustion = 1
    c.conditions = ['invisible']
    const stats = fromSheet(c)
    expect(stats).toMatchObject({ bonus: 3, mode: 'advantage', speed: 25, hp: 10, sheetId: c.meta.id })
    expect(stats).not.toHaveProperty('equipment')
    const s = add(empty(), stats)
    expect(encounterChange(s, 'add', { creature: stats })).toBeNull()
    expect(change(s, 'health', { id: s.participants[0].id, amount: -7 }).participants[0].hp).toBe(3)
    expect(c.hp.current).toBe(10)
  })

  afterEach(() => vi.unstubAllGlobals())
  it('salva la partita con una copia di mappa e mostri e intercetta modifiche concorrenti', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('IDBKeyRange', IDBKeyRange)
    const s = start(scene([hero, 20], [monster('zombie'), 23]))
    const original = await saveMap(s.grid)
    const template = await monsters.save(monster('zombie'))
    const saved = await encounters.save(s)
    await monsters.remove(template)
    expect(await listMaps()).toEqual([original])
    expect(await monsters.list()).toEqual([])
    expect((await encounters.list())[0].encounter).toEqual(s)
    const updated = await encounters.save(next(s), saved)
    await expect(encounters.save(s, saved)).rejects.toThrow(MapConflict)
    await expect(encounters.remove(saved)).rejects.toThrow(MapConflict)
    await encounters.remove(updated)
    expect(await encounters.list()).toEqual([])
  })
})

describe('Iniziativa e turni', () => {
  it('richiede le posizioni e i punteggi, preserva i tiri fisici e tira un solo d20 per il gruppo', () => {
    let s = add(add(empty(), hero), monster('goblin'), 2)
    const [a, b, c] = s.participants
    expect(ready(s)).toBe(false)
    expect(encounterChange(s, 'start')).toBeNull()
    s = place(place(place(s, 0, 10), 1, 21), 2, 22)
    s = change(s, 'initiative', { id: a.id, value: 13 })
    const random = vi.fn(() => .5)
    s = encounterChange(s, 'roll', {}, random)
    expect(random).toHaveBeenCalledTimes(1)
    expect(s.participants.map(p => p.initiative)).toEqual([13, 13, 13])
    expect(s.participants.map(p => p.roll)).toEqual([[], [11], [11]])
    expect(encounterChange(s, 'roll')).toBeNull()
    s = change(s, 'tie', { id: b.id, direction: -1 })
    expect(s.participants.map(p => p.id)).toEqual([b.id, a.id, c.id])
    s = change(s, 'initiative', { id: c.id, value: -1 })
    expect(s.participants.map(p => p.initiative)).toEqual([13, -1, -1])
    expect(encounterChange(s, 'tie', { id: a.id, direction: 1 })).toBeNull()
    expect(ready(s)).toBe(true)
  })

  it('gestisce vantaggio, svantaggio, turni saltati, cure, PF temporanei e fine scontro', () => {
    let s = scene([{ ...hero, mode: 'advantage' }, 12], [{ ...monster('wolf'), mode: 'disadvantage' }, 24])
    const values = [.1, .9, .8, 0]
    s = encounterChange(s, 'roll', {}, () => values.shift())
    expect(s.participants.map(p => p.initiative)).toEqual([19, 3])
    const [a, b] = s.participants
    s = change(s, 'start')
    expect(encounterChange(s, 'roll', { id: a.id })).toBeNull()
    expect(encounterChange(s, 'next', { id: b.id })).toBeNull()
    s = change(s, 'health', { id: a.id, amount: -5 })
    expect(activeOf(s)).toMatchObject({ hp: 8, temp: 0 })
    s = change(s, 'health', { id: b.id, amount: -60 })
    s = next(s)
    expect(s).toMatchObject({ activeId: a.id, round: 2 })
    s = change(s, 'health', { id: b.id, amount: 80 })
    s = change(s, 'health', { id: a.id, amount: -8 })
    s = next(s)
    expect(activeOf(s)).toMatchObject({ id: b.id, hp: 11 })
    s = next(s)
    expect(activeOf(s)).toMatchObject({ id: a.id, hp: 0 })
    s = change(s, 'out', { id: a.id })
    s = next(next(s))
    expect(s).toMatchObject({ activeId: b.id, round: 4 })
    s = change(s, 'finish')
    for (const type of ['next', 'place', 'roll', 'add', 'start', 'health']) {
      expect(encounterChange(s, type, { id: a.id, cell: 13, amount: 1, creature: hero })).toBeNull()
    }
  })

  it('mantiene il turno con rinforzi e correzioni, avanza se viene rimosso il partecipante attivo', () => {
    let s = start(scene([hero, 40], [monster('zombie'), 23]))
    const id = s.activeId
    s = add(s, monster('goblin'))
    expect(s.activeId).toBe(id)
    expect(s.participants[0]).toMatchObject({ cell: null, initiative: 13 })
    expect(activeOf(next(s)).name).toBe('zombie')
    s = place(s, 0, 31)
    s = change(s, 'remove', { id })
    expect(activeOf(s).name).toBe('zombie')
    expect(activeOf(next(s)).name).toBe('goblin')
  })

  it('correggere il totale a round iniziato non ripete o salta i turni', () => {
    let s = start(scene([hero, 10], [monster('zombie'), 12], [monster('wolf'), 13]))
    const [wolf, player, zombie] = s.participants
    s = next(s)
    expect(s.activeId).toBe(player.id)
    s = change(s, 'initiative', { id: wolf.id, value: 1 })
    s = change(s, 'initiative', { id: zombie.id, value: 24 })
    expect(s.activeId).toBe(player.id)
    s = next(s)
    expect(s).toMatchObject({ activeId: zombie.id, round: 1 })
    expect(next(s)).toMatchObject({ activeId: zombie.id, round: 2 })
  })

  it('assegna un’iniziativa a chi rientra dopo essere stato escluso dalla preparazione', () => {
    let s = scene([hero, 10], [monster('zombie'), 12])
    const [a, b] = s.participants
    s = change(s, 'out', { id: b.id })
    s = change(s, 'initiative', { id: a.id, value: 15 })
    s = change(s, 'start')
    s = change(s, 'out', { id: b.id })
    expect(activeOf(next(s))).toMatchObject({ id: b.id, initiative: 9 })
  })
})

describe('Pedine, ostacoli e attacchi', () => {
  it('controlla bordi, porte, tutte le caselle di una creatura grande e cambi di taglia', () => {
    const s = add(add(empty({ 13: 'wall', 43: 'door' }), hero), monster('ogre'))
    const placed = place(s, 0, 24)
    const ogre = placed.participants[1]
    expect(footprint(placed.grid, ogre, 21)).toEqual([21, 22, 31, 32])
    for (const cell of [2, 9, 14, 33, 50, -1, null]) expect(canPlace(placed, ogre, cell)).toBe(false)
    const both = place(placed, 1, 21)
    expect(encounterChange(both, 'edit', { id: ogre.id, creature: { ...ogre, size: 'huge' } })).toBeNull()
  })

  it('impedisce mosse fuori turno e ricontrolla campo, costo, posizione, spazio e velocità', () => {
    const ally = { ...blankCreature('ally'), name: 'Custode' }
    const group = scene([hero, 11], [ally, 12], [monster('zombie'), 15])
    let s = start({ ...group, grid: { ...group.grid, tiles: { 13: 'water', 22: 'door' } } })
    const paths = encounterPaths(s)
    expect(paths.has(12)).toBe(false)
    expect(paths.get(13)).toMatchObject({ cost: 15, feet: 10 })
    expect(paths.has(15)).toBe(false)
    expect(paths.has(22)).toBe(false)
    const input = { id: s.activeId, from: 11, cell: 13 }
    expect(encounterChange(s, 'move', { ...input, id: s.participants[1].id })).toBeNull()
    s = change(s, 'move', input)
    expect(s.spent).toBe(15)
    expect(encounterChange(s, 'move', input)).toBeNull()
    expect(encounterChange(s, 'move', { ...input, from: 13, cell: 19 })).toBeNull()
    expect(next(s).spent).toBe(0)
  })

  it('per una creatura grande calcola il tiro dal bordo e applica il critico solo ai dadi', () => {
    const s = start(scene([monster('dire'), 11], [hero, 23]))
    expect(encounterTarget(s, s.participants[1].id).feet).toBe(5)
    const id = s.participants[1].id
    const attack = rollAttack(s, id, 0, 'normal', () => .999)
    expect(attack.critical).toBe(true)
    expect(attack.damage.total).toBe(23)
    expect(rollAttack(s, id, 0, 'normal', () => 0).hit).toBe(false)
    const far = change(s, 'place', { id, cell: 25 })
    expect(rollAttack(far, id, 0, 'normal')).toBeNull()
    const blocked = { ...far, grid: { ...s.grid, tiles: { 13: 'wall', 23: 'door' } } }
    expect(encounterTarget(blocked, id)).toBeNull()
  })
})
