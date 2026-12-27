import { untrained } from './tableArmor.js'
import { targetLine } from './gridAttacks.js'
import { addEffect, defense, has, incapacitated, pawn, savingThrow, takeDamage, updatePawn } from './tableEffects.js'
import { physical } from './tableDamage.js'
import { naturalCritical, prepareRoll, resolveRoll, rollDie } from './dice.js'
import { side } from './creatures.js'
import { weaponReady } from './tableGear.js'

export const opponents = (a, b) => (a.team === 'monster') !== (b.team === 'monster')
export const isMelee = a => a.melee ?? (!a.consume && a.range === a.long && a.range <= 10)
export const fallback = { name: '', hit: 2, damage: '1', range: 5, long: 5 }
export const actionsFor = p => p.attacks.length ? p.attacks : [fallback]
export const canReact = (s, p) => !!(p?.hp && p.cell != null && !p.out && !p.reacted &&
  !(s.activeId === p.id && s.reactionUsed) && s.round && !s.finished &&
  !incapacitated(p) && !has(p, 'noReaction'))

// Use the nearest visible edge of either token, including when a large
// mover has already stepped off its original anchor. No stat blocks are
// required on the recipient's device to make a reaction decision.
function squares(grid, p) {
  const size = side(p)
  return Array.from({ length: size * size }, (_, i) => p.cell + i % size + Math.floor(i / size) * grid.size)
}

export function sight(s, a, b) {
  if (has(a, 'blinded') || (has(b, 'invisible') && !has(b, 'lit') && !has(b, 'glow'))) return Infinity
  const obscured = new Set((s.zones ?? []).filter(z => ['fog', 'darkness'].includes(z.key)).flatMap(z => z.cells))
  let best = Infinity
  for (const actor of squares(s.grid, a)) {
    if (obscured.has(actor)) continue
    for (const cell of squares(s.grid, b)) {
      if (actor === cell) return 0
      const line = targetLine({ ...s.grid, actor }, cell)
      if (line && !line.blocked && !line.cells.some(i => obscured.has(i))) best = Math.min(best, line.feet)
    }
  }
  return best
}

function meleeChoices(p, key, feet, outside = Infinity) {
  return actionsFor(p).flatMap((a, attack) =>
    isMelee(a) && !a.consume && a.remaining !== 0 && weaponReady(p, a) && feet <= a.range && outside > a.range
      ? [{ key, attack, name: a.name, hit: a.hit, damage: a.damage }] : [])
}

function spells(s, p, key) {
  const options = []
  if (p.drained || untrained(p) || has(p, 'rage')) return options
  for (const [index, spell] of (p.spells ?? []).entries()) {
    if (spell.cost !== 'reaction' || (key && spell.key !== key)) continue
    if (!key && ['shield', 'hellish_rebuke', 'counterspell'].includes(spell.key)) continue
    const option = { key: key || 'other', name: spell.name, index }
    if (spell.atWill || !spell.level) options.push({ ...option, level: spell.level })
    else for (const [payment, row] of (p.counters ?? []).entries()) {
      if (!row.remaining) continue
      if (row.type === 'slot' && row.level >= spell.level && !(p.id === s.activeId && s.slotUsed)) {
        options.push({ ...option, payment, level: row.level, cost: row.name })
      } else if (row.type === 'resource' && spell.free === payment) {
        options.push({ ...option, payment, level: spell.level, cost: row.name })
      }
    }
  }
  return options
}

function maneuver(s, p, key) {
  const t = p.training
  const move = t?.moves.find(m => m.id === key && m.group === 'reaction')
  if (!move) return []
  const options = []
  if (p.counters[t.index]?.remaining) options.push({ key, name: move.name, payment: t.index, die: t.die })
  if (t.relentless && !(p.id === s.activeId && s.relentlessUsed)) options.push({ key, name: move.name, die: 8, free: true })
  return options
}

