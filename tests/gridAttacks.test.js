import { describe, it, expect } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { newGrid, markerCell, paintCell } from '../src/lib/battleGrid.js'
import { aimedAttacks, targetLine, weaponRange } from '../src/lib/gridAttacks.js'
import { combatChange, combatPatch, canUndoCombat } from '../src/lib/combat.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { attackInTurn, rollRules } from '../src/lib/rollRules.js'
import { combatRecovery } from '../src/lib/combatSupplies.js'

const blank = newGrid()
const at = (east, north = 0) => blank.actor + east - north * blank.size
const map = (cell, { size, actor: from } = blank) => ({ cell, from, size })
const play = (c, id, input) => {
  const patch = combatPatch(c, id, input)
  expect(patch, id).toBeTruthy()
  return { ...c, ...patch }
}
const gear = (ref, qty = 1) => ({ id: ref, name: ref, ref, qty, equipped: true })
const start = (...items) => play({ ...defaultCharacter(), equipment: items, features: [{ id: 'extra_attack' }],
  weaponMasteries: items.map(i => i.ref) }, 'start')
const strike = (ref, cell, mode, hit = true) => ({
  weapon: ref === 'unarmed' ? ref : 'gear/' + ref, map: map(cell), mode, hit,
})
const attack = c => combatOptions(c).options.find(o => o.id === 'attack')
const reload = c => normalizeCharacter(JSON.parse(JSON.stringify(c)))

describe('Linea di attacco sulla griglia', () => {
  it('misura in caselle e intercetta i muri in tutte le direzioni, anche sugli spigoli', () => {
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const target = at(4 * x, 2 * y)
      const wall = paintCell(blank, at(2 * x, y), 'wall')
      expect(targetLine(wall, target)).toMatchObject({ feet: 20, blocked: true })
      expect(targetLine({ ...wall, actor: target }, blank.actor).blocked).toBe(true)
      expect(targetLine(paintCell(blank, at(x), 'wall'), at(x, y)).blocked).toBe(true)
      expect(targetLine(paintCell(blank, at(2 * x, y), 'rough'), target).blocked).toBe(false)
    }
    expect(targetLine(blank, at(0, -2)).cells).toEqual([at(0, -1), at(0, -2)])
    expect(targetLine(blank, at(-2)).cells).toEqual([at(-1), at(-2)])
  })

  it('respinge bersagli non validi, mappe cambiate e tiri attraverso i muri senza scalare nulla', () => {
    const c = start(gear('shortbow'), gear('arrows', 3))
    const shot = strike('shortbow', at(4))
    for (const cell of [-1, 625, null, 2.5, '112', blank.actor]) {
      expect(combatPatch(c, 'attack', { ...shot, map: map(cell) })).toBeNull()
    }
    expect(combatPatch(c, 'attack', { ...shot, hit: undefined })).toBeNull()
    const closed = play(c, 'paint', { cell: at(1), tile: 'wall' })
    expect(combatPatch(closed, 'attack', shot)).toBeNull()
    expect(combatPatch(closed, 'attack', strike('shortbow', at(1)))).toBeNull()
    const moved = play(c, 'gridMove', { from: blank.actor, cell: at(1) })
    expect(combatPatch(moved, 'attack', shot)).toBeNull()
    expect(combatPatch(play(c, 'expandGrid'), 'attack', shot)).toBeNull()
    expect(c.equipment[1].qty).toBe(3)
    expect(c.combat.action).toBe(false)
    expect(c.combat.grid).toBeNull()
  })
})

