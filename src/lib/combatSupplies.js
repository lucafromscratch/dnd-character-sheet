import { v4 as uuid } from 'uuid'
import { getRecord, getWeapon } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { inReach, positionOf } from './combatGround.js'
import { thrownDamageBonus } from './rollGrants.js'

// Use catalog IDs, never a translated property description or a personal name.
const ammunition = new Map([
  ['shortbow', 'arrows'], ['longbow', 'arrows'],
  ['light_crossbow', 'bolts'], ['hand_crossbow', 'bolts'], ['heavy_crossbow', 'bolts'],
  ['sling', 'sling_bullets'], ['blowgun', 'needles'],
  ['pistol', 'firearm_bullets'], ['musket', 'firearm_bullets'],
])
const singleUse = new Set([
  'potion_of_healing', 'antitoxin', 'basic_poison', 'acid', 'holy_water', 'alchemists_fire', 'oil',
  'net', 'ball_bearings', 'caltrops',
])
export const kitSize = 10
const ammoTypes = new Set(ammunition.values())
const tracked = new Set([...ammoTypes, ...singleUse, 'healers_kit'])
const thrownProperty = weapon => weapon?.properties.find(p => p.id === 'thrown')
export const canDeplete = item => tracked.has(baseId(item.ref)) || !!thrownProperty(getWeapon(item.ref))

const quantity = item => {
  const qty = Number(item.qty ?? 1)
  return Number.isSafeInteger(qty) && qty > 0 ? qty : 0
}

export function itemSupply(item) {
  const ref = baseId(item.ref)
  if (ref === 'healers_kit') {
    const spent = item.kitUsesSpent
    const used = Number.isInteger(spent) && spent > 0 && spent < kitSize ? spent : 0
    return { item, remaining: Math.max(0, quantity(item) * kitSize - used), charges: true }
  }
  if (singleUse.has(ref)) return { item, remaining: quantity(item) }
}

export function weaponSupply(equipment, weaponId) {
  const ref = ammunition.get(baseId(weaponId))
  if (!ref) return
  // Ammunition can be drawn from the backpack. Empty the equipped stack first.
  const stacks = equipment.filter(i => baseId(i.ref) === ref && quantity(i))
  const item = stacks.find(i => i.equipped) ?? stacks[0]
  return {
    item, ammo: ref, name: getRecord('gear', ref)?.name ?? item?.name ?? ref,
    remaining: stacks.reduce((sum, i) => sum + quantity(i), 0),
  }
}

export function thrownSupply(attack, weapon, source, remaining, traits) {
  if (!source) return
  const property = thrownProperty(weapon ?? getWeapon(attack.baseWeaponId))
  if (!property && (weapon || !/\b(lancio|thrown)\b/i.test(attack.properties))) return
  const range = (property?.detail ?? attack.properties ?? '').match(/gittata\s*([\d.,]+)\/([\d.,]+)/i)
  return {
    item: source.item, remaining, standalone: source.field === 'attacks', ref: weapon?.id,
    range: range ? range[1] + ' m / ' + range[2] + ' m' : attack.range,
    bonus: thrownDamageBonus(traits),
  }
}

// A thrown or dropped weapon leaves both the hand and the backpack.
// Materialize standalone attacks only when they actually leave the character.
export function putWeaponOnGround(c, supply, position = { x: 0, y: 0 }) {
  let { item } = supply
  const patch = {}
  if (supply.standalone) {
    const attack = item
    item = { id: uuid(), name: attack.name, qty: 0, equipped: false, notes: attack.notes ?? '',
      weight: getWeapon(supply.ref ?? attack.baseWeaponId)?.weight ?? attack.weight ?? 0 }
    if (supply.ref) item.ref = supply.ref
    else {
      item.custom = true
      patch.attacks = c.attacks.map(a => a === attack ? { ...a, equipmentId: item.id } : a)
    }
    patch.equipment = [...c.equipment, item]
  } else {
    patch.equipment = spendSupply(c.equipment, supply)
    if (!patch.equipment) return null
  }
  const thrown = c.combat.thrownWeapons ?? []
  // The backpack ID is shared by a stack. Each copy on the ground needs
  // its own ID so moving or picking up one never moves its siblings.
  const thrownWeapons = [...thrown, { id: item.id, ref: item.ref ?? null, name: item.name ?? '',
    used: 1, groundId: uuid(), position }]
  return { patch, thrownWeapons }
}