// Only the Master stores the continuation, rolled dice and authorized costs.
// The wire command contains just an option index tied to this revision.
function offer(s, p, trigger, source, options, resume, info = {}) {
  if (!options.length || !canReact(s, p)) return null
  return { ...s, interrupt: { id: p.id, trigger, source: source.id, options, resume, ...info } }
}

export function opportunity(s, mover, to, resume) {
  if (s.disengaged) return null
  for (const p of s.participants) {
    if (!opponents(p, mover) || !canReact(s, p) || has(p, 'noOpportunity') || resume.ignored.includes(p.id)) continue
    const feet = sight(s, p, mover)
    if (!Number.isFinite(feet)) continue
    // Losing sight alone is not leaving reach.
    const dx = to % s.grid.size - p.cell % s.grid.size
    const dy = Math.floor(to / s.grid.size) - Math.floor(p.cell / s.grid.size)
    const outside = Math.max(dx - side(p) + 1, dy - side(p) + 1, -dx - side(mover) + 1, -dy - side(mover) + 1) * 5
    const choices = meleeChoices(p, 'opportunity', feet, outside)
    if (choices.length) return offer(s, p, 'opportunity', mover, choices,
      { ...resume, ignored: [...resume.ignored, p.id] }, { to })
  }
  return null
}

export function guardian(s, actor, victim, ignored = []) {
  for (const p of s.participants) {
    if (!p.reactions?.sentinel || !opponents(p, actor) || p.id === victim || !canReact(s, p) ||
        ignored.includes(p.id) || has(p, 'noOpportunity')) continue
    const feet = sight(s, p, actor)
    if (feet > 5) continue
    const choices = meleeChoices(p, 'opportunity', feet)
    if (choices.length) return offer(s, p, 'guardian', actor, choices,
      { type: 'guardian', source: actor.id, victim, ignored: [...ignored, p.id] })
  }
  return null
}

export function interruptCast(s, actor, spell, command, ignored) {
  return counterWindow(s, actor, spell, { type: 'cast', command, ignored })
}

function counterWindow(s, actor, spell, resume) {
  if (spell.components === false) return null
  // A pending reaction reserves that character's reaction. A pending
  // spell slot also counts against the active caster's one-slot limit.
  const reserved = new Set(resume.ignored)
  let step = resume
  while (step.type === 'reactionSpell') {
    reserved.add(step.parent.id)
    step = step.parent.resume
  }
  const original = pawn(s, s.activeId)
  const pendingSlot = step.type === 'cast' && original.counters?.[step.command.payment]?.type === 'slot'
  for (const p of s.participants) {
    if (!opponents(p, actor) || !canReact(s, p) || reserved.has(p.id)) continue
    const choices = spells(s, p, 'counterspell')
      .filter(o => !pendingSlot || p !== original || p.counters?.[o.payment]?.type !== 'slot')
    if (choices.length && sight(s, p, actor) <= 60) return offer(s, p, 'casting', actor, choices,
      { ...resume, ignored: [...resume.ignored, p.id] }, { spell: spell.name })
  }
  return null
}

export function interruptHit(s, actor, target, info, resume) {
  if (!canReact(s, target) || has(target, 'shield') && info.missile) return null
  const options = spells(s, target, 'shield')
  if (!info.missile && info.damage > 0) {
    const traits = target.reactions
    if (traits?.dodge && sight(s, target, actor) < Infinity) options.push({ key: 'dodge' })
    if (traits?.deflect && (traits.energy || physical.includes(info.damageType))) options.push({ key: 'deflect' })
    if (info.melee) options.push(...maneuver(s, target, 'parry'))
  }
  return offer(s, target, info.missile ? 'missile' : 'hit', actor, options, resume,
    { total: info.total, damage: info.damage, spell: info.spell })
}

