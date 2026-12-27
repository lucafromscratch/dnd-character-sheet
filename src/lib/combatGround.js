import { adjacent, cellAt, comparePaths, gridDelta, gridPaths, markerCell, square } from './battleGrid.js'

// Relative coordinates in feet. The square grid counts diagonally adjacent
// squares as one step. Weapon reach bonuses apply to attacks, not pickups.
export const pickupReach = square
const vectors = {
  n: [0, 1], ne: [1, 1], e: [1, 0], se: [1, -1],
  s: [0, -1], sw: [-1, -1], w: [-1, 0], nw: [-1, 1],
}
export const directions = Object.keys(vectors)

export function offset(feet, direction = 'n') {
  if (!Number.isSafeInteger(feet) || feet < 0 || !directions.includes(direction)) return null
  const [dx, dy] = vectors[direction]
  return { x: dx * feet, y: dy * feet }
}

export function positionOf(value) {
  return Number.isSafeInteger(value?.x) && Number.isSafeInteger(value?.y)
    ? { x: value.x, y: value.y } : null
}

export function gridDistance(position) {
  return position ? Math.max(Math.abs(position.x), Math.abs(position.y)) : null
}

export function bearing(position) {
  if (!position || (!position.x && !position.y)) return ''
  const angle = Math.atan2(position.x, position.y)
  return directions[(Math.round(angle * 4 / Math.PI) + 8) % 8]
}

export function inReach(source, grid) {
  const distance = gridDistance(source.position)
  return distance !== null && distance <= pickupReach &&
    (!grid || adjacent(grid, grid.actor, markerCell(grid, source.position)))
}

// Route to a legal pickup square, not necessarily the weapon's own tile.
// Keep precise off-grid distances even when the marker snaps to a square.
function gridApproach(position, move, grid, paths) {
  const { size } = grid
  const target = markerCell(grid, position)
  let best
  if (target !== null) {
    for (let x = target % size - 1; x <= target % size + 1; x++) {
      for (let y = Math.floor(target / size) - 1; y <= Math.floor(target / size) + 1; y++) {
        const cell = cellAt(grid, x, y)
        const path = paths.get(cell)
        if (!path || (best && comparePaths(best, path) <= 0) || !adjacent(grid, cell, target)) continue
        const delta = gridDelta(grid, cell)
        if (gridDistance({ x: position.x - delta.x, y: position.y - delta.y }) <= pickupReach) best = path
      }
    }
  }
  const info = { distance: gridDistance(position), direction: bearing(position) }
  if (!best) return { ...info, needed: null, feet: 0, cost: 0, delta: null, blocked: target === null ? 'outside' : 'blocked' }
  let step = best
  while (step.cost > move.remaining) step = step.prev
  return { ...info, needed: best.feet, feet: step.feet, cost: step.cost,
    delta: step.feet ? gridDelta(grid, step.cell) : null, cell: step.cell }
}

// For a target on the grid, pay for whole squares, even on a partial
// approach. A distance entered off the grid keeps single-foot precision.
export function approachPlan(source, move, grid, paths) {
  const position = source.position
  if (grid && position) return gridApproach(position, move, grid, paths ?? gridPaths(grid, move))
  const distance = gridDistance(position)
  const needed = distance === null ? null : Math.max(0, distance - pickupReach)
  const stepSize = position && position.x % square === 0 && position.y % square === 0 ? square : 1
  const feet = Math.min(needed ?? 0, Math.floor(move.remaining / (move.rate * stepSize)) * stepSize)
  const step = n => Math.sign(n) * Math.min(feet, Math.abs(n))
  return {
    distance, direction: bearing(position), needed, feet, cost: feet * move.rate,
    delta: feet ? { x: step(position.x), y: step(position.y) } : null,
  }
}

export function translateWeapons(weapons, delta) {
  return weapons.map(source => {
    const p = source.position
    if (!p) return source
    return { ...source, position: positionOf({ x: p.x - delta.x, y: p.y - delta.y }) }
  })
}