export function spendSupply(equipment, { item, remaining, charges }) {
  if (!item || !remaining || !quantity(item)) return null
  const next = { ...item, qty: quantity(item) - 1 }
  if (charges) {
    next.qty = Math.ceil((remaining - 1) / kitSize)
    next.kitUsesSpent = next.qty * kitSize - (remaining - 1)
  }
  if (!next.qty) next.equipped = false
  return equipment.map(i => i === item ? next : i)
}

// Keep one counter per stack for the entire encounter. Turn logs are truncated
// and the Loading property uses its own per-action counter.
export function recordShot(spent = [], { ammo, item }) {
  const source = spent.find(s => s.ref === ammo && s.id === item.id)
  if (!source) return [...spent, { ref: ammo, id: item.id, used: 1 }]
  return spent.map(s => s === source ? { ...s, used: s.used + 1 } : s)
}

function normalizeSpent(data, weapons) {
  if (!Array.isArray(data)) return []
  let total = 0
  const spent = []
  const identities = new Set()
  for (const row of data) {
    if (typeof row?.id !== 'string' || !row.id ||
        !Number.isSafeInteger(row.used) || row.used < 1 || !Number.isSafeInteger(total + row.used)) continue
    if (weapons) {
      if (row.ref !== null && !getWeapon(row.ref)) continue
      const groundId = typeof row.groundId === 'string' && row.groundId && !identities.has(row.groundId)
        ? row.groundId : uuid()
      identities.add(groundId)
      spent.push({ ref: row.ref, id: row.id, used: row.used, groundId, position: positionOf(row.position),
        name: typeof row.name === 'string' ? row.name.slice(0, 250) : '' })
    } else {
      if (!ammoTypes.has(row.ref)) continue
      spent.push({ ref: row.ref, id: row.id, used: row.used })
    }
    total += row.used
  }
  return spent
}

export const normalizeAmmoSpent = data => normalizeSpent(data, false)
export const normalizeThrownWeapons = data => normalizeSpent(data, true)
export const hasRecovery = combat => !!(combat?.ammoSpent?.length || combat?.thrownWeapons?.length)

// A pre-position save can have many identical copies in one row. Locate
// one at a time without expanding arbitrary quantities on import.
export function locateWeapon(weapons, target, position) {
  return weapons.flatMap(source => {
    if (source !== target) return [source]
    const placed = { ...source, used: 1, position }
    return source.used === 1 ? [placed] : [placed, { ...source, groundId: uuid(), used: source.used - 1 }]
  })
}

export function ammoRecovery(c) {
  const spent = c.combat?.ammoSpent ?? []
  const used = spent.reduce((sum, s) => sum + s.used, 0)
  const limit = Math.floor(used / 2)
  // Round once for the fight. Pair odd remainders across types so the
  // suggested split always adds up to the official total.
  let remainder = 0
  const rows = [...new Set(spent.map(s => s.ref))].map(ref => {
    const count = spent.filter(s => s.ref === ref).reduce((sum, s) => sum + s.used, 0)
    const stacks = c.equipment.filter(item => baseId(item.ref) === ref)
    const current = stacks.reduce((sum, item) => sum + quantity(item), 0)
    const suggested = Math.floor((count + remainder) / 2)
    remainder = (count + remainder) % 2
    return { ref, name: getRecord('gear', ref)?.name ?? stacks[0]?.name ?? ref, used: count, current, suggested }
  })
  return { rows, used, limit }
}

