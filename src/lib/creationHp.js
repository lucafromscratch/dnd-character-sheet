// @ts-check
import { rollDie } from './dice.js'
import { getClass } from './dataAccess.js'
import { validHitDieRoll } from './hitDice.js'

/** @typedef {{classId: string, level: number, hpMethod?: 'manual' | 'average' | 'roll', hpTotal?: number, hpRolls?: number[] | null}} HpDraft */
/** @param {Pick<HpDraft, 'classId'>} draft */
export const hitDie = draft => Number(getClass(draft.classId)?.hitDie.slice(1))
/** @param {HpDraft} draft */
export const hpMethod = draft => draft.hpMethod ?? (draft.hpRolls == null ? 'average' : 'roll')

/** @param {HpDraft} draft */
export function hpIssue(draft) {
  const method = hpMethod(draft)
  if (method === 'manual') return Number.isSafeInteger(draft.hpTotal) && (draft.hpTotal ?? 0) > 0 ? '' : 'hpTotal'
  if (method !== 'roll') return ''
  const die = hitDie(draft)
  const rolls = draft.hpRolls
  return Array.isArray(rolls) && rolls.length === draft.level - 1 &&
    Array.from(rolls).every(n => validHitDieRoll(n, die)) ? '' : 'hpRolls'
}

/** @param {HpDraft} draft */
export function rollHitDice(draft, random = Math.random) {
  const die = hitDie(draft)
  return Array.from({ length: draft.level - 1 }, () => rollDie(die, random))
}

// The first level always uses the full die. For an incomplete draft use the
// average as a placeholder, but do not display or accept an unfinished total.
/** @param {HpDraft} draft
 * @param {number} bonus
 */
export function startingHp(draft, bonus) {
  const die = hitDie(draft)
  const rolls = hpMethod(draft) === 'roll' ? draft.hpRolls : null
  let total = Math.max(1, die + bonus)
  for (let i = 0; i < draft.level - 1; i++) {
    const roll = rolls?.[i]
    const value = validHitDieRoll(roll, die) ? roll : Math.floor(die / 2) + 1
    total += Math.max(1, value + bonus)
  }
  return total
}
