import { untrained } from './tableArmor.js'
import { activeOf, canPlace, eligible, encounterTarget, enterCell, footprint, occupants } from './encounter.js'
import { adjacent, cellAt, rows, validCell } from './battleGrid.js'
import { targetLine } from './gridAttacks.js'
import { prepareRoll, resolveRoll } from './dice.js'
import { spellRule } from './spellProfiles.js'
import { fullAction } from './tableCounters.js'
import { lifeOf, stabilized } from './tableLife.js'
import { componentsFor, eligibleBody, materialHand, offerRevival } from './tableRevival.js'
import { conditionImmune, conditionTypes } from './tableDamage.js'
import { defended, interruptCast, interruptHit, retaliate } from './tableReactions.js'
import { addEffect, afterRoll, attackRoll, changeHealth, endFocus, has, incapacitated, pawn,
  savingThrow, takeDamage, testPenalty, updatePawn } from './tableEffects.js'

export const shapes = ['one', 'chosen', 'rays', 'self', 'burst', 'cube', 'wave', 'cone', 'line', 'teleport']
export const selectableEffects = [...conditionTypes,
  'slow', 'sap', 'lit', 'guided', 'shielded', 'bless', 'bane', 'swift']
const directed = ['line', 'cone', 'wave']

export function delta(grid, a, b) {
  return [b % grid.size - a % grid.size, Math.floor(b / grid.size) - Math.floor(a / grid.size)]
}
function visible(grid, a, b) {
  return a === b || !targetLine({ ...grid, actor: a }, b)?.blocked
}
export function reach(s, actor, cell, range) {
  return validCell(s.grid, cell) && footprint(s.grid, actor).some(a => {
    const [x, y] = delta(s.grid, a, cell)
    return Math.max(Math.abs(x), Math.abs(y)) * 5 <= range && visible(s.grid, a, cell)
  })
}

export function push(s, actor, p, feet, random, results) {
  const [dx, dy] = delta(s.grid, actor.cell, p.cell)
  const scale = Math.max(Math.abs(dx), Math.abs(dy))
  if (!scale) return s
  let cell = p.cell
  for (let i = 1; i <= feet / 5; i++) {
    const to = cellAt(s.grid, p.cell % s.grid.size + Math.round(dx * i / scale),
      Math.floor(p.cell / s.grid.size) + Math.round(dy * i / scale))
    if (to == null || !canPlace(s, p, to) || !adjacent(s.grid, cell, to)) break
    s = enterCell(s, p.id, to, random, results)
    cell = to
  }
  return s
}

function area(s, actor, rule, cell) {
  const { grid } = s
  const origin = directed.includes(rule.shape) ? actor.cell : cell
  const [dx, dy] = delta(grid, origin, cell)
  const length = Math.hypot(dx, dy)
  const r = rule.radius / 5
  const cells = []
  for (let i = 0; i < grid.size * rows(grid); i++) {
    const [x, y] = delta(grid, origin, i)
    const forward = (dx * x + dy * y) / length
    const cross = Math.abs(dx * y - dy * x) / length
    let inside
    switch (rule.shape) {
      case 'burst': inside = Math.hypot(x, y) <= r; break
      case 'cube': inside = x >= -Math.floor((r - 1) / 2) && x <= Math.floor(r / 2) &&
        y >= -Math.floor((r - 1) / 2) && y <= Math.floor(r / 2); break
      case 'wave': inside = forward > 0 && forward <= r && cross < r / 2; break
      case 'line': inside = forward > 0 && forward <= r && cross <= .5; break
      case 'cone': inside = forward > 0 && forward <= r && cross <= forward / 2; break
    }
    if (inside && visible(grid, origin, i)) cells.push(i)
  }
  return cells
}

// A token without remains identifies the spirit by name. Only the space
// chosen for the new body needs to be within 10 feet of the caster.
function newBodySpace(s, actor, target, destination) {
  return reach(s, actor, destination, 10) && canPlace(s, target, destination)
}

