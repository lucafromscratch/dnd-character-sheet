import { baseId } from './data/sourceIndex.js'
import { getClass, getSubclass } from './dataAccess.js'
import { getCharacterResourcePools } from './resources.js'
import { getSpellSlotTotals } from './spellcasting.js'
import { copperValue } from './currency.js'
import { incapacitating, normalizeCombat } from './combatState.js'
import { kitSize } from './combatSupplies.js'
import { whole } from './characterNumbers.js'

const maxInteger = Number.MAX_SAFE_INTEGER

// Local recovery tolerates partial combat snapshots. An external file must
// not silently lose a turn, an action or supplies during normalization.
function invalidCombatField(input) {
  const combat = normalizeCombat(input)
  if (!combat) return 'combat.turn'
  for (const [key, value] of Object.entries(combat)) {
    const raw = input[key]
    if (raw === undefined) continue
    if (Array.isArray(value)) {
      if (!Array.isArray(raw) || raw.length !== value.length) return 'combat.' + key
    } else if (typeof value !== 'object' && value !== raw) return 'combat.' + key
  }
  if (input.ready != null && !combat.ready) return 'combat.ready'
  if (input.strike != null) {
    if (!combat.strike) return 'combat.strike'
    for (const field of ['hand', 'targetCell', 'hit', 'thrown', 'maneuver', 'mastery', 'grantsNick']) {
      const value = input.strike[field]
      if (value != null && value !== combat.strike[field]) return 'combat.strike.' + field
    }
  }
  for (const [i, row] of combat.thrownWeapons.entries()) {
    const id = input.thrownWeapons[i].groundId
    if (id != null && id !== row.groundId) return 'combat.thrownWeapons.' + i + '.groundId'
  }
  if (input.grid != null) {
    if (!combat.grid) return 'combat.grid'
    for (const [cell, tile] of Object.entries(input.grid.tiles ?? {})) {
      if (combat.grid.tiles[cell] !== tile) return 'combat.grid.tiles.' + cell
    }
  }
}

// Work on a private, migrated copy. Only propose deterministic corrections.
// Ambiguous identities, broken links and unrepresentable values require a
// corrected source file. Missing catalog entries can belong to another book.
export function checkCharacterValues(sheet) {
  const repairs = []
  let invalid
  function count(row, key, path, min = 0, max = maxInteger) {
    const value = row?.[key]
    if (value === undefined) return
    if (!Number.isFinite(value) || Math.abs(value) > maxInteger) {
      invalid ??= path
      return
    }
    const next = whole(value, min, max)
    if (next !== value) {
      repairs.push({ field: path, before: value, after: next })
      row[key] = next
    }
  }

  const classes = sheet.classes ?? []
  const levels = new Map()
  let total = 0
  let knownClasses = classes.length > 0
  for (const [i, entry] of classes.entries()) {
    const id = baseId(entry.classId)
    if (!id?.trim() || levels.has(id)) return { invalid: 'classes.' + i + '.classId' }
    const field = 'classes.' + i + '.level'
    if (!(entry.level >= 1 && entry.level <= 20)) return { invalid: field }
    count(entry, 'level', field, 1, 20)
    total += entry.level
    if (total > 20) return { invalid: field }
    levels.set(id, entry.level)
    const subclass = entry.subclassId && getSubclass(entry.subclassId)
    if (subclass && baseId(subclass.classId) !== id) return { invalid: 'classes.' + i + '.subclassId' }
    if (!getClass(entry.classId) || (entry.subclassId && !subclass)) knownClasses = false
  }

  const recorded = new Set()
  for (const [i, row] of (sheet.classGrants ?? []).entries()) {
    const id = baseId(row.classId)
    if (!levels.has(id) || recorded.has(id)) return { invalid: 'classGrants.' + i + '.classId' }
    recorded.add(id)
  }

  const hp = sheet.hp
  count(hp, 'max', 'hp.max', 1)
  count(hp, 'current', 'hp.current', 0, hp?.max)
  count(hp, 'temp', 'hp.temp')
  count(sheet, 'exhaustion', 'exhaustion', 0, 6)
  // Distances converted from metres to feet and item weights can be fractional.
  if (sheet.speed < 0) return { invalid: 'speed' }
  count(sheet, 'xp', 'xp')
  count(sheet, 'initiativeBonus', 'initiativeBonus', -maxInteger)
  count(sheet, 'ac', 'ac', -maxInteger)
  for (const key of Object.keys(sheet.abilities ?? {})) count(sheet.abilities, key, 'abilities.' + key)
  const saves = sheet.deathSaves
  const alive = hp?.current !== 0
  if (sheet.concentration && (!alive || sheet.conditions?.some(id => incapacitating.includes(id)))) {
    return { invalid: 'concentration' }
  }
  for (const key of ['successes', 'failures']) count(saves, key, 'deathSaves.' + key, 0, alive ? 0 : 3)
  if (saves?.massive && saves.failures !== 3) return { invalid: 'deathSaves.massive' }
  if (saves?.stable && (alive || saves.failures === 3)) return { invalid: 'deathSaves.stable' }
  if (saves?.successes === 3 && saves.failures === 3) return { invalid: 'deathSaves.failures' }

  const dice = new Set()
  let diceTotal = 0
  for (const [i, die] of (sheet.hitDice ?? []).entries()) {
    const id = baseId(die.classId)
    const path = 'hitDice.' + i
    if (id && (dice.has(id) || (classes.length && !levels.has(id)))) return { invalid: path + '.classId' }
    if (id) dice.add(id)
    if (die.die === undefined) return { invalid: path + '.die' }
    const limit = levels.get(id) ?? (total || undefined)
    count(die, 'total', path + '.total', 0, limit)
    count(die, 'current', path + '.current', 0, die.total ?? limit)
    diceTotal += die.total ?? die.current ?? 0
    if (!Number.isSafeInteger(diceTotal) || (total && diceTotal > total)) return { invalid: path + '.total' }
  }

  const invalidRows = checkRows(sheet, count)
  if (invalidRows) return { invalid: invalidRows }
  for (const key of Object.keys(sheet.currency ?? {})) count(sheet.currency, key, 'currency.' + key)
  if (sheet.currency && copperValue(sheet.currency) === null) return { invalid: invalid ?? 'currency' }

  const limits = knownClasses ? getSpellSlotTotals(classes) : null
  const invalidUses = checkUses(sheet, limits, count)
  if (invalidUses) return { invalid: invalidUses }
  if (sheet.combat != null) invalid ??= invalidCombatField(sheet.combat)
  return invalid ? { invalid } : { sheet, repairs }
}

