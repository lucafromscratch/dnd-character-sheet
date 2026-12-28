import { v4 as uuid } from 'uuid'
import { z } from 'zod'
import { read, transaction } from './data/browserStorage.js'
import { indexCharacter } from './data/archiveIndex.js'
import { baseId } from './data/sourceIndex.js'
import { combatEquipment } from './combatEquipment.js'
import { setHitPoints } from './health.js'
import { saveSchema, savesOf } from './tableLife.js'
import { resolveHands } from './combatHands.js'
import { equippedRating } from './armorClass.js'
import { armorSchema, armorSpec, isArmor, shieldSlot, validArmor, validOutfit } from './tableArmor.js'
import { carried, held } from './tableGear.js'
import { ammoIds, weaponSchema, wielding } from './tableWeapon.js'
import { findItem, getWeapon } from './dataAccess.js'
import { attackFromWeapon } from './characterBuilder.js'
import { CharacterConflict } from './characterArchive.js'
import { encounters, MapConflict } from './mapLibrary.js'
import { detached } from './creatures.js'

const keyFor = binding => 'tableSheet:' + binding
function check(value) {
  if (!value) throw new CharacterConflict()
}
const count = n => Number.isSafeInteger(n) && n >= 0
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// This index is never sent over the socket or embedded in exports. It only
// authorizes writes to the fields represented by the agreed combat profile.
export function sheetIndex(c, profile, sources) {
  function stack(item) {
    return { index: c.equipment.indexOf(item), id: item.id, qty: Number(item.qty ?? 1),
      equipped: item.equipped, kitUsesSpent: item.kitUsesSpent }
  }
  const equipment = combatEquipment({ ...c, combat: null })
  const stocks = []
  for (const { stock, remaining } of profile.attacks) {
    if (!stock || stocks.some(s => s.key === stock)) continue
    const source = sources.stocks.find(s => s.key === stock)
    if (source?.standalone) {
      stocks.push({ key: stock, total: remaining, standalone: source.source, ref: source.ref, materialized: uuid() })
      continue
    }
    const items = source
      ? equipment.ready.find(w => w.sourceId === source.source).matches.filter(r => r.equipped).map(r => r.item)
      : c.equipment.filter(i => baseId(i.ref) === stock && (i.qty ?? 1) > 0)
        .sort((a, b) => Number(!!b.equipped) - Number(!!a.equipped))
    const stacks = items.map(stack)
    check(stacks.reduce((sum, item) => sum + item.qty, 0) === remaining)
    stocks.push({ key: stock, total: remaining, stacks })
  }
  const counters = sources.counters.map((entry, i) => {
    const { type, total, remaining, name } = profile.counters[i]
    return { type, total, remaining, name, ...entry,
      ...(type === 'item' && { stack: stack(c.equipment[entry.index]) }) }
  })
  const load = sources.load?.map((row, i) => {
    const item = profile.load[i]
    return { key: row.key, name: item.name, kind: item.kind, total: item.qty, counter: item.counter,
      ...(item.kind === 'ammo' && { ammo: baseId(item.ref) }),
      ...(row.standalone ? { standalone: row.standalone, ref: row.ref, materialized: uuid() } :
        { stack: stack(c.equipment[row.index]) }) }
  })
  // Carry forward explicit manual corrections and the last known bonus
  // on a sheet with missing source material, even through undo.
  const correction = profile.ac - equippedRating(c, profile.armorProfile)
  return { stocks, counters, load, correction, handling: profile.handling, grip: profile.grip, hands: c.hands, hp: c.hp, deathSaves: c.deathSaves, concentration: c.concentration }
}

// Incoming stacks are the only additions allowed beyond the starting
// inventory. The sender can never choose a local inventory or attack ID.
const receiptSchema = z.object({
  receipt: z.uuid(), name: z.string().trim().min(1).max(150), kind: z.enum(['weapon', 'object', 'ammo', 'shield', 'armor']),
  armor: armorSchema.optional(),
  ref: z.string().max(150).optional(), qty: z.number().int().nonnegative(),
  weight: z.number().nonnegative(), spec: weaponSchema.optional(), counter: z.number().int().nonnegative().optional(),
})

