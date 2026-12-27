import { naturalCritical, prepareRoll, resolveRoll, rollDie } from './dice.js'
import { concentrationDC } from './concentration.js'
import { conditionImmune, damageParts } from './tableDamage.js'
import { incapacitating } from './combatState.js'
import { adjustLife, beginLifeTurn, lifeOf, tracksDeath } from './tableLife.js'
import { tooHeavy, untrained } from './tableArmor.js'
import { fallen } from './tableGear.js'

export const abilities = ['str', 'dex', 'con', 'int', 'wis', 'cha']
export const has = (p, key) => (key === 'unconscious' && p?.hp === 0 && tracksDeath(p)) ||
  !!p?.effects?.some(e => e.key === key)
export const incapacitated = p => incapacitating.some(key => has(p, key))
export const updatePawn = (s, id, patch) => ({ ...s, participants: s.participants.map(p =>
  p.id === id ? { ...p, ...patch } : p) })
export const pawn = (s, id) => s.participants.find(p => p.id === id)
const highest = (p, key) => Math.max(0, ...(p.effects ?? []).filter(e => e.key === key).map(e => e.amount ?? 0))
export const defense = p => p.ac + highest(p, 'defense') + (has(p, 'shielded') ? 2 : 0) + (has(p, 'shield') ? 5 : 0)
export function speedOf(p) {
  if (!p || incapacitated(p) || has(p, 'restrained') || has(p, 'grappled') || has(p, 'halted')) return 0
  return Math.max(0, p.speed - (tooHeavy(p) ? 10 : 0) + (has(p, 'swift') ? 10 : 0) - (has(p, 'slow') ? 10 : 0)
    - (has(p, 'frost') ? 10 : 0)) * (has(p, 'dash') ? 2 : 1)
}

export function removeEffects(s, condition) {
  return { ...s, participants: s.participants.map(p => p.effects?.some(condition)
    ? { ...p, effects: p.effects.filter(e => !condition(e)) } : p) }
}

export function endFocus(s, id) {
  const clean = removeEffects(s, e => e.source === id && e.focus)
  return updatePawn({ ...clean, zones: (clean.zones ?? []).filter(z => !(z.source === id && z.focus)) }, id, { focus: null, rite: null })
}

export function extendRage(s, p) {
  const rage = p.effects?.find(e => e.key === 'rage')
  if (!rage || rage.until > s.round || rage.limit <= s.round) return null
  return updatePawn(s, p.id, { effects: p.effects.map(e => e === rage ? { ...e, until: s.round + 1 } : e) })
}

export function addEffect(s, id, effect) {
  const p = pawn(s, id)
  if (conditionImmune(p, effect.key)) return s
  const effects = (p.effects ?? []).filter(e => e.key !== effect.key ||
    (e.source !== effect.source && effect.key !== 'prone'))
  let next = updatePawn(s, id, { effects: [...effects, effect] })
  if (effect.key === 'unconscious') {
    if (!has(p, 'prone')) next = addEffect(next, id, { key: 'prone' })
    next = fallen(next, id)
  }
  if (!incapacitated(pawn(next, id))) return next
  if (p.changing) next = updatePawn(next, id, { changing: null })
  if (p.focus) next = endFocus(next, id)
  return removeEffects(next, e => e.key === 'rage' && e.source === id && !e.persistent)
}

// Sheet death saves already include exhaustion. Attack and saving throw
// profiles store base values, so use the current level after a revival.
export const testPenalty = p => (p.ordeal ?? 0) + 2 * (p.exhaustion ?? 0)
function modifier(p, random, death = false) {
  const penalty = death && p.deathRoll ? p.ordeal ?? 0 : testPenalty(p)
  return (has(p, 'bless') ? rollDie(4, random) : 0) - (has(p, 'bane') ? rollDie(4, random) : 0) - penalty
}

