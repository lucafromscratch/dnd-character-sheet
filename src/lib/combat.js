import { combatOptions } from './combatOptions.js'
import { newTurn, movement } from './combatState.js'
import { setHitPoints } from './health.js'
import { getSpent } from './resources.js'

const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const text = s => typeof s === 'string' ? s.trim().slice(0, 250) : ''

function record(t, entry, patch = {}) {
  t.log = [...t.log.slice(-39), entry]
  return { ...patch, combat: t }
}

function travel(c, t, id, feet) {
  if (t.waiting) return null
  const m = movement(c)
  if (id === 'terrain') return { combat: { ...t, difficult: !t.difficult } }
  if (id === 'stand') {
    if (!m.prone || !m.speed || m.remaining < m.stand) return null
    t.spent += m.stand
    return record(t, { id, cost: m.stand }, { conditions: c.conditions.filter(s => s !== 'prone') })
  }
  if (id === 'correct') {
    if (!inRange(feet, 0, m.total)) return null
    t.spent = m.total - feet
    return record(t, { id, feet })
  }
  const cost = feet * m.rate
  if (!inRange(feet, 1, m.remaining) || cost > m.remaining) return null
  t.spent += cost
  return record(t, { id, feet, cost })
}

// Re-evaluate the menu at commit time. A stale dialog or a double tap
// must never spend a second resource or grant a free action.
export function combatPatch(c, id, input = {}) {
  if (id === 'start') return c.combat ? null : { combat: newTurn() }
  if (!c.combat) return null
  const t = { ...c.combat }
  if (id === 'finish') return { combat: null }
  if (id === 'end') {
    if (t.waiting) return null
    return { combat: { ...t, waiting: true, stationary: false, canSweep: false, stoppedTarget: false } }
  }
  if (id === 'next') return t.waiting ? { combat: newTurn(t.turn + 1) } : null
  if (['move', 'correct', 'stand', 'terrain'].includes(id)) return travel(c, t, id, input.feet)
  if (id === 'cancelReady') return t.ready ? { combat: { ...t, ready: null } } : null

  const { options, pools, attacksPerAction } = combatOptions(c)
  const row = options.find(o => o.id === id)
  if (!row || row.reason) return null
  const entry = { id, name: row.name ?? '', detail: '' }
  const patch = {}
  let resource = row.pool
  let amount = 1

  if (row.cost === 'action') {
    // Spend the restricted action first if both are available.
    if (!row.magic && t.surge && !t.surgeUsed) t.surgeUsed = true
    else t.action = true
  }
  if (row.cost === 'bonus') t.bonus = true
  if (row.cost === 'reaction') {
    t.reaction = true
    t.ready = null
    t.canSweep = false
  }
  if (row.weapons) {
    const weapon = row.weapons.find(w => w.id === input.weapon)
    if (!weapon && (id !== 'attack' || input.weapon !== 'unarmed')) return null
    entry.name = weapon?.name ?? ''
    t.canSweep = weapon?.melee ?? true
    if (id === 'attack') {
      t.attacks = (t.attacks || attacksPerAction) - 1
      if (weapon?.light) t.light = [...new Set([...t.light, weapon.id])]
    } else t.extra = true
  }
  if (row.die) {
    if (!inRange(input.roll, 1, row.die)) return null
    entry.detail = 'd' + row.die + ' → ' + input.roll
  }
  if (row.spell) {
    const way = row.ways.find(w => w.key === input.payment)
    if (!way) return null
    if (way.pool) resource = way.pool
    if (way.level) {
      const slots = c.spellcasting.slots
      const slot = slots[way.key] ?? {}
      patch.spellcasting = { ...c.spellcasting, slots: {
        ...slots, [way.key]: { ...slot, used: Number(slot.used ?? 0) + 1 },
      } }
      t.slotUsed = true
      entry.detail = '◆ ' + way.level
    }
  }
  switch (id) {
    case 'ready': {
      const trigger = text(input.trigger)
      const response = text(input.response)
      if (!trigger || !response) return null
      t.ready = { trigger, response }
      entry.detail = trigger + ' → ' + response
      break
    }
    case 'release':
      entry.detail = c.combat.ready.response
      break
    case 'action_surge':
      t.surge = true
      break
    case 'dash':
    case 'quickDash':
      t.dashes++
      break
    case 'steady_aim':
      t.stationary = true
      break
    case 'second_wind':
      Object.assign(patch, setHitPoints(c, c.hp.current + input.roll + row.level))
      entry.detail += ' (+' + (patch.hp.current - c.hp.current) + ')'
      break
    case 'tactical_mind':
      if (typeof input.success !== 'boolean') return null
      if (!input.success) resource = null
      entry.detail += input.success ? ' ✓' : ' ×'
      break
    case 'lay_on_hands':
      if (!inRange(input.amount, 1, pools[resource].remaining)) return null
      amount = input.amount
      entry.detail = '+' + amount
      if (!input.ally) Object.assign(patch, setHitPoints(c, c.hp.current + amount))
      break
    case 'swap':
      t.spent += 5
      entry.cost = 5
      if (input.ally) t.allyDefense = Math.max(input.roll, t.allyDefense)
      else t.defense = Math.max(input.roll, t.defense)
      break
    case 'sweep':
      t.canSweep = false
      break
    case 'protection':
      t.protecting = true
      break
    case 'opportunity':
    case 'guardian':
      if (row.sentinel && typeof input.hit !== 'boolean') return null
      if (row.sentinel && input.hit) {
        t.stoppedTarget = true
        entry.detail = '→ 0'
      }
      t.canSweep = Boolean(input.hit)
      break
  }
  if (resource) {
    const used = getSpent(c, resource) + amount
    if (!pools[resource] || used > pools[resource].total) return null
    patch.resources = { ...c.resources, [resource]: { ...c.resources[resource], used } }
  }
  return record(t, entry, patch)
}

// Undo only fields written by this operation. In particular, never rewind a
// later HP change, a manual resource edit or spell preparation from another tab.
export function combatChange(c, id, input) {
  const patch = combatPatch(c, id, input)
  if (!patch) return null
  const before = Object.fromEntries(Object.keys(patch).map(k => [k, c[k]]))
  return { patch, before, owner: c.meta.id }
}

export const canUndoCombat = (c, change) => change?.owner === c.meta.id &&
  Object.entries(change.patch).every(([key, value]) => JSON.stringify(c[key]) === JSON.stringify(value))
