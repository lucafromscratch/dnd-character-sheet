import { v4 as uuid } from 'uuid'
import { cellAt, difficult, gridPaths, impassable, normalizeGrid, rows, validCell } from './battleGrid.js'
import { addEffect, attackRoll, changeHealth, endEffects, endFocus, has, incapacitated, pawn,
  removeEffects, savingThrow, speedOf, startEffects, startTurn, takeDamage } from './tableEffects.js'
import { lifeOf, normalizeLife, stabilized, tracksDeath } from './tableLife.js'
import { returnToLife } from './tableRevival.js'
import { untrained } from './tableArmor.js'
import { continueArmor } from './tableHands.js'
import { continueRite } from './tableMagic.js'
import { integer, modes, side, sizes, validCreature } from './creatures.js'
import { prepareRoll, resolveRoll } from './dice.js'
import { targetLine } from './gridAttacks.js'
import { guardian, manualReaction, opportunity } from './tableReactions.js'
import { conditionImmune, damageTypes } from './tableDamage.js'
import { fullAction } from './tableCounters.js'
import { counterLimit, fallen, restoreObject, trimGrip, weaponReady } from './tableGear.js'

export function newEncounter(name, template) {
  const grid = normalizeGrid(template)
  if (!name.trim() || !grid) return null
  return { name: name.trim(), grid, participants: [], round: 0, activeId: null, acted: [], spent: 0, finished: false }
}

export const activeOf = s => s.participants.find(p => p.id === s.activeId)
export const eligible = p => p.cell != null && !p.out && (p.hp > 0 || tracksDeath(p) && lifeOf(p) !== 'dead')
const someoneDying = s => s.participants.some(p => eligible(p) && lifeOf(p) === 'dying')
export const canWaitForRite = s => !!(activeOf(s)?.rite && !s.interrupt && !s.finished &&
  eligible(activeOf(s)) && !someoneDying(s))
export const canWaitForArmor = s => !!(activeOf(s)?.changing && !s.interrupt && !s.finished &&
  eligible(activeOf(s)) && !someoneDying(s))
export const ready = s => s.participants.some(eligible) && s.participants.every(p =>
  p.out || (validCell(s.grid, p.cell) && Number.isInteger(p.initiative)))

export function footprint(grid, p, cell = p.cell) {
  if (!validCell(grid, cell)) return []
  const result = []
  const length = side(p)
  for (let y = 0; y < length; y++) {
    for (let x = 0; x < length; x++) {
      const i = cellAt(grid, cell % grid.size + x, Math.floor(cell / grid.size) + y)
      if (i === null) return []
      result.push(i)
    }
  }
  return result
}

export function occupants(s, exceptId) {
  const taken = new Map()
  for (const p of s.participants) {
    if (p.id === exceptId) continue
    for (const cell of footprint(s.grid, p)) taken.set(cell, p)
  }
  return taken
}

export function canPlace(s, p, cell) {
  const cells = footprint(s.grid, p, cell)
  const taken = occupants(s, p.id)
  return cells.length > 0 && cells.every(i => !impassable(s.grid.tiles[i]) && !taken.has(i))
}

// Search the possible top-left anchors of the whole token. Traversal and
// ending a move differ: an ally's space can be crossed but not occupied.
function fearDistance(grid, p, source, cell) {
  const dx = cell % grid.size - source.cell % grid.size
  const dy = Math.floor(cell / grid.size) - Math.floor(source.cell / grid.size)
  return Math.max(0, dx - side(source) + 1, dy - side(source) + 1, -dx - side(p) + 1, -dy - side(p) + 1)
}

export function encounterPaths(s) {
  const p = activeOf(s)
  if (!p || !eligible(p) || !p.hp || !speedOf(p) || s.finished || s.interrupt) return new Map()
  const grid = s.grid
  const taken = occupants(s, p.id)
  const tiles = {}
  const occupied = new Set()
  const rough = new Set((s.zones ?? []).filter(z => ['grease', 'entangle', 'spikes'].includes(z.key)).flatMap(z => z.cells))
  for (let i = 0; i < grid.size * rows(grid); i++) {
    const cells = footprint(grid, p, i)
    if (!cells.length) tiles[i] = 'wall'
    for (const cell of cells) {
      const other = taken.get(cell)
      if (other) occupied.add(i)
      const ally = other && (other.team === 'monster') === (p.team === 'monster')
      const enemy = other && !ally && other.size !== 'tiny'
      if (impassable(grid.tiles[cell]) || (enemy && other.hp > 0 &&
          Math.abs(sizes.indexOf(other.size) - sizes.indexOf(p.size)) < 2)) {
        tiles[i] = 'wall'
        break
      }
      if (difficult(grid.tiles[cell]) || enemy || rough.has(cell)) tiles[i] = 'rough'
    }
  }
  const threats = (p.effects ?? []).filter(e => e.key === 'frightened')
    .map(e => pawn(s, e.source)).filter(source => source?.cell != null && !source.out)
  const canStep = threats.length ? (from, to) => threats.every(source =>
    fearDistance(grid, p, source, to) >= fearDistance(grid, p, source, from)) : null
  const paths = gridPaths({ ...grid, actor: p.cell, tiles }, { rate: has(p, 'prone') ? 2 : 1, canStep })
  for (const cell of occupied) paths.delete(cell)
  return paths
}

