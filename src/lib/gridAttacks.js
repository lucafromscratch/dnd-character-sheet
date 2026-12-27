import { attackWeapon } from './attackDetails.js'
import { getWeapon } from './dataAccess.js'
import { distanceToFeet } from './distance.js'
import { adjacent, gridDelta, square, validCell } from './battleGrid.js'
import { gridDistance } from './combatGround.js'

export const longRangePenalty = (attack, feet) => feet > attack.range && !attack.ignoreLongRange

// Walk the ray between cell centers, comparing the next horizontal and
// vertical boundary crossings as integers. On a corner use the same wall
// check as movement. A projectile never follows a walking detour.
export function targetLine(grid, cell) {
  if (!validCell(grid, cell) || cell === grid.actor) return null
  const delta = gridDelta(grid, cell)
  const width = Math.abs(delta.x) / square
  const height = Math.abs(delta.y) / square
  const cells = []
  let blocked = false
  let from = grid.actor
  let x = 0, y = 0
  while (x < width || y < height) {
    const crossing = (2 * x + 1) * height - (2 * y + 1) * width
    let next = from
    if (crossing <= 0) {
      next += Math.sign(delta.x)
      x++
    }
    if (crossing >= 0) {
      next -= Math.sign(delta.y) * grid.size
      y++
    }
    if (!adjacent(grid, from, next)) blocked = true
    cells.push(next)
    from = next
  }
  return { cell, delta, feet: gridDistance(delta), blocked, cells }
}

// Catalog range pairs are in meters. Explicit profile distances may be
// in feet, including mixed forms such as "20 ft / 60 ft".
function parseRange(text, fallbackUnit) {
  const match = String(text ?? '').match(/(\d+(?:[.,]\d+)?)\s*(ft|feet|piedi|m)?(?:\s*\/\s*(\d+(?:[.,]\d+)?)\s*(ft|feet|piedi|m)?)?/i)
  if (!match) return null
  const feet = (value, unit) => distanceToFeet(value.replace(',', '.'), unit.toLowerCase())
  const normal = feet(match[1], match[2] || match[4] || fallbackUnit)
  const max = match[3] ? feet(match[3], match[4] || match[2] || fallbackUnit) : normal
  return normal > 0 && max >= normal ? { normal, max } : null
}

export function weaponRange(weapon, thrown) {
  if (!weapon) return { normal: square, max: square }
  const a = weapon.profile
  const record = attackWeapon(a) ?? getWeapon(a.baseWeaponId)
  if (!thrown && weapon.melee) {
    const reach = record ? record.properties.some(p => p.id === 'reach') : /\b(portata|reach)\b/i.test(a.properties)
    const feet = reach ? 2 * square : square
    return { normal: feet, max: feet }
  }
  const detail = record?.properties.find(p => p.id === (thrown ? 'thrown' : 'ammunition'))?.detail
  const customRange = a.properties?.match(/\b(gittata|range)\s+([^;)]+)/i)
  return parseRange(detail, 'm') ?? parseRange(customRange?.[2], /^range$/i.test(customRange?.[1]) ? 'ft' : 'm')
    ?? parseRange(a.range, 'ft')
}

export function attackAt(grid, line, option, weapon, thrown, previous) {
  const range = weaponRange(weapon, thrown)
  let reason = ''
  if (!line || line.blocked) reason = 'blocked'
  else if (range && line.feet > range.max) reason = 'outOfRange'
  else if (option.id === 'guardian' && line.feet > square) reason = 'outOfRange'
  else if (option.mastery === 'cleave' && previous != null &&
    (line.cell === previous || !adjacent(grid, previous, line.cell))) reason = 'secondTarget'
  return { range, reason, long: !!(line && range && !reason && line.feet > range.normal) }
}

// Keep action costs, remaining attacks, loading and hand restrictions in
// combatOptions. Only expand each usable weapon into its possible modes.
export function aimedAttacks(grid, line, option, previous) {
  const rows = []
  function add(weapon, thrown) {
    const mode = thrown ? 'throw' : !weapon || weapon.melee ? 'melee' : 'ranged'
    rows.push({ weapon, mode, ...attackAt(grid, line, option, weapon, thrown, previous) })
  }
  for (const weapon of option.weapons) {
    if (weapon.melee || !weapon.throwing) add(weapon, false)
    if (option.allowThrow && weapon.throwing) add(weapon, true)
  }
  if (option.unarmed) add(null, false)
  return rows.sort((a, b) => Number(!!a.reason) - Number(!!b.reason))
}