function readReceipts(index, p, last) {
  const receipts = []
  const seen = new Set()
  let counter = index.counters.length
  for (let slot = index.load.length; slot < p.load.length; slot++) {
    const parsed = receiptSchema.safeParse(p.load[slot])
    check(parsed.success)
    const item = parsed.data
    check(validArmor(item) && (!isArmor(item) || item.armor))
    check(!seen.has(item.receipt) && (item.kind === 'weapon') === !!item.spec &&
      (item.kind !== 'ammo' || ammoIds.includes(baseId(item.ref))) && held(p, slot).length <= carried(p, slot))
    seen.add(item.receipt)
    const old = last?.receipts?.find(row => row.receipt === item.receipt)
    const row = { ...item, equipped: p.worn === slot || held(p, slot).length > 0, id: old?.id ?? uuid(), attackId: old?.attackId ?? uuid() }
    if (item.counter != null) {
      const c = p.counters[counter]
      check(item.kind === 'object' && item.counter === counter++ && c?.type === 'item' && count(c.remaining) &&
        ['potion', 'kit', 'spend', 'component'].includes(c.effect) && c.remaining <= c.total &&
        c.total <= item.qty * (c.effect === 'kit' ? 10 : 1))
      row.qty = carried(p, slot)
      if (c.effect === 'kit') row.kitUsesSpent = row.qty * 10 - c.remaining
      if (c.effect === 'component') {
        check(['diamond', 'oil'].includes(c.material) && count(c.value) && c.value > 0)
        row.revivalMaterial = c.material
        row.revivalValue = c.value
      }
    }
    receipts.push(row)
  }
  check(counter === p.counters.length)
  return receipts
}

function writeReceipts(c, index, next, last) {
  const removed = new Set((last.receipts ?? []).flatMap(row => [row.id, row.attackId]))
  c.equipment = c.equipment.filter(item => !removed.has(item.id))
  c.attacks = c.attacks.filter(a => !removed.has(a.id))
  for (const row of next.receipts) {
    if (!row.qty) continue
    const { id, name, qty, weight, spec } = row
    const item = { id, name, qty, weight, notes: '', equipped: row.equipped }
    const record = findItem(row.ref)
    if (row.armor) {
      if (record?.kind === 'armor' && equal(armorSpec(record), armorSpec(row.armor))) item.ref = row.ref
      else Object.assign(item, { custom: true, armor: row.armor })
    } else if (record && record.kind !== 'armor' && (!!spec === !!getWeapon(row.ref))) item.ref = row.ref
    else item.custom = true
    if (row.kitUsesSpent != null) item.kitUsesSpent = row.kitUsesSpent
    if (row.revivalMaterial) Object.assign(item, { revivalMaterial: row.revivalMaterial, revivalValue: row.revivalValue })
    c.equipment.push(item)
    if (!spec) continue
    const { ability, proficient } = wielding(spec, index.handling)
    const weapon = getWeapon(spec.base)
    const base = weapon && attackFromWeapon(weapon, c.abilities, proficient, row.attackId)
    const properties = [spec.light && 'Leggera', spec.twoHands && 'Due mani', spec.finesse && 'Accurata',
      spec.thrown && 'Lancio', spec.reach === 10 && 'Portata'].filter(Boolean).join(', ')
    c.attacks.push({ ...base, id: row.attackId, equipmentId: id, name, ability, proficient,
      extraBonus: spec.hitBonus, extraDamageBonus: spec.damageBonus, damageDice: spec.dice,
      damageType: spec.type, notes: '', properties: base?.properties ?? properties,
      range: spec.range + ' ft / ' + spec.long + ' ft',
      ...(!item.ref && { custom: true, baseWeaponId: weapon?.id }) })
  }
}