// Both preview and authoritative resolution derive targets from the same
// selected cells. Only separate projectiles may hit a creature repeatedly.
export function planSpell(s, rule, clicks) {
  const actor = activeOf(s)
  if (!actor || !Array.isArray(clicks) || clicks.length > 32 ||
      clicks.some(cell => !validCell(s.grid, cell))) return null
  const cell = clicks[0]
  if (rule.shape === 'self') return { targets: [actor], cells: footprint(s.grid, actor) }
  if (rule.revive === 'true_resurrection' && clicks.length === 2) {
    const spirit = occupants(s).get(cell)
    const destination = clicks[1]
    if (!spirit?.noBody || !eligibleBody(s, spirit, rule.revive, 599) ||
        !newBodySpace(s, actor, spirit, destination)) return null
    return { targets: [spirit], cells: footprint(s.grid, spirit, destination), destination }
  }
  // Mass Cure Wounds starts with a point in range. The chosen creatures
  // need to be in the sphere, not necessarily in range of the caster.
  if (rule.centered) {
    if (!reach(s, actor, cell, rule.range) || clicks.length < 2) return null
    const cells = new Set(area(s, actor, { ...rule, shape: 'burst' }, cell))
    clicks = clicks.slice(1)
    if (clicks.some(i => !cells.has(i))) return null
  }
  const limit = ['chosen', 'rays'].includes(rule.shape) ? rule.count : 1
  if (!Number.isInteger(limit) || limit > 32 || !clicks.length || clicks.length > limit) return null
  if (directed.includes(rule.shape)) {
    if (actor.cell === cell) return null
  } else if (!rule.centered && clicks.some(i => !reach(s, actor, i, rule.range))) return null
  if (rule.shape === 'teleport') {
    return canPlace(s, actor, cell) && cell !== actor.cell ? { targets: [], cells: footprint(s.grid, actor, cell) } : null
  }
  if (['one', 'chosen', 'rays'].includes(rule.shape)) {
    const byCell = occupants(s)
    const targets = clicks.map(i => byCell.get(i))
    if (rule.revive) {
      const body = targets[0]
      return body && !body.noBody && eligibleBody(s, body, rule.revive, rule.revive === 'revivify' ? 0 : 599)
        ? { targets, cells: footprint(s.grid, body) } : null
    }
    if (targets.some(p => !p || p.out || lifeOf(p) === 'dead' || (rule.humanoid && !p.humanoid) ||
        (rule.stabilize && lifeOf(p) !== 'dying') || (rule.heal && lifeOf(p) === 'defeated'))) return null
    if (rule.shape !== 'rays' && new Set(targets).size !== targets.length) return null
    if (rule.shape === 'rays') while (targets.length < limit) targets.push(targets.at(-1))
    return { targets, cells: [...new Set(targets)].flatMap(p => footprint(s.grid, p)) }
  }
  const cells = area(s, actor, rule, cell)
  const set = new Set(cells)
  const targets = s.participants.filter(p => !p.out && lifeOf(p) !== 'dead' && !(rule.excludeSelf && p === actor) &&
    footprint(s.grid, p).some(i => set.has(i)))
  return cells.length ? { cells, targets } : null
}

export function payments(s, actor, spell) {
  if (!actor?.hp || actor.drained || untrained(actor) || !spell || !eligible(actor) || incapacitated(actor) || s.finished || s.interrupt || !s.round ||
      (spell.cost === 'action' && ((s.actionsSpent ?? 0) > 0 || s.attacksUsed > 0 || s.weaponBefore)) ||
      (spell.cost === 'bonus' && s.bonusUsed) ||
      spell.cost === 'reaction' || has(actor, 'rage')) return []
  if (!spell.level || spell.atWill) return [{ index: -1, level: spell.level }]
  const choices = []
  for (const [index, row] of (actor.counters ?? []).entries()) {
    if (!row.remaining) continue
    if (index === spell.free && row.type === 'resource') choices.push({ index, level: spell.level })
    if (!s.slotUsed && row.type === 'slot' && row.level >= spell.level) choices.push({ index, level: row.level })
  }
  return choices
}

export function pay(s, actor, index, cost) {
  const counters = (actor.counters ?? []).map((row, i) => i === index ? { ...row, remaining: row.remaining - 1 } : row)
  return { ...updatePawn(s, actor.id, { counters }),
    ...(counters[index]?.type === 'slot' && { slotUsed: true }),
    ...(cost === 'action' && { actionsSpent: (s.actionsSpent ?? 0) + 1 }),
    ...(cost === 'bonus' && { bonusUsed: true }), ...(cost === 'reaction' && { reactionUsed: true }),
    ...(cost === 'attack' && { attacksUsed: (s.attacksUsed ?? 0) + 1, weaponBefore: false, weaponChange: !s.weaponBefore }) }
}

export function escapeVines(s, index, random) {
  const p = activeOf(s)
  const effect = p.effects?.[index]
  if (!Number.isInteger(index) || !effect?.escape || !fullAction(s, p)) return null
  const mode = p.drained || untrained(p) || has(p, 'poisoned') || has(p, 'frightened') ? 'disadvantage' : 'normal'
  const { total } = resolveRoll(prepareRoll({ formula: '1d20', bonus: (p.athletics ?? 0) - testPenalty(p), mode }), null, random)
  const success = total >= effect.dc
  const next = pay(s, p, -1, 'action')
  const effects = success ? p.effects.filter(e => e !== effect) : p.effects
  const row = { name: p.name, skill: { total, dc: effect.dc, success } }
  return { ...updatePawn(next, p.id, { effects }), checks: [], follow: null,
    lastPower: { actor: p.name, name: effect.escape, rows: [row] } }
}

