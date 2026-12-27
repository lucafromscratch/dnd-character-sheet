import { untrained } from './tableArmor.js'
import { characterLabel } from './characterCatalog.js'
import { addItemOptions } from './combatEquipment.js'
import { baseId } from './data/sourceIndex.js'
import { getSpellSlotTotals } from './spellcasting.js'
import { rollDie } from './dice.js'
import { addEffect, changeHealth, endFocus, has, incapacitated, updatePawn } from './tableEffects.js'
import { lifeOf, stabilized } from './tableLife.js'
import { trimGrip } from './tableGear.js'
import { physical } from './tableDamage.js'

// A counter's position is its wire identifier. Resource IDs, slot keys and
// inventory references stay in a separate index on the owner's device.
export function tableCounters(c, view, t, sources) {
  const counters = []
  function add(counter, source) {
    counters.push({ ...counter, name: counter.name.trim().slice(0, 150) })
    sources.push(source)
  }
  for (const pool of Object.values(view.pools)) {
    const id = baseId(pool.id)
    const option = view.options.find(o => o.id === id || o.id === 'custom/' + pool.id)
    const name = c.features.find(f => f.id === pool.id)?.name || characterLabel(c, 'feature', pool.id)
    const effect = id === 'second_wind' ? 'wind' : id === 'action_surge' ? 'surge' :
      id === 'lay_on_hands' ? 'hands' : id === 'rage' ? 'rage' : 'spend'
    const fighter = c.classes.find(cl => baseId(cl.classId) === 'fighter')
    const cost = effect === 'wind' || effect === 'hands' ? 'bonus' : option?.cost ?? 'free'
    add({ type: 'resource', name, total: pool.total, remaining: pool.remaining, cost,
      effect, ...(effect === 'wind' && { level: fighter?.level ?? 0 }),
      ...(effect === 'rage' && { blocked: option?.reason === 'heavyArmor',
        persistent: c.features.some(f => baseId(f.id) === 'persistent_rage') }) }, { key: pool.id })
  }
  const { slots, pact } = getSpellSlotTotals(c.classes)
  function slot(key, total, level) {
    if (!total) return
    const name = t(key === 'pact' ? 'live.pact' : 'live.slot') + ' ' + level
    const remaining = Math.max(0, total - (c.spellcasting.slots[key]?.used ?? 0))
    add({ type: 'slot', name, level, total, remaining, cost: 'free', effect: 'spend' }, { key })
  }
  slots.forEach((total, index) => slot(String(index + 1), total, index + 1))
  if (pact) slot('pact', pact.count, pact.level)

  // Only consumables recognized by the personal combat engine are shared.
  // Include backpack stacks, even if the player hasn't pinned them as gear.
  const seen = new Set()
  addItemOptions(c.equipment.map(item => ({ item, equipped: true })), (_, group, option) => {
    const { supply, item, potion, usesAttack } = option
    if (!supply || seen.has(item)) return
    seen.add(item)
    const remaining = supply.remaining
    add({ type: 'item', name: item.name || characterLabel(c, 'gear', item.ref), remaining, total: remaining,
      cost: usesAttack ? 'attack' : group, effect: potion ? 'potion' : supply.charges ? 'kit' : 'spend' },
    { index: c.equipment.indexOf(item), charges: !!supply.charges })
  })
  for (const [index, item] of c.equipment.entries()) {
    if (seen.has(item) || !['diamond', 'oil'].includes(item.revivalMaterial) ||
        !Number.isSafeInteger(item.revivalValue) || item.revivalValue < 1 || !(item.qty > 0)) continue
    add({ type: 'item', effect: 'component', material: item.revivalMaterial, value: item.revivalValue,
      name: item.name, remaining: item.qty, total: item.qty, cost: 'free' }, { index })
  }
  return counters
}

const actionCount = s => 1 + Number(!!s.surged) - (s.actionsSpent ?? 0)
export const attacksLeft = (s, p) => Math.max(0, actionCount(s) * (p?.attacksPerTurn ?? 1) - (s.attacksUsed ?? 0))
// Drawing as part of the next strike commits the Attack action, without
// spending the strike itself. Action Surge can still leave a whole action.
export const fullAction = (s, p) => attacksLeft(s, p) - Number(!!s.weaponBefore) >= (p.attacksPerTurn ?? 1)

export function availableCounter(s, p, counter) {
  if (counter?.effect === 'component') return false
  if (!counter || counter.remaining <= 0 || !p.hp || p.out || s.finished || !s.round || p.id !== s.activeId) return false
  if (s.interrupt || incapacitated(p) || (counter.cost === 'reaction' && (p.reacted || has(p, 'noReaction')))) return false
  if (counter.effect === 'surge' && s.surged) return false
  if (counter.effect === 'rage' && (counter.blocked || has(p, 'rage'))) return false
  if (counter.type === 'slot' && (s.slotUsed || p.drained || untrained(p))) return false
  if (counter.cost === 'bonus' && s.bonusUsed || counter.cost === 'reaction' && s.reactionUsed) return false
  if (counter.cost === 'attack' && !attacksLeft(s, p)) return false
  if (counter.cost === 'action' && !fullAction(s, p)) return false
  return true
}

export function spendCounter(s, p, index, amount = 1, random = Math.random, target = p) {
  const counter = p.counters?.[index]
  if (!Number.isInteger(index) || !availableCounter(s, p, counter) || !Number.isInteger(amount) ||
      amount < 1 || amount > counter.remaining || (counter.effect !== 'hands' && amount !== 1)) return null
  const { cost, effect } = counter
  if (effect === 'kit' && lifeOf(target) !== 'dying') return null
  if (['hands', 'potion', 'wind'].includes(effect) && (has(target, 'chill') || lifeOf(target) === 'dead')) return null
  const healing = effect === 'wind' ? rollDie(10, random) + counter.level :
    effect === 'potion' ? rollDie(4, random) + rollDie(4, random) + 2 : effect === 'hands' ? amount : 0
  const healed = Math.min(healing, target.maxHp - target.hp)
  const counters = p.counters.map((row, i) => i === index ? { ...row, remaining: row.remaining - amount } : row)
  const next = { ...s,
    ...(cost === 'attack' && { attacksUsed: (s.attacksUsed ?? 0) + 1, weaponBefore: false, weaponChange: !s.weaponBefore }),
    ...(cost === 'action' && { actionsSpent: (s.actionsSpent ?? 0) + 1 }),
    ...(cost === 'bonus' && { bonusUsed: true }),
    ...(cost === 'reaction' && { reactionUsed: true }),
    ...(effect === 'surge' && { surged: true }),
    ...(counter.type === 'slot' && { slotUsed: true }),
    participants: s.participants.map(row => row === p ? trimGrip({ ...p, counters, ...(cost === 'reaction' && { reacted: true }),
      lastUse: { name: counter.name, amount, healed, round: s.round, target: target !== p ? target.name : undefined } }) : row),
  }
  if (effect === 'kit') return updatePawn(next, target.id, stabilized(target, s.round, random))
  if (healed) return changeHealth(next, target.id, healed, random)
  if (effect !== 'rage') return next
  return addEffect(endFocus(next, p.id), p.id, { key: 'rage', source: p.id, resists: physical,
    persistent: counter.persistent, limit: s.round + 100, end: 'nextEnd', until: s.round + (counter.persistent ? 100 : 1) })
}
