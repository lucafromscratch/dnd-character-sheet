import { v4 as uuid } from 'uuid'
import { handKey, handSides } from './combatHands.js'
import { baseId } from './data/sourceIndex.js'
import { lifeOf } from './tableLife.js'
import { ammoIds, weaponSpec, weaponTraining } from './tableWeapon.js'
import { armorProfile } from './armorClass.js'
import { armorSpec } from './tableArmor.js'
import { findItem } from './dataAccess.js'
import { abilityMod, getAttackBonus } from './dndCalc.js'

// Only indexes leave the owner. Never use a backpack ID as a wire key.
export function gearProfile(c, view, weapons, sources) {
  const grip = { right: null, left: null }
  const load = []
  let worn = null
  sources.load = []
  const rows = [...view.equipment].sort((a, b) => Number(b.equipped) - Number(a.equipped))
  for (const row of rows) {
    if ((row.item.qty ?? 1) <= 0 ||
        (!row.equipped && row.field === 'attacks')) continue
    const { item, field } = row
    const ammo = ammoIds.includes(baseId(item.ref))
    const match = row.equipped && row.attack && weapons.find(w => w.matches.includes(row))
    const spec = row.attack && weaponSpec(row)
    // Keep an edited attack with its owner, outside the transferable spec.
    const personal = spec && !row.equipped && c.attacks.includes(row.attack) && {
      hit: getAttackBonus(row.attack, c, view.traits),
      mod: abilityMod(c.abilities[row.attack.ability] ?? 10),
      physical: !row.attack.ability || ['str', 'dex'].includes(row.attack.ability),
    }
    const ref = item.ref ?? row.weaponRef
    const catalog = findItem(ref)
    const index = c.equipment.indexOf(item)
    const counter = sources.counters.findIndex(o => o.index === index)
    const key = handKey(field, item)
    const entry = { name: (item.name || row.attack?.name || catalog?.name || item.ref || '—').slice(0, 150).trim() || '—',
      kind: row.shield ? 'shield' : row.armor ? 'armor' : ammo ? 'ammo' : row.attack ? 'weapon' : 'object', qty: item.qty ?? 1,
      weight: item.weight ?? catalog?.weight ?? 0, ...((catalog || ammo) && { ref }), ...(spec && { spec }),
      ...(personal && { personal }),
      ...(row.armor ? { armor: armorSpec(row.armor) } : !row.equipped && { packed: true }),
      ...(match && { weapon: match.weapon, support: !!row.twoHands || !!row.ammunition &&
        !(match.crossbow && view.traits.expert) }),
      ...(counter >= 0 && { counter }) }
    if (worn == null && row.equipped && row.armor && !row.shield) worn = load.length
    for (const side of handSides) if (view.hands[side] === key) grip[side] = load.length
    sources.load.push({ key, index, ...(field === 'attacks' && { standalone: item.id, ref: row.weaponRef }) })
    load.push(entry)
  }
  return { load, grip, worn, armorProfile: armorProfile(c), handling: weaponTraining(c, view.traits) }
}

export function carried(p, slot) {
  const item = p.load?.[slot]
  if (!item) return 0
  if (item.counter == null) return item.qty
  const counter = p.counters?.[item.counter]
  return counter?.effect === 'kit' ? Math.ceil(counter.remaining / 10) : counter?.remaining ?? 0
}

export const held = (p, slot) => handSides.filter(side => p.grip?.[side] === slot)
export const freeHands = p => handSides.filter(side => p.grip?.[side] == null)
// A kit can leave just its remaining charges on the ground. Keep those
// units reserved even when the GM corrects an inventory balance by hand.
export function counterLimit(p, index, ground = []) {
  return ground.reduce((limit, item) => item.owner === p.id && p.load?.[item.slot]?.counter === index
    ? limit - item.units : limit, p.counters[index].total - (p.counters[index].sent ?? 0))
}

export function trimGrip(p) {
  if (!p.grip) return p
  const grip = { ...p.grip }
  for (const side of handSides) {
    const slot = grip[side]
    if (slot != null && held({ grip }, slot).length > carried(p, slot)) grip[side] = null
  }
  return { ...p, grip }
}

function weaponSlot(p, a) {
  const slots = p.load.flatMap((item, i) => item.weapon === a.weapon && carried(p, i) ? [i] : [])
  const wielded = slots.find(i => held(p, i).length)
  if (wielded != null) return wielded
  if (a.consume && a.stock?.startsWith('throw/') && freeHands(p).length) return slots[0]
}

export function weaponReady(p, a) {
  if (a.weapon == null || !p.load?.some(item => item.weapon === a.weapon)) return true
  const slot = weaponSlot(p, a)
  return slot != null && (!p.load[slot].support || freeHands(p).length > 0)
}

export function quantity(p, slot, delta, units) {
  const item = p.load[slot]
  if (item.counter != null) return { ...p, counters: p.counters.map((c, i) =>
    i === item.counter ? { ...c, remaining: c.remaining + Math.sign(delta) * units } : c) }
  const load = p.load.map((o, i) => i === slot ? { ...o, qty: o.qty + delta } : o)
  if (item.kind === 'ammo') return refreshAmmo({ ...p, load }, baseId(item.ref))
  const attacks = item.weapon == null ? p.attacks : p.attacks.map(a =>
    a.weapon === item.weapon && a.stock?.startsWith('throw/') ? { ...a, remaining: a.remaining + delta } : a)
  return { ...p, load, attacks }
}

