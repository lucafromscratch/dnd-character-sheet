// @ts-check
/** @import { Character, CombatState, CombatLogEntry } from './models' */

// Supplies to recover belong to the encounter. Attack triggers reset each turn.
/**
 * @param {number} [turn]
 * @param {Partial<Pick<CombatState, 'ammoSpent' | 'thrownWeapons' | 'grid'>>} [previous]
 * @returns {CombatState}
 */
export function newTurn(turn = 1, { ammoSpent = [], thrownWeapons = [], grid = null } = {}) {
  return {
    turn, ammoSpent, thrownWeapons, grid, thrownLight: [], waiting: false, action: false, surge: false, surgeUsed: false,
    interactionUsed: false, pickedUpBefore: false, canPickUpAfter: false,
    bonus: false, reaction: false, ready: null, attacks: 0, light: [], nickSources: [], fired: [], extra: false,
    strike: null, canSweep: false, cleaved: false, relentless: false, evasive: 0,
    slotUsed: false, spent: 0, dashes: 0, difficult: false,
    aiming: false, stationary: false, stoppedTarget: false, protecting: false, defense: 0, allyDefense: 0, log: [],
  }
}

/**
 * @param {Pick<Character, 'hp' | 'speed' | 'exhaustion' | 'conditions'> & { combat: CombatState }} c
 */
export function movement(c) {
  const turn = c.combat
  const prone = c.conditions.includes('prone')
  const immobilized = c.hp.current <= 0 || turn.stationary ||
    ['grappled', 'paralyzed', 'petrified', 'restrained', 'unconscious'].some(id => c.conditions.includes(id))
  const speed = immobilized ? 0 : Math.max(0, Math.floor(c.speed) - 5 * c.exhaustion)
  const total = speed * (1 + turn.dashes)
  const remaining = Math.max(0, total - turn.spent)
  const rate = 1 + Number(turn.difficult) + Number(prone)
  return { speed, total, remaining, rate, prone, difficult: turn.difficult, stand: Math.floor(speed / 2) }
}

// Keep temporary modifiers out of automatic AC, manual AC and level-ups.
/** @param {Pick<Character, 'ac' | 'combat'>} c */
export const combatArmorClass = c => c.ac + (c.combat?.defense ?? 0) + (c.combat?.evasive ?? 0)

/**
 * @param {number} n
 * @param {number} min
 * @param {number} max
 */
export const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max

/**
 * @param {CombatState} t
 * @param {CombatLogEntry} entry
 * @param {Partial<Character>} [patch]
 */
export function record(t, entry, patch = {}) {
  t.log = [...t.log.slice(-39), entry]
  return { ...patch, combat: t }
}
