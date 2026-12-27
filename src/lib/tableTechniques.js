import { activeOf, canPlace, encounterTarget, footprint, occupants } from './encounter.js'
import { longRangePenalty } from './gridAttacks.js'
import { addEffect, attackRoll, takeDamage, defense, has, incapacitated, pawn,
  savingThrow, speedOf, updatePawn } from './tableEffects.js'
import { pay, push, reach } from './tableMagic.js'
import { attacksLeft } from './tableCounters.js'
import { prepareRoll, resolveRoll, rollDie } from './dice.js'
import { getRecord } from './dataAccess.js'
import { conditionImmune } from './tableDamage.js'
import { lifeOf } from './tableLife.js'
import { weaponReady } from './tableGear.js'

export const masteryIds = ['push', 'topple', 'sap', 'slow', 'graze', 'vex', 'nick', 'cleave']
const saves = { trip_attack: 'str', menacing_attack: 'wis', goading_attack: 'wis', disarming_attack: 'str',
  pushing_attack: 'str', topple: 'con' }
const effects = { trip_attack: 'prone', topple: 'prone', menacing_attack: 'frightened', goading_attack: 'goaded',
  disarming_attack: 'disarmed', distracting_strike: 'distracted', sap: 'sap', slow: 'slow', vex: 'vex',
  feinting_attack: 'feint', evasive_footwork: 'defense', lunging_attack: 'dash', swap: 'defense' }
const largeOrSmaller = p => !['huge', 'gargantuan'].includes(p.size)
const masteryName = id => getRecord('masteryRules', id)?.name ?? id

export function techniques(s) {
  const p = activeOf(s)
  if (!p?.hp || p.out || incapacitated(p) || s.finished || s.interrupt) return []
  const options = []
  const f = s.follow?.id === p.id ? s.follow : null
  const victim = f && pawn(s, f.target)
  const weapon = f && p.attacks?.[f.attack]
  if (victim && weapon?.mastery && !f.masteryUsed) {
    const choices = new Set([weapon.mastery])
    if (p.tactical) for (const id of ['push', 'sap', 'slow']) choices.add(id)
    for (const key of choices) {
      if (key === 'nick' || (key === 'graze' ? f.hit : !f.hit)) continue
      if ((key === 'slow' || key === 'vex') && !f.damage) continue
      if (key === 'push' && !largeOrSmaller(victim)) continue
      if (key === 'cleave' && (!weapon.melee || s.cleaved)) continue
      if (key === 'cleave' && !weaponReady(p, weapon)) continue
      options.push({ key, name: masteryName(key), group: 'mastery', attack: f.attack,
        fixed: key === 'cleave' ? null : f.target, range: weapon.range })
    }
  }
  const first = p.attacks?.[s.lightAttack]
  if (first?.light && !s.nicked) {
    p.attacks.forEach((a, i) => {
      if (!a.light || a.remaining === 0 || !weaponReady(p, a) || (first.weapon === a.weapon && !a.pair) ||
          !(a.mastery === 'nick' || first.mastery === 'nick')) return
      options.push({ key: 'nick', name: masteryName('nick') + ' · ' + a.name, group: 'mastery', attack: i, range: a.long })
    })
  }
  const training = p.training
  const free = training?.relentless && !s.relentlessUsed
  if (!training || (!p.counters[training.index]?.remaining && !free)) return options
  for (const { id: key, name, group } of training.moves) {
    const move = { key, name, group, fixed: p.id, range: 0, free }
    if (group === 'followUp') {
      if (!victim || f.maneuverUsed || (key === 'precision_attack' ? f.hit : !f.hit)) continue
      if (key === 'precision_attack' && f.masteryUsed) continue
      if (key === 'sweep' && !weapon?.melee) continue
      move.fixed = ['sweep', 'maneuvering_attack'].includes(key) ? null : victim.id
      move.range = key === 'sweep' ? weapon.range : 300
    }
    if (group === 'bonus' && s.bonusUsed) continue
    if (group === 'reaction') continue
    if (key === 'commanders_strike' && !attacksLeft(s, p)) continue
    if (key === 'swap' && s.spent + 5 > speedOf(p)) continue
    if (['commanders_strike', 'rally', 'swap', 'feinting_attack', 'riposte'].includes(key)) {
      move.fixed = null
      move.range = { commanders_strike: 300, rally: 30, swap: 5, feinting_attack: 5, riposte: 5 }[key]
    }
    options.push(move)
  }
  return options
}

export function techniqueTarget(s, move, cell) {
  const actor = activeOf(s)
  if (move.fixed) return pawn(s, move.fixed)
  const target = occupants(s).get(cell)
  if (!target || target === actor || target.out || lifeOf(target) === 'dead' || !reach(s, actor, cell, move.range)) return null
  const ally = (actor.team === 'monster') === (target.team === 'monster')
  if (['commanders_strike', 'rally', 'swap', 'maneuvering_attack'].includes(move.key) && !ally) return null
  if (['sweep', 'cleave'].includes(move.key)) {
    const first = pawn(s, s.follow.target)
    if (target === first || !footprint(s.grid, first).some(i => reach(s, target, i, 5))) return null
  }
  if (move.key === 'swap') {
    if (!target.hp || incapacitated(target)) return null
    const others = { ...s, participants: s.participants.filter(p => p !== actor && p !== target) }
    if (!canPlace(others, actor, target.cell) || !canPlace(others, target, actor.cell) ||
        footprint(s.grid, actor, target.cell).some(i => footprint(s.grid, target, actor.cell).includes(i))) return null
  }
  return target
}

