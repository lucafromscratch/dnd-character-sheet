import { movement, inRange, record } from './combatTurn.js'
import { locateWeapon } from './combatSupplies.js'
import { approachPlan, bearing, gridDistance, offset, translateWeapons } from './combatGround.js'
import {
  cellName, expandGrid, expandedCell, gridDelta, gridPaths, impassable, markerCell, newGrid, normalizeGrid,
  paintCell, rows, straightRoute, validCell,
} from './battleGrid.js'

function editGrid(t, id, { cell, tile }) {
  if (t.waiting) return null
  const grid = t.grid ?? newGrid()
  if (id === 'expandGrid') {
    t.grid = expandGrid(grid)
    if (t.strike?.targetCell != null) t.strike = { ...t.strike, targetCell: expandedCell(grid, t.strike.targetCell) }
    return t.grid && record(t, { id, detail: t.grid.size + ' × ' + rows(t.grid) })
  }
  if (id === 'place') {
    if (t.grid || !validCell(grid, cell)) return null
    t.grid = { ...grid, actor: cell }
  } else {
    if (impassable(tile) && t.thrownWeapons.some(s => markerCell(grid, s.position) === cell)) return null
    t.grid = paintCell(grid, cell, tile)
    if (!t.grid) return null
  }
  return record(t, { id, detail: cellName(grid, cell) })
}

export function moveOnGrid(t, grid, route, entry) {
  const delta = gridDelta(grid, route.cell)
  t.canPickUpAfter = false
  t.spent += route.cost
  t.grid = { ...grid, actor: route.cell }
  t.thrownWeapons = translateWeapons(t.thrownWeapons, delta)
  entry.feet = route.feet
  entry.cost = route.cost
  entry.detail = [entry.detail, cellName(grid, grid.actor) + ' → ' + cellName(grid, route.cell)].filter(Boolean).join(' · ')
}

function travel(c, t, id, input, dashPatch) {
  if (t.waiting) return null
  const { feet, direction } = input
  const m = movement(c)
  if (id === 'terrain') return { combat: { ...t, difficult: !t.difficult } }
  if (id !== 'correct') t.canPickUpAfter = false
  if (id === 'stand') {
    if (!m.prone || !m.speed || m.remaining < m.stand) return null
    t.spent += m.stand
    return record(t, { id, cost: m.stand }, { conditions: c.conditions.filter(s => s !== 'prone') })
  }
  if (id === 'correct') {
    if (!inRange(feet, 0, m.total)) return null
    t.spent = m.total - feet
    return record(t, { id, feet })
  }
  if (id === 'gridMove') {
    const grid = t.grid ?? newGrid()
    if (input.from !== grid.actor || input.cell === grid.actor) return null
    const route = gridPaths(grid, m).get(input.cell)
    if (!route) return null
    // Validate Dash as a regular action, but commit it and the walk as
    // one change. A cancelled preview never consumes an action.
    if (input.dash != null) {
      if (route.cost <= m.remaining || !['dash', 'quickDash'].includes(input.dash)) return null
      const dash = dashPatch(c, input.dash)
      if (!dash || route.cost > movement({ ...c, ...dash }).remaining) return null
      t = dash.combat
    } else if (route.cost > m.remaining) return null
    const entry = { id }
    moveOnGrid(t, grid, route, entry)
    return record(t, entry)
  }
  if (id === 'approach') {
    if (!input.groundId) return null
    const source = t.thrownWeapons.find(s => s.groundId === input.groundId)
    if (!source) return null
    if (input.map?.cell != null && markerCell(t.grid, source.position) !== input.map.cell) return null
    const plan = approachPlan(source, m, t.grid)
    if (!plan.delta) return null
    if (t.grid) {
      const entry = { id, name: source.name }
      moveOnGrid(t, t.grid, plan, entry)
      return record(t, entry)
    }
    t.spent += plan.cost
    t.thrownWeapons = translateWeapons(t.thrownWeapons, plan.delta)
    return record(t, { id, name: source.name, feet: plan.feet, cost: plan.cost, direction: plan.direction })
  }
  const cost = feet * m.rate
  const delta = offset(feet, direction)
  if (!delta || !inRange(feet, 1, m.remaining) || cost > m.remaining) return null
  if (t.grid) {
    const route = straightRoute(t.grid, delta, m)
    if (!route || route.cost > m.remaining) return null
    const entry = { id, direction: direction ?? 'n' }
    moveOnGrid(t, t.grid, route, entry)
    return record(t, entry)
  }
  t.spent += cost
  t.thrownWeapons = translateWeapons(t.thrownWeapons, delta)
  return record(t, { id, feet, cost, ...(t.thrownWeapons.length && { direction: direction ?? 'n' }) })
}

// A dash combined with a path must go through the normal action checks.
export function movementPatch(c, t, id, input, dashPatch) {
  if (id === 'loadGrid') {
    if (t.waiting) return null
    const grid = normalizeGrid(input.grid)
    if (!grid || t.thrownWeapons.some(s => impassable(grid.tiles[markerCell(grid, s.position)]))) return null
    t.grid = grid
    if (t.strike?.targetCell != null) {
      t.strike = { ...t.strike }
      delete t.strike.targetCell
    }
    return record(t, { id, name: grid.name })
  }
  if (['place', 'paint', 'expandGrid'].includes(id)) return editGrid(t, id, input)
  if (id === 'locate') {
    if (!input.groundId) return null
    const target = t.thrownWeapons.find(s => s.groundId === input.groundId)
    const cell = input.map?.cell
    if (input.map && (t.waiting || !validCell(t.grid, cell) || impassable(t.grid.tiles[cell]))) return null
    const position = input.map ? gridDelta(t.grid, cell) : offset(input.feet, input.direction)
    if (!target || !position) return null
    t.thrownWeapons = locateWeapon(t.thrownWeapons, target, position)
    return record(t, { id, name: target.name, feet: gridDistance(position),
      ...(input.map && { detail: cellName(t.grid, cell) }), ...(bearing(position) && { direction: bearing(position) }) })
  }
  return travel(c, t, id, input, dashPatch)
}
