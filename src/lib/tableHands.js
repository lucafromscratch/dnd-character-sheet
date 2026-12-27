import { armorRounds, changeOutfit, isArmor, shieldSlot, wearing } from './tableArmor.js'
import { handSides } from './combatHands.js'
import { attacksLeft, fullAction } from './tableCounters.js'
import { carried, drop, freeHands, held, restoreObject } from './tableGear.js'
import { collectOther, inReach, offerGift } from './tableExchange.js'
import { unpack } from './tableWeapon.js'
import { incapacitated, pawn, updatePawn } from './tableEffects.js'
import { reach } from './tableMagic.js'

export function gripCost(s, p, weapon) {
  if (!s.round) return 'setup'
  if (weapon && s.weaponChange) return 'after'
  if (!s.interactionUsed) return 'interaction'
  if (weapon && !s.weaponBefore && attacksLeft(s, p)) return 'before'
  if (fullAction(s, p)) return 'action'
  return null
}

function changeArmor(s, p, { operation, slot, side }) {
  if (operation === 'cancelArmor') return p.changing ? updatePawn(s, p.id, { changing: null }) : null
  const item = p.load?.[slot]
  const don = operation === 'don'
  if (p.changing || p.rite || !Number.isInteger(slot) || !isArmor(item) || !item.qty ||
      wearing(p, slot) === don || (s.round && !fullAction(s, p))) return null
  if (item.kind === 'shield') {
    if (don && (shieldSlot(p) != null || !freeHands(p).includes(side))) return null
    if (!don) side = held(p, slot)[0]
  } else if (don && p.worn != null) return null
  const total = armorRounds(item, don)
  const next = s.round && total ? { changing: { slot, don, total, remaining: total } }
    : changeOutfit(p, slot, don, side)
  return updatePawn(s.round ? { ...s, actionsSpent: (s.actionsSpent ?? 0) + 1 } : s, p.id, next)
}

export function continueArmor(s) {
  const p = pawn(s, s.activeId)
  if (!p.changing) return s
  const { slot, don, remaining } = p.changing
  if (!p.hp || incapacitated(p) || !p.load?.[slot]?.qty || p.rite) return updatePawn(s, p.id, { changing: null })
  if (remaining === 1) return updatePawn(s, p.id, changeOutfit(p, slot, don))
  return updatePawn({ ...s, actionsSpent: 1 }, p.id, { changing: { ...p.changing, remaining: remaining - 1 } })
}

export function changeGrip(s, command) {
  const { id, side, slot, object, operation } = command
  const p = pawn(s, id)
  if (!p || s.finished || s.interrupt || p.out || (s.round && (s.activeId !== id ||
      p.cell == null || !p.hp || incapacitated(p)))) return null
  if (!object && ['don', 'doff', 'cancelArmor'].includes(operation)) return changeArmor(s, p, command)
  const ground = object && s.ground?.find(o => o.id === object)
  const owner = ground ? pawn(s, ground.owner) : p
  const index = ground ? ground.slot : slot
  const item = owner?.load?.[index]
  if (!Number.isInteger(index) || !item) return null
  if (operation === 'give' && !object) return offerGift(s, p, command, gripCost(s, p, false))
  if (isArmor(item) || item.kind === 'ammo') return null
  const cost = gripCost(s, p, !['return', 'keep'].includes(operation) && item.kind === 'weapon')
  if (!cost) return null
  let next
  if (object) {
    if (!ground || !s.round || !freeHands(p).length || !reach(s, p, ground.cell, 5)) return null
    if (operation === 'pickup' && handSides.includes(side)) {
      next = owner === p ? restoreObject(s, ground, side) : collectOther(s, p, owner, ground, side)
    } else if (operation === 'keep' && owner !== p) next = collectOther(s, p, owner, ground)
    else if (operation === 'return' && (owner === p || (!owner.out && inReach(s, p, owner)))) next = restoreObject(s, ground)
  } else {
    if (!handSides.includes(side)) return null
    const current = p.grip?.[side]
    if (operation === 'draw' && current == null && carried(p, index) > held(p, index).length) {
      next = updatePawn(s, id, { ...unpack(p, index), grip: { ...p.grip, [side]: index } })
    } else if (operation === 'drop' && current === index && s.round) {
      next = drop(s, p, index, side, p.cell)
    } else if (operation === 'stow' && current === index) {
      next = updatePawn(s, id, { grip: { ...p.grip, [side]: null } })
    }
  }
  if (!next) return null
  if (cost === 'action') return { ...next, actionsSpent: (s.actionsSpent ?? 0) + 1 }
  if (cost === 'after') return { ...next, weaponChange: false }
  if (cost === 'before') return { ...next, weaponBefore: true }
  return cost === 'interaction' ? { ...next, interactionUsed: true } : next
}
