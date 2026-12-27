import { combatOptions, superiority } from './combatOptions.js'
import { newTurn, inRange, record } from './combatTurn.js'
import { finishCombat, recordShot, spendSupply } from './combatSupplies.js'
import { offset, translateWeapons } from './combatGround.js'
import { cellName, markerCell, newGrid, normalizeGrid, rows, straightRoute } from './battleGrid.js'
import { changeHand } from './combatHands.js'
import { combatEquipment } from './combatEquipment.js'
import { setHitPoints } from './health.js'
import { requiresConcentration } from './concentration.js'
import { getSpent } from './resources.js'
import { moveOnGrid, movementPatch } from './combatMovement.js'
import { applyStrike } from './combatStrike.js'

const text = s => typeof s === 'string' ? s.trim().slice(0, 250) : ''

// Re-evaluate the menu at commit time. A stale dialog or a double tap
// must never spend a second resource or grant a free action.
export function combatPatch(c, id, input = {}) {
  if (id === 'start') {
    const grid = normalizeGrid(input.grid)
    if (c.combat || (input.grid != null && !grid)) return null
    return { combat: newTurn(1, { grid }), hands: combatEquipment(c).hands }
  }
  if (!c.combat && !/^(draw|stow)\//.test(id)) return null
  // A map action may be the first interaction with the blank board. Anchor
  // it only on successful commit and reject stale targeting dialogs.
  if (input.map !== undefined) {
    if (!c.combat || !input.map) return null
    const grid = c.combat.grid ?? newGrid()
    if (input.map.from !== grid.actor || input.map.size !== grid.size || rows(input.map) !== rows(grid)) return null
    c = { ...c, combat: { ...c.combat, grid } }
  }
  const t = { ...c.combat }
  if (id === 'finish') return finishCombat(c, input.recovery)
  if (id === 'end') {
    if (t.waiting) return null
    return { combat: { ...t, waiting: true, aiming: false, stationary: false, strike: null, canSweep: false,
      stoppedTarget: false, cleaved: false, relentless: false } }
  }
  if (id === 'next') return t.waiting ? { combat: newTurn(t.turn + 1, t) } : null
  if (['loadGrid', 'place', 'paint', 'expandGrid', 'locate', 'move', 'gridMove', 'approach', 'correct', 'stand', 'terrain'].includes(id)) {
    return movementPatch(c, t, id, input, combatPatch)
  }
  if (id === 'cancelReady') return t.ready ? { combat: { ...t, ready: null } } : null

  const view = combatOptions(c)
  const { options, pools } = view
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
  }
  if (row.cost !== 'free') t.canPickUpAfter = false
  if (row.operation) {
    if (row.pickup && input.map?.cell != null &&
      markerCell(t.grid, row.pickup.location.source.position) !== input.map.cell) return null
    const change = changeHand(c, t, view, row, input, entry)
    if (input.map && change && (row.pickup || row.operation === 'drop')) {
      const cell = row.pickup ? markerCell(t.grid, row.pickup.location.source.position) : t.grid.actor
      entry.detail = cellName(t.grid, cell) + ' · ' + entry.detail
    }
    return change && c.combat ? record(t, entry, change) : change
  }
  const strike = applyStrike(c, t, view, row, input, entry, patch)
  if (!strike) return null
  const { aim, supply } = strike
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
      if (t.grid) {
        const route = straightRoute(t.grid, delta, view.move)
        if (!route || route.cost > view.move.remaining) return null
        moveOnGrid(t, t.grid, route, entry)
      } else {
        t.thrownWeapons = translateWeapons(t.thrownWeapons, delta)
        t.canPickUpAfter = false
        t.spent += 5
        entry.cost = 5
      }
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
  if (aim) {
    entry.detail = text([cellName(t.grid, aim.cell), entry.detail].filter(Boolean).join(' · '))
    entry.feet = aim.feet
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
  Object.entries(change.patch).every(([key, value]) => c[key] === value || JSON.stringify(c[key]) === JSON.stringify(value))
