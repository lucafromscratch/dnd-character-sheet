import { describe, expect, it } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { canUndoCombat, combatChange, combatPatch } from '../src/lib/combat.js'
import { combatRecovery } from '../src/lib/combatSupplies.js'
import { calculateCharacterArmorClass } from '../src/lib/armorClass.js'
import { restPatch } from '../src/lib/health.js'

const gear = (ref, qty = 1, equipped = true) => ({ id: ref, name: ref, ref, qty, equipped })
const prepare = (...equipment) => ({ ...defaultCharacter(), classes: [{ classId: 'fighter', level: 5 }],
  features: [{ id: 'extra_attack' }], equipment })
function play(c, id, input) {
  const patch = combatPatch(c, id, input)
  expect(patch, id).toBeTruthy()
  return { ...c, ...patch }
}
const start = (...items) => play(prepare(...items), 'start')
const menu = (c, id) => combatOptions(c).options.find(o => o.id === id)
const weapons = (c, id = 'attack') => menu(c, id).weapons.map(w => w.id)
const next = c => play(play(c, 'end'), 'next')
const reload = c => normalizeCharacter(JSON.parse(JSON.stringify(c)))

describe('Mani e cambi d’arma', () => {
  it('prepara le mani prima dello scontro e mantiene anche la mano libera tra i turni e dopo un riposo', () => {
    let c = prepare(gear('longsword'), gear('shield'), gear('dagger', 1, false))
    expect(combatOptions(c).hands).toEqual({ right: 'equipment/longsword', left: 'equipment/shield' })
    expect(combatPatch(c, 'drop/right/equipment/longsword')).toBeNull()
    c = play(c, 'stow/left/equipment/shield')
    c = play(c, 'draw/equipment/dagger', { hand: 'left' })
    expect(c.combat).toBeNull()
    expect(c.equipment.map(i => i.equipped)).toEqual([true, false, true])
    c = play(reload(c), 'start')
    expect(c.hands).toEqual({ right: 'equipment/longsword', left: 'equipment/dagger' })
    expect(c.combat.interactionUsed).toBe(false)
    c = play(c, 'stow/right/equipment/longsword')
    expect(c.equipment[0]).toMatchObject({ qty: 1, equipped: false })
    expect(combatRecovery(c)).toEqual([])
    const saved = reload(next(c))
    expect(saved.hands).toEqual({ right: null, left: 'equipment/dagger' })
    expect(combatOptions({ ...saved, ...restPatch(saved, 'short') }).hands).toEqual(saved.hands)
    expect(weapons(saved, 'opportunity')).toEqual(['gear/dagger'])
  })

  it('blocca la raccolta a mani piene, lascia cadere la spada e raccoglie il pugnale nella stessa mano', () => {
    let c = start(gear('longsword'), gear('dagger'), gear('mace', 1, false))
    c = play(c, 'attack', { weapon: 'gear/dagger', mode: 'throw', landingFeet: 5 })
    expect(c.hands).toEqual({ right: 'equipment/longsword', left: null })
    c = play(c, 'draw/equipment/mace')
    expect(c.combat).toMatchObject({ interactionUsed: false, canPickUpAfter: false })
    const pickup = 'pickup/weapon/dagger'
    expect(menu(c, pickup).reason).toBe('handsFull')
    expect(combatPatch(c, pickup)).toBeNull()
    const before = structuredClone(c)
    const change = combatChange(c, 'drop/right/equipment/longsword')
    c = { ...c, ...change.patch }
    expect(canUndoCombat(c, change)).toBe(true)
    expect({ ...c, ...change.before }).toEqual(before)
    expect(c.equipment[0]).toMatchObject({ qty: 0, equipped: false })
    expect(c.combat.interactionUsed).toBe(true)
    expect(combatPatch(c, 'drop/right/equipment/longsword')).toBeNull()
    expect(combatPatch(c, pickup, { hand: 'left' })).toBeNull()
    expect(menu(c, pickup).timing).toBe('before')
    c = play(reload(c), pickup, { hand: 'right' })
    expect(c.hands).toEqual({ right: 'equipment/dagger', left: 'equipment/mace' })
    expect(c.combat.attacks).toBe(1)
    expect(combatRecovery(c)[0].rows.map(r => r.ref)).toEqual(['weapon/longsword'])
    expect(combatPatch(c, 'stow/left/equipment/mace')).toBeNull()
    c = play(c, 'attack', { weapon: 'gear/dagger', mode: 'throw' })
    expect(c.combat.canPickUpAfter).toBe(false)
    expect(c.hands.right).toBeNull()
    c = next(reload(c))
    expect(combatRecovery(c)[0].used).toBe(2)
    c = play(c, 'pickup/weapon/longsword')
    expect(c.hands.right).toBe('equipment/longsword')
    expect(combatPatch(c, 'finish', { recovery: { 'weapon/longsword': 1 } })).toBeNull()
    expect(play(c, 'finish', { recovery: { 'weapon/dagger': 1 } }).equipment.map(i => i.qty)).toEqual([1, 1, 1])
  })

  it('usa una sola interazione e chiede conferma per il costo del secondo cambio', () => {
    let c = start(gear('rapier'), gear('greatsword', 1, false))
    c = play(c, 'stow/right/equipment/rapier')
    const draw = 'draw/equipment/greatsword'
    expect(menu(c, draw)).toMatchObject({ cost: 'action', canStartAttack: true })
    expect(combatPatch(c, draw)).toBeNull()
    expect(combatPatch(c, draw, { hand: 'other', payment: 'attack' })).toBeNull()
    const used = play(c, draw, { payment: 'use' })
    expect(used.combat).toMatchObject({ action: true, attacks: 0 })
    c = play(c, draw, { hand: 'left', payment: 'attack' })
    expect(c.combat).toMatchObject({ pickedUpBefore: true, attacks: 2, action: true })
    expect(c.hands).toEqual({ right: null, left: 'equipment/greatsword' })
    c = play(c, 'attack', { weapon: 'gear/greatsword' })
    expect(c.combat.canPickUpAfter).toBe(false)
    expect(menu(c, 'drop/left/equipment/greatsword').timing).toBe('before')
    const waiting = play(c, 'end')
    expect(combatPatch(waiting, 'drop/left/equipment/greatsword')).toBeNull()
    expect(combatPatch({ ...c, conditions: ['incapacitated'] }, 'stow/left/equipment/greatsword')).toBeNull()
  })

  it('toglie e indossa lo scudo solo con Utilizzare, anche con una mano libera', () => {
    let c = start(gear('shield'), gear('longbow'), gear('arrows', 3, false))
    const doff = 'stow/left/equipment/shield'
    expect(weapons(c)).toEqual([])
    expect(menu(c, 'attack').empty[0].blocked).toBe('twoHands')
    expect(combatPatch(c, 'drop/left/equipment/shield')).toBeNull()
    expect(combatPatch(c, doff, { payment: 'attack' })).toBeNull()
    expect(calculateCharacterArmorClass(c)).toBe(12)
    c = play(c, doff, { payment: 'use' })
    expect(c.combat).toMatchObject({ action: true, interactionUsed: false })
    expect(calculateCharacterArmorClass(c)).toBe(10)
    c = next(c)
    expect(weapons(c)).toEqual(['gear/longbow'])
    expect(combatPatch(c, 'draw/equipment/shield')).toBeNull()
    c = play(c, 'draw/equipment/shield', { payment: 'use' })
    expect(c.hands.left).toBe('equipment/shield')
    expect(calculateCharacterArmorClass(c)).toBe(12)
    expect(weapons(c)).toEqual([])
  })

  it('condivide l’interazione con gli altri oggetti e permette un cambio dopo un colpo', () => {
    const c = start(gear('longsword'))
    const other = play(c, 'interact')
    expect(combatPatch(other, 'interact')).toBeNull()
    const stow = 'stow/right/equipment/longsword'
    expect(combatPatch(other, stow)).toBeNull()
    const hit = play(other, 'attack', { weapon: 'gear/longsword' })
    expect(menu(hit, stow).timing).toBe('after')
    const stored = play(hit, stow)
    expect(menu(stored, 'draw/equipment/longsword').timing).toBe('before')
    expect(menu(next(stored), 'interact').cost).toBe('free')
    expect(combatPatch(play(c, stow), 'interact')).toBeNull()
  })

  it('richiede la seconda mano per caricare e propone il dado versatile solo in mischia', () => {
    let c = start(gear('spear'), gear('hand_crossbow'), gear('bolts', 2, false))
    c = play(c, 'draw/equipment/hand_crossbow', { hand: 'left' })
    expect(menu(c, 'attack').empty[0].blocked).toBe('loadingHand')
    expect(weapons({ ...c, features: [{ id: 'crossbow_expert' }] })).toContain('gear/hand_crossbow')
    const both = { weapon: 'gear/spear', mode: 'melee', twoHands: true }
    expect(combatPatch(c, 'attack', both)).toBeNull()
    c = play(next(c), 'stow/left/equipment/hand_crossbow')
    expect(menu(c, 'attack').weapons[0].versatile).toBe('1d8')
    expect(combatPatch(c, 'attack', { ...both, mode: 'throw' })).toBeNull()
    expect(play(c, 'attack', both).combat.log.at(-1).detail).toBe('1d8')
  })

  it('seleziona la copia da lanciare, senza riempire da sola la mano liberata', () => {
    let c = start(gear('dagger', 3))
    const input = { weapon: 'gear/dagger', mode: 'throw', hand: 'left' }
    expect(c.hands).toEqual({ right: 'equipment/dagger', left: 'equipment/dagger' })
    c = play(c, 'attack', input)
    expect(c.hands).toEqual({ right: 'equipment/dagger', left: null })
    expect(c.equipment[0].qty).toBe(2)
    expect(combatPatch(c, 'attack', input)).toBeNull()
    c = play(c, 'light', { ...input, hand: 'right' })
    expect(c.hands).toEqual({ right: null, left: null })
    expect(weapons(c, 'opportunity')).toEqual([])
    expect(menu(c, 'attack').weapons[0].drawThrow).toBe(true)
    expect(combatPatch(c, 'attack', { weapon: input.weapon, mode: 'melee' })).toBeNull()
    c = play(c, 'attack', { weapon: input.weapon, mode: 'throw' })
    expect(combatRecovery(c)[0].used).toBe(3)
  })

  it('lascia cadere un’arma personale senza voce nello Zaino e la riprende nell’altra mano', () => {
    const custom = { id: 'sword', custom: true, name: 'Lama', ability: 'dex', properties: 'Leggera' }
    let c = play({ ...prepare(), attacks: [custom] }, 'start')
    c = reload(play(c, 'drop/right/attacks/sword'))
    const id = c.attacks[0].equipmentId
    expect(c.equipment[0]).toMatchObject({ id, qty: 0, equipped: false })
    expect(weapons(c)).toEqual([])
    c = play(c, 'pickup/item/' + id, { hand: 'left', payment: 'attack' })
    expect(weapons(c)).toEqual(['sword'])
    expect(c.hands).toEqual({ right: null, left: 'equipment/' + id })
    expect(combatRecovery(c)).toEqual([])
  })
})
