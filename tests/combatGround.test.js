import { describe, expect, it } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { combatPatch, combatChange, canUndoCombat } from '../src/lib/combat.js'
import { combatRecovery } from '../src/lib/combatSupplies.js'
import { movement } from '../src/lib/combatState.js'
import { restPatch } from '../src/lib/health.js'

function play(c, id, input) {
  const patch = combatPatch(c, id, input)
  expect(patch, id).toBeTruthy()
  return { ...c, ...patch }
}
const gear = ref => ({ id: ref, ref, name: ref, qty: 1, equipped: true })
const start = (qty = 1) => play({ ...defaultCharacter(), features: [{ id: 'extra_attack' }],
  equipment: [{ ...gear('dagger'), qty }] }, 'start')
const toss = (c, landingFeet, direction = 'n') => play(c, 'attack', {
  weapon: 'gear/dagger', mode: 'throw', landingFeet, direction, hit: false,
})
const ground = c => combatOptions(c).ground
const target = (c, index = 0) => ({ groundId: ground(c)[index].source.groundId })
const reload = c => normalizeCharacter(JSON.parse(JSON.stringify(c)))
const next = c => play(play(c, 'end'), 'next')
const pickup = 'pickup/weapon/dagger'

describe('Posizione delle armi sul campo', () => {
  it('addebita solo la distanza fino alla portata e non consuma il colpo o l’interazione', () => {
    const c = toss(start(), 20, 'e')
    const goal = target(c)
    expect(reload(c).combat.log.at(-1)).toMatchObject({ feet: 20, direction: 'e' })
    expect(ground(c)[0]).toMatchObject({ distance: 20, direction: 'e', feet: 15, cost: 15 })
    expect(combatPatch(c, pickup)).toBeNull()
    const before = structuredClone(c)
    const change = combatChange(c, 'approach', { ...goal, feet: 0 })
    const moved = { ...c, ...change.patch }
    expect(c).toEqual(before)
    expect(moved.combat).toMatchObject({ attacks: 1, interactionUsed: false, canPickUpAfter: false, spent: 15 })
    expect(ground(moved)[0]).toMatchObject({ distance: 5, cost: 0, pickupId: pickup })
    expect(combatPatch(moved, 'approach', goal)).toBeNull()
    expect(canUndoCombat(moved, change)).toBe(true)
    expect({ ...moved, ...change.before }).toEqual(before)
    const taken = play(reload(moved), pickup, goal)
    expect(taken.combat).toMatchObject({ spent: 15, interactionUsed: true })
    expect(taken.equipment[0].qty).toBe(1)
    expect(ground(taken)).toEqual([])
    expect(combatPatch(taken, 'approach', goal)).toBeNull()
    const again = toss(taken, 10)
    expect(combatRecovery(again)[0].used).toBe(1)
    expect(target(again)).not.toEqual(goal)
  })

  it('tiene separate le copie di una stessa scorta, anche nella stessa direzione', () => {
    let c = reload(toss(toss(start(2), 20, 'n'), 10, 's'))
    const north = target(c)
    const south = target(c, 1)
    expect(north).not.toEqual(south)
    c = play(c, 'approach', south)
    expect(ground(c).map(i => i.distance)).toEqual([25, 5])
    expect(combatPatch(c, pickup, north)).toBeNull()
    c = play(c, pickup, south)
    expect(target(c)).toEqual(north)
    expect(combatPatch(c, pickup)).toBeNull()
    expect(play(c, 'finish', { recovery: { 'weapon/dagger': 1 } }).equipment[0].qty).toBe(2)
    const together = toss(toss(start(2), 5), 5)
    const second = ground(together)[1]
    const one = play(together, second.pickupId, target(together, 1))
    expect(target(one)).toEqual(target(together))
    expect(combatPatch(one, second.pickupId)).toBeNull()
  })

  it('lascia la spada ai piedi, poi aggiorna tutte le distanze con passi e diagonali', () => {
    let c = play({ ...start(), combat: null, hands: null, equipment: [gear('longsword'), gear('dagger')] }, 'start')
    c = play(c, 'drop/right/equipment/longsword')
    expect(ground(c)[0]).toMatchObject({ distance: 0, pickupId: 'pickup/weapon/longsword' })
    c = toss(c, 20, 'ne')
    c = play(c, 'move', { feet: 10, direction: 'e' })
    expect(ground(c).map(i => i.distance)).toEqual([10, 20])
    expect(combatPatch(c, 'pickup/weapon/longsword')).toBeNull()
    c = play(c, 'approach', target(c, 1))
    expect(ground(c).map(i => i.distance)).toEqual([20, 5])
    expect(movement(c).remaining).toBe(5)
    const adjusted = play(c, 'correct', { feet: 20 })
    expect(adjusted.combat.thrownWeapons).toEqual(c.combat.thrownWeapons)
    expect(ground(adjusted)[0].cost).toBe(15)
    expect(restPatch(c, 'short', { 'weapon/longsword': 1, 'weapon/dagger': 1 }).equipment.map(i => i.qty)).toEqual([1, 1])
  })

  it('si avvicina al massimo consentito e conserva la distanza residua tra i turni', () => {
    let c = toss(start(), 50)
    const goal = target(c)
    c = play(c, 'approach', goal)
    expect(movement(c).remaining).toBe(0)
    expect(ground(c)[0].distance).toBe(20)
    expect(combatPatch(c, pickup)).toBeNull()
    expect(combatPatch(c, 'approach', goal)).toBeNull()
    expect(combatPatch(play(c, 'end'), 'approach', goal)).toBeNull()
    const fresh = reload(next(c))
    expect(play(fresh, 'approach', goal).combat.spent).toBe(15)
    const dashed = play(fresh, 'dash')
    expect(movement(play(dashed, 'approach', goal)).remaining).toBe(45)
  })

  it('applica terreno difficile e prono senza spendere più del movimento residuo', () => {
    let c = play({ ...toss(start(), 20), conditions: ['prone'] }, 'terrain')
    c = play(c, 'correct', { feet: 25 })
    expect(ground(c)[0]).toMatchObject({ needed: 15, feet: 5, cost: 15 })
    c = play(c, 'approach', target(c))
    expect(ground(c)[0].distance).toBe(15)
    expect(movement(c).remaining).toBe(10)
    expect(c.combat.log.at(-1)).toMatchObject({ id: 'approach', feet: 5, cost: 15 })
    expect(combatPatch(c, 'approach', target(c))).toBeNull()
    c = play(c, 'terrain')
    expect(play(c, 'approach', target(c)).combat.spent).toBe(30)
  })

  it('non sposta un personaggio immobilizzato e consente la raccolta a portata anche a velocità zero', () => {
    const c = toss(start(), 6)
    for (const condition of ['grappled', 'unconscious', 'restrained']) {
      expect(combatPatch({ ...c, conditions: [condition] }, 'approach', target(c))).toBeNull()
    }
    expect(combatPatch({ ...c, combat: { ...c.combat, stationary: true } }, 'approach', target(c))).toBeNull()
    const near = { ...toss(start(), 5), conditions: ['grappled'] }
    expect(play(near, pickup).combat.spent).toBe(0)
    const unableToAct = play({ ...c, conditions: ['incapacitated'] }, 'approach', target(c))
    expect(unableToAct.combat.spent).toBe(1)
    expect(combatPatch(unableToAct, pickup)).toBeNull()
  })

  it('non inventa una distanza per i vecchi salvataggi e corregge una sola copia alla volta', () => {
    const c = start()
    c.equipment[0] = { ...c.equipment[0], equipped: false, qty: 0 }
    c.combat.thrownWeapons = [{ id: 'dagger', ref: 'dagger', used: 2, name: 'Pugnale' }]
    const legacy = reload(c)
    expect(ground(legacy)[0].distance).toBeNull()
    expect(combatPatch(legacy, pickup)).toBeNull()
    expect(combatPatch(legacy, 'approach', target(legacy))).toBeNull()
    expect(combatRecovery(legacy)[0].used).toBe(2)
    const placed = play(legacy, 'locate', { ...target(legacy), feet: 5, direction: 'sw' })
    expect(ground(placed).map(i => i.distance)).toEqual([5, null])
    expect(placed.combat.spent).toBe(0)
    const one = play(placed, pickup)
    expect(combatPatch(one, pickup)).toBeNull()
    expect(combatRecovery(one)[0].used).toBe(1)
  })

  it('rifiuta distanze, direzioni e identificativi errati senza modificare il turno', () => {
    const c = toss(start(2), 10)
    for (const feet of [-1, 1.5, '5', NaN, null, Infinity]) {
      expect(combatPatch(c, 'locate', { ...target(c), feet })).toBeNull()
      expect(combatPatch(c, 'attack', { weapon: 'gear/dagger', mode: 'throw', landingFeet: feet })).toBeNull()
    }
    expect(combatPatch(c, 'move', { feet: 5, direction: 'wrong' })).toBeNull()
    expect(combatPatch(c, 'locate', { ...target(c), feet: 5, direction: 'toString' })).toBeNull()
    expect(combatPatch(c, 'approach', { groundId: 'other' })).toBeNull()
    expect(combatPatch(c, 'locate', { feet: 0 })).toBeNull()
    expect(ground(c)[0].distance).toBe(10)
  })
})