export function technique(s, command, random, recordStrike) {
  const actor = activeOf(s)
  const move = techniques(s).find(m => m.key === command.move && m.attack === command.attack)
  if (!move || actor.id !== command.id) return null
  const chosen = techniqueTarget(s, move, command.cell)
  if (!chosen) return null
  const { key, group } = move
  const mastery = group === 'mastery'
  if (command.free && !move.free) return null
  const f = s.follow
  const target = key === 'maneuvering_attack' ? pawn(s, f.target) : chosen
  const weapon = actor.attacks?.[f?.attack]
  const row = { name: target.name }
  const report = { name: move.name, actor: actor.name, rows: [row], cells: footprint(s.grid, chosen) }
  let next = { ...s, checks: [], lastPower: report }
  if (key === 'cleave' || key === 'nick') {
    const a = actor.attacks[move.attack]
    const line = encounterTarget(s, chosen.id)
    if (!line || line.feet > a.long || !a.remaining && a.stock) return null
    const penalty = key === 'nick' ? a.extra : -Math.max(0, a.ability)
    const damage = a.damage + (penalty ? (penalty > 0 ? '+' : '') + penalty : '')
    const result = attackRoll(actor, chosen, { ...a, damage }, line.feet, longRangePenalty(a, line.feet) ? 'disadvantage' : 'normal', random)
    return recordStrike(next, { target: chosen.id, attack: move.attack, result, damage: result.damage?.total ?? 0, random, extra: key })
  }
  let die = 0
  if (mastery) {
    next.follow = { ...f, masteryUsed: true }
    if (key === 'graze') row.damage = Math.max(0, weapon.ability)
  } else {
    const training = actor.training
    if (!command.free && !actor.counters[training.index]?.remaining) return null
    const sides = command.free ? 8 : training.die
    next = pay(next, actor, command.free ? -1 : training.index, key === 'commanders_strike' ? 'attack' : group)
    if (command.free) next.relentlessUsed = true
    die = rollDie(sides, random)
    row.die = die
    if (group === 'followUp') {
      next.follow = { ...f, maneuverUsed: true }
      if (key === 'precision_attack') {
        row.total = f.total + die
        row.hit = f.natural !== 1 && row.total >= defense(target)
        if (row.hit) {
          row.critical = (has(target, 'unconscious') || has(target, 'paralyzed')) && encounterTarget(s, target.id)?.feet <= 5
          row.damage = resolveRoll(prepareRoll({ formula: weapon?.damage ?? '1', damage: true, critical: row.critical }), null, random).total
          next.follow = { ...next.follow, total: row.total, hit: true, critical: row.critical, damage: row.damage }
          next.lastStrike = { ...s.lastStrike, total: row.total, hit: true, critical: row.critical, damage: row.damage }
        }
      } else if (key === 'sweep') {
        row.total = f.total
        row.hit = f.total >= defense(target)
        if (row.hit) row.damage = die
      } else row.damage = die + (f.critical ? rollDie(sides, random) : 0)
    }
    if (key === 'rally') {
      row.temp = Math.max(target.temp, die + Math.floor(training.level / 2))
      next = updatePawn(next, target.id, { temp: row.temp })
    }
    if (key === 'swap') {
      next = updatePawn(updatePawn(next, actor.id, { cell: target.cell }), target.id, { cell: actor.cell })
      next.spent += 5
    }
    if (['riposte', 'parry', 'ambush', 'commanding_presence', 'tactical_assessment',
      'commanders_strike', 'maneuvering_attack', 'disarming_attack'].includes(key)) report.manual = true
  }
  if (row.damage != null) {
    const sameHit = group === 'followUp' && key !== 'sweep' && f.hit && f.damage > 0
    if (group === 'followUp' && key !== 'sweep' && f.critical) row.critical = true
    next = takeDamage(next, target.id, [{ amount: row.damage, type: weapon?.damageType }], row, random,
      sameHit ? s.hitRemainder : undefined)
    if (key === 'precision_attack' && row.hit) {
      next.follow = { ...next.follow, damage: row.damage }
      next.lastStrike = { ...next.lastStrike, damage: row.damage, details: row.details }
    }
  }
  const immune = ['trip_attack', 'pushing_attack'].includes(key) && !largeOrSmaller(target)
  if (saves[key] && !immune) row.save = savingThrow(target, saves[key], mastery ? weapon.dc : actor.training.dc, random)
  if (!row.save?.success && !immune) {
    if (key === 'push' || key === 'pushing_attack') next = push(next, actor, target, key === 'push' ? 10 : 15, random, report.rows)
    if (conditionImmune(target, effects[key])) row.immune = effects[key]
    else if (effects[key]) {
      row.effect = effects[key]
      const recipient = key === 'swap' && command.self ? actor : target
      if (recipient !== target) row.name = recipient.name
      const end = ['goading_attack', 'menacing_attack', 'vex'].includes(key) ? 'nextEnd'
        : ['feinting_attack', 'lunging_attack'].includes(key) ? 'turn' : 'start'
      next = addEffect(next, recipient.id, { key: row.effect, source: actor.id, amount: die,
        ...(!['prone', 'disarmed'].includes(row.effect) && { end, until: s.round + 1 }) })
    }
  }
  return next
}