export function savingThrow(p, ability, dc, random = Math.random, condition) {
  const fail = ['str', 'dex'].includes(ability) && ['paralyzed', 'petrified', 'stunned', 'unconscious'].some(k => has(p, k))
  const disadvantage = p.drained || (['str', 'dex'].includes(ability) && untrained(p)) ||
    (ability === 'dex' && has(p, 'restrained'))
  const advantage = (condition === 'poisoned' && (p.poisonAdvantage || has(p, 'poisonWard'))) ||
    (ability === 'str' && has(p, 'rage'))
  const mode = advantage && !disadvantage ? 'advantage' : disadvantage && !advantage ? 'disadvantage' : 'normal'
  const roll = resolveRoll(prepareRoll({ formula: '1d20', bonus: p.saves?.[ability] ?? 0, mode }), null, random)
  const total = roll.total + modifier(p, random)
  return { ability, dc, total: fail ? null : total, success: !fail && total >= dc }
}

export function attackRoll(actor, victim, attack, feet, mode, random) {
  const matching = (key, source) => victim.effects?.some(e => e.key === key && e.source === source)
  const advantage = mode === 'advantage' || matching('vex', actor.id) || matching('feint', actor.id) ||
    ['lit', 'guided', 'restrained', 'paralyzed', 'petrified', 'stunned', 'unconscious', 'blinded'].some(k => has(victim, k)) ||
    (has(actor, 'invisible') && !has(actor, 'lit') && !has(actor, 'glow')) ||
    victim.effects?.some(e => e.key === 'distracted' && e.source !== actor.id) ||
    (has(victim, 'prone') && feet <= 5)
  const disadvantage = actor.drained || attack.heavyPenalty || (attack.physical !== false && untrained(actor)) || mode === 'disadvantage' ||
    ['prone', 'restrained', 'sap', 'frightened', 'poisoned', 'blinded'].some(k => has(actor, k)) ||
    (has(victim, 'invisible') && !has(victim, 'lit') && !has(victim, 'glow')) ||
    actor.effects?.some(e => e.key === 'goaded' && e.source !== victim.id) || (has(victim, 'prone') && feet > 5)
  const actual = advantage && !disadvantage ? 'advantage' : !advantage && disadvantage ? 'disadvantage' : 'normal'
  const roll = resolveRoll(prepareRoll({ formula: '1d20', bonus: attack.hit, mode: actual }), null, random)
  const adjustment = modifier(actor, random)
  roll.total += adjustment
  if (adjustment) roll.calculation += (adjustment > 0 ? ' + ' : ' − ') + Math.abs(adjustment)
  const automatic = naturalCritical(roll.natural, attack.kind === 'spellAttack' ? 20 : actor.handling?.criticalAt)
  const hit = automatic || (roll.natural !== 1 && roll.total >= defense(victim))
  const critical = automatic || (hit && (has(victim, 'paralyzed') || has(victim, 'unconscious')) && feet <= 5)
  const extra = (victim.effects ?? []).find(e => e.key === 'feint' && e.source === actor.id)
  const damage = hit && resolveRoll(prepareRoll({ formula: attack.damage,
    bonus: extra?.amount ?? 0, critical, damage: true }), null, random)
  return { roll, critical, hit, damage }
}

export function afterRoll(s, actor, victim) {
  const consume = (p, test) => {
    if (p.effects?.some(test)) s = updatePawn(s, p.id, { effects: p.effects.filter(e => !test(e)) })
  }
  consume(actor, e => e.key === 'sap')
  consume(pawn(s, victim.id), e => e.key === 'guided' ||
    (e.key === 'distracted' && e.source !== actor.id) || (['vex', 'feint'].includes(e.key) && e.source === actor.id))
  return s
}