export function cast(s, command, random, ignored = []) {
  const { index, cells, payment } = command
  const actor = activeOf(s)
  const spell = actor?.spells?.[index]
  if (!Number.isInteger(index) || actor?.id !== command.id || !spell) return null
  const slot = payments(s, actor, spell).find(p => p.index === payment)
  if (!slot) return null
  const rule = spellRule(spell, slot.level)
  if (rule.types) {
    if (!rule.types.includes(command.damageType)) return null
    rule.damageType = command.damageType
    if (rule.effect === 'energyWard') rule.resists = [rule.damageType]
  }
  const plan = planSpell(s, rule, cells)
  if (!plan || (rule.attack && !prepareRoll({ formula: rule.dice, critical: true }))) return null
  if (rule.revive) {
    const parts = componentsFor(actor, rule.revive)
    if (!parts || !materialHand(actor, parts)) return null
  }
  const pending = interruptCast(s, actor, spell, { index, id: actor.id, payment, cells, damageType: rule.damageType }, ignored)
  if (pending) return pending
  const result = { name: spell.name, actor: actor.name, rows: [], cells: plan.cells, manual: rule.manual }
  if (rule.revive && rule.revive !== 'revivify') {
    const started = endFocus({ ...s, lastPower: result, lastStrike: null, checks: [], follow: null }, actor.id)
    return updatePawn({ ...started, actionsSpent: 1 }, actor.id, {
      focus: { name: spell.name, casting: 599 },
      rite: { index, payment, key: rule.revive, target: plan.targets[0].id, destination: plan.destination },
    })
  }
  let next = pay({ ...s, lastStrike: null, checks: [], follow: null }, actor, payment, spell.cost)
  if (rule.revive) return offerRevival(next, activeOf(next), plan.targets[0], rule.revive, spell)
  const timing = { source: actor.id, until: s.round + spell.rounds, focus: spell.focus }
  if (spell.focus) {
    next = updatePawn(endFocus(next, actor.id), actor.id, { focus: { name: spell.name, until: timing.until } })
  }
  if (rule.shape === 'teleport') next = enterCell(next, actor.id, cells[0], random, result.rows, true)
  if (rule.zone) {
    const zone = { ...timing, key: rule.zone, cells: plan.cells, dc: spell.dc, name: spell.name }
    next.zones = [...(next.zones ?? []), zone]
  }
  const formula = rule.split ? slot.level + 'd6' : rule.dice
  const roll = formula && !rule.attack && prepareRoll({ formula, damage: true })
  if (rule.dice && !rule.attack && !roll) return null
  const shared = roll && resolveRoll(roll, null, random).total
  const radiant = rule.split ? resolveRoll(roll, null, random).total : 0
  return resolveSpell(next, { type: 'spell', ids: plan.targets.map(p => p.id), index, rule, timing,
    result, shared, radiant, seen: [] }, random)
}

// Casting for an hour takes 600 consecutive Magic actions. Until completion
// no material or slot has been spent. Losing focus clears the pending rite.
export function continueRite(s) {
  const actor = activeOf(s)
  if (!actor.rite || !actor.focus?.casting) return s
  const { index, payment, key, target, destination } = actor.rite
  const spell = actor.spells?.[index]
  const body = pawn(s, target)
  const remaining = actor.focus.casting - 1
  const parts = componentsFor(actor, key)
  if (spell?.key !== key || !body || !eligibleBody(s, body, key, remaining) ||
      !payments(s, actor, spell).some(o => o.index === payment) || !parts ||
      !materialHand(actor, parts) || (body.noBody
        ? !newBodySpace(s, actor, body, destination)
        : destination != null || !footprint(s.grid, body).some(cell => reach(s, actor, cell, 5)))) {
    return endFocus({ ...s, lastPower: { actor: actor.name, name: actor.focus.name, interrupted: true, rows: [] } }, actor.id)
  }
  if (remaining) return updatePawn({ ...s, actionsSpent: 1 }, actor.id, { focus: { ...actor.focus, casting: remaining } })
  const cleared = endFocus(s, actor.id)
  const paid = pay(cleared, activeOf(cleared), payment, 'action')
  return offerRevival(paid, activeOf(paid), body, key, spell, destination)
}

