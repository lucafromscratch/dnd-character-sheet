import { describe, expect, it } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { combatPatch, combatChange, canUndoCombat } from '../src/lib/combat.js'
import { movement } from '../src/lib/combatState.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { cellAt, cellName, gridPaths, markerCell, newGrid, normalizeGrid, pathCells } from '../src/lib/battleGrid.js'

const blank = newGrid()
const origin = blank.actor
const at = (dx, dy = 0) => origin + dx + dy * blank.size
const play = (c, id, input) => {
  const patch = combatPatch(c, id, input)
  expect(patch, id).toBeTruthy()
  return { ...c, ...patch }
}
const start = extra => play({ ...defaultCharacter(), ...extra }, 'start')
const paint = (c, cell, tile = 'wall') => play(c, 'paint', { cell, tile })
const routes = c => gridPaths(c.combat.grid ?? blank, movement(c))
const walk = (c, cell, dash) => play(c, 'gridMove', { from: c.combat.grid?.actor ?? origin, cell, dash })
const reload = c => normalizeCharacter(JSON.parse(JSON.stringify(c)))
const next = c => play(play(c, 'end'), 'next')

describe('Mappa di combattimento', () => {
  it('annulla insieme lancio, presa e bersaglio e rifiuta il riuso della mira dopo un movimento', () => {
    const c = start({ equipment: [{ id: 'p', name: 'Pugnale', ref: 'dagger', qty: 1, equipped: true }] })
    const before = structuredClone(c)
    const input = {
      weapon: 'gear/p', mode: 'throw', hit: true,
      map: { from: origin, size: blank.size, cell: at(3) },
    }
    const change = combatChange(c, 'attack', input)
    const after = { ...c, ...change.patch }
    expect(c).toEqual(before)
    expect(after.combat.strike).toMatchObject({ thrown: true, targetCell: at(3), hit: true })
    expect(markerCell(after.combat.grid, after.combat.thrownWeapons[0].position)).toBe(at(3))
    expect(after.hands.right).toBeNull()
    expect({ ...after, ...change.before }).toEqual(before)
    const moved = walk(c, at(1))
    const saved = structuredClone(moved)
    expect(combatChange(moved, 'attack', input)).toBeNull()
    expect(moved).toEqual(saved)
  })

  it('un passo diagonale costa una casella, le righe non si avvolgono ai bordi', () => {
    const c = play(start(), 'place', { cell: 0 })
    expect(cellName(blank, 0)).toBe('A1')
    expect(cellName(blank, origin)).toBe('M13')
    expect(routes(c).get(26)).toMatchObject({ feet: 5, cost: 5 })
    expect(routes(c).get(24).cost).toBe(120)
    expect(combatPatch(c, 'move', { feet: 5, direction: 'w' })).toBeNull()
    expect(combatPatch(c, 'place', { cell: 26 })).toBeNull()
  })

  it('non taglia gli angoli e non può attraversare un muro con i passi rapidi', () => {
    const c = paint(start(), at(1))
    const paths = routes(c)
    expect(paths.has(at(1))).toBe(false)
    expect(paths.get(at(1, -1)).cost).toBe(10)
    expect(paths.get(at(2)).cost).toBe(20)
    expect(pathCells(paths.get(at(2)))).toEqual([origin, at(0, -1), at(1, -1), at(2, -1), at(2)])
    for (const direction of ['e', 'ne', 'se']) {
      expect(combatPatch(c, 'move', { direction, feet: 10 })).toBeNull()
    }
    const open = paint(c, at(1), 'floor')
    const straight = play(open, 'move', { feet: 10, direction: 'e' })
    expect(straight.combat.grid.actor).toBe(at(2))
    expect(straight.combat.spent).toBe(10)
    expect(c.combat.grid.tiles[at(1)]).toBe('wall')
  })

  it('calcola il percorso meno costoso e addebita il terreno in entrata anche sui passi rapidi', () => {
    let c = start()
    for (let x = 1; x <= 3; x++) c = paint(c, at(x), 'rough')
    const path = routes(c).get(at(4))
    expect(path).toMatchObject({ feet: 20, cost: 20 })
    expect(pathCells(path).some(i => c.combat.grid.tiles[i])).toBe(false)
    expect(walk(c, at(4)).combat.spent).toBe(20)
    const direct = play(c, 'move', { feet: 10, direction: 'e' })
    expect(direct.combat.spent).toBe(20)
    expect(combatPatch(direct, 'move', { feet: 10, direction: 'e' })).toBeNull()
    c = play({ ...c, conditions: ['prone'] }, 'terrain')
    expect(routes(c).get(at(1)).cost).toBe(15)
    expect(walk(c, at(2)).combat.spent).toBe(30)
  })

  it('la conferma ricontrolla turno, ostacoli, posizione di partenza e movimento residuo', () => {
    const c = start()
    const input = { from: origin, cell: at(1), cost: 0 }
    const moved = play(c, 'gridMove', input)
    expect(moved.combat.spent).toBe(5)
    expect(combatPatch(moved, 'gridMove', input)).toBeNull()
    for (const locked of [paint(c, at(1)), play(c, 'end'), { ...c, conditions: ['grappled'] },
      play(c, 'correct', { feet: 4 }), { ...c, combat: { ...c.combat, stationary: true } }]) {
      expect(combatPatch(locked, 'gridMove', input)).toBeNull()
    }
    for (const cell of [null, -1, 0.1, '2', 625, origin, at(7)]) {
      expect(combatPatch(c, 'gridMove', { from: origin, cell })).toBeNull()
    }
    for (const cell of [null, -1, 0.1, '2', 625, origin]) {
      expect(combatPatch(c, 'paint', { cell, tile: 'wall' })).toBeNull()
    }
    expect(combatPatch(c, 'paint', { cell: 1, tile: 'bogus' })).toBeNull()
    expect(combatPatch(play(c, 'end'), 'paint', { cell: 1, tile: 'wall' })).toBeNull()
    expect(c.combat.grid).toBeNull()
  })

  it('un’area chiusa resta irraggiungibile anche con Scatto', () => {
    let c = start()
    for (const cell of [at(1), at(-1), at(0, 1), at(0, -1)]) c = paint(c, cell)
    expect(routes(c).size).toBe(1)
    expect(combatPatch(c, 'gridMove', { from: origin, cell: at(1, 1), dash: 'dash' })).toBeNull()
    expect(c.combat.action).toBe(false)
  })

  it('Scatto e movimento vengono confermati e annullati insieme, anche come azione bonus', () => {
    const c = start({ features: [{ id: 'cunning_action' }] })
    const input = { from: origin, cell: at(8) }
    for (const dash of ['dash', 'quickDash']) {
      const change = combatChange(c, 'gridMove', { ...input, dash })
      const after = { ...c, ...change.patch }
      expect(after.combat).toMatchObject({ spent: 40, dashes: 1, action: dash === 'dash', bonus: dash === 'quickDash' })
      expect(movement(after).remaining).toBe(20)
      expect(canUndoCombat(after, change)).toBe(true)
      expect({ ...after, ...change.before }).toEqual(c)
    }
    expect(combatPatch(c, 'gridMove', { ...input, dash: 'other' })).toBeNull()
    expect(combatPatch(play(c, 'dodge'), 'gridMove', { ...input, dash: 'dash' })).toBeNull()
    expect(combatPatch(start(), 'gridMove', { ...input, dash: 'quickDash' })).toBeNull()
    expect(combatPatch(play(c, 'terrain'), 'gridMove', { ...input, dash: 'dash' })).toBeNull()
    expect(combatPatch(c, 'gridMove', { ...input, cell: at(1), dash: 'dash' })).toBeNull()
  })

  it('conserva mappa e registro nel salvataggio, azzera solo i costi al prossimo turno', () => {
    const c = walk(paint(start(), at(1)), at(-2))
    const restored = reload(c)
    expect(restored.combat.grid).toEqual(c.combat.grid)
    expect(restored.combat.log.at(-1)).toMatchObject({ id: 'gridMove', detail: 'M13 → K13', feet: 10 })
    const fresh = next(restored)
    expect(fresh.combat.grid).toEqual(c.combat.grid)
    expect(fresh.combat.spent).toBe(0)
    expect(play(play(fresh, 'finish'), 'start').combat.grid).toBeNull()
  })

  it('estende la mappa mantenendo le posizioni relative e limita i dati importati', () => {
    let c = paint(start(), at(1), 'rough')
    for (const size of [35, 45, 55]) {
      c = reload(play(c, 'expandGrid'))
      const grid = c.combat.grid
      expect(grid.size).toBe(size)
      expect(grid.tiles[grid.actor + 1]).toBe('rough')
      expect(cellName(grid, cellAt(grid, 26, 0))).toBe('AA1')
    }
    expect(combatPatch(c, 'expandGrid')).toBeNull()
    expect(normalizeGrid({ size: 1e9, actor: 2 })).toBeNull()
    expect(normalizeGrid({ ...blank, actor: -1 })).toBeNull()
    expect(normalizeGrid({ ...blank, tiles: { [origin]: 'wall', 0: 'rough', 1: 'test', 625: 'wall' } }).tiles)
      .toEqual({ 0: 'rough' })
  })
})