// The Resistance cantrip is a once-per-turn reduction, distinct from
// resistance to a damage type. Apply it before halving or doubling.
export function takeDamage(s, id, parts, report, random, hitRemainder) {
  const p = pawn(s, id)
  const reduced = !s.reductionUsed?.includes(id) && parts.find(part => part.amount > 0 &&
    !p.immunities?.includes(part.type) && p.effects?.some(e => e.key === 'resistance' && e.type === part.type))
  if (reduced) {
    report.reduced = Math.min(reduced.amount, rollDie(4, random))
    parts = parts.map(part => part === reduced ? { ...part, amount: part.amount - report.reduced } : part)
    s = { ...s, reductionUsed: [...(s.reductionUsed ?? []), id] }
  }
  Object.assign(report, damageParts(p, parts))
  // A superiority die added to a hit that brought the target to zero
  // can cause massive damage, but never a second death save failure.
  if (!p.hp && hitRemainder != null && report.damage && tracksDeath(p) && lifeOf(p) !== 'dead') {
    const massive = hitRemainder + report.damage >= p.maxHp
    return fallen(updatePawn(s, id, { temp: Math.max(0, p.temp - report.damage),
      ...(massive && { deathSaves: { successes: 0, failures: 3, massive: true } }) }), id)
  }
  return report.damage ? changeHealth(s, id, -report.damage, random, report.critical) : s
}

export function changeHealth(s, id, amount, random = Math.random, critical = false) {
  const p = pawn(s, id)
  if (!amount || lifeOf(p) === 'dead' || (amount > 0 && has(p, 'chill'))) return s
  const updated = adjustLife(p, amount, critical, s.round, random)
  const hp = updated.hp
  let next = { ...s, participants: s.participants.map(row => row === p ? updated : row) }
  if (!hp && has(p, 'rage')) next = removeEffects(next, e => e.key === 'rage' && e.source === id)
  if (amount < 0 && p.focus) {
    const save = hp ? savingThrow(p, 'con', concentrationDC(-amount), random) : null
    if (!save?.success) next = endFocus(next, id)
    const check = { name: p.name, spell: p.focus.name, save }
    next = { ...next, checks: [...(s.checks ?? []), check] }
  }
  return hp ? next : fallen(next, id)
}

export function startTurn(s, random) {
  const next = startEffects(s)
  const actor = pawn(next, next.activeId)
  const { current, result } = beginLifeTurn(actor, next.round, random, modifier, has(actor, 'chill'))
  return fallen({ ...next, participants: next.participants.map(p => p === actor ? current : p),
    deathResult: result ? { ...result, id: actor.id, name: actor.name } : null }, actor.id)
}

// Source-turn expiries use the owner's next activation, not initiative
// indexes. Reordering the initiative list never decrements durations twice.
export function endEffects(s, random, cells) {
  const actor = pawn(s, s.activeId)
  if (!actor) return s
  const rows = []
  let next = { ...s, lastPower: null, checks: [], follow: null }
  for (const zone of s.zones ?? []) {
    if (zone.key === 'grease' && cells.some(cell => zone.cells.includes(cell)) && !has(actor, 'prone')) {
      const save = savingThrow(actor, 'dex', zone.dc, random)
      rows.push({ name: actor.name, save })
      if (!save.success) next = addEffect(next, actor.id, { source: zone.source, key: 'prone' })
    }
  }
  const effects = (pawn(next, actor.id).effects ?? []).filter(e => {
    if (e.end === 'targetEnd') return false
    if (!e.repeat) return true
    const save = savingThrow(actor, e.repeat, e.dc, random, e.key)
    rows.push({ name: actor.name, save })
    return !save.success
  })
  next = updatePawn(next, actor.id, { effects })
  if (rows.length) next.lastPower = { actor: actor.name, rows }
  return removeEffects(next, e => e.source === actor.id &&
    (e.end === 'turn' || (e.end === 'nextEnd' && e.until <= s.round)))
}

export function startEffects(s, id = s.activeId, round = s.round, skipped = false) {
  const expired = e => e.source === id && (e.end === 'reactorStart' || e.until <= round) && e.end !== 'targetEnd' &&
    (e.end !== 'nextEnd' || skipped)
  let next = removeEffects(s, expired)
  const actor = pawn(next, id)
  if (actor.reacted && !skipped) next = updatePawn(next, id, { reacted: false })
  if (actor.focus?.until <= round) next = endFocus(next, id)
  if (!next.zones?.length) return next
  return { ...next, zones: next.zones.filter(z => !expired(z)) }
}