function checkRows(sheet, count) {
  // A repeated feature can be legitimate (different sources). Only check
  // unique row keys, scoped to their collection, never shared catalog IDs.
  const held = new Set()
  for (const [path, rows] of [['equipment', sheet.equipment], ['attacks', sheet.attacks],
    ['spellcasting.spells', sheet.spellcasting?.spells]]) {
    const ids = new Set()
    for (const [i, row] of (rows ?? []).entries()) {
      if (row.id != null) {
        if (!row.id.trim() || ids.has(row.id)) return path + '.' + i + '.id'
        ids.add(row.id)
        if (path !== 'spellcasting.spells') held.add(path + '/' + row.id)
      }
      if (path === 'attacks' && row.equipmentId != null &&
          (typeof row.equipmentId !== 'string' || !held.has('equipment/' + row.equipmentId))) {
        return 'attacks.' + i + '.equipmentId'
      }
      if (path === 'equipment') {
        count(row, 'qty', 'equipment.' + i + '.qty')
        count(row, 'kitUsesSpent', 'equipment.' + i + '.kitUsesSpent', 0, row.qty === 0 ? 0 : kitSize - 1)
        if (row.weight < 0) return 'equipment.' + i + '.weight'
      }
      if (path === 'spellcasting.spells') count(row, 'level', path + '.' + i + '.level', 0, 9)
    }
  }
  for (const side of ['left', 'right']) {
    const key = sheet.hands?.[side]
    if (key != null && !held.has(key)) return 'hands.' + side
  }
}

function checkUses(sheet, limits, count) {
  function checkPool(path, row, limit) {
    count(row, 'total', path + '.total', 0, limit)
    if (row.total === undefined || Number.isSafeInteger(row.total)) {
      count(row, 'used', path + '.used', 0, row.total ?? limit)
    }
  }
  const pools = new Map(getCharacterResourcePools(sheet).map(pool => [pool.id, pool.total]))
  for (const [key, row] of Object.entries(sheet.resources ?? {})) {
    checkPool('resources.' + key, row, pools.get(key))
  }
  for (const [key, row] of Object.entries(sheet.spellcasting?.slots ?? {})) {
    const path = 'spellcasting.slots.' + key
    if (!/^(?:[1-9]|pact)$/.test(key)) return path
    const total = key === 'pact' ? limits?.pact?.count : limits?.slots[key - 1]
    checkPool(path, row, limits ? total ?? 0 : undefined)
  }
}
