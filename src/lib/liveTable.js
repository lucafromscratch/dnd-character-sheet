import { z } from 'zod'
import { blankCreature, modes, sizes, validCreature } from './creatures.js'
import { activeOf, eligible, encounterChange, encounterTarget, rollAttack, travel } from './encounter.js'
import { attacksLeft, spendCounter } from './tableCounters.js'
import { abilities, addEffect, afterRoll, attackRoll, extendRage, takeDamage, incapacitated, pawn } from './tableEffects.js'
import { cast, escapeVines, pay, resolveSpell } from './tableMagic.js'
import { damageTypes, conditionTypes } from './tableDamage.js'
import { actionsFor, chooseReaction, defended, guardian, interruptHit, isMelee, opponents, retaliate, sight } from './tableReactions.js'
import { prepareRoll, rollDie } from './dice.js'
import { masteryIds, technique } from './tableTechniques.js'
import { validManeuver } from './combatTechniques.js'
import { lifeOf, saveSchema, savesOf } from './tableLife.js'
import { provideAid } from './tableAid.js'
import { armorProfileSchema, armorSchema, validArmor, validOutfit } from './tableArmor.js'
import { changeGrip } from './tableHands.js'
import { answerGift } from './tableExchange.js'
import { carried, held, spendShot, throwWeapon, weaponReady } from './tableGear.js'
import { ammoIds, handlingSchema, weaponSchema } from './tableWeapon.js'
import { baseId } from './data/sourceIndex.js'
import { answerSpirit, revivals } from './tableRevival.js'
import { longRangePenalty } from './gridAttacks.js'
export { actionsFor, attacksLeft }

// This is the entire sheet transfer format. Strip IDs, portraits, personal
// notes, rules text, inventory and any extra properties at both ends.
const bonus = z.number().int().min(-99).max(99)
const name = z.string().trim().min(1).max(150)
const types = z.array(z.enum(damageTypes)).max(damageTypes.length).default([])
const slot = z.number().int().min(0).max(127)
const strike = z.object({ hit: bonus, damage: z.string().max(180) })
  .refine(a => !!prepareRoll({ formula: a.damage, critical: true }))
