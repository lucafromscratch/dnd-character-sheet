import { describe, expect, it } from 'vitest'
import { newGrid } from '../src/lib/battleGrid.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { activeOf, encounterChange, newEncounter } from '../src/lib/encounter.js'
import { actionsFor, attacksLeft, attackStatus, playerChange, publicProfile, seatView, tableView } from '../src/lib/liveTable.js'

const bow = { name: 'Arco', hit: 4, damage: '1d4+1', range: 10, long: 40, stock: 'arrows', consume: true, remaining: 3 }
const strike = { id: 'a', kind: 'attack', target: 'm', attack: 0 }
const step = { id: 'a', kind: 'move', cell: 14 }
const end = { id: 'a', kind: 'next' }
function battle(tiles = {}) {
  const s = newEncounter('Guado', { ...newGrid(12, 7), tiles })
  s.participants = [
    { ...blankCreature('hero'), name: 'A', id: 'a', cell: 13, initiative: 18, attacksPerTurn: 2, attacks: [bow] },
    { ...blankCreature('hero'), name: 'B', id: 'b', cell: 25, initiative: 12 },
    { ...blankCreature(), name: 'M', id: 'm', cell: 15, initiative: 5, temp: 3, notes: 'segreto', ac: 17 },
  ]
  return encounterChange(s, 'start')
}

describe('Tavolo condiviso', () => {
  it('limita i comandi al proprietario di turno e agli scontri attivi', () => {
    const s = battle()
    for (const command of [step, strike, end]) {
      expect(playerChange(s, { ...command, id: 'b' })).toBeNull()
      expect(playerChange({ ...s, finished: true }, command)).toBeNull()
      expect(playerChange({ ...s, round: 0 }, command)).toBeNull()
      expect(playerChange({ ...s, activeId: 'm' }, { ...command, id: 'm' })).toBeNull()
    }
    expect(playerChange(s, { kind: 'health', id: 'a', amount: 5 })).toBeNull()
    const down = encounterChange(s, 'health', { id: 'a', amount: -10 })
    expect(playerChange(down, strike)).toBeNull()
    expect(playerChange(down, step)).toBeNull()
    expect(playerChange(down, end).activeId).toBe('b')
  })

  it('ricalcola percorso, spazio libero e costo anche se il client invia altri valori', () => {
    const s = battle({ 14: 'rough' })
    const moved = playerChange(s, { ...step, spent: -100, cost: 0, from: 55 })
    expect(moved.spent).toBe(10)
    expect(activeOf(moved).cell).toBe(14)
    expect(activeOf(s).cell).toBe(13)
    for (const cell of [-1, 13, 15, 23, 25, 99]) expect(playerChange(s, { ...step, cell })).toBeNull()
    expect(playerChange({ ...s, spent: 25 }, step)).toBeNull()
    expect(playerChange(battle({ 14: 'wall' }), step)).toBeNull()
  })

  it('ricontrolla linea, distanza, bersaglio e arma, con svantaggio a gittata lunga', () => {
    expect(playerChange(battle({ 14: 'door' }), strike)).toBeNull()
    const s = battle()
    for (const patch of [{ target: 'a' }, { target: 'x' }, { attack: -1 }, { attack: '0' }]) {
      expect(playerChange(s, { ...strike, ...patch })).toBeNull()
    }
    const distant = encounterChange(s, 'place', { id: 'm', cell: 19 })
    expect(attackStatus(distant, 'm', bow)).toBe('long')
    expect(playerChange(distant, strike).lastStrike.mode).toBe('disadvantage')
    expect(playerChange(encounterChange(s, 'place', { id: 'm', cell: 23 }), strike)).toBeNull()
  })

  it('applica critico, PF temporanei e limite di attacchi, consumando frecce anche sui mancati', () => {
    const s = battle()
    const hit = playerChange(s, { ...strike, damage: 999 }, () => .999)
    expect(hit.lastStrike).toMatchObject({ hit: true, critical: true, damage: 9 })
    expect(hit.participants[2]).toMatchObject({ hp: 4, temp: 0 })
    expect(attacksLeft(hit, activeOf(hit))).toBe(1)
    const miss = playerChange(hit, strike, () => 0)
    expect(miss.lastStrike).toMatchObject({ hit: false, damage: 0 })
    expect(activeOf(miss).attacks[0].remaining).toBe(1)
    expect(playerChange(miss, strike)).toBeNull()
    expect(playerChange(miss, end)).toMatchObject({ activeId: 'b', spent: 0, attacksUsed: 0 })
    expect(activeOf(s).attacks[0].remaining).toBe(3)
  })

  it('condivide il conteggio tra mischia e lancio, scalando solo i lanci', () => {
    const s = battle()
    const dagger = { ...bow, name: 'Pugnale', stock: 'throw/0', remaining: 1 }
    activeOf(s).attacks = [{ ...dagger, consume: false, range: 5, long: 5 }, dagger]
    activeOf(s).attacksPerTurn = 3
    const melee = playerChange(playerChange(s, step), strike, () => 0)
    expect(activeOf(melee).attacks.map(a => a.remaining)).toEqual([1, 1])
    const thrown = playerChange(melee, { ...strike, attack: 1 }, () => 0)
    expect(activeOf(thrown).attacks.map(a => a.remaining)).toEqual([0, 0])
    expect(playerChange(thrown, strike)).toBeNull()
    expect(playerChange(thrown, { ...strike, attack: 1 })).toBeNull()
  })

  it('supporta vecchi scontri senza profili e impedisce la diffusione di note, CA e PF altrui', () => {
    const s = battle()
    const p = s.participants[1]
    delete p.attacksPerTurn
    expect(actionsFor(p)).toEqual([{ name: '', hit: 2, damage: '1', range: 5, long: 5 }])
    const next = playerChange(s, end)
    expect(playerChange(next, { ...strike, id: 'b', target: 'a' }, () => .999).lastStrike.damage).toBe(1)
    expect(tableView(s).participants[2].hp).toBe(1)
    for (const key of ['notes', 'ac', 'maxHp', 'temp', 'attacks', 'sheetId', 'bonus']) {
      expect(tableView(s).participants[2]).not.toHaveProperty(key)
    }
    expect(seatView(p)).toMatchObject({ ac: 10, hp: 10 })
  })

  it('trasmette solo il profilo approvabile della scheda e mantiene inventario e ID privati', () => {
    const c = { ...defaultCharacter(), name: 'Ada', features: [{ id: 'extra_attack' }], equipment: [
      { id: 'arc', ref: 'shortbow', name: 'Arco', qty: 1, equipped: true },
      { id: 'arr', ref: 'arrows', name: 'Frecce', qty: 4 },
    ] }
    const p = fromSheet(c)
    const profile = publicProfile({ ...p, team: 'monster', notes: 'privato', id: 'a' })
    expect(profile).toMatchObject({ name: 'Ada', attacksPerTurn: 2 })
    expect(profile.attacks).toContainEqual(expect.objectContaining({ stock: 'arrows', consume: true, remaining: 4 }))
    for (const key of ['sheetId', 'notes', 'team', 'id', 'equipment']) expect(profile).not.toHaveProperty(key)
    expect(publicProfile({ ...p, hp: 999999 })).toBeNull()
    expect(publicProfile({ ...p, attacks: [{ ...bow, damage: 'oops' }] })).toBeNull()
    expect(c.equipment[1].qty).toBe(4)
  })
})
