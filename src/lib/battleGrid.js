// Map coordinates use rows increasing southwards. The sheet stores distances
// in feet with north positive. Only these conversion helpers cross that boundary.
import { validBackground } from './mapImage.js'

export const square = 5
export const minSize = 5
export const maxSize = 55
const initialSize = 25
// size is the row stride. Older saves only stored square boards.
export const rows = grid => grid.height ?? grid.size
export const validSize = n => Number.isInteger(n) && n >= minSize && n <= maxSize
export const terrain = ['wall', 'door', 'openDoor', 'rough', 'water', 'grass', 'stone', 'hazard']
export const impassable = tile => tile === 'wall' || tile === 'door'
export const difficult = tile => tile === 'rough' || tile === 'water'
export const validCell = (grid, i) => Number.isInteger(i) && i >= 0 && i < grid.size * rows(grid)
export const cellAt = (grid, x, y) => x >= 0 && y >= 0 && x < grid.size && y < rows(grid) ? y * grid.size + x : null
export const column = i => (i >= 26 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26)
export const cellName = ({ size }, i) => column(i % size) + (Math.floor(i / size) + 1)

export function newGrid(size = initialSize, height = size) {
  if (!validSize(size) || !validSize(height)) return null
  return { size, ...(height !== size && { height }), actor: Math.floor(height / 2) * size + Math.floor(size / 2), tiles: {} }
}

export function normalizeGrid(data) {
  if (!validSize(data?.size) || !validSize(rows(data)) || !validCell(data, data.actor)) return null
  const { size, actor } = data
  const height = rows(data)
  const tiles = {}
  for (let i = 0; i < size * height; i++) {
    const tile = data.tiles?.[i]
    if (terrain.includes(tile) && !(impassable(tile) && i === actor)) tiles[i] = tile
  }
  const background = validBackground(data.background)
  return { size, ...(height !== size && { height }), actor, tiles,
    ...(typeof data.name === 'string' && data.name && { name: data.name.slice(0, 80) }),
    ...(background && { background }) }
}

export function expandedCell({ size }, cell) {
  return (Math.floor(cell / size) + 5) * (size + 10) + cell % size + 5
}

export function expandGrid(grid) {
  if (Math.max(grid.size, rows(grid)) + 10 > maxSize) return null
  const size = grid.size + 10
  const height = rows(grid) + 10
  const tiles = {}
  for (const [i, tile] of Object.entries(grid.tiles)) tiles[expandedCell(grid, Number(i))] = tile
  const bg = grid.background
  return { ...grid, size, ...(height !== size && { height }), actor: expandedCell(grid, grid.actor), tiles,
    ...(bg && { background: { ...bg, x: bg.x + 5, y: bg.y + 5 } }) }
}

export function paintCell(grid, cell, tile) {
  if (!validCell(grid, cell) || (!terrain.includes(tile) && tile !== 'floor') ||
      (grid.tiles[cell] ?? 'floor') === tile || (cell === grid.actor && impassable(tile))) return null
  const tiles = { ...grid.tiles }
  if (tile === 'floor') delete tiles[cell]
  else tiles[cell] = tile
  return { ...grid, tiles }
}

export function gridDelta({ size, actor }, cell) {
  return {
    x: (cell % size - actor % size) * square,
    y: (Math.floor(actor / size) - Math.floor(cell / size)) * square,
  }
}

export function markerCell(grid, position) {
  if (!position) return null
  const nearest = n => Math.sign(n) * Math.round(Math.abs(n) / square)
  return cellAt(grid, grid.actor % grid.size + nearest(position.x),
    Math.floor(grid.actor / grid.size) - nearest(position.y))
}

// A wall blocks its own cell and both diagonals across its corners.
export function adjacent(grid, from, to) {
  if (!validCell(grid, to) || impassable(grid.tiles[to])) return false
  const dx = to % grid.size - from % grid.size
  const dy = Math.floor(to / grid.size) - Math.floor(from / grid.size)
  return Math.abs(dx) <= 1 && Math.abs(dy) <= 1 &&
    (!dx || !dy || (!impassable(grid.tiles[from + dx]) && !impassable(grid.tiles[from + dy * grid.size])))
}

// Difficult terrain is charged once, even with the manual terrain toggle on.
function stepCost(grid, cell, move) {
  return square * (move.rate + Number(difficult(grid.tiles[cell]) && !move.difficult))
}

// Quick steps follow the indicated direction exactly. Never route a straight
// command around an obstacle or silently take a partial step.
export function straightRoute(grid, delta, move) {
  if (!delta) return null
  const n = Math.max(Math.abs(delta.x), Math.abs(delta.y)) / square
  if (!Number.isInteger(n) || !n || n >= Math.max(grid.size, rows(grid))) return null
  const step = Math.sign(delta.x) - Math.sign(delta.y) * grid.size
  let cell = grid.actor
  let cost = 0
  for (let i = 0; i < n; i++) {
    if (!adjacent(grid, cell, cell + step)) return null
    cell += step
    cost += stepCost(grid, cell, move)
  }
  return { cell, cost, feet: n * square }
}

const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]

export const comparePaths = (a, b) => a.cost - b.cost || a.feet - b.feet || a.diagonals - b.diagonals

// One Dijkstra search builds the preview for every destination. Integer
// movement costs allow a bucket queue. Break ties with shorter, straighter
// paths so an unobstructed walk across a row doesn't zigzag.
export function gridPaths(grid, move) {
  const start = { cell: grid.actor, cost: 0, feet: 0, diagonals: 0, prev: null }
  const paths = new Map([[start.cell, start]])
  const queue = [[start]]
  for (let i = 0; i < queue.length; i++) {
    for (const from of queue[i] ?? []) {
      if (paths.get(from.cell) !== from) continue
      const x = from.cell % grid.size
      const y = Math.floor(from.cell / grid.size)
      for (const [dx, dy] of neighbors) {
        const cell = cellAt(grid, x + dx, y + dy)
        if (!adjacent(grid, from.cell, cell) || (move.canStep && !move.canStep(from.cell, cell))) continue
        const cost = from.cost + stepCost(grid, cell, move)
        const feet = from.feet + square
        const diagonals = from.diagonals + Number(!!(dx && dy))
        const path = { cell, cost, feet, diagonals, prev: from }
        const old = paths.get(cell)
        if (old && comparePaths(old, path) <= 0) continue
        paths.set(cell, path)
        const bucket = queue[cost / square] ??= []
        bucket.push(path)
      }
    }
  }
  return paths
}

export function pathCells(path) {
  const cells = []
  for (let step = path; step; step = step.prev) cells.push(step.cell)
  return cells.reverse()
}