// Use the very same stacks for shots and for handovers. Their order in
// the profile gives equipped ammunition priority over backpack reserves.
export function refreshAmmo(p, stock) {
  const remaining = p.load.reduce((n, o) => o.kind === 'ammo' && baseId(o.ref) === stock ? n + o.qty : n, 0)
  return { ...p, attacks: p.attacks.map(a => a.stock === stock ? { ...a, remaining } : a) }
}

export function spendShot(p, stock) {
  const slot = p.load?.findIndex(o => o.kind === 'ammo' && baseId(o.ref) === stock && o.qty > 0)
  if (slot >= 0) return correctAmmo(p, stock, p.attacks.find(a => a.stock === stock).remaining - 1)
  return { ...p, attacks: p.attacks.map(a => a.stock === stock ? { ...a, remaining: Math.max(0, a.remaining - 1) } : a) }
}

// Correct spent ammunition only. A stack handed to another character is
// no longer available for a GM correction in the original inventory.
export function ammoLimit(p, stock) {
  const stacks = p.load?.filter(o => o.kind === 'ammo' && baseId(o.ref) === stock)
  if (!stacks?.length) return p.handling && ammoIds.includes(stock) ? 0 : undefined
  return stacks.reduce((sum, o) => sum + o.qty + (o.shots ?? 0), 0)
}

export function correctAmmo(p, stock, remaining) {
  const limit = ammoLimit(p, stock)
  if (limit == null) return { ...p, attacks: p.attacks.map(a => a.stock === stock ? { ...a, remaining } : a) }
  if (!Number.isInteger(remaining) || remaining < 0 || remaining > limit) return p
  const load = [...p.load]
  const slots = load.flatMap((o, i) => o.kind === 'ammo' && baseId(o.ref) === stock ? [i] : [])
  let spent = slots.reduce((n, i) => n + load[i].qty, 0) - remaining
  if (spent < 0) slots.reverse()
  for (const i of slots) {
    if (!spent) break
    const item = load[i]
    const change = Math.max(-(item.shots ?? 0), Math.min(spent, item.qty))
    load[i] = { ...item, shots: (item.shots ?? 0) + change, qty: item.qty - change }
    spent -= change
  }
  return refreshAmmo({ ...p, load }, stock)
}

export function drop(s, p, slot, side, cell) {
  const item = p.load[slot]
  const counter = p.counters?.[item.counter]
  const units = counter?.effect === 'kit' ? counter.remaining % 10 || 10 : 1
  const ground = [...(s.ground ?? []), { id: uuid(), owner: p.id, name: item.name, weapon: item.kind === 'weapon', slot, cell, units }]
  const next = quantity(p, slot, -1, units)
  if (side) next.grip = { ...p.grip, [side]: null }
  return { ...s, ground, participants: s.participants.map(row => row.id === p.id ? next : row) }
}

export function throwWeapon(s, p, attack, cell) {
  const slot = p.load && attack.weapon != null ? weaponSlot(p, attack) : null
  return slot == null ? null : drop(s, p, slot, held(p, slot)[0], cell)
}

// Repeating the check is safe. Every dropped copy has already left the
// hand, including the second dagger drawn from the very same stack.
export function fallen(s, id, initial = false) {
  let p = s.participants.find(row => row.id === id)
  if (!p || !s.round) return s
  const dead = ['dead', 'defeated'].includes(lifeOf(p))
  if (dead && p.deathRound == null && !p.deathUnknown) {
    p = { ...p, ...(initial ? { deathUnknown: true } : { deathRound: s.round, deathTurn: s.activeId }) }
    s = { ...s, participants: s.participants.map(row => row.id === id ? p : row) }
  }
  if (p.changing && (!p.hp || p.effects?.some(e => e.key === 'unconscious'))) {
    p = { ...p, changing: null }
    s = { ...s, participants: s.participants.map(row => row.id === id ? p : row) }
  }
  if (p.cell == null || (p.hp && !p.effects?.some(e => e.key === 'unconscious'))) return s
  for (const side of handSides) {
    const slot = p.grip?.[side]
    if (slot == null || !carried(p, slot) || p.load[slot].kind === 'shield') continue
    s = drop(s, p, slot, side, p.cell)
    p = s.participants.find(row => row.id === id)
  }
  return s
}

export function restoreObject(s, ground, side) {
  const p = s.participants.find(row => row.id === ground.owner)
  if (!p?.load?.[ground.slot] || (side && (!handSides.includes(side) || p.grip[side] != null))) return null
  const next = quantity(p, ground.slot, 1, ground.units)
  if (side) next.grip = { ...p.grip, [side]: ground.slot }
  return { ...s, ground: s.ground.filter(o => o !== ground),
    participants: s.participants.map(row => row.id === p.id ? next : row) }
}