const replace = (s, id, patch) => ({ ...s, participants: s.participants.map(p => p.id === id ? { ...p, ...patch } : p) })
const sorted = participants => [...participants].sort((a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity))

export const initiativeMode = p => !untrained(p) ? p.mode : p.mode === 'advantage' ? 'normal' : 'disadvantage'

function rolled(p, random) {
  const result = resolveRoll(prepareRoll({ formula: '1d20', bonus: p.bonus, mode: initiativeMode(p) }), null, random)
  return { initiative: result.total, roll: result.dice.map(d => d.value) }
}

function add(s, creature, count, random) {
  if (!validCreature(creature) || !integer(count, 1, 50)) return null
  if (creature.sheetId && (count !== 1 || s.participants.some(p => p.sheetId === creature.sheetId))) return null
  const group = uuid()
  const initial = s.round ? rolled(creature, random) : { initiative: null, roll: [] }
  const start = Math.max(0, ...s.participants.map(p => p.number)) + 1
  const additions = Array.from({ length: count }, (_, i) => normalizeLife({
    ...creature, name: creature.name.trim() + (count > 1 ? ' ' + (i + 1) : ''),
    id: uuid(), number: start + i, cell: null, out: false,
    group: creature.team === 'monster' ? group : uuid(), ...initial,
  }, s.round, random))
  const participants = [...s.participants, ...additions]
  if (!s.round) return { ...s, participants }
  // Reinforcements above the active score enter at the next round.
  const acted = initial.initiative > activeOf(s).initiative ? [...s.acted, ...additions.map(p => p.id)] : s.acted
  return { ...s, participants: sorted(participants), acted }
}

// Remember who already acted, not a cursor into a list that the GM can
// reorder mid-round. Skipped turns remain skipped until the following round.
function advance(s, random) {
  if (s.activeId) s = endEffects(s, random, footprint(s.grid, activeOf(s)))
  const acted = new Set(s.acted)
  if (s.activeId) acted.add(s.activeId)
  let round = s.round || 1
  for (let pass = 0; pass < 2; pass++) {
    for (const p of s.participants) {
      if (acted.has(p.id)) continue
      if (eligible(p)) return continueRite(continueArmor(startTurn({ ...s, activeId: p.id, spent: 0, attacksUsed: 0, round, acted: [...acted],
        bonusUsed: false, actionsSpent: 0, reactionUsed: false, slotUsed: false, surged: false,
        cleaved: false, nicked: false, lightAttack: null, follow: null, relentlessUsed: false,
        disengaged: false, reactionLog: [], reductionUsed: [], interactionUsed: false,
        weaponBefore: false, weaponChange: false, tradeResult: null }, random)), random)
      // Skipping a defeated monster must not freeze the spells it cast.
      s = startEffects(s, p.id, round, true)
      acted.add(p.id)
    }
    round++
    acted.clear()
  }
  return null
}

