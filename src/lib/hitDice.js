// @ts-check
import { baseId } from './data/sourceIndex.js'

// Le vecchie schede possono indicare le facce come 8, "8", "d8" o "1d8".
/** @param {unknown} value */
export function hitDieSides(value) {
  const sides = typeof value === 'string' ? Number(value.trim().match(/^(?:1?d)?(\d+)$/i)?.[1]) : value
  return typeof sides === 'number' && Number.isSafeInteger(sides) && sides >= 2 ? sides : 0
}

/** @param {unknown} roll
 * @param {number} sides
 * @returns {roll is number}
 */
export const validHitDieRoll = (roll, sides) => typeof roll === 'number' && Number.isInteger(roll) && roll >= 1 && roll <= sides

/** @param {{id: string, custom?: boolean, customFeat?: boolean}[]} features */
export const dwarvenToughness = features => Number(features.some(f =>
  !f.custom && !f.customFeat && baseId(f.id) === 'dwarf__dwarven_toughness'
))
