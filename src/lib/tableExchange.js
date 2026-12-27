import { v4 as uuid } from 'uuid'
import { handSides } from './combatHands.js'
import { baseId } from './data/sourceIndex.js'
import { isArmor, standardShield, wearing } from './tableArmor.js'
import { carried, freeHands, held, quantity, refreshAmmo } from './tableGear.js'
import { equipWeapon, manualSpec, unpack } from './tableWeapon.js'
import { incapacitated, pawn } from './tableEffects.js'
import { footprint } from './encounter.js'
import { reach } from './tableMagic.js'
import { fullAction } from './tableCounters.js'

export function inReach(s, actor, target) {
  return target && footprint(s.grid, target).some(cell => reach(s, actor, cell, 5))
}

export function canGive(s, actor, target) {
  return !!(s.round && !s.finished && actor && target && actor !== target && actor.id === s.activeId &&
    [actor, target].every(p => p.hp && !p.out && !incapacitated(p)) && inReach(s, actor, target))
}

// A held copy and the rest of the same stack are separate choices. Giving
// something from the pack must never silently remove the copy in the hand.
export function gifts(p) {
  const choices = []
  for (const [slot, item] of (p.load ?? []).entries()) {
    if (isArmor(item)) {
      const reserved = wearing(p, slot) || p.changing?.slot === slot
      const max = item.qty - Number(reserved)
      if (max > 0 && freeHands(p).length) choices.push({ slot, item, max })
      continue
    }
    const hands = held(p, slot)
    for (const side of hands) choices.push({ slot, side, item, max: 1 })
    const max = carried(p, slot) - hands.length
    if (max > 0 && freeHands(p).length) choices.push({ slot, item, max })
  }
  return choices
}

function describe(p, slot, side, amount, ground) {
  const item = p.load?.[slot]
  if (!item || (ground && isArmor(item))) return
  const counter = p.counters?.[item.counter]
  const units = ground?.units ?? (counter?.effect === 'kit' ? (amount - 1) * 10 + (counter.remaining % 10 || 10) : amount)
  // Only public pawn/slot coordinates travel with the object. These point
  // back to the original stack even after a throw or several handovers.
  const origin = item.origin ?? { id: p.id, slot }
  return { slot, side, amount, item, origin, counter, units, ground }
}

function giveUp(p, gift) {
  const { slot, side, amount, item, counter, units, ground } = gift
  let next = ground ? p : quantity(p, slot, -amount, units)
  if (side) next = { ...next, grip: { ...p.grip, [side]: null } }
  if (counter) next = { ...next, counters: next.counters.map((c, i) => i === item.counter
    ? { ...c, sent: (c.sent ?? 0) + units } : c) }
  return next
}

function receive(p, giver, gift, side) {
  const { item, units, origin, amount, counter } = gift
  if (isArmor(item)) side = undefined
  if (side && (!handSides.includes(side) || !freeHands(p).includes(side) || item.kind === 'ammo')) return
  const grip = p.grip ?? { right: null, left: null }
  const home = origin.id === p.id && p.load?.[origin.slot]
  const original = p.counters?.[home?.counter]
  // Partial kits must stay separate. Two half-used kits still occupy two
  // places in the backpack and may later go to two different people.
  if (home && !(original?.effect === 'kit' && original.remaining % 10 && units % 10)) {
    const next = unpack(quantity(p, origin.slot, amount, units), origin.slot)
    if (original) {
      if (!(original.sent >= units)) return
      next.counters = next.counters.map((c, i) => i === home.counter ? { ...c, sent: original.sent - units } : c)
    }
    if (side) next.grip = { ...grip, [side]: origin.slot }
    return next
  }

  const slot = p.load?.length ?? 0
  let next = { ...p, grip: side ? { ...grip, [side]: slot } : grip, load: p.load ?? [], counters: p.counters ?? [] }
  // Start a distinct incoming stack. A homonymous local or enchanted item
  // must not be overwritten. Indexes of pre-existing powers stay stable.
  let incoming = { name: item.name, kind: item.kind, qty: amount, weight: item.weight ?? 0,
    ...(isArmor(item) && { armor: item.armor ?? standardShield }),
    receipt: uuid(), origin, ...(item.ref && { ref: item.ref }) }
  if (counter) {
    incoming.counter = next.counters.length
    const { type, effect, cost, name, material, value } = counter
    next.counters = [...next.counters, { type, effect, cost, name, total: units, remaining: units,
      ...(effect === 'component' && { material, value }) }]
  }
  if (item.kind === 'weapon') {
    const source = giver.attacks.find(a => a.weapon === item.weapon)
    const spec = item.spec ?? manualSpec(source)
    if (!spec) return
    const weapon = equipWeapon(next, { ...incoming, spec }, source)
    next.attacks = weapon.attacks
    incoming = weapon.item
  }
  next.load = [...next.load, incoming]
  return incoming.kind === 'ammo' ? refreshAmmo(next, baseId(incoming.ref)) : next
}

