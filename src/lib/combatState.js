// The counters saved on a sheet are per turn. Resource pools, spells and HP
// remain in their normal locations, including between encounters.
export function newTurn(turn = 1) {
  return {
    turn, waiting: false, action: false, surge: false, surgeUsed: false,
    bonus: false, reaction: false, ready: null, attacks: 0, light: [], extra: false,
    canSweep: false, slotUsed: false, spent: 0, dashes: 0, difficult: false,
    stationary: false, stoppedTarget: false, protecting: false, defense: 0, allyDefense: 0, log: [],
  }
}

const valid = n => Number.isSafeInteger(n) && n >= 0
const short = value => typeof value === 'string' ? value.slice(0, 250) : ''

export function normalizeCombat(data) {
  if (!valid(data?.turn) || !data.turn) return null
  const state = newTurn(data.turn)
  for (const [key, value] of Object.entries(state)) {
    if (typeof value === 'boolean') state[key] = data[key] === true
    if (typeof value === 'number' && valid(data[key])) state[key] = data[key]
  }
  state.attacks = Math.min(20, state.attacks)
  state.dashes = Math.min(3, state.dashes)
  state.defense = Math.min(12, state.defense)
  state.allyDefense = Math.min(12, state.allyDefense)
  if (Array.isArray(data.light)) state.light = data.light.filter(id => typeof id === 'string').slice(0, 20)
  if (short(data.ready?.trigger) && short(data.ready?.response) && !state.reaction) {
    state.ready = { trigger: short(data.ready.trigger), response: short(data.ready.response) }
  }
  if (Array.isArray(data.log)) {
    state.log = data.log.slice(-40).filter(row => typeof row?.id === 'string').map(row => ({
      id: short(row.id), name: short(row.name), detail: short(row.detail),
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
  return { speed, total, remaining, rate, prone, stand: Math.floor(speed / 2) }
}

// Keep temporary modifiers out of automatic AC, manual AC and level-ups.
export const combatArmorClass = c => c.ac + (c.combat?.defense ?? 0)