// Absolute balances reconcile a whole missed sequence, including GM undo.
// Only local keys can select an inventory stack, feature or spell slot.
function balances(index, p, last) {
  check(count(p.maxHp) && p.maxHp > 0 && p.maxHp <= 99999 && count(p.hp) && p.hp <= p.maxHp &&
    count(p.temp) && p.temp <= 99999 && Array.isArray(p.counters) &&
    (index.load ? p.counters.length >= index.counters.length : p.counters.length === index.counters.length))
  const counters = index.counters.map((source, i) => {
    const row = p.counters[i]
    check(row?.type === source.type && row.name === source.name && row.total === source.total &&
      count(row.remaining) && row.remaining <= source.total)
    return row.remaining
  })
  const stocks = index.stocks.map((source, i) => {
    const attacks = p.attacks.filter(a => a.stock === source.key)
    const n = attacks.length ? attacks[0].remaining : last.stocks[i]
    check(count(n) && n <= Math.max(99999, source.total) && attacks.every(a => a.remaining === n))
    return n
  })
  const focus = p.focus?.name
  check(!focus || (typeof focus === 'string' && focus.length <= 150))
  const saves = saveSchema.safeParse(p.deathSaves ?? (p.hp === index.hp.current ? index.deathSaves : { successes: 0, failures: 0 }))
  check(saves.success)
  const deathSaves = savesOf({ hp: p.hp, team: 'hero', deathSaves: saves.data })
  let quantities, grip, receipts, worn, shield
  if (index.load) {
    check(Array.isArray(p.load) && p.load.length >= index.load.length && p.grip && validOutfit(p))
    worn = p.worn ?? null
    shield = shieldSlot(p) ?? null
    receipts = readReceipts(index, p, last)
    quantities = index.load.map((source, i) => {
      const item = p.load[i]
      check((!source.kind || item?.kind === source.kind) && item?.name === source.name && item.counter === source.counter && count(item.qty) &&
        item.qty <= source.total && held(p, i).length <= carried(p, i))
      return item.qty
    })
    grip = { right: p.grip.right, left: p.grip.left }
    check(Object.values(grip).every(i => i === null || (count(i) && i < p.load.length && p.load[i].kind !== 'ammo')))
  }
  const recovery = p.exhaustion == null ? undefined : { exhaustion: p.exhaustion, ordeal: p.ordeal ?? 0, drained: !!p.drained }
  if (recovery) check(count(recovery.exhaustion) && recovery.exhaustion <= 6 && count(recovery.ordeal) && recovery.ordeal <= 4)
  return { hp: { current: p.hp, max: p.maxHp, temp: p.temp }, deathSaves, counters, stocks, quantities, grip, receipts, worn, shield, recovery, focus: focus ?? null }
}

function setStack(c, base, qty, kitUsesSpent = base.kitUsesSpent) {
  const item = c.equipment[base.index]
  check(item && item.id === base.id && count(qty))
  const next = { ...item, qty, equipped: qty ? base.equipped : false }
  if (kitUsesSpent != null) next.kitUsesSpent = kitUsesSpent
  else delete next.kitUsesSpent
  c.equipment[base.index] = next
}

function setStock(c, source, remaining) {
  if (source.standalone) {
    // Match personal combat: a standalone thrown weapon becomes an empty
    // backpack entry. Undo removes just that entry and restores the attack.
    const index = c.attacks.findIndex(a => a.id === source.standalone)
    check(index >= 0 && remaining <= 1)
    const attack = { ...c.attacks[index] }
    c.equipment = c.equipment.filter(i => i.id !== source.materialized)
    if (remaining) delete attack.equipmentId
    else {
      attack.equipmentId = source.materialized
      c.equipment.push({ id: source.materialized, name: attack.name, qty: 0, equipped: false,
        weight: attack.weight ?? 0, notes: '', ...(source.ref ? { ref: source.ref } : { custom: true }) })
    }
    c.attacks[index] = attack
    return
  }
  let spent = source.total - remaining
  for (const stack of source.stacks) {
    const used = Math.min(spent, stack.qty)
    setStack(c, stack, stack.qty - used)
    spent -= used
  }
  check(!spent)
}

