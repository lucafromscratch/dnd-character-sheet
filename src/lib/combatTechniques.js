import { getRecord } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { proficiencyBonus, totalLevel } from './dndCalc.js'

export const superiority = 'battle_master__combat_superiority'

// Only the timing and costs are local. Names, descriptions, known techniques
// and superiority dice come from the character and the active catalogs.
const timings = {
  bonus: ['lunging_attack', 'feinting_attack', 'rally', 'evasive_footwork'],
  reaction: ['parry', 'riposte'],
  action: ['commanders_strike'],
  followUp: [
    'goading_attack', 'maneuvering_attack', 'sweeping_attack', 'pushing_attack', 'disarming_attack',
    'menacing_attack', 'precision_attack', 'trip_attack', 'distracting_strike',
  ],
  special: ['ambush', 'commanding_presence', 'bait_and_switch', 'tactical_assessment'],
}

function maneuverId(key) {
  return key === 'bait_and_switch' ? 'swap' : key === 'sweeping_attack' ? 'sweep' : key
}

export function validManeuver({ id, group }) {
  return Object.hasOwn(timings, group) && timings[group].some(key => maneuverId(key) === id)
}

export function addManeuvers(c, add, dice, move, melee, relentless) {
  if (!dice) return
  const t = c.combat
  const strike = t.strike
  const selected = c.featureChoices[dice.id] ?? []
  if (!Array.isArray(selected)) return
  const choices = new Map(selected.filter(id => typeof id === 'string').map(id => [baseId(id), id]))
  for (const [group, ids] of Object.entries(timings)) {
    for (const key of ids) {
      const rule = getRecord('maneuvers', choices.get(key))
      if (!rule) continue
      const id = maneuverId(key)
      const row = {
        pool: dice.id, die: Number(dice.die.slice(1)), relentless: relentless && !t.relentless,
        reference: { type: 'rule', id: rule.id }, description: rule.description,
      }
      // Keep old action IDs and translated log entries readable across saves.
      if (!['swap', 'sweep', 'riposte'].includes(id)) row.name = rule.name
      if (group === 'followUp') {
        row.offTurn = true
        if (strike?.maneuver) row.reason = 'maneuverUsed'
        else if (id === 'sweep') row.reason = t.canSweep ? '' : 'needsMeleeHit'
        else if (id === 'precision_attack') row.reason = strike?.hit === false ? '' : 'needsMiss'
        else if (!strike?.hit) row.reason = 'needsHit'
      }
      if (group === 'special' && id !== 'swap') row.offTurn = true
      if (id === 'swap' && move.remaining < 5) row.reason = 'noMove'
      if (id === 'riposte') Object.assign(row, { weapons: melee, unarmed: true })
      if (id === 'commanders_strike') row.usesAttack = true
      add(id, group, row)
    }
  }
}

export function addMasteries(c, add, weapons, tacticalMaster) {
  const { strike, cleaved } = c.combat
  if (!strike || strike.mastery || strike.hit == null) return
  const weapon = weapons.find(w => w.id === strike.weapon)
  if (!weapon?.masteryId) return
  const choices = new Set([baseId(weapon.masteryId)])
  if (tacticalMaster) for (const id of ['push', 'sap', 'slow']) choices.add(id)
  for (const id of choices) {
    // Nick is resolved alongside the Light property, never as a second use.
    if (id === 'nick') continue
    const triggered = id === 'graze' ? !strike.hit : strike.hit
    if (!triggered) continue
    const rule = getRecord('masteryRules', id === baseId(weapon.masteryId) ? weapon.masteryId : id)
    if (!rule) continue
    const row = {
      reference: { type: 'rule', id: rule.id }, name: rule.name, description: rule.description,
      mastery: id, weaponName: weapon.name, offTurn: true,
    }
    if (id === 'cleave') {
      if (cleaved || strike.thrown || !weapon.melee) continue
      row.weapons = [weapon]
    }
    if (id === 'topple') row.dc = 8 + weapon.mod + proficiencyBonus(totalLevel(c))
    if (id === 'graze') row.damage = Math.max(0, weapon.mod)
    add('mastery/' + id, 'followUp', row)
  }
}