const profileSchema = z.object({
  name: z.string().trim().min(1).max(80), ac: z.number(), maxHp: z.number(), hp: z.number(),
  temp: z.number(), speed: z.number(), size: z.enum(sizes), bonus: z.number(), mode: z.enum(modes),
  attacksPerTurn: z.number().int().min(1).max(20),
  binding: z.uuid().optional(),
  exhaustion: z.number().int().min(0).max(6).optional(), baseSpeed: z.number().int().min(0).max(9999).optional(),
  ordeal: z.number().int().min(0).max(4).optional(), drained: z.boolean().optional(),
  grip: z.object({ right: slot.nullable(), left: slot.nullable() }).optional(),
  worn: slot.nullish(), armorProfile: armorProfileSchema.optional(),
  handling: handlingSchema.optional(),
  load: z.array(z.object({ name, kind: z.enum(['weapon', 'shield', 'armor', 'object', 'ammo']), armor: armorSchema.optional(),
    ref: z.string().max(150).optional(), weight: z.number().nonnegative().optional(),
    packed: z.boolean().optional(), spec: weaponSchema.optional(),
    personal: z.object({ hit: bonus, mod: bonus, physical: z.boolean() }).optional(),
    qty: z.number().int().nonnegative(), weapon: slot.optional(), counter: slot.optional(),
    support: z.boolean().optional() })).max(128).optional(),
  medicine: bonus.default(0), deathSaves: saveSchema.default({ successes: 0, failures: 0 }),
  deathRoll: z.object({ mode: z.enum(modes), bonus, survivor: z.boolean() }).optional(),
  resistances: types, vulnerabilities: types, immunities: types,
  conditionImmunities: z.array(z.enum(conditionTypes)).max(conditionTypes.length).default([]),
  effects: z.array(z.object({ key: z.enum(conditionTypes) })).max(conditionTypes.length).default([]),
  poisonAdvantage: z.boolean().default(false),
  reactions: z.object({ sentinel: z.boolean(), dodge: z.boolean(), dex: bonus,
    deflect: z.number().int().min(0).max(20), energy: z.boolean(), quick: z.boolean() }).optional(),
  humanoid: z.boolean().default(true), tactical: z.boolean().default(false), athletics: bonus.default(0),
  saves: z.object(Object.fromEntries(abilities.map(k => [k, bonus]))).optional(),
  spells: z.array(z.object({
    name, key: z.string().max(80), level: z.number().int().min(0).max(9),
    cost: z.enum(['action', 'bonus', 'reaction']), mod: bonus, hit: bonus, dc: bonus,
    range: z.number().int().min(0).max(999999), focus: z.boolean(), components: z.boolean().optional(), tier: z.number().int().min(1).max(4),
    rounds: z.number().int().min(1).max(14400), free: z.number().int().min(0).max(127).optional(),
  })).max(160).default([]),
  training: z.object({
    relentless: z.boolean().default(false),
    index: z.number().int().min(0).max(127), dc: bonus, level: z.number().int().min(1).max(20),
    die: z.union([z.literal(8), z.literal(10), z.literal(12)]),
    moves: z.array(z.object({ id: z.string().regex(/^[a-z_]{1,48}$/), name,
      group: z.enum(['special', 'action', 'bonus', 'reaction', 'followUp']) }).refine(validManeuver)).max(32),
  }).nullable().default(null),
  counters: z.array(z.object({
    type: z.enum(['resource', 'item', 'slot']), name: z.string().trim().min(1).max(150),
    total: z.number().int().positive(), remaining: z.number().int().nonnegative(),
    effect: z.enum(['spend', 'wind', 'potion', 'surge', 'hands', 'rage', 'kit', 'component']),
    material: z.enum(['diamond', 'oil']).optional(), value: z.number().int().positive().optional(),
    blocked: z.boolean().optional(), persistent: z.boolean().optional(),
    cost: z.enum(['action', 'bonus', 'reaction', 'free', 'attack']),
    level: z.number().int().min(0).max(20).optional(),
  })).max(128).default([]),
  attacks: z.array(z.object({
    name: z.string().trim().min(1).max(100), hit: z.number(), damage: z.string().max(180),
    range: z.number(), long: z.number(), stock: z.string().max(80).optional(),
    remaining: z.number().int().nonnegative().optional(), consume: z.boolean().optional(),
    weapon: z.number().int().nonnegative().optional(), mastery: z.enum(masteryIds).optional(),
    ability: bonus.optional(), dc: bonus.optional(), extra: bonus.optional(), melee: z.boolean().optional(),
    damageType: z.enum(['', ...damageTypes]).optional(),
    light: z.boolean().optional(), pair: z.boolean().optional(), physical: z.boolean().optional(),
    ignoreLongRange: z.boolean().optional(), heavyPenalty: z.boolean().optional(),
    unarmed: z.object({ bare: strike, armored: strike }).optional(),
  })).max(32),
})

export function publicProfile(value) {
  const clean = profileSchema.safeParse(value)
  if (!clean.success) return null
  const p = { ...blankCreature('hero'), ...clean.data }
  if (!!p.grip !== !!p.load || Object.values(p.grip ?? {}).some(i => i != null && !p.load[i])) return null
  if (!validOutfit(p)) return null
  if (p.load?.some((o, i) => !validArmor(o) || held(p, i).length > carried(p, i) ||
      (o.packed && held(p, i).length) ||
      (o.kind === 'ammo' && (!ammoIds.includes(baseId(o.ref)) || held(p, i).length)) ||
      (o.spec && o.kind !== 'weapon') ||
      (o.counter != null && (o.kind !== 'object' || p.counters[o.counter]?.type !== 'item')))) return null
  if (p.training && p.counters[p.training.index]?.type !== 'resource') return null
  if (p.spells.some(spell => spell.free != null && p.counters[spell.free]?.type !== 'resource')) return null
  if (p.spells.some(spell => Object.hasOwn(revivals, spell.key) &&
      (spell.cost !== 'action' || spell.level !== revivals[spell.key].level || spell.free != null))) return null
  if (p.counters.some(row => row.remaining > row.total ||
      (row.effect === 'wind' && !row.level) ||
      (row.effect === 'potion' && row.type !== 'item') ||
      (row.effect === 'component' && (row.type !== 'item' || !row.material || !row.value || row.cost !== 'free')) ||
      (row.effect === 'kit' && (row.type !== 'item' || row.cost !== 'action')) ||
      (['wind', 'surge', 'hands', 'rage'].includes(row.effect) && row.type !== 'resource') ||
      (['wind', 'potion', 'hands', 'rage'].includes(row.effect) && row.cost !== 'bonus'))) return null
  const balances = new Map()
  for (const a of p.attacks) {
    if (a.mastery && (a.dc == null || a.ability == null)) return null
    if (!a.stock) {
      if (a.consume || a.remaining != null) return null
      continue
    }
    if (a.remaining == null || (balances.has(a.stock) && balances.get(a.stock) !== a.remaining)) return null
    balances.set(a.stock, a.remaining)
  }
  return validCreature(p) ? clean.data : null
}

