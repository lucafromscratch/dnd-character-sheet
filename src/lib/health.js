// @ts-check
/** @import { Character } from './models' */
/** @typedef {Pick<Character, 'hp' | 'deathSaves'> & Partial<Pick<Character, 'concentration'>>} Vitals */
/** @typedef {Partial<Pick<Character, 'hp' | 'deathSaves' | 'concentration'>>} LifePatch */
import { abilityMod } from './dndCalc.js'
import { rechargeAfterRest } from './resources.js'
import { concentrationAfterDamage } from './concentration.js'
import { finishCombat } from './combatSupplies.js'
import { hitDieSides, validHitDieRoll } from './hitDice.js'
import { hasLivingHitPoints, whole } from './characterNumbers.js'

const freshSaves = () => ({ successes: 0, failures: 0 })

// Le vecchie schede usavano soltanto i due contatori, anche dopo il terzo esito.
/** @param {Vitals} c */
export function lifeState(c) {
  if (c.hp.current > 0) return 'alive'
  if (c.deathSaves.failures >= 3) return 'dead'
  if (c.deathSaves.stable || c.deathSaves.successes >= 3) return 'stable'
  return 'dying'
}

/** @param {Vitals} c
 * @param {number} value
 * @returns {LifePatch}
 */
export function setHitPoints(c, value) {
  if (!Number.isFinite(value) || !Number.isSafeInteger(c.hp.max) || c.hp.max < 1) return {}
  const current = whole(value, 0, c.hp.max)
  return {
    hp: { ...c.hp, current },
    ...(!current && c.concentration && { concentration: null }),
    deathSaves: current > 0 || c.hp.current > 0 ? freshSaves() : c.deathSaves,
  }
}

// Correcting a maximum keeps the damage already taken and never revives a character.
/** @param {Pick<Character, 'hp'>} c
 * @param {number} max
 */
export function setMaxHitPoints(c, max) {
  if (!Number.isFinite(max)) return {}
  max = Math.floor(max)
  if (!Number.isSafeInteger(max) || max < 1) return {}
  const current = c.hp.current > 0 ? Math.max(1, max - (c.hp.max - c.hp.current)) : 0
  return { hp: { ...c.hp, max, current: Math.min(max, current) } }
}

export function stabilize() {
  return { deathSaves: { ...freshSaves(), stable: true } }
}

/** @param {Vitals} c
 * @param {number} roll
 * @returns {LifePatch}
 */
export function resolveDeathSave(c, roll, total = roll, survivor = false) {
  if (lifeState(c) !== 'dying' || !Number.isInteger(roll) || roll < 1 || roll > 20) return {}
  if (roll === 20 || (survivor && roll >= 18)) return setHitPoints(c, 1)
  const { successes, failures } = c.deathSaves
  if (roll !== 1 && total >= 10) {
    return successes >= 2 ? stabilize() : { deathSaves: { successes: successes + 1, failures } }
  }
  return { deathSaves: { successes, failures: Math.min(3, failures + (roll === 1 ? 2 : 1)) } }
}

/** @param {Vitals} c
 * @param {number} damage
 * @returns {LifePatch}
 */
export function takeDamage(c, damage, critical = false) {
  if (!Number.isFinite(damage)) return {}
  damage = Math.floor(damage)
  if (damage <= 0 || lifeState(c) === 'dead') return {}
  const absorbed = Math.min(c.hp.temp, damage)
  const remaining = damage - absorbed
  const hp = { ...c.hp, temp: c.hp.temp - absorbed, current: Math.max(0, c.hp.current - remaining) }
  const damagePatch = { hp, ...concentrationAfterDamage(c, damage, hp) }
  // Temporary HP absorb HP loss. At zero, the death save rule triggers
  // on taking damage, even if the buffer covered the entire hit.
  if (!remaining && c.hp.current > 0) return damagePatch
  if ((c.hp.current ? remaining - c.hp.current : damage) >= c.hp.max) {
    return { ...damagePatch, deathSaves: { successes: 0, failures: 3, massive: true } }
  }
  if (c.hp.current > 0) return { ...damagePatch, deathSaves: freshSaves() }
  // Subire nuovi danni da stabile fa ripartire i conteggi.
  const saves = lifeState(c) === 'stable' ? freshSaves() : c.deathSaves
  return { ...damagePatch, deathSaves: { ...saves, failures: Math.min(3, saves.failures + (critical ? 2 : 1)) } }
}

/** @param {Character} c
 * @param {number} index
 * @param {number} roll
 */
export function spendHitDie(c, index, roll) {
  const die = c.hitDice[index]
  if (!die || !Number.isSafeInteger(die.current) || die.current < 1 ||
      !Number.isSafeInteger(die.total) || die.current > die.total || !validHitDieRoll(roll, hitDieSides(die.die)) ||
      !hasLivingHitPoints(c.hp) || c.hp.current === c.hp.max) return null
  const hitDice = [...c.hitDice]
  hitDice[index] = { ...die, current: die.current - 1 }
  const healing = Math.max(0, roll + abilityMod(c.abilities.con))
  return { hitDice, ...setHitPoints(c, c.hp.current + healing) }
}

/** @param {Character} c
 * @param {'short' | 'long'} type
 * @param {Record<string, number>} [recovery]
 */
export function restPatch(c, type, recovery) {
  if (!hasLivingHitPoints(c.hp) || (type !== 'short' && type !== 'long')) return {}
  const ending = c.combat ? finishCombat(c, recovery) : { combat: null }
  if (!ending) return null
  const slots = { ...c.spellcasting.slots }
  const resources = rechargeAfterRest(c, type)
  if (type === 'short') {
    if (slots.pact) slots.pact = { ...slots.pact, used: 0 }
    return { ...ending, resources, spellcasting: { ...c.spellcasting, slots } }
  }
  for (const level of Object.keys(slots)) slots[level] = { ...slots[level], used: 0 }
  return {
    ...ending, concentration: null, resources, spellcasting: { ...c.spellcasting, slots },
    ...setHitPoints({ ...c, hp: { ...c.hp, temp: 0 } }, c.hp.max),
    hitDice: c.hitDice.map(die => ({ ...die, current: die.total })),
    exhaustion: Math.max(0, c.exhaustion - 1),
    ...(c.ordeal && { ordeal: Math.max(0, c.ordeal - 1) }),
    ...(c.drained && { drained: false }),
  }
}
