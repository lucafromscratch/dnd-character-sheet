// @ts-check
/** @import { Character, CharacterAttack, InventoryItem, Scores, Weapon } from './models' */
/** @typedef {{ name: string, quantity?: number, ref?: string, toolChoice?: boolean }} StartingItem */
/** @typedef {{ id: string, items?: StartingItem[], gold?: number }} EquipmentOption */
/** @typedef {{ classId: string, backgroundId: string, equipment: string, bgEquipment: string, bgTool: string }} EquipmentDraft */
import { v4 as uuidv4 } from 'uuid'
import { getClass, getBackground, findItem, getWeapon } from './dataAccess.js'
import { fromCustomModel } from './sheetEntries.js'
import { abilityMod } from './dndCalc.js'
import { calculateArmorClass } from './armorClass.js'
import { distanceTextToFeet } from './distance.js'
import { get } from 'svelte/store'
import { toolName, t } from '../i18n/index.js'
import { trainedWithWeapon } from './creationTraining.js'

/** @param {EquipmentDraft} draft */
export const startingEquipment = (draft) => {
  const cls = getClass(draft.classId)
  const bg = getBackground(draft.backgroundId)
  /** @type {EquipmentOption[]} */
  const options = cls?.startingEquipment ?? []
  const classOption = options.find((o) => o.id === draft.equipment) ?? { items: [], gold: 0 }
  /** @type {EquipmentOption | undefined} */
  const bgOption = draft.bgEquipment === 'b' ? bg?.equipment.b : bg?.equipment.a
  const items = [...(classOption.items ?? []), ...(bgOption?.items ?? [])].map((item) => {
    return item.toolChoice && draft.bgTool ? { ...item, name: toolName(draft.bgTool), ref: undefined } : item
  })
  return { items, gold: (classOption.gold ?? 0) + (bgOption?.gold ?? 0) }
}

/**
 * @param {StartingItem} item
 * @returns {InventoryItem}
 */
export const inventoryItem = (item) => {
  /** @type {{ weight?: number, pack?: { name: string, quantity: number }[] } | null} */
  const found = item.ref ? findItem(item.ref) : null
  const note = found?.pack ? `${get(t)('inventory.contains')}: ${found.pack.map((p) => `${p.quantity > 1 ? p.quantity + ' ' : ''}${p.name}`).join(', ')}` : ''
  return {
    id: uuidv4(), name: item.name, qty: item.quantity ?? 1, weight: found?.weight ?? 0,
    equipped: false, notes: note, ref: item.ref,
  }
}

/**
 * @param {Weapon} weapon
 * @param {Scores} scores
 * @param {boolean} proficient
 * @param {string} [id]
 * @returns {CharacterAttack}
 */
export const attackFromWeapon = (weapon, scores, proficient, id = uuidv4()) => {
  const finesse = weapon.properties.some((p) => p.id === 'finesse')
  const ranged = weapon.kind === 'ranged'
  const ability = ranged || (finesse && abilityMod(scores.dex) > abilityMod(scores.str)) ? 'dex' : 'str'
  const reach = weapon.properties.some((p) => p.id === 'reach')
  const thrown = weapon.properties.find((p) => p.id === 'thrown')
  const range = thrown?.detail ?? (ranged ? weapon.properties.find((p) => p.id === 'ammunition')?.detail : undefined)
  const normal = range?.match(/gittata\s*(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)/i)
  return {
    id, weaponId: weapon.id, name: weapon.name, ability, proficient, extraBonus: 0,
    damageDice: weapon.damage, extraDamageBonus: 0, damageType: weapon.damageType,
    range: distanceTextToFeet(normal ? `${normal[1]} m` : reach ? '3 m' : '1,5 m'),
    properties: weapon.properties.map((p) => (p.detail ? `${p.name} (${p.detail})` : p.name)).join(', '),
    mastery: weapon.mastery, notes: '',
  }
}

// Training is personal even when the weapon definition is shared.
/**
 * @param {Pick<Character, 'classes' | 'abilities' | 'weaponProficiencies'>} character
 * @param {{ baseWeaponId?: string }} model
 */
export function customWeaponFor(character, model) {
  const base = getWeapon(model.baseWeaponId)
  if (!base) return fromCustomModel('weapons', model)
  const proficient = trainedWithWeapon(character, base)
  return fromCustomModel('weapons', model, attackFromWeapon(base, character.abilities, proficient))
}

/** Indossa la migliore armatura (e lo scudo) per cui la classe ha competenza.
 * @param {InventoryItem[]} inventory
 * @param {Scores} scores
 * @param {string} classId
 */
function equipArmor(inventory, scores, classId) {
  const training = getClass(classId)?.armorProficiencies ?? []
  let best, shield
  let highest = -Infinity
  for (const item of inventory) {
    const armor = findItem(item.ref)
    if (armor?.kind !== 'armor' || !training.includes(armor.category)) continue
    if (armor.category === 'shields') {
      shield ??= item
      continue
    }
    const rating = calculateArmorClass(scores, classId, [item])
    if (rating > highest) {
      highest = rating
      best = item
    }
  }
  if (best) best.equipped = true
  if (shield) shield.equipped = true
  return !!best
}

/**
 * @param {EquipmentDraft & { styles: Record<string, string> }} draft
 * @param {Scores} scores
 * @param {string[]} weaponProficiencies
 */
export function buildEquipment(draft, scores, weaponProficiencies) {
  const { classId } = draft
  const { items, gold } = startingEquipment(draft)
  const inventory = items.map(inventoryItem)
  const armored = equipArmor(inventory, scores, classId)
  const defense = armored && Object.values(draft.styles).includes('defense')
  const ac = calculateArmorClass(scores, classId, inventory.filter(item => item.equipped)) + Number(defense)
  const attacks = []
  const attackedWeapons = new Set()
  for (const item of inventory) {
    /** @type {Weapon | null} */
    const weapon = item.ref ? getWeapon(item.ref) : null
    if (!weapon) continue
    item.equipped = true
    if (attackedWeapons.has(weapon.id)) continue
    attackedWeapons.add(weapon.id)
    const proficient = trainedWithWeapon({ weaponProficiencies, classes: [{ classId }] }, weapon)
    attacks.push({ ...attackFromWeapon(weapon, scores, proficient), automaticProficiency: true })
  }
  return { inventory, gold, attacks, ac }
}