export function tableView(s) {
  const { name, round, activeId, spent, finished, attacksUsed, lastStrike } = s
  const participants = s.participants.map(p => {
    const { id, number, name, team, initiative, cell, out, speed, size } = p
    // Keep only availability for other tokens, never the GM's stat blocks.
    return { id, number, name, team, initiative, cell, out, speed, size, hp: Number(p.hp > 0),
      deathChecks: p.deathChecks, ...(!p.hp && { deathSaves: savesOf(p), recoverAt: p.recoverAt,
        deathRound: p.deathRound, deathTurn: p.deathTurn, oldAge: p.oldAge, undead: p.undead,
        missingVital: p.missingVital, noBody: p.noBody }),
      effects: p.effects, focus: p.focus, humanoid: p.humanoid, reacted: p.reacted, reincarnation: p.reincarnation }
  })
  const w = s.interrupt
  const interrupt = w && { id: w.id, source: w.source, trigger: w.trigger, to: w.to,
    total: w.total, spell: w.spell, damage: w.damage }
  return { name, round, activeId, spent, finished, attacksUsed, lastStrike, participants,
    ground: s.ground?.map(({ id, cell, name, owner, weapon }) => ({ id, cell, name, owner, weapon })),
    interactionUsed: s.interactionUsed, weaponChange: s.weaponChange, weaponBefore: s.weaponBefore,
    interrupt, reactionLog: s.reactionLog, disengaged: s.disengaged, deathResult: s.deathResult,
    zones: s.zones, lastPower: s.lastPower, checks: s.checks, follow: s.follow, cleaved: s.cleaved,
    nicked: s.nicked, lightAttack: s.lightAttack, relentlessUsed: s.relentlessUsed,
    actionsSpent: s.actionsSpent, bonusUsed: s.bonusUsed, reactionUsed: s.reactionUsed, slotUsed: s.slotUsed, surged: s.surged }
}

export function seatView(p, s) {
  const { hp, maxHp, temp, ac, attacksPerTurn } = p
  return { hp, maxHp, temp, ac, attacksPerTurn, attacks: actionsFor(p), counters: p.counters ?? [],
    grip: p.grip, load: p.load, worn: p.worn, armorProfile: p.armorProfile, changing: p.changing,
    exhaustion: p.exhaustion, ordeal: p.ordeal, drained: p.drained,
    medicine: p.medicine, deathSaves: savesOf(p),
    resistances: p.resistances, immunities: p.immunities, vulnerabilities: p.vulnerabilities,
    conditionImmunities: p.conditionImmunities, reactions: p.reactions,
    responseOptions: s?.interrupt && s.interrupt.id === p.id ? s.interrupt.options : undefined,
    giftOffer: s?.interrupt?.trigger === 'gift' && [s.interrupt.source, s.interrupt.id].includes(p.id)
      ? { gift: s.interrupt.gift, exchange: s.interrupt.exchange } : undefined,
    tradeResult: s?.tradeResult && [s.tradeResult.from, s.tradeResult.to].includes(p.id) ? s.tradeResult : undefined,
    spells: p.spells, training: p.training, tactical: p.tactical, saves: p.saves, athletics: p.athletics, focus: p.focus,
    lastUse: p.lastUse, binding: p.sheetId ? undefined : p.binding }
}

export function attackStatus(s, target, attack) {
  const actor = activeOf(s)
  if (!actor || !eligible(actor) || !actor.hp || incapacitated(actor) || s.finished || s.interrupt || !attack) return 'unavailable'
  if (!attacksLeft(s, actor)) return 'spent'
  if (attack.remaining === 0) return 'empty'
  if (!weaponReady(actor, attack)) return 'unavailable'
  const other = s.participants.find(p => p.id === target)
  if (!other || other.id === actor.id || other.cell == null) return 'unavailable'
  const line = encounterTarget(s, target)
  if (!line) return 'blocked'
  if (line.feet > attack.long) return 'far'
  return longRangePenalty(attack, line.feet) ? 'long' : 'normal'
}