export function retaliate(s, actor, target, damage, missedMelee, resume) {
  const p = pawn(s, target.id)
  if (p === undefined || actor.id === p.id || !canReact(s, p) || (!damage && !missedMelee)) return null
  const feet = sight(s, p, actor)
  const options = damage && feet <= 60 ? spells(s, p, 'hellish_rebuke') : []
  if (missedMelee) {
    for (const move of maneuver(s, p, 'riposte')) {
      for (const a of meleeChoices(p, 'riposte', feet)) options.push({ ...move, ...a })
    }
  }
  return offer(s, p, damage ? 'damaged' : 'missed', actor, options, resume, { damage })
}

export function manualReaction(s, id) {
  const p = pawn(s, id)
  const actor = pawn(s, s.activeId)
  if (s.interrupt || !actor || !canReact(s, p)) return null
  const choices = [{ key: 'manual' }, ...spells(s, p)]
  for (const [payment, row] of (p.counters ?? []).entries()) {
    if (row.cost === 'reaction' && row.remaining) choices.push({ key: 'other', name: row.name, payment })
  }
  return offer(s, p, 'manual', actor, choices, { type: 'done' })
}

export function chooseReaction(s, id, index, random, ignored = [], cancelled = false) {
  const window = s.interrupt
  const p = pawn(s, id)
  if (!window || window.id !== id || !Number.isInteger(index) || !canReact(s, p)) return null
  const resume = window.resume
  let state = { ...s, interrupt: null }
  if (index === -1) return { state, resume, decision: {} }
  const option = window.options[index]
  if (!option) return null
  const { key, payment, name } = option
  const spell = p.spells?.[option.index]
  if (spell && !cancelled) {
    const pending = counterWindow(s, p, spell, { type: 'reactionSpell', parent: window, index, ignored })
    if (pending) return { pending }
  }
  let counter = p.counters?.[payment]
  if (payment != null && (!counter || counter.remaining < 1)) return null
  if (cancelled && counter?.type === 'slot') counter = null
  state = updatePawn(state, id, { reacted: true, ...(counter && { counters: p.counters.map((row, i) =>
    i === payment ? { ...row, remaining: row.remaining - 1 } : row) }) })
  if (s.activeId === id) {
    state.reactionUsed = true
    if (counter?.type === 'slot') state.slotUsed = true
    if (option.free) state.relentlessUsed = true
  }
  const log = { key, actor: p.name, name }
  const source = pawn(state, window.source)
  const decision = cancelled ? {} : { key }
  if (cancelled) {
    log.countered = true
  } else if (key === 'shield') {
    state = addEffect(state, id, { key, source: id, end: 'reactorStart' })
  } else if (key === 'dodge') {
    decision.reduce = Math.ceil(window.damage / 2)
  } else if (key === 'deflect' || key === 'parry') {
    const roll = rollDie(option.die ?? 10, random)
    decision.reduce = Math.max(0, roll + (p.reactions?.dex ?? 0) + (key === 'deflect' ? p.reactions.deflect : 0))
  } else if (key === 'counterspell') {
    log.save = savingThrow(source, 'con', spell.dc, random)
    decision.cancel = !log.save.success
  } else if (key === 'hellish_rebuke') {
    log.save = savingThrow(source, 'dex', spell.dc, random)
    const roll = resolveRoll(prepareRoll({ formula: (option.level + 1) + 'd10', damage: true }), null, random)
    const amount = log.save.success ? Math.floor(roll.total / 2) : roll.total
    state = takeDamage(state, source.id, [{ amount, type: 'fire' }], log, random)
  }
  if (decision.reduce != null) log.reduced = Math.min(window.damage, decision.reduce)
  state.reactionLog = [...(s.reactionLog ?? []), log].slice(-12)
  return { state, resume, option, decision, source }
}

export function defended(target, hit, decision) {
  if (decision?.key === 'shield' && !naturalCritical(hit.natural, hit.criticalAt) && hit.total < defense(target)) {
    return { hit: false, damage: 0 }
  }
  return { hit: true, damage: Math.max(0, hit.damage - (decision?.reduce ?? 0)) }
}
