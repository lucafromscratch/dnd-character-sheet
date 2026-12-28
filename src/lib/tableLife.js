// @ts-check
/** @import { DeathSaves, Participant } from './models' */
import { z } from 'zod'
import { lifeState, resolveDeathSave, setHitPoints, stabilize, takeDamage } from './health.js'
import { prepareRoll, resolveRoll, rollDie } from './dice.js'
import { conditionImmune } from './tableDamage.js'

const count = z.number().int().min(0).max(3)
export const saveSchema = z.object({
  successes: count, failures: count, stable: z.boolean().optional(), massive: z.boolean().optional(),
}).refine(row => (!row.massive || row.failures === 3) && !(row.stable && row.failures === 3))

/** @param {Participant} p */
export const tracksDeath = p => p.team === 'hero' || !!p.deathChecks
/** @returns {DeathSaves} */
const fresh = () => ({ successes: 0, failures: 0 })
/** @param {Participant} p */
const character = p => ({
  hp: { current: p.hp, max: p.maxHp, temp: p.temp },
  deathSaves: p.deathSaves ?? fresh(),
})

/** @param {Participant} p */
export function lifeOf(p) {
  if (p.hp) return 'alive'
  return tracksDeath(p) ? lifeState(character(p)) : 'defeated'
}

/** @param {Participant} p
 * @returns {DeathSaves}
 */
export function savesOf(p) {
  if (p.hp || !tracksDeath(p)) return fresh()
  return lifeOf(p) === 'stable' ? stabilize().deathSaves : p.deathSaves ?? fresh()
}

// Unconsciousness from HP is derived, independent of timed spell effects.
// Prone, unlike unconsciousness, persists until the character stands up.
/** @param {Participant} p
 * @param {number} round
 * @param {() => number} random
 */
export function normalizeLife(p, round, random) {
  const deathSaves = savesOf(p)
  const next = { ...p, deathSaves }
  if (p.hp) {
    delete next.deathRound
    delete next.deathTurn
    delete next.deathUnknown
  }
  if (!p.hp && tracksDeath(p) && !conditionImmune(p, 'prone') && !p.effects?.some(e => e.key === 'prone')) {
    next.effects = [...(p.effects ?? []), { key: 'prone' }]
  }
  if (deathSaves.stable) next.recoverAt ??= (round || 1) + 600 * rollDie(4, random)
  else delete next.recoverAt
  return next
}

/** @param {Participant} p
 * @param {number} amount
 * @param {boolean} critical
 * @param {number} round
 * @param {() => number} random
 */
export function adjustLife(p, amount, critical, round, random) {
  // Encounters saved before death saves were tracked may already be at 0.
  if (!p.hp && tracksDeath(p)) p = normalizeLife(p, round, random)
  const c = character(p)
  const patch = amount < 0 ? takeDamage(c, -amount, critical) : setHitPoints(c, p.hp + amount)
  if (!patch.hp) return p
  return normalizeLife({ ...p, hp: patch.hp.current, temp: patch.hp.temp,
    deathSaves: patch.deathSaves ?? c.deathSaves }, round, random)
}

/** @param {Participant} p
 * @param {number} round
 * @param {() => number} random
 */
export function stabilized(p, round, random) {
  return normalizeLife({ ...p, ...stabilize() }, round, random)
}

// Called only when the Master advances initiative. Replaying a snapshot
// (including undo and reconnect) never rolls any dice.
/** @param {Participant} p
 * @param {number} round
 * @param {() => number} random
 * @param {(actor: Participant, random: () => number, save: boolean) => number} modifier
 * @param {boolean} blocked
 */
export function beginLifeTurn(p, round, random, modifier, blocked) {
  const life = lifeOf(p)
  if (life === 'stable') {
    const current = normalizeLife(p, round, random)
    if (current.recoverAt == null || current.recoverAt > round || blocked) return { current }
    return { current: adjustLife(current, 1, false, round, random), result: { outcome: 'recovery' } }
  }
  if (life !== 'dying') return { current: p }
  p = normalizeLife(p, round, random)
  const { mode: base = 'normal', bonus = 0, survivor = false } = p.deathRoll ?? {}
  const mode = p.drained ? (base === 'advantage' ? 'normal' : 'disadvantage') : base
  const roll = resolveRoll(prepareRoll({ formula: '1d20', mode, bonus }), null, random)
  if (!roll) return { current: p }
  const total = roll.total + modifier(p, random, true)
  const patch = resolveDeathSave(character(p), roll.natural, total, survivor)
  if (blocked && patch.hp) return { current: p, result: { natural: roll.natural, total, outcome: 'blocked' } }
  const current = normalizeLife({ ...p, hp: patch.hp?.current ?? 0, deathSaves: patch.deathSaves }, round, random)
  const outcome = lifeOf(current) !== 'dying' ? lifeOf(current)
    : roll.natural === 1 ? 'double' : total >= 10 ? 'success' : 'failure'
  return { current, result: { natural: roll.natural, total, mode, outcome } }
}
