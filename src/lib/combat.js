import { combatOptions, superiority } from './combatOptions.js'
import { newTurn, movement } from './combatState.js'
import { finishCombat, locateWeapon, putWeaponOnGround, recordShot, spendSupply } from './combatSupplies.js'
import { approachPlan, offset, translateWeapons } from './combatGround.js'
import { changeHand, handSides } from './combatHands.js'
import { combatEquipment } from './combatEquipment.js'
import { setHitPoints } from './health.js'
import { requiresConcentration } from './concentration.js'
import { getSpent } from './resources.js'

const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const text = s => typeof s === 'string' ? s.trim().slice(0, 250) : ''

function record(t, entry, patch = {}) {
  t.log = [...t.log.slice(-39), entry]
  return { ...patch, combat: t }
}

function travel(c, t, id, input) {
  if (t.waiting) return null
  const { feet, direction } = input
  const m = movement(c)
  if (id === 'terrain') return { combat: { ...t, difficult: !t.difficult } }
  if (id !== 'correct') t.canPickUpAfter = false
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
  if (id === 'approach') {
    if (!input.groundId) return null
    const source = t.thrownWeapons.find(s => s.groundId === input.groundId)
    if (!source) return null
    const plan = approachPlan(source, m)
    if (!plan.delta) return null
    t.spent += plan.cost
    t.thrownWeapons = translateWeapons(t.thrownWeapons, plan.delta)
    return record(t, { id, name: source.name, feet: plan.feet, cost: plan.cost, direction: plan.direction })
  }
  const cost = feet * m.rate
  const delta = offset(feet, direction)
  if (!delta || !inRange(feet, 1, m.remaining) || cost > m.remaining) return null
  t.spent += cost
  t.thrownWeapons = translateWeapons(t.thrownWeapons, delta)
  return record(t, { id, feet, cost, ...(t.thrownWeapons.length && { direction: direction ?? 'n' }) })
}

