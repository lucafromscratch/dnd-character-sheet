import { cellAt, impassable, newGrid, rows, terrain, validCell } from './battleGrid.js'
import { fitBackground } from './mapImage.js'

export function resizeMap(grid, width, height) {
  const next = newGrid(width, height)
  if (!next) return null
  const translate = cell => cellAt(next, cell % grid.size, Math.floor(cell / grid.size))
  for (const [cell, tile] of Object.entries(grid.tiles)) {
    const dest = translate(Number(cell))
    if (dest !== null) next.tiles[dest] = tile
  }
  next.actor = translate(grid.actor) ?? next.actor
  if (impassable(next.tiles[next.actor])) {
    let start = 0
    while (impassable(next.tiles[start])) start++
    if (!validCell(next, start)) return null
    next.actor = start
  }
  if (grid.background) next.background = fitBackground(grid.background, width, height)
  return next
}

// Interpolate between pointer events so even a fast swipe draws a continuous
// line. Shapes always use the starting corner of the current stroke.
export function strokeCells(grid, start, end, shape) {
  if (!validCell(grid, start) || !validCell(grid, end)) return []
  const width = grid.size
  const x = start % width, y = Math.floor(start / width)
  const tx = end % width, ty = Math.floor(end / width)
  if (shape === 'rectangle' || shape === 'fill') {
    const result = []
    for (let j = Math.min(y, ty); j <= Math.max(y, ty); j++) {
      for (let i = Math.min(x, tx); i <= Math.max(x, tx); i++) {
        if (shape === 'fill' || i === x || i === tx || j === y || j === ty) result.push(j * width + i)
      }
    }
    return result
  }
  const n = Math.max(Math.abs(x - tx), Math.abs(y - ty))
  if (!n) return [start]
  return Array.from({ length: n + 1 }, (_, i) =>
    Math.round(y + (ty - y) * i / n) * width + Math.round(x + (tx - x) * i / n))
}

export function drawTerrain(grid, cells, brush) {
  if (brush === 'spawn') {
    const actor = cells.at(-1)
    return validCell(grid, actor) && grid.actor !== actor && !impassable(grid.tiles[actor])
      ? { ...grid, actor } : grid
  }
  if (brush !== 'floor' && !terrain.includes(brush)) return grid
  let tiles
  for (const cell of cells) {
    if (!validCell(grid, cell) || (grid.tiles[cell] ?? 'floor') === brush ||
        (grid.actor === cell && impassable(brush))) continue
    tiles ??= { ...grid.tiles }
    if (brush === 'floor') delete tiles[cell]
    else tiles[cell] = brush
  }
  return tiles ? { ...grid, tiles } : grid
}

export function suggestedSize(ratio) {
  const main = 25
  const width = ratio >= 1 ? main : Math.max(5, Math.round(main * ratio))
  const height = ratio <= 1 ? main : Math.max(5, Math.round(main / ratio))
  return { width, height }
}

export function pointerCell(grid, rect, x, y) {
  const col = Math.floor((x - rect.left) / rect.width * grid.size)
  const row = Math.floor((y - rect.top) / rect.height * rows(grid))
  return cellAt(grid, col, row)
}