export function projectSheet(sheet, index, p, last) {
  const next = balances(index, p, last)
  const refreshAC = index.correction != null && sheet.acMode === 'automatic' &&
    sheet.ac !== equippedRating(sheet) + index.correction
  if (!refreshAC && equal(next, last)) return null
  const c = { ...sheet }
  if (!equal(next.hp, last.hp)) {
    const hp = { ...sheet.hp, ...next.hp }
    if (hp.current !== last.hp.current) {
      Object.assign(c, setHitPoints({ ...sheet, hp: { ...sheet.hp, max: hp.max } }, hp.current))
      if (hp.current && hp.current === index.hp.current && !last.focus) c.concentration = index.concentration
    }
    c.hp = hp
  }
  c.deathSaves = next.deathSaves
  if (next.recovery && !equal(next.recovery, last.recovery)) Object.assign(c, next.recovery)
  if (next.focus !== (last.focus ?? null)) {
    const spell = sheet.spellcasting?.spells?.find(row => row.name === next.focus)
    c.concentration = next.focus && c.hp.current ? { name: next.focus, id: spell?.id ?? '', checks: [] } : null
  }
  c.equipment = [...(sheet.equipment ?? [])]
  c.attacks = [...(sheet.attacks ?? [])]
  index.stocks.forEach((source, i) => {
    if (index.load && (source.key.startsWith('throw/') || index.load.some(o => o.ammo === source.key) ||
        next.receipts.some(o => o.kind === 'ammo' && baseId(o.ref) === source.key))) return
    if (next.stocks[i] !== last.stocks[i]) setStock(c, source, next.stocks[i])
  })
  index.load?.forEach((source, i) => {
    if (source.counter != null || next.quantities[i] === last.quantities[i]) return
    if (source.standalone) setStock(c, source, next.quantities[i])
    else setStack(c, source.stack, next.quantities[i])
  })
  index.counters.forEach((source, i) => {
    const n = next.counters[i]
    if (n === last.counters[i]) return
    const { type, key, total, stack, charges } = source
    if (type === 'item') {
      const qty = charges ? Math.ceil(n / 10) : n
      setStack(c, stack, qty, charges ? qty * 10 - n : undefined)
    } else {
      const rows = type === 'slot' ? c.spellcasting?.slots : c.resources
      const updated = { ...rows, [key]: { ...rows?.[key], used: total - n } }
      if (type === 'slot') c.spellcasting = { ...c.spellcasting, slots: updated }
      else c.resources = updated
    }
  })
  if (index.load && !equal(next.receipts, last.receipts)) writeReceipts(c, index, next, last)
  index.load?.forEach(({ stack, kind }, i) => {
    if (!stack) return
    if (kind === 'armor' || kind === 'shield') {
      const item = c.equipment[stack.index]
      check(item?.id === stack.id)
      const equipped = next.worn === i || next.shield === i
      if (!!item.equipped !== equipped) c.equipment[stack.index] = { ...item, equipped }
      return
    }
    if (stack.equipped || ![...Object.values(last.grip), ...Object.values(next.grip)].includes(i)) return
    const item = c.equipment[stack.index]
    check(item?.id === stack.id)
    c.equipment[stack.index] = { ...item, equipped: Object.values(next.grip).includes(i) || stack.equipped }
  })
  if (index.load && (!equal(next.grip, last.grip) || !equal(next.receipts, last.receipts))) {
    const key = i => i == null ? null : index.load[i]?.key ?? 'equipment/' + next.receipts[i - index.load.length].id
    c.hands = !next.receipts.some(o => o.qty) && equal(next.grip, index.grip) && equal(next.quantities, index.load.map(o => o.total))
      ? index.hands : { right: key(next.grip.right), left: key(next.grip.left) }
  } else if (!index.load && index.hands && !equal(next.stocks, last.stocks)) {
    c.hands = resolveHands(combatEquipment({ ...c, combat: null }).items, index.hands)
  }
  // Derive AC locally. Neither temporary combat effects nor an arbitrary
  // AC edit by the host belongs in the owner's permanent sheet.
  if (index.load && (refreshAC || next.worn !== last.worn || next.shield !== last.shield)) {
    c.ac = equippedRating(c) + (index.correction ?? 0)
  }
  return { sheet: c, last: next }
}

