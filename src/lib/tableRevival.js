import { lifeOf, adjustLife } from './tableLife.js'
import { freeHands, held, trimGrip } from './tableGear.js'
import { rollDie } from './dice.js'

const day = 14400
const year = 365 * day
export const revivals = {
  revivify: { level: 3, cost: 300, limit: 10 },
  raise_dead: { level: 5, cost: 500, limit: 10 * day, ordeal: true, neutralize: true },
  reincarnate: { level: 5, cost: 1000, limit: 10 * day, full: true, oil: true },
  resurrection: { level: 7, cost: 1000, limit: 100 * year, full: true, ordeal: true, neutralize: true },
  true_resurrection: { level: 9, cost: 25000, limit: 200 * year, full: true, neutralize: true, combine: true },
}

export function eligibleBody(s, p, key, extra = 0) {
  const rule = revivals[key]
  if (!rule || !['dead', 'defeated'].includes(lifeOf(p)) || p.deathRound == null || p.out) return false
  if (p.noBody && key !== 'true_resurrection') return false
  if (key === 'reincarnate' && !p.humanoid) return false
  if ((p.undead && rule.ordeal) || (p.oldAge && !['raise_dead', 'reincarnate'].includes(key))) return false
  if (p.missingVital && ['raise_dead', 'revivify'].includes(key)) return false
  const age = s.round - p.deathRound + extra
  if (age < 0 || age > rule.limit) return false
  if (age < rule.limit || !p.deathTurn) return true
  const at = id => s.participants.findIndex(row => row.id === id)
  return at(s.activeId) <= at(p.deathTurn)
}

// A single qualifying gem, except for True Resurrection (several diamonds)
// and Reincarnate (rare oils). Pick the cheapest qualifying single unit.
export function componentsFor(actor, key) {
  const rule = revivals[key]
  const items = (actor.counters ?? []).flatMap((c, i) =>
    c.effect === 'component' && c.material === (rule.oil ? 'oil' : 'diamond') && c.remaining > 0
      ? [{ index: i, value: c.value, remaining: c.remaining, name: c.name }] : [])
    .sort((a, b) => a.value - b.value)
  const single = items.find(row => row.value >= rule.cost)
  if (single) return [{ ...single, amount: 1 }]
  if (!rule.combine && !rule.oil) return null
  let needed = rule.cost
  const selected = []
  for (const row of items.reverse()) {
    const amount = Math.min(row.remaining, Math.ceil(needed / row.value))
    selected.push({ ...row, amount })
    needed -= amount * row.value
    if (needed <= 0) return selected
  }
  return null
}

export function offerRevival(s, actor, target, key, spell, destination) {
  const components = componentsFor(actor, key)
  if (!components) return null
  const paid = trimGrip({ ...actor, counters: actor.counters.map((c, i) => {
    const part = components.find(row => row.index === i)
    return part ? { ...c, remaining: c.remaining - part.amount } : c
  }) })
  return { ...s, lastPower: null, participants: s.participants.map(p => p === actor ? paid : p),
    interrupt: { id: target.id, trigger: 'spirit', source: actor.id, spell: spell.name,
      options: [{ key: 'acceptLife' }], resume: { type: 'revival', key, destination } } }
}

export function materialHand(actor, parts) {
  return freeHands(actor).length > 0 || actor.load?.some((item, i) =>
    !item.packed && held(actor, i).length && parts?.some(o => o.index === item.counter))
}

export function returnToLife(p, amount, round, key) {
  const rule = revivals[key]
  const updated = adjustLife(p, amount, false, round)
  const exhaustion = Math.max(0, (p.exhaustion ?? 0) - 1)
  if (exhaustion !== (p.exhaustion ?? 0)) {
    updated.speed = Math.max(0, (p.baseSpeed ?? p.speed + p.exhaustion * 5) - exhaustion * 5)
    if (p.deathRoll) updated.deathRoll = { ...p.deathRoll, bonus: p.deathRoll.bonus + 2 }
    updated.medicine = (p.medicine ?? 0) + 2
  }
  if (rule?.neutralize) updated.effects = (updated.effects ?? []).filter(e => e.key !== 'poisoned')
  return { ...updated, exhaustion, ordeal: rule?.ordeal ? 4 : p.ordeal ?? 0,
    ...(key === 'true_resurrection' && { undead: false }), noBody: false, missingVital: false, oldAge: false }
}

// A 1 is rerolled. Sample the nine equally likely final entries directly.
const species = ['dragonborn', 'elf', 'gnome', 'goliath', 'halfling', 'dwarf', 'orc', 'tiefling', 'human']

// Consent is not a Reaction. A refusal does not refund a completed spell.
export function answerSpirit(s, id, index, random) {
  const w = s.interrupt
  if (w?.trigger !== 'spirit' || w.id !== id || ![0, -1].includes(index)) return null
  const target = s.participants.find(p => p.id === id)
  const caster = s.participants.find(p => p.id === w.source)
  const key = w.resume.key
  const rule = revivals[key]
  const accepted = index === 0
  const cell = accepted ? w.resume.destination ?? target.cell : target.cell
  const amount = rule.full ? target.maxHp : 1
  const row = { name: target.name, revived: accepted, ...(accepted && { healed: amount }) }
  const lastPower = { actor: caster.name, name: w.spell, rows: [row], cells: [cell],
    manual: accepted && key === 'reincarnate' }
  return { ...s, interrupt: null, lastPower, participants: s.participants.map(p => {
    if (p === caster && key === 'resurrection' && s.round - target.deathRound >= year) return { ...p, drained: true }
    if (p !== target || !accepted) return p
    const revived = { ...returnToLife(p, amount, s.round, key), cell }
    if (key === 'reincarnate') {
      const die = rollDie(9, random) + 1
      revived.reincarnation = { die, species: species[die - 2] }
    }
    return revived
  }) }
}