// Re-evaluate the menu at commit time. A stale dialog or a double tap
// must never spend a second resource or grant a free action.
export function combatPatch(c, id, input = {}) {
  if (id === 'start') return c.combat ? null : { combat: newTurn(), hands: combatEquipment(c).hands }
  if (!c.combat && !/^(draw|stow)\//.test(id)) return null
  const t = { ...c.combat }
  if (id === 'finish') return finishCombat(c, input.recovery)
  if (id === 'end') {
    if (t.waiting) return null
    return { combat: { ...t, waiting: true, aiming: false, stationary: false, strike: null, canSweep: false,
      stoppedTarget: false, cleaved: false, relentless: false } }
  }
  if (id === 'next') return t.waiting ? { combat: newTurn(t.turn + 1, t) } : null
  if (['move', 'approach', 'correct', 'stand', 'terrain'].includes(id)) return travel(c, t, id, input)
  if (id === 'locate') {
    if (!input.groundId) return null
    const target = t.thrownWeapons.find(s => s.groundId === input.groundId)
    const position = offset(input.feet, input.direction)
    if (!target || !position) return null
    t.thrownWeapons = locateWeapon(t.thrownWeapons, target, position)
    return record(t, { id, name: target.name, feet: input.feet, ...(input.feet && { direction: input.direction ?? 'n' }) })
  }
  if (id === 'cancelReady') return t.ready ? { combat: { ...t, ready: null } } : null

  const view = combatOptions(c)
  const { options, pools, attackCount } = view
  const row = options.find(o => o.id === id)
  if (!row || row.reason) return null
  const entry = { id, name: row.name ?? '', detail: '' }
  const patch = {}
  let supply = row.supply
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
  }
  if (row.cost !== 'free') t.canPickUpAfter = false
  if (row.operation) {
    const change = changeHand(c, t, view, row, input, entry)
    return change && c.combat ? record(t, entry, change) : change
  }
  if (row.usesAttack || id === 'nick') {
    t.canPickUpAfter = (id === 'attack' || id === 'nick') && !t.pickedUpBefore
    t.pickedUpBefore = false
  }
  if (row.usesAttack) {
    if (!t.attacks) t.fired = []
    t.attacks = attackCount - 1
    t.strike = null
    t.canSweep = false
  }
  if (row.weapons) {
    t.aiming = false
    // Older reaction calls did not select a weapon or report an outcome.
    const selected = input.weapon ?? (row.cost === 'reaction' ? 'unarmed' : null)
    const weapon = row.weapons.find(w => w.id === selected)
    if (!weapon && !(row.unarmed && selected === 'unarmed')) return null
    if (input.hit !== undefined && typeof input.hit !== 'boolean') return null
    if (input.mode !== undefined && !['throw', 'melee'].includes(input.mode)) return null
    const thrown = input.mode === 'throw' || (input.mode === undefined && !!weapon?.throwing && !weapon.melee)
    if (thrown && (!row.allowThrow || !weapon?.throwing)) return null
    if (input.mode === 'melee' && weapon && !weapon.melee) return null
    const second = (id === 'nick' || id === 'light') && t.strike?.weapon === selected && weapon?.held.length > 1
    const available = weapon?.drawThrow ? handSides.filter(side => !view.hands[side]) : weapon?.held
    const hand = input.hand ?? (second ? available.find(side => side !== t.strike.hand) : available?.[0])
    if (hand != null && !available?.includes(hand)) return null
    if (second && hand === t.strike.hand) return null
    if (input.twoHands && (!weapon?.versatile || thrown)) return null
    if (hand) entry.hand = hand
    if (input.twoHands) entry.detail = weapon.versatile
    if (weapon?.throwing) entry.mode = thrown ? 'throw' : 'melee'
    if (weapon) entry.name = [entry.name, weapon.name].filter(Boolean).join(' · ')
    if (thrown) {
      const position = offset(input.landingFeet, input.direction)
      if (input.landingFeet !== undefined && !position) return null
      const result = putWeaponOnGround(c, weapon.throws[hand] ?? weapon.throwing, position)
      if (!result) return null
      Object.assign(patch, result.patch)
      patch.hands = { ...view.hands }
      if (hand) patch.hands[hand] = null
      t.thrownWeapons = result.thrownWeapons
      const count = weapon.throwing.remaining
      if (position) entry.feet = input.landingFeet
      if (input.landingFeet) entry.direction = input.direction ?? 'n'
      entry.detail = count + ' → ' + (count - 1)
      if (id === 'attack' && weapon.light) t.thrownLight = [...new Set([...t.thrownLight, selected])]
    } else supply = weapon?.supply
    if (input.hit !== undefined) entry.hit = input.hit
    const grantsNick = id === 'attack' && weapon?.nick && !t.nickSources.includes(selected)
    t.strike = {
      weapon: selected, ...(hand && { hand }), thrown, hit: input.hit ?? null, maneuver: id === 'riposte',
      mastery: id === 'nick' && !!weapon?.nick, grantsNick: !!grantsNick,
    }
    t.canSweep = !thrown && (weapon?.melee ?? true) && input.hit !== false && !t.strike.maneuver
    if (id === 'attack' && weapon?.light) t.light = [...new Set([...t.light, weapon.id])]
    if (grantsNick) t.nickSources = [...t.nickSources, selected]
    if ((id === 'attack' || id === 'nick') && weapon?.loading) t.fired = [...t.fired, weapon.sourceId]
    if (id === 'light' || id === 'nick') t.extra = true
    if (row.mastery === 'cleave') t.cleaved = true
  } else if (row.mastery) {
    // Tactical Master replaces the original mastery for this strike only.
    if (t.strike.grantsNick) t.nickSources = t.nickSources.filter(id => id !== t.strike.weapon)
    t.strike = { ...t.strike, mastery: true }
    entry.detail = row.weaponName
  }
  if (row.die) {
    let die = row.die
    if (input.relentless) {
      if (!row.relentless) return null
      die = 8
      resource = null
      t.relentless = true
    }
    if (!inRange(input.roll, 1, die)) return null
    entry.detail = 'd' + die + ' → ' + input.roll
    if (row.pool === superiority && row.group === 'followUp') {
      if (id === 'precision_attack') {
        if (typeof input.hit !== 'boolean') return null
        t.strike = { ...t.strike, hit: input.hit }
        entry.hit = input.hit
      }
      if (t.strike) t.strike = { ...t.strike, maneuver: true }
      t.canSweep = false
    }
  }
  if (row.spell) {
    if (input.attackRoll) t.aiming = false
    const way = row.ways.find(w => w.key === input.payment)
    if (!way) return null
    if (requiresConcentration(row.spell)) {
      patch.concentration = { id: row.spell.id, name: row.spell.name, checks: [] }
    }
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
    case 'interact':
      t.interactionUsed = true
      t.canPickUpAfter = false
      break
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
    case 'lunging_attack':
    case 'quickDash':
      t.dashes++
      break
    case 'steady_aim':
      t.aiming = true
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
    case 'swap': {
      const delta = offset(5, input.direction)
      if (!delta) return null
      t.thrownWeapons = translateWeapons(t.thrownWeapons, delta)
      t.canPickUpAfter = false
      t.spent += 5
      entry.cost = 5
      if (t.thrownWeapons.length) entry.direction = input.direction ?? 'n'
      if (input.ally) t.allyDefense = Math.max(input.roll, t.allyDefense)
      else t.defense = Math.max(input.roll, t.defense)
      break
    }
    case 'evasive_footwork':
      t.evasive = input.roll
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
      break
  }
  if (resource) {
    const used = getSpent(c, resource) + amount
    if (!pools[resource] || used > pools[resource].total) return null
    patch.resources = { ...c.resources, [resource]: { ...c.resources[resource], used } }
  }
  if (row.potion && input.roll != null) {
    if (!inRange(input.roll, 4, 10)) return null
    if (!input.ally) Object.assign(patch, setHitPoints(c, c.hp.current + input.roll))
    entry.detail = '2d4 + 2 → ' + input.roll
    if (patch.hp) entry.detail += ' (+' + (patch.hp.current - c.hp.current) + ')'
  }
  if (supply) {
    patch.equipment = spendSupply(c.equipment, supply)
    if (!patch.equipment) return null
    if (supply.ammo) t.ammoSpent = recordShot(t.ammoSpent, supply)
    const change = supply.remaining + ' → ' + (supply.remaining - 1)
    const detail = supply.name ? supply.name + ' ' + change : change
    entry.detail = [entry.detail, detail].filter(Boolean).join(' · ')
  }
  if (row.weapons || row.spell) {
    const rolls = [input.attackRoll, (row.spell || input.hit) && input.damageRoll].map(text).filter(Boolean)
    if (rolls.length) entry.detail = text([entry.detail, ...rolls].filter(Boolean).join(' · '))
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
