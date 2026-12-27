import { normalizeAmmoSpent, normalizeThrownWeapons } from './combatSupplies.js'
import { directions } from './combatGround.js'
import { normalizeGrid, validCell } from './battleGrid.js'

export const incapacitating = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']

// Supplies to recover belong to the encounter. Attack triggers reset each turn.
export function newTurn(turn = 1, { ammoSpent = [], thrownWeapons = [], grid = null } = {}) {
  return {
    turn, ammoSpent, thrownWeapons, grid, thrownLight: [], waiting: false, action: false, surge: false, surgeUsed: false,
    interactionUsed: false, pickedUpBefore: false, canPickUpAfter: false,
    bonus: false, reaction: false, ready: null, attacks: 0, light: [], nickSources: [], fired: [], extra: false,
    strike: null, canSweep: false, cleaved: false, relentless: false, evasive: 0,
    slotUsed: false, spent: 0, dashes: 0, difficult: false,
    aiming: false, stationary: false, stoppedTarget: false, protecting: false, defense: 0, allyDefense: 0, log: [],
  }
}

const valid = n => Number.isSafeInteger(n) && n >= 0
const short = value => typeof value === 'string' ? value.slice(0, 250) : ''

export function normalizeCombat(data) {
  if (!valid(data?.turn) || !data.turn) return null
  const state = newTurn(data.turn, {
    ammoSpent: normalizeAmmoSpent(data.ammoSpent), thrownWeapons: normalizeThrownWeapons(data.thrownWeapons),
    grid: normalizeGrid(data.grid),
  })
  for (const [key, value] of Object.entries(state)) {
    if (typeof value === 'boolean') state[key] = data[key] === true
    if (typeof value === 'number' && valid(data[key])) state[key] = data[key]
  }
  state.attacks = Math.min(20, state.attacks)
  state.dashes = Math.min(3, state.dashes)
  state.defense = Math.min(12, state.defense)
  state.evasive = Math.min(12, state.evasive)
  state.allyDefense = Math.min(12, state.allyDefense)
  if (short(data.strike?.weapon)) {
    const { weapon, hit, maneuver, mastery, grantsNick } = data.strike
    state.strike = {
      weapon: short(weapon), hit: typeof hit === 'boolean' ? hit : null,
      ...(state.grid && validCell(state.grid, data.strike.targetCell) && { targetCell: data.strike.targetCell }),
      ...(['right', 'left'].includes(data.strike.hand) && { hand: data.strike.hand }),
      thrown: data.strike.thrown === true,
      maneuver: maneuver === true, mastery: mastery === true, grantsNick: grantsNick === true,
    }
  }
  for (const key of ['light', 'nickSources', 'fired', 'thrownLight']) {
    if (Array.isArray(data[key])) state[key] = data[key].map(short).filter(Boolean).slice(0, 20)
  }
  if (!data.nickSources) state.nickSources = [...state.light]
  if (short(data.ready?.trigger) && short(data.ready?.response) && !state.reaction) {
    state.ready = { trigger: short(data.ready.trigger), response: short(data.ready.response) }
  }
  if (Array.isArray(data.log)) {
    state.log = data.log.slice(-40).filter(row => typeof row?.id === 'string').map(row => ({
      id: short(row.id), name: short(row.name), detail: short(row.detail),
      ...(['right', 'left'].includes(row.hand) && { hand: row.hand }),
      ...(['melee', 'throw'].includes(row.mode) && { mode: row.mode }),
      ...(directions.includes(row.direction) && { direction: row.direction }),
      ...(typeof row.hit === 'boolean' && { hit: row.hit }),
      ...(valid(row.feet) && { feet: row.feet }), ...(valid(row.cost) && { cost: row.cost }),
    }))
  }
  return state
}

export function movement(c) {
  const turn = c.combat
  const prone = c.conditions.includes('prone')
  const immobilized = c.hp.current <= 0 || turn.stationary ||
    ['grappled', 'paralyzed', 'petrified', 'restrained', 'unconscious'].some(id => c.conditions.includes(id))
  const speed = immobilized ? 0 : Math.max(0, Math.floor(c.speed) - 5 * c.exhaustion)
  const total = speed * (1 + turn.dashes)
  const remaining = Math.max(0, total - turn.spent)
  const rate = 1 + Number(turn.difficult) + Number(prone)
  return { speed, total, remaining, rate, prone, difficult: turn.difficult, stand: Math.floor(speed / 2) }
}

// Keep temporary modifiers out of automatic AC, manual AC and level-ups.
export const combatArmorClass = c => c.ac + (c.combat?.defense ?? 0) + (c.combat?.evasive ?? 0)
