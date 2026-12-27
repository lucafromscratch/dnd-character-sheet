import { putWeaponOnGround } from './combatSupplies.js'
import { bearing, gridDistance, offset } from './combatGround.js'
import { attackAt, targetLine } from './gridAttacks.js'
import { handSides } from './combatHands.js'

// Only mutate the working turn, patch and log entry. The caller publishes
// them together after validating the remaining costs of the action.
export function applyStrike(c, t, view, row, input, entry, patch) {
  const { id } = row
  let supply = row.supply
  let aim
  if (row.usesAttack || id === 'nick') {
    t.canPickUpAfter = (id === 'attack' || id === 'nick') && !t.pickedUpBefore
    t.pickedUpBefore = false
  }
  if (row.usesAttack) {
    if (!t.attacks) t.fired = []
    t.attacks = view.attackCount - 1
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
    if (input.map) {
      aim = targetLine(t.grid, input.map.cell)
      if (!aim || typeof input.hit !== 'boolean' ||
          attackAt(t.grid, aim, row, weapon, thrown, c.combat.strike?.targetCell).reason) return null
    }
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
      const position = aim?.delta ?? offset(input.landingFeet, input.direction)
      if (input.landingFeet !== undefined && !position) return null
      const result = putWeaponOnGround(c, weapon.throws[hand] ?? weapon.throwing, position)
      if (!result) return null
      Object.assign(patch, result.patch)
      patch.hands = { ...view.hands }
      if (hand) patch.hands[hand] = null
      t.thrownWeapons = result.thrownWeapons
      const count = weapon.throwing.remaining
      if (position) entry.feet = gridDistance(position)
      if (entry.feet) entry.direction = bearing(position)
      entry.detail = count + ' → ' + (count - 1)
      if (id === 'attack' && weapon.light) t.thrownLight = [...new Set([...t.thrownLight, selected])]
    } else supply = weapon?.supply
    if (input.hit !== undefined) entry.hit = input.hit
    const grantsNick = id === 'attack' && weapon?.nick && !t.nickSources.includes(selected)
    t.strike = {
      weapon: selected, ...(hand && { hand }), thrown, hit: input.hit ?? null, maneuver: id === 'riposte',
      ...(aim && { targetCell: aim.cell }),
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
  return { aim, supply }
}