// The GM can resolve local actions directly. Remote commands always go
// through playerChange, including a request to end the turn.
export function masterChange(state, type, input) {
  switch (type) {
    case 'player': return playerChange(state, input)
    case 'react': return respond(state, input)
    case 'power': return powerChange(state, input)
    case 'strike': return recordStrike(state, input)
    default: return encounterChange(state, type, input)
  }
}

// Called only in the Master browser. The relay binds id to the invitation.
// Rebuild commands rather than accepting patches, rolls or costs over the wire.
export function playerChange(s, command, random = Math.random) {
  const { id, kind, cell, target, attack } = command
  const actor = activeOf(s)
  if (s.interrupt) return kind === 'react' && pawn(s, id)?.team === 'hero' ? respond(s, command, random) : null
  if (kind === 'grip' && pawn(s, id)?.team === 'hero') return changeGrip(s, command)
  if (s.finished || !s.round || actor?.team !== 'hero' || actor.id !== id || actor.out) return null
  if (kind === 'next') return encounterChange(s, 'next', { id }, random)
  if (!eligible(actor) || !actor.hp || incapacitated(actor)) return null
  if (kind === 'disengage') return encounterChange(s, kind, { id, bonus: command.bonus === true })
  if (['cast', 'technique', 'stand', 'escape', 'releaseFocus', 'extendRage', 'aid'].includes(kind)) return powerChange(s, command, random)
  if (kind === 'use') return spendCounter(s, actor, command.index, command.amount, random)
  if (kind === 'move') return encounterChange(s, 'move', { id, from: actor.cell, cell }, random)
  if (kind !== 'attack' || !Number.isInteger(attack)) return null
  const actions = actionsFor(actor)
  const weapon = actions[attack]
  const status = attackStatus(s, target, weapon)
  if (!['long', 'normal'].includes(status)) return null
  const mode = status === 'long' ? 'disadvantage' : 'normal'
  const context = actor.attacks.length ? s : { ...s, participants: s.participants.map(p =>
    p === actor ? { ...p, attacks: actions } : p) }
  const result = rollAttack(context, target, attack, mode, random)
  if (!result) return null
  return recordStrike(s, { target, attack, result, damage: Math.min(99999, result.damage?.total ?? 0), random })
}

export function powerChange(s, command, random = Math.random) {
  if (command.kind === 'grip') return changeGrip(s, command)
  const p = activeOf(s)
  if (!p?.hp || !eligible(p) || p.id !== command.id || incapacitated(p) || s.finished || s.interrupt || !s.round) return null
  if (command.kind === 'cast') return cast(s, command, random)
  if (command.kind === 'aid') return provideAid(s, p, command, random)
  if (command.kind === 'extendRage' && !s.bonusUsed) return extendRage({ ...s, bonusUsed: true }, p)
  if (command.kind === 'escape') return escapeVines(s, command.index, random)
  if (command.kind === 'technique') return technique(s, command, random, recordStrike)
  if (command.kind === 'stand' || command.kind === 'releaseFocus') return encounterChange(s, command.kind, command)
  return null
}

// Roll once on the Master. Store a plain continuation while a target is
// deciding whether to react. No HP, ammunition or attack is charged twice.
export function recordStrike(s, { target, attack, result, damage, random = Math.random, extra, reaction }) {
  const actor = reaction ? pawn(s, reaction.id) : activeOf(s)
  const weapon = actor && actionsFor(actor)[attack]
  const victim = pawn(s, target)
  if (!weapon || !victim || lifeOf(victim) === 'dead' || victim === actor || !result || s.finished || s.interrupt || weapon.remaining === 0 ||
      !Number.isInteger(damage) || damage < 0 || damage > 99999 || (!result.hit && damage)) return null
  if (!weaponReady(actor, weapon)) return null
  const event = { type: 'strike', id: actor.id, target, attack, extra, reaction, damage,
    hit: result.hit, critical: result.critical, total: result.roll.total, mode: result.roll.mode,
    natural: result.roll.natural, criticalAt: actor.handling?.criticalAt,
    melee: isMelee(weapon), damageType: actor.attacks.length ? weapon.damageType : 'bludgeoning' }
  const base = reaction ? s : { ...s, lastPower: null, checks: [] }
  const paused = event.hit && interruptHit(base, actor, victim, event, event)
  return paused || finishStrike(base, event, null, random)
}