export function collectOther(s, actor, owner, ground, side) {
  const gift = describe(owner, ground.slot, null, 1, ground)
  if (!gift) return null
  const received = receive(actor, owner, gift, side)
  if (!received) return null
  const source = giveUp(owner, gift)
  return { ...s, ground: s.ground.filter(o => o.id !== ground.id),
    participants: s.participants.map(p => p === actor ? received : p === owner ? source : p) }
}

function offered(p, { slot, side, amount }) {
  const choice = gifts(p).find(o => o.slot === slot && o.side === side)
  if (!choice || !Number.isSafeInteger(amount) || amount < 1 || amount > choice.max) return
  return describe(p, slot, side, amount)
}

function summary(gift) {
  return { name: gift.item.name, amount: gift.amount,
    ...(isArmor(gift.item) && { armor: gift.item.armor ?? standardShield }), ...(gift.counter?.effect === 'kit' && { charges: gift.units }),
    ...(gift.counter?.effect === 'component' && { value: gift.counter.value }) }
}

export function offerGift(s, actor, { target, slot, side, amount = 1 }, cost) {
  const other = pawn(s, target)
  if (s.interrupt || !cost || !canGive(s, actor, other)) return null
  const gift = offered(actor, { slot, side, amount })
  if (!gift) return null
  const options = [{ key: 'pack' }]
  if (gift.item.kind !== 'ammo' && amount === 1) {
    if (!isArmor(gift.item)) {
      for (const hand of freeHands(other)) options.push({ key: 'hand', side: hand })
    }
    // An optional two-way exchange uses a second object interaction.
    // The original giver must confirm the counteroffer before either debit.
    if (cost === 'interaction' && fullAction(s, actor)) {
      for (const row of gifts(other)) {
        if (row.side || isArmor(row.item)) options.push({ key: 'swap', slot: row.slot, side: row.side, name: row.item.name })
      }
    }
  }
  const resume = { id: actor.id, target, slot, side, amount, cost }
  return { ...s, tradeResult: null, interrupt: { id: other.id, source: actor.id, trigger: 'gift', options, resume, gift: summary(gift) } }
}

export function answerGift(s, id, index) {
  const prompt = s.interrupt
  if (prompt?.trigger !== 'gift' || id !== prompt.id || !Number.isInteger(index)) return null
  const { resume } = prompt
  const actor = pawn(s, resume.id)
  const other = pawn(s, resume.target)
  if (!canGive(s, actor, other)) return null
  const tradeResult = { from: actor.id, to: other.id, accepted: index !== -1,
    gift: prompt.exchange ?? prompt.gift, back: prompt.exchange && prompt.gift }
  if (index === -1) return { ...s, interrupt: null, tradeResult }
  const option = prompt.options[index]
  const gift = offered(actor, resume)
  if (!option || !gift) return null
  if (option.key === 'swap') {
    const back = { slot: option.slot ?? other.grip[option.side], side: option.side, amount: 1 }
    const counter = offered(other, back)
    if (!counter) return null
    return { ...s, interrupt: { id: actor.id, source: other.id, trigger: 'gift',
      gift: summary(counter), exchange: summary(gift), options: [{ key: 'confirm' }], resume: { ...resume, back } } }
  }
  const counter = resume.back && offered(other, resume.back)
  if (resume.back && !counter) return null
  let from = giveUp(actor, gift)
  const to = receive(counter ? giveUp(other, counter) : other, actor, gift, counter?.side ?? option.side)
  if (counter) from = receive(from, other, counter, gift.side ?? freeHands(from)[0])
  if (!from || !to) return null
  const action = counter || resume.cost === 'action'
  return { ...s, interrupt: null, interactionUsed: true, tradeResult,
    ...(action && { actionsSpent: (s.actionsSpent ?? 0) + 1 }),
    participants: s.participants.map(p => p === actor ? from : p === other ? to : p) }
}
