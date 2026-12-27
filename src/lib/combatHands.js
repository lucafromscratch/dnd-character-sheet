import { pickUpWeapon, putWeaponOnGround, thrownRecovery } from './combatSupplies.js'
import { approachPlan, inReach } from './combatGround.js'
import { gridPaths } from './battleGrid.js'

export const handSides = ['right', 'left']
export const handKey = (field, item) => field + '/' + item.id

// An explicit empty hand must stay empty, even if a stack has more copies.
// Older sheets only marked gear as equipped. Give the shield priority and
// leave the supporting hand free for a bow or for loading ammunition.
export function resolveHands(items, saved) {
  const hands = { right: null, left: null }
  const ready = items.filter(row => row.key && row.equipped)
  const shield = ready.find(row => row.shield)
  if (shield) hands[saved?.right === shield.key ? 'right' : 'left'] = shield.key
  const weapons = ready.filter(row => row.attack)
  if (saved) {
    for (const side of handSides) {
      if (hands[side]) continue
      const row = ready.find(r => (r.attack || r.heldObject) && r.key === saved[side])
      if (row && (row.item.qty ?? 1) > Object.values(hands).filter(key => key === row.key).length) {
        hands[side] = row.key
      }
    }
  } else {
    const first = (shield && weapons.find(row => !row.needsSupport)) || weapons[0]
    if (first) {
      hands.right = first.key
      if (!shield && !first.needsSupport) {
        const second = weapons.find(row => row !== first && !row.needsSupport)
        if (second) hands.left = second.key
        else if (first.light && first.item.qty > 1) hands.left = first.key
      }
    }
  }
  for (const row of items) {
    row.sides = handSides.filter(side => hands[side] === row.key)
  }
  return hands
}

// All four weapon interactions share the same opportunities. A shield
// always requires Utilize during combat, including when removing it.
export function addHandOptions(c, { items, hands, shield }, add, preview, move) {
  const t = c.combat
  const full = hands.right && hands.left
  const normal = t.canPickUpAfter ? 'after' : !t.interactionUsed ? 'interaction'
    : t.attacks && !t.pickedUpBefore ? 'before' : 'action'
  function offer(operation, key, source, side) {
    const pickup = operation === 'pickup' ? source : null
    const timing = preview ? 'setup' : source.shield ? 'shield' : normal
    const paid = timing === 'action' || timing === 'shield'
    const group = timing === 'after' ? 'followUp' : paid ? 'action' : 'special'
    add(operation + '/' + key, group, {
      operation, timing, side, pickup, handItem: pickup ? null : source,
      name: pickup ? pickup.name : source.item.name,
      canStartAttack: timing === 'action' && !t.attacks,
      reason: !side && full ? 'handsFull' : '',
    })
  }
  for (const row of items) {
    if (!row.key) continue
    for (const side of row.sides) {
      offer('stow', side + '/' + row.key, row, side)
      if (!preview && !row.shield) offer('drop', side + '/' + row.key, row, side)
    }
    if ((row.item.qty ?? 1) > row.sides.length && !(row.shield && shield)) {
      offer('draw', row.key, row)
    }
  }
  const ground = []
  const paths = t.grid && t.thrownWeapons.length ? gridPaths(t.grid, move) : null
  for (const row of thrownRecovery(c)) {
    let first = true
    for (const source of row.sources) {
      const location = { source, name: row.name, ...approachPlan(source, move, t.grid, paths) }
      ground.push(location)
      if (!inReach(source, t.grid)) continue
      const key = first ? row.ref : row.ref + '/' + source.groundId
      first = false
      location.pickupId = 'pickup/' + key
      offer('pickup', key, { ...row, sources: [source], used: source.used, location })
    }
  }
  return ground
}

function payForChange(t, row, payment, attackCount) {
  if (row.timing === 'action' || row.timing === 'shield') {
    if (payment === 'attack' && row.canStartAttack) {
      t.attacks = attackCount
      t.fired = []
      t.pickedUpBefore = true
    } else if (payment !== 'use') return false
  } else if (row.timing === 'after') t.canPickUpAfter = false
  else if (row.timing === 'before') t.pickedUpBefore = true
  else if (row.timing === 'interaction') t.interactionUsed = true
  return true
}

export function changeHand(c, t, view, row, input, entry) {
  const hands = { ...view.hands }
  const source = row.handItem
  const preferred = source?.shield ? 'left' : 'right'
  const side = row.side ?? input.hand ?? (!hands[preferred] ? preferred : handSides.find(s => !hands[s]))
  if (!handSides.includes(side) || (input.hand != null && input.hand !== side)) return null
  if (row.side ? hands[side] !== source.key : hands[side]) return null
  if (!payForChange(t, row, input.payment, view.attackCount)) return null
  entry.id = row.operation
  entry.hand = side
  if (row.pickup) {
    if (input.groundId != null && input.groundId !== row.pickup.location.source.groundId) return null
    const result = pickUpWeapon(c, row.pickup)
    if (!result) return null
    t.thrownWeapons = result.thrownWeapons
    hands[side] = handKey('equipment', result.item)
    entry.detail = row.pickup.current + ' → ' + (row.pickup.current + 1)
    return { hands, equipment: result.equipment }
  }
  const { field, item, key } = source
  hands[side] = row.side ? null : key
  if (row.operation === 'drop') {
    const result = putWeaponOnGround(c, { item, remaining: item.qty ?? 1, standalone: field === 'attacks',
      ref: source.weaponRef })
    if (!result) return null
    t.thrownWeapons = result.thrownWeapons
    if (source.attack && t.strike?.hand === side && t.light.includes(t.strike.weapon) && t.strike.weapon === source.attack.id) {
      t.thrownLight = [...new Set([...t.thrownLight, t.strike.weapon])]
    }
    entry.detail = (item.qty ?? 1) + ' → ' + ((item.qty ?? 1) - 1)
    return { ...result.patch, hands }
  }
  const equipped = Object.values(hands).includes(key)
  const patch = { hands }
  if (equipped !== source.equipped) {
    patch[field] = c[field].map(i => i === item ? { ...i, equipped } : i)
  }
  return patch
}