// Keep already rolled dice and the remaining targets in the GM's saved
// encounter. Resuming must never spend a second slot or reroll a hit.
export function resolveSpell(s, resume, random, decision) {
  const { ids, index, rule, timing, shared, radiant } = resume
  const spell = activeOf(s).spells[index]
  const result = { ...resume.result, rows: [...resume.result.rows] }
  const seen = [...resume.seen]
  let next = s
  for (const [i, id] of ids.entries()) {
    const target = pawn(next, id)
    if (lifeOf(target) === 'dead') continue
    const caster = activeOf(next)
    const row = { name: target.name }
    let amount = shared || 0
    let hit = i === 0 && resume.hit
    const missile = spell.key === 'magic_missile' && !spell.custom
    if (rule.attack) {
      if (!hit) {
        const distance = target === caster ? 0 : encounterTarget(next, target.id)?.feet ?? Infinity
        const attack = attackRoll(caster, target, { kind: 'spellAttack', hit: spell.hit, damage: rule.dice }, distance, 'normal', random)
        next = afterRoll(next, caster, target)
        hit = { total: attack.roll.total, natural: attack.roll.natural, hit: attack.hit, critical: attack.critical,
          damage: attack.damage?.total ?? 0, damageType: rule.damageType, melee: rule.range <= 5 }
      }
      Object.assign(row, { total: hit.total, hit: hit.hit, critical: hit.critical })
      if (!hit.hit) { result.rows.push(row); continue }
      amount = hit.damage
    }
    if (missile && !seen.includes(id)) {
      hit = { missile: true, damage: amount }
      seen.push(id)
    }
    if (hit && !(i === 0 && decision)) {
      const paused = interruptHit(next, caster, target, { ...hit, spell: spell.name },
        { ...resume, result, ids: ids.slice(i), hit, seen })
      if (paused) return paused
    }
    result.rows.push(row)
    if (missile && has(target, 'shield')) {
      row.blocked = true
      row.damage = 0
      continue
    }
    if (rule.attack && i === 0 && decision) {
      const defense = defended(target, hit, decision)
      if (!defense.hit) { row.hit = false; row.critical = false; continue }
      amount = defense.damage
    }
    if (rule.save) {
      row.save = savingThrow(target, rule.save, spell.dc, random, rule.effect)
      if (row.save.success) amount = rule.half ? Math.floor(amount / 2) : 0
    }
    if (rule.stabilize) {
      row.stabilized = true
      next = updatePawn(next, id, stabilized(target, next.round, random))
    } else if (rule.temp) {
      row.temp = Math.max(target.temp, amount)
      next = updatePawn(next, target.id, { temp: row.temp })
    } else if (rule.heal) {
      if (rule.full) amount = target.maxHp
      row.healed = has(target, 'chill') || lifeOf(target) === 'defeated' ? 0 : Math.min(amount, target.maxHp - target.hp)
      next = changeHealth(next, target.id, row.healed, random)
      if (rule.remove) next = updatePawn(next, id, { effects: (pawn(next, id).effects ?? [])
        .filter(e => !rule.remove.includes(e.key)) })
    } else if (amount || rule.split || rule.attack) {
      const parts = rule.split ? [{ type: 'fire', amount },
        { type: 'radiant', amount: row.save?.success ? Math.floor(radiant / 2) : radiant }] :
        [{ type: rule.damageType, amount }]
      next = takeDamage(next, target.id, parts, row, random)
    }
    if (!row.save?.success && rule.push) next = push(next, caster, target, rule.push, random, result.rows)
    if (!row.save?.success && rule.effect && (!spell.focus || activeOf(next).focus)) {
      if (conditionImmune(target, rule.effect)) row.immune = rule.effect
      else {
        row.effect = rule.effect
        if (rule.effect === 'poisonWard') {
          next = updatePawn(next, id, { effects: (target.effects ?? []).filter(e => e.key !== 'poisoned') })
        }
        const duration = rule.effect === 'prone' ? { source: caster.id } : timing
        next = addEffect(next, target.id, { ...duration, key: rule.effect, end: rule.end,
          ...(rule.types && { type: rule.damageType }), ...(rule.resists && { resists: rule.resists }),
          ...(rule.zone === 'entangle' && { escape: spell.name, dc: spell.dc }),
          ...(rule.repeat && { repeat: rule.save, dc: spell.dc }) })
      }
    }
    const paused = retaliate(next, caster, target, row.damage, false,
      { ...resume, result, ids: ids.slice(i + 1), hit: null, seen })
    if (paused) return paused
  }
  return { ...next, lastPower: result }
}