function finishStrike(s, event, decision, random) {
  const { id, target, attack, mode, total, natural, extra, reaction } = event
  const actor = pawn(s, id)
  const victim = pawn(s, target)
  const weapon = actionsFor(actor)[attack]
  const defense = event.hit ? defended(victim, event, decision) : { hit: false, damage: 0 }
  const hit = defense.hit
  const critical = hit && event.critical
  const dealt = { critical }
  const extended = actor.id === s.activeId && opponents(actor, victim) && extendRage(s, actor)
  let next = afterRoll(extended || s, pawn(extended || s, id), victim)
  next = takeDamage(next, target, [{ amount: defense.damage, type: event.damageType }], dealt, random)
  const { damage } = dealt
  const thrown = weapon.consume && weapon.stock?.startsWith('throw/') &&
    throwWeapon(next, pawn(next, id), weapon, victim.cell)
  if (thrown) next = thrown
  else if (weapon.consume && weapon.stock) next = { ...next, participants: next.participants.map(p => p.id === id
    ? spendShot(p, weapon.stock)
    : p) }
  const lastStrike = { actor: actor.name, target: victim.name, weapon: weapon.name, round: s.round, mode,
    hit, critical, total, ...dealt, reaction: reaction?.key }
  if (reaction) {
    if (reaction.key === 'opportunity' && hit && actor.reactions?.sentinel) {
      next = addEffect(next, target, { key: 'halted', source: target, end: 'turn' })
    }
    next = { ...next, lastStrike }
  } else {
    next = { ...next, lastStrike, weaponChange: !s.weaponBefore, weaponBefore: false,
      attacksUsed: (s.attacksUsed ?? 0) + (extra ? 0 : 1),
      // Private to the GM. Extra maneuver dice belong to the same hit.
      hitRemainder: victim.hp ? Math.max(0, damage - victim.temp - victim.hp) : damage,
      lightAttack: weapon.light && !extra ? attack : s.lightAttack,
      cleaved: s.cleaved || extra === 'cleave', nicked: s.nicked || extra === 'nick',
      follow: { id, target, attack, damage, hit, critical, natural, total,
        maneuverUsed: victim.effects?.some(e => e.key === 'feint' && e.source === id) } }
  }
  const resume = reaction?.resume ?? (hit ? { type: 'guardian', source: id, victim: target } : { type: 'done' })
  return retaliate(next, actor, victim, damage, !hit && event.melee, resume) || continueAction(next, resume, {}, random)
}

function continueAction(s, resume, decision, random) {
  switch (resume.type) {
    case 'done': return s
    case 'walk': return travel(s, resume, random)
    case 'guardian': {
      const source = pawn(s, resume.source)
      return (source.hp && guardian(s, source, resume.victim, resume.ignored)) || s
    }
    case 'strike': return finishStrike(s, resume, decision, random)
    case 'spell': return resolveSpell(s, resume, random, resume.hit ? decision : null)
    case 'reactionSpell':
      return resolveReaction({ ...s, interrupt: resume.parent }, resume.parent.id, resume.index,
        random, resume.ignored, decision.cancel)
    case 'cast': {
      if (!decision.cancel) return cast(s, resume.command, random, resume.ignored)
      const actor = activeOf(s)
      const spell = actor.spells[resume.command.index]
      // Counterspell wastes the casting action but preserves the spell slot.
      const cost = actor.counters?.[resume.command.payment]?.type === 'resource' ? resume.command.payment : -1
      return pay({ ...s, lastPower: { actor: actor.name, name: spell.name, countered: true, rows: [] },
        lastStrike: null, follow: null, checks: [] }, actor, cost, spell.cost)
    }
    default: return null
  }
}

export function respond(s, { id, index }, random = Math.random) {
  if (s.interrupt?.trigger === 'gift') return answerGift(s, id, index)
  if (s.interrupt?.trigger === 'spirit') return answerSpirit(s, id, index, random)
  return resolveReaction(s, id, index, random)
}

function resolveReaction(s, id, index, random, ignored, cancelled) {
  const choice = chooseReaction(s, id, index, random, ignored, cancelled)
  if (!choice) return null
  if (choice.pending) return choice.pending
  const { state, resume, decision, option, source } = choice
  if (option?.attack != null) {
    const p = pawn(state, id)
    const weapon = actionsFor(p)[option.attack]
    const result = attackRoll(p, source, weapon, sight(state, p, source), 'normal', random)
    let damage = result.damage?.total ?? 0
    if (result.hit && option.die) {
      damage += rollDie(option.die, random)
      if (result.critical) damage += rollDie(option.die, random)
    }
    return recordStrike(state, { target: source.id, attack: option.attack, result, damage, random,
      reaction: { key: option.key, id, resume } })
  }
  return continueAction(state, resume, decision, random)
}