// Catalog copies share a row. Personal weapons retain their own identity even
// when they have the same name or are based on the same catalog weapon.
export function thrownRecovery(c) {
  const byWeapon = new Map()
  for (const source of c.combat?.thrownWeapons ?? []) {
    const key = source.ref ? 'weapon/' + source.ref : 'item/' + source.id
    if (!byWeapon.has(key)) {
      const stacks = c.equipment.filter(item => source.ref ? item.ref === source.ref : item.id === source.id && !item.ref)
      const name = getWeapon(source.ref)?.name ?? stacks[0]?.name ?? source.name
      byWeapon.set(key, { ref: key, weaponRef: source.ref, name, used: 0, suggested: 0, sources: [],
        current: stacks.reduce((sum, item) => sum + quantity(item), 0) })
    }
    const row = byWeapon.get(key)
    row.sources.push(source)
    row.used += source.used
    row.suggested += source.used
  }
  return [...byWeapon.values()]
}

export function combatRecovery(c) {
  const groups = []
  const ammo = ammoRecovery(c)
  if (ammo.used) groups.push({ ...ammo, weapons: false })
  const rows = thrownRecovery(c)
  const used = rows.reduce((sum, row) => sum + row.used, 0)
  if (used) groups.push({ weapons: true, rows, used, limit: used })
  return groups
}

export function validRecoveryGroup({ rows, limit }, amounts) {
  let total = 0
  for (const row of rows) {
    if (!Object.hasOwn(amounts, row.ref)) continue
    const qty = amounts[row.ref]
    if (!Number.isSafeInteger(qty) || qty < 0 || qty > row.used || !Number.isSafeInteger(row.current + qty)) return false
    total += qty
  }
  return total <= limit
}

// Work on a copy of the live inventory. Keep each stack's identity, including
// the link to a personal attack if its empty stack was deleted.
function restoreSupply(equipment, row, sources, left, equip = false) {
  const ref = row.sources ? row.weaponRef : row.ref
  const matches = item => row.sources ? (item.ref ?? null) === ref : baseId(item.ref) === ref
  function add(i, qty) {
    equipment[i] = { ...equipment[i], qty: quantity(equipment[i]) + qty, ...(equip && { equipped: true }) }
  }
  for (const source of sources) {
    if (source.ref !== ref) continue
    const i = equipment.findIndex(item => item.id === source.id && matches(item))
    if (i < 0) continue
    const qty = Math.min(left, source.used)
    add(i, qty)
    left -= qty
    if (!left) return equipment[i]
  }
  // A pickup must not also equip a different, stowed stack of the same type.
  const i = ref && !equip ? equipment.findIndex(matches) : -1
  if (i >= 0) add(i, left)
  else {
    const original = row.sources?.[0].id
    const id = original && !equipment.some(item => item.id === original) ? original : uuid()
    equipment.push({ id, ...(ref ? { ref } : { custom: true }), name: row.name, qty: left, equipped: equip,
      weight: getRecord(row.sources ? 'weapons' : 'gear', ref)?.weight ?? 0, notes: '' })
    return equipment.at(-1)
  }
}

export function pickUpWeapon(c, row) {
  const [source] = row.sources
  if (!c.combat?.thrownWeapons?.includes(source) || !inReach(source, c.combat.grid) || !Number.isSafeInteger(row.current + 1)) return null
  const equipment = [...c.equipment]
  const item = restoreSupply(equipment, row, [source], 1, true)
  // Only copies still on the battlefield can be recovered again.
  const thrownWeapons = c.combat.thrownWeapons.flatMap(s => {
    if (s !== source) return [s]
    return s.used === 1 ? [] : [{ ...s, used: s.used - 1 }]
  })
  return { equipment, item, thrownWeapons }
}

export function finishCombat(c, recovery) {
  if (!c.combat) return null
  if (recovery === undefined) return { combat: null }
  const groups = combatRecovery(c)
  if (!recovery || typeof recovery !== 'object' || Array.isArray(recovery)) return null
  const rows = groups.flatMap(group => group.rows)
  if (Object.keys(recovery).some(key => !rows.some(row => row.ref === key))) return null
  if (!groups.every(group => validRecoveryGroup(group, recovery))) return null
  const equipment = [...c.equipment]
  for (const row of rows) {
    const qty = Object.hasOwn(recovery, row.ref) ? recovery[row.ref] : 0
    if (qty) restoreSupply(equipment, row, row.sources ?? c.combat.ammoSpent, qty)
  }
  return { combat: null, equipment }
}