export function encounterChange(s, type, input = {}, random = Math.random) {
  if (s.finished || s.interrupt) return null
  const { id, cell } = input
  const p = s.participants.find(row => row.id === id)
  if (type === 'add') return add(s, input.creature, input.count ?? 1, random)
  if (type === 'start') {
    if (s.round || !ready(s)) return null
    const setup = { ...s, round: 1, participants: sorted(s.participants) }
    return advance(s.participants.reduce((state, row) => fallen(state, row.id, true), setup), random)
  }
  if (type === 'finish') {
    if (!s.round) return null
    for (const actor of s.participants) if (actor.rite) s = endFocus(s, actor.id)
    for (const item of s.ground ?? []) if (input.recover?.includes(item.id)) s = restoreObject(s, item)
    return { ...s, finished: true, participants: s.participants.map(p => p.changing ? { ...p, changing: null } : p) }
  }
  if (type === 'waitForRite' || type === 'waitForArmor') {
    const armor = type === 'waitForArmor'
    if (id !== s.activeId || !(armor ? canWaitForArmor(s) : canWaitForRite(s))) return null
    // The GM has confirmed that everybody passes. Use real turn boundaries
    // so conditions, other spells and recovery timers keep their durations.
    const until = s.round + (armor ? p.changing.remaining : p.focus.casting)
    do {
      s = advance(s, random)
    } while (s && !s.interrupt && !someoneDying(s) && pawn(s, id)?.[armor ? 'changing' : 'rite'] && s.round <= until)
    return s
  }
  if (type === 'roll') {
    if (s.round || (id && !p)) return null
    const results = new Map()
    const participants = s.participants.map(row => {
      if (p ? row.group !== p.group : row.initiative != null) return row
      if (!results.has(row.group)) results.set(row.group, rolled(row, random))
      return { ...row, ...results.get(row.group) }
    })
    return results.size ? { ...s, participants: sorted(participants) } : null
  }
  if (!p) return null
  switch (type) {
    case 'promptReaction': return manualReaction(s, id)
    case 'disengage': {
      if (id !== s.activeId || !eligible(p) || !p.hp || s.disengaged || incapacitated(p)) return null
      if (input.bonus ? !p.reactions?.quick || s.bonusUsed : !fullAction(s, p)) return null
      const next = { ...s, disengaged: true, ...(input.bonus ? { bonusUsed: true } :
        { actionsSpent: (s.actionsSpent ?? 0) + 1 }) }
      return guardian(next, p) ?? next
    }
    case 'place':
      if (!canPlace(s, p, cell) || p.cell === cell) return null
      return fallen(replace(s, id, { cell }), id)
    case 'move': {
      if (s.activeId !== id || p.cell !== input.from) return null
      const path = encounterPaths(s).get(cell)
      if (!path?.cost || s.spent + path.cost > speedOf(p)) return null
      const steps = []
      for (let step = path; step.prev; step = step.prev) steps.unshift({ cell: step.cell, cost: step.cost - step.prev.cost })
      return travel({ ...s, checks: [] }, { type: 'walk', steps, ignored: [], results: [], lastFree: p.cell }, random)
    }
    case 'stand': {
      const cost = Math.floor(speedOf(p) / 2)
      if (s.activeId !== id || !p.hp || !cost || !has(p, 'prone') || cost + s.spent > speedOf(p)) return null
      return { ...replace(s, id, { effects: p.effects.filter(e => e.key !== 'prone') }), spent: s.spent + cost }
    }
    case 'releaseFocus': return p.focus ? endFocus(s, id) : null
    case 'clearEffect': return p.effects?.[input.index] && (p.hp || p.effects[input.index].key !== 'prone')
      ? replace(s, id, { effects: p.effects.filter((_, i) => i !== input.index) }) : null
    case 'clearZone': return s.zones?.[input.index]
      ? { ...s, zones: s.zones.filter((_, i) => i !== input.index) } : null
    case 'edit': {
      const c = input.creature
      if (!validCreature(c) || (p.cell !== null && !canPlace(s, { ...c, id }, p.cell))) return null
      if (c.sheetId && s.participants.some(other => other !== p && other.sheetId === c.sheetId)) return null
      // Equipment on the ground still points to the old profile's slots.
      if (input.replaceProfile && (p.changing || p.rite || s.ground?.some(item => item.owner === id))) return null
      const split = c.bonus !== p.bonus || c.mode !== p.mode || c.team !== p.team
      const effects = (c.effects ?? p.effects ?? []).filter(e => !conditionImmune(c, e.key))
      if (s.round && lifeOf(p) === 'dead' && c.hp) return null
      const updated = normalizeLife({ ...(input.replaceProfile ? {} : p), ...c, effects, id, number: p.number, cell: p.cell, out: p.out,
        initiative: p.initiative, roll: split ? [] : p.roll, group: split ? uuid() : p.group }, s.round, random)
      if (updated.counters?.some((row, i) => !integer(row.remaining, 0, counterLimit(updated, i, s.ground)))) return null
      if (!updated.hp) updated.effects = updated.effects.filter(e => e.key !== 'rage')
      const edited = { ...s, participants: s.participants.map(row => row === p ? trimGrip(updated) : row) }
      const endConcentration = p.focus && (c.hp === 0 || input.replaceProfile)
      return fallen(endConcentration ? endFocus(edited, id) : edited, id)
    }
    case 'remove': {
      const clean = removeEffects(endFocus(s, id), e => e.source === id && e.key !== 'prone')
      const next = { ...clean, ground: clean.ground?.filter(o => o.owner !== id), participants: clean.participants.filter(row => row.id !== id),
        acted: s.acted.filter(done => done !== id), zones: clean.zones.filter(z => z.source !== id) }
      return s.activeId === id ? advance({ ...next, activeId: null }, random) : next
    }
    case 'out': {
      if (!p.out || !s.round || p.initiative != null) return replace(s, id, { out: !p.out, changing: null })
      const result = rolled(p, random)
      const next = replace(s, id, { ...result, out: false })
      return { ...next, participants: sorted(next.participants) }
    }
    case 'stabilize': return lifeOf(p) === 'dying' ? replace(s, id, stabilized(p, s.round, random)) : null
    case 'revive': {
      if (lifeOf(p) !== 'dead' || !integer(input.amount, 1, p.maxHp)) return null
      const revived = returnToLife(p, input.amount, s.round)
      return { ...s, participants: s.participants.map(row => row === p ? revived : row) }
    }
    case 'health': {
      if (!integer(input.amount, -99999, 99999) || !input.amount || lifeOf(p) === 'dead') return null
      if (input.amount > 0 && has(p, 'chill')) return null
      if (input.amount < 0 && input.damageType) {
        if (!damageTypes.includes(input.damageType)) return null
        const row = { name: p.name, critical: input.critical === true }
        return takeDamage({ ...s, checks: [], lastPower: { actor: p.name, manualDamage: true, rows: [row] } },
          id, [{ amount: -input.amount, type: input.damageType }], row, random)
      }
      return changeHealth({ ...s, checks: [] }, id, input.amount, random, input.critical === true)
    }
    case 'initiative': {
      if (!integer(input.value, -999, 999)) return null
      const participants = s.participants.map(row => row.group === p.group
        ? { ...row, initiative: input.value, roll: [] } : row)
      return { ...s, participants: sorted(participants) }
    }
    case 'tie': {
      if (p.initiative == null || ![-1, 1].includes(input.direction)) return null
      const participants = [...s.participants]
      const at = participants.indexOf(p)
      const other = at + input.direction
      if (participants[other]?.initiative !== p.initiative) return null
      participants[at] = participants[other]
      participants[other] = p
      return { ...s, participants }
    }
    case 'next': return s.activeId === id ? advance(s, random) : null
    default: return null
  }
}

