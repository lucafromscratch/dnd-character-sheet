import { baseId } from './data/sourceIndex.js'

// Le vecchie schede possono indicare le facce come 8, "8", "d8" o "1d8".
export function hitDieSides(value) {
  const sides = typeof value === 'string' ? Number(value.trim().match(/^(?:1?d)?(\d+)$/i)?.[1]) : value
  return Number.isSafeInteger(sides) && sides >= 2 ? sides : 0
}

export const validHitDieRoll = (roll, sides) => Number.isInteger(roll) && roll >= 1 && roll <= sides

export const dwarvenToughness = features => Number(features.some(f =>
  !f.custom && !f.customFeat && baseId(f.id) === 'dwarf__dwarven_toughness'
))