export function prepareLink(owner, row, c, profile, sources) {
  const index = sheetIndex(c, profile, sources)
  return { binding: uuid(), owner, sheetId: c.meta.id, revision: row.revision, index, last: balances(index, profile) }
}

export function changeLink(owner, previous, link) {
  return async db => {
    if (previous) {
      const old = await read(db.archive.get(keyFor(previous)))
      // Old copies may still refer to the original encounter's receipt.
      if (old?.owner === owner) db.archive.delete(keyFor(previous))
    }
    if (!link) return
    check(link.owner === owner)
    const row = await read(db.characters.get(link.sheetId))
    check(row && !row.trashedAt && row.revision === link.revision)
    db.archive.add(link, keyFor(link.binding))
  }
}

export function rememberLink(link) {
  return transaction(['archive', 'characters'], 'readwrite', changeLink(link.owner, null, link))
}

export function forgetLink(binding, owner) {
  return transaction(['archive'], 'readwrite', async db => {
    if (owner) return changeLink(owner, binding, null)(db)
    db.archive.delete(keyFor(binding))
  })
}

// Repair old independent copies in memory on open. The next successful
// save persists the repair. Remote player bindings have no local sheetId.
export function openLinkedEncounter(id) {
  return transaction(['archive'], 'readonly', async ({ archive }) => {
    const record = await encounters.get(id, archive)
    if (!record) return
    const { encounter } = record
    encounter.participants = await Promise.all(encounter.participants.map(async p => {
      if (!p.sheetId) return p
      const link = p.binding && await read(archive.get(keyFor(p.binding)))
      return link?.owner === 'master/' + id && link.sheetId === p.sheetId ? p : detached(p)
    }))
    return record
  })
}

// The sheet and its receipt must commit together, even across a tab reload.
// A stale, trashed or replaced character is never silently overwritten.
export function syncLinkedSheet(owner, p, canWrite = () => true, encounterRevision) {
  return transaction(['archive', 'characters', 'characterCards'], 'readwrite', async db => {
    const key = keyFor(p.binding)
    const link = await read(db.archive.get(key))
    if (!link || link.owner !== owner) return null
    // Both tabs can share a valid link even when only one has the latest encounter.
    // Check its revision under the same lock as the character and the receipt.
    if (owner.startsWith('master/')) {
      const current = await encounters.get(owner.slice('master/'.length), db.archive)
      if (!encounterRevision || current?.revision !== encounterRevision) throw new MapConflict()
      const saved = current.encounter.participants.find(row => row.id === p.id)
      if (saved?.binding !== p.binding || saved.sheetId !== link.sheetId || p.sheetId !== link.sheetId) return null
      p = saved
    }
    const row = await read(db.characters.get(link.sheetId))
    check(row && !row.trashedAt && row.revision === link.revision && canWrite(link.sheetId, row.revision))
    const change = projectSheet(row.sheet, link.index, p, link.last)
    if (!change) return { name: row.sheet.name }
    const sheet = { ...change.sheet, meta: { ...row.sheet.meta, updatedAt: Date.now() } }
    const updated = { ...row, sheet, revision: uuid() }
    db.characters.put(updated)
    indexCharacter(db, updated, row)
    db.archive.put({ ...link, revision: updated.revision, last: change.last }, key)
    return { name: row.sheet.name, row: updated, previous: row.revision }
  })
}