// Check all pairs for large tokens. A clear ray can leave from any occupied
// square, and a ranged attack uses the closest visible part of the target.
export function encounterTarget(s, id) {
  const p = activeOf(s)
  const target = s.participants.find(row => row.id === id)
  if (s.finished || !p?.hp || !eligible(p) || !target || target === p || lifeOf(target) === 'dead') return null
  let best = null
  for (const actor of footprint(s.grid, p)) {
    for (const cell of footprint(s.grid, target)) {
      const line = targetLine({ ...s.grid, actor }, cell)
      if (line && !line.blocked && (!best || line.feet < best.feet)) best = line
    }
  }
  return best
}

export function rollAttack(s, id, index, mode, random = Math.random) {
  const p = activeOf(s)
  const attack = p?.attacks[index]
  const line = encounterTarget(s, id)
  if (!attack || !weaponReady(p, attack) || !line || line.feet > attack.long || !modes.includes(mode) || incapacitated(p)) return null
  const target = s.participants.find(row => row.id === id)
  return attackRoll(p, target, attack, line.feet, mode, random)
}

// Walking and forced movement cross the same hazards. A teleport only
// triggers entry effects at the destination, never damage along the way.
export function enterCell(s, id, cell, random, results, teleport = false) {
  const before = pawn(s, id)
  let next = replace(s, id, { cell })
  const cells = footprint(s.grid, before, cell)
  for (const zone of s.zones ?? []) {
    if (!next.zones.includes(zone) || !cells.some(i => zone.cells.includes(i))) continue
    const current = pawn(next, id)
    if (zone.key === 'spikes' && !teleport) {
      const amount = resolveRoll(prepareRoll({ formula: '2d4' }), null, random).total
      const hit = { name: current.name }
      next = takeDamage(next, id, [{ amount, type: 'piercing' }], hit, random)
      results.push(hit)
    } else if (zone.key === 'grease' && !has(current, 'prone') &&
        !footprint(s.grid, before).some(i => zone.cells.includes(i))) {
      const save = savingThrow(current, 'dex', zone.dc, random)
      results.push({ name: current.name, save })
      if (!save.success) next = addEffect(next, id, { key: 'prone', source: zone.source })
    }
  }
  return next
}

export function travel(s, resume, random) {
  let next = s
  const results = [...resume.results]
  let { lastFree, ignored } = resume
  for (const [i, step] of resume.steps.entries()) {
    const { cell, cost } = step
    const before = activeOf(next)
    if (!before.hp || next.spent + cost > speedOf(before)) break
    const paused = opportunity(next, before, cell,
      { type: 'walk', steps: resume.steps.slice(i), ignored, results, lastFree })
    if (paused) return paused
    ignored = []
    next = { ...next, spent: next.spent + cost }
    if (canPlace(next, before, cell)) lastFree = cell
    next = enterCell(next, before.id, cell, random, results)
    if (!has(before, 'prone') && has(activeOf(next), 'prone')) break
  }
  const p = activeOf(next)
  if (lastFree !== p.cell) next = replace(next, p.id, { cell: lastFree })
  return results.length ? { ...next, lastPower: { actor: p.name, rows: results } } : next
}