describe('Attacchi e armi sulla mappa', () => {
  it('distingue mischia, portata estesa e colpo senz’armi', () => {
    const c = start(gear('glaive'))
    expect(weaponRange(attack(c).weapons[0], false).max).toBe(10)
    expect(combatPatch(c, 'attack', strike('glaive', at(3)))).toBeNull()
    expect(combatPatch(c, 'attack', strike('unarmed', at(2)))).toBeNull()
    expect(play(c, 'attack', strike('unarmed', at(1))).combat.strike.weapon).toBe('unarmed')
    const hit = reload(play(c, 'attack', strike('glaive', at(2))))
    expect(hit.combat.strike.targetCell).toBe(at(2))
    expect(hit.combat.log.at(-1)).toMatchObject({ feet: 10, detail: 'O13' })
    expect(hit.combat.spent).toBe(0)
  })

  it('controlla la gittata normale e lunga anche alla conferma del lancio', () => {
    const c = start(gear('dagger'))
    const row = attack(c)
    const list = x => aimedAttacks(blank, targetLine(blank, at(x)), row)
    expect(list(1).map(a => a.mode)).toEqual(['melee', 'throw', 'melee'])
    expect(list(4)[0]).toMatchObject({ mode: 'throw', long: false, range: { normal: 20, max: 60 } })
    expect(list(5)[0]).toMatchObject({ mode: 'throw', long: true })
    expect(list(12)[0].reason).toBe('')
    expect(combatPatch(c, 'attack', strike('dagger', at(2), 'melee'))).toBeNull()
    const bigger = play(c, 'expandGrid')
    const grid = bigger.combat.grid
    const input = strike('dagger', at(1), 'throw')
    expect(combatPatch(bigger, 'attack', { ...input, map: map(grid.actor + 13, grid) })).toBeNull()
    const melee = play(c, 'attack', strike('dagger', at(1), 'melee'))
    expect(melee.equipment[0].qty).toBe(1)
    expect(melee.combat.thrownWeapons).toHaveLength(0)
  })

  it.each([true, false])('posiziona esattamente il giavellotto anche fuori asse, colpito %s', hit => {
    const c = start(gear('javelin'))
    const target = at(-3, 1)
    const thrown = reload(play(c, 'attack', { ...strike('javelin', target, 'throw', hit),
      landingFeet: 0, direction: 's' }))
    const source = thrown.combat.thrownWeapons[0]
    expect(source.position).toEqual({ x: -15, y: 5 })
    expect(thrown.combat.log.at(-1)).toMatchObject({ hit, detail: 'J12 · 1 → 0' })
    expect(thrown.hands.right).toBeNull()
    expect(thrown.equipment[0].qty).toBe(0)
    const moved = play(thrown, 'gridMove', { from: blank.actor, cell: at(-2, 1) })
    expect(markerCell(moved.combat.grid, moved.combat.thrownWeapons[0].position)).toBe(target)
    const taken = play(moved, 'pickup/weapon/javelin', { groundId: source.groundId, hand: 'left',
      map: map(target, moved.combat.grid) })
    expect(taken.hands.left).toBe('equipment/javelin')
    expect(combatRecovery(taken)).toEqual([])
    expect(taken.combat.attacks).toBe(1)
  })

  it('consuma una sola freccia, bloccando il secondo tiro a faretra vuota e ripristinando tutto con Annulla', () => {
    const c = start(gear('shortbow'), gear('arrows'))
    const input = strike('shortbow', at(6, -2), undefined, false)
    const change = combatChange(c, 'attack', input)
    const after = { ...c, ...change.patch }
    expect(after.combat.log.at(-1)).toMatchObject({ detail: 'S15 · Frecce 1 → 0', feet: 30 })
    expect(after.equipment[1].qty).toBe(0)
    expect(after.combat.ammoSpent[0].used).toBe(1)
    expect(after.combat.thrownWeapons).toEqual([])
    expect(combatPatch(after, 'attack', input)).toBeNull()
    expect(canUndoCombat(after, change)).toBe(true)
    expect({ ...after, ...change.before }).toEqual(c)
  })

  it('applica lo svantaggio suggerito rispettando privilegi e circostanze dichiarate', () => {
    const c = start(gear('shortbow'), gear('arrows'))
    const row = attack(c)
    const w = row.weapons[0]
    expect(weaponRange(w, false)).toEqual({ normal: 80, max: 320 })
    const request = attackInTurn(c, w, row, false, false)
    expect(rollRules(c, { ...request, longRange: true }).mode).toBe('disadvantage')
    expect(rollRules(c, { ...request, near: true }, { closeRange: false }).mode).toBe('normal')
    c.features.push({ id: 'sharpshooter' })
    expect(rollRules(c, { ...request, longRange: true, near: true }).mode).toBe('normal')
  })

  it('rispetta le reazioni fuori turno e non usa gli attacchi ordinari', () => {
    const c = play(start(gear('dagger')), 'end')
    const hit = strike('dagger', at(1), 'melee')
    expect(combatPatch(c, 'attack', hit)).toBeNull()
    expect(combatPatch(c, 'opportunity', { ...hit, mode: 'throw' })).toBeNull()
    const reaction = play(c, 'opportunity', hit)
    expect(reaction.combat).toMatchObject({ waiting: true, reaction: true, action: false })
    expect(combatPatch(reaction, 'opportunity', hit)).toBeNull()
  })

  it('Doppio fendente richiede un bersaglio diverso e adiacente anche dopo aver esteso la griglia', () => {
    const c = start(gear('halberd'))
    let first = play(c, 'attack', strike('halberd', at(2)))
    first = reload(play(first, 'expandGrid'))
    const grid = first.combat.grid
    const id = 'mastery/cleave'
    const second = cell => ({ ...strike('halberd', cell, 'melee'), map: map(cell, grid) })
    expect(first.combat.strike.targetCell).toBe(grid.actor + 2)
    expect(combatPatch(first, id, second(grid.actor + 2))).toBeNull()
    expect(combatPatch(first, id, second(grid.actor - 1))).toBeNull()
    const hit = play(first, id, second(grid.actor + 1))
    expect(hit.combat).toMatchObject({ cleaved: true, attacks: 1 })
  })

  it('lascia cadere ai propri piedi e può raccogliere solo dalla posizione indicata', () => {
    const c = start(gear('longsword'))
    const dropped = play(c, 'drop/right/equipment/longsword', { map: map(at(1)) })
    const source = dropped.combat.thrownWeapons[0]
    expect(markerCell(dropped.combat.grid, source.position)).toBe(blank.actor)
    const input = { groundId: source.groundId, map: map(at(1)), payment: 'use' }
    expect(combatPatch(dropped, 'pickup/weapon/longsword', input)).toBeNull()
    const taken = play(dropped, 'pickup/weapon/longsword', { ...input, map: map(blank.actor) })
    expect(taken.hands.right).toBe('equipment/longsword')
    expect(taken.combat.log.at(-1).detail).toContain('M13')
    expect(taken.combat.thrownWeapons).toHaveLength(0)
  })

  it('tiene distinti i due pugnali con Graffio e corregge solo l’esemplare indicato', () => {
    const c = start(gear('dagger', 2))
    const first = play(c, 'attack', strike('dagger', at(3, -1), 'throw'))
    const second = play(first, 'nick', strike('dagger', at(3, -1), 'throw'))
    expect(second.combat).toMatchObject({ bonus: false, attacks: 1, extra: true })
    const groundId = second.combat.thrownWeapons[1].groundId
    const corrected = play(second, 'locate', { groundId, map: map(at(1)) })
    expect(corrected.combat.thrownWeapons.map(s => s.position)).toEqual([{ x: 15, y: -5 }, { x: 5, y: 0 }])
    expect(corrected.combat.spent).toBe(0)
    const wall = play(corrected, 'paint', { cell: at(2), tile: 'wall' })
    expect(combatPatch(wall, 'locate', { groundId, map: map(at(2)) })).toBeNull()
    const picked = play(wall, 'pickup/weapon/dagger', { groundId, map: map(at(1)) })
    expect(combatRecovery(picked)[0].used).toBe(1)
  })
})