describe('Armi sulla griglia', () => {
  const toss = (landingFeet, direction) => play(start({
    equipment: [{ id: 'p', name: 'Pugnale', ref: 'dagger', qty: 1, equipped: true }],
  }), 'attack', { weapon: 'gear/p', mode: 'throw', landingFeet, direction })
  const location = c => combatOptions(c).ground[0]
  const marker = c => markerCell(c.combat.grid, location(c).source.position)
  const approach = c => play(c, 'approach', { groundId: location(c).source.groundId })
  const pickup = 'pickup/weapon/dagger'

  it('aggira un muro anche con Raggiungi e non sposta l’arma durante il tragitto', () => {
    const c = paint(toss(10, 'e'), at(1))
    expect(combatPatch(c, 'paint', { cell: at(2), tile: 'wall' })).toBeNull()
    expect(location(c)).toMatchObject({ cost: 15, feet: 15 })
    const moved = approach(play(c, 'correct', { feet: 10 }))
    expect(marker(moved)).toBe(at(2))
    expect(moved.combat.spent).toBe(30)
    expect(combatPatch(moved, pickup)).toBeNull()
    const near = approach(next(reload(moved)))
    expect(near.combat.spent).toBe(5)
    expect(marker(near)).toBe(at(2))
    expect(play(near, pickup).equipment[0].qty).toBe(1)
  })

  it('non permette una raccolta in diagonale oltre lo spigolo di un muro', () => {
    const c = paint(toss(5, 'ne'), at(1))
    expect(combatPatch(c, pickup)).toBeNull()
    expect(location(c).cost).toBe(5)
    const moved = walk(c, at(0, -1))
    expect(marker(moved)).toBe(at(1, -1))
    expect(play(moved, pickup).combat.thrownWeapons).toHaveLength(0)
  })

  it('distingue un lancio fuori mappa e conserva la distanza esatta fuori griglia', () => {
    const far = play(toss(75, 'w'), 'place', { cell: origin })
    expect(location(far).blocked).toBe('outside')
    expect(location(play(far, 'expandGrid')).needed).toBe(70)
    const near = play(toss(6, 'n'), 'place', { cell: origin })
    expect(combatPatch(near, pickup)).toBeNull()
    expect(location(near).cost).toBe(5)
    expect(location(approach(near)).distance).toBe(1)
  })
})
