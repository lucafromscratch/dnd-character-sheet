import { encounterTarget, footprint } from './encounter.js'
import { fullAction, availableCounter, spendCounter } from './tableCounters.js'
import { has, incapacitated, pawn, updatePawn } from './tableEffects.js'
import { lifeOf, stabilized } from './tableLife.js'
import { prepareRoll, resolveRoll } from './dice.js'

// A negative index identifies Help. All other indexes refer to the active
// participant's private counters. Recompute range and costs on the host.
export function aidOptions(s, actor, target) {
  if (!actor?.hp || !target || actor.id !== s.activeId || !s.round || s.interrupt || target.out ||
      incapacitated(actor) || ['dead', 'defeated'].includes(lifeOf(target))) return []
  const line = encounterTarget(s, target.id)
  if (!line || line.feet > 5) return []
  const options = []
  const dying = lifeOf(target) === 'dying'
  if (dying) options.push({ index: -1, cost: 'action', effect: 'medicine',
    available: fullAction(s, actor) })
  for (const [index, counter] of (actor.counters ?? []).entries()) {
    if (counter.effect === 'kit' ? !dying : !['hands', 'potion'].includes(counter.effect)) continue
    const available = availableCounter(s, actor, counter) && (counter.effect === 'kit' || !has(target, 'chill'))
    options.push({ ...counter, index, available })
  }
  return options
}

export function provideAid(s, actor, command, random) {
  const { index, amount } = command
  const target = pawn(s, command.target)
  const choice = aidOptions(s, actor, target).find(o => o.index === index)
  if (!choice?.available || (choice.effect !== 'hands' && amount !== 1)) return null
  const row = { name: target.name }
  const lastPower = { actor: actor.name, name: choice.name, medicine: index === -1,
    rows: [row], cells: footprint(s.grid, target) }
  const next = { ...s, lastPower, lastStrike: null, checks: [], follow: null }
  if (index === -1) {
    const mode = actor.drained || has(actor, 'poisoned') || has(actor, 'frightened') ? 'disadvantage' : 'normal'
    const { total } = resolveRoll(prepareRoll({ formula: '1d20', bonus: (actor.medicine ?? 0) - (actor.ordeal ?? 0), mode }), null, random)
    row.skill = { dc: 10, total, success: total >= 10 }
    next.actionsSpent = (s.actionsSpent ?? 0) + 1
    if (!row.skill.success) return next
    row.stabilized = true
    return updatePawn(next, target.id, stabilized(target, s.round, random))
  }
  const result = spendCounter(next, actor, index, amount, random, target)
  if (!result) return null
  if (choice.effect === 'kit') row.stabilized = true
  else row.healed = pawn(result, target.id).hp - target.hp
  return result
}
