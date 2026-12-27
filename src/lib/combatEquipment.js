import { attackIcon, attackMastery, attackWeapon } from './attackDetails.js'
import { attackFromWeapon, isWeaponProficient } from './characterBuilder.js'
import { getRecord, getWeapon, visibleId } from './dataAccess.js'
import { armorRecord } from './sheetEntries.js'
import { baseId } from './data/sourceIndex.js'
import { customReference } from './catalogChoices.js'
import { abilityMod, getAttackBonus, getDamageBonus } from './dndCalc.js'
import { itemSupply, weaponSupply, thrownSupply } from './combatSupplies.js'
import { handKey, handSides, resolveHands } from './combatHands.js'

const catalogKey = id => id && visibleId('weapons', id)

// Inventory is authoritative for linked attacks. Older catalog attacks share
// one profile across all copies, whereas personal copies link to one item.
export function combatEquipment(c) {
  const items = c.equipment.map(item => ({
    field: 'equipment', item, equipped: !!item.equipped && (item.qty ?? 1) > 0, armor: armorRecord(item),
  }))
  const profiles = []
  for (const attack of c.attacks) {
    const key = catalogKey(attack.weaponId ?? attackWeapon(attack)?.id)
    const matches = items.filter(row => row.field === 'equipment' && (attack.equipmentId
      ? row.item.id === attack.equipmentId
      : key && catalogKey(row.item.ref) === key))
    if (attack.equipmentId && !matches.length) continue
    // A standalone attack (including an imported sheet without inventory)
    // is usable by default and can be put away without creating a gear item.
    if (!matches.length) {
      const row = { field: 'attacks', item: attack, equipped: attack.equipped !== false }
      items.push(row)
      matches.push(row)
    }
    for (const row of matches) row.attack ??= attack
    profiles.push({ attack, matches })
  }

  // Weapons added directly to the backpack may have no attack record.
  // Derive a stable profile without writing to the sheet during rendering.
  for (const row of items) {
    if (row.attack) continue
    const weapon = getWeapon(row.item.ref)
    if (!weapon) continue
    const trained = c.weaponProficiencies.includes(weapon.category)
      || c.classes.some(cl => isWeaponProficient(cl.classId, weapon))
    const attack = attackFromWeapon(weapon, c.abilities, trained, 'gear/' + row.item.id)
    const matches = items.filter(other => !other.attack && catalogKey(other.item.ref) === catalogKey(weapon.id))
    for (const other of matches) other.attack = attack
    profiles.push({ attack, matches })
  }
  for (const row of items) {
    row.shield = row.armor?.category === 'shields'
    if (row.shield || row.attack) row.key = handKey(row.field, row.item)
    if (!row.key && !row.armor && Object.values(c.hands ?? {}).includes(handKey(row.field, row.item))) {
      row.key = handKey(row.field, row.item)
      row.heldObject = true
    }
    if (!row.attack) continue
    const weapon = attackWeapon(row.attack)
    row.weaponRef = weapon?.id
    const props = (weapon ?? getWeapon(row.attack.baseWeaponId))?.properties
    const has = (id, pattern) => props ? props.some(p => p.id === id) : pattern.test(row.attack.properties)
    row.twoHands = has('two_handed', /\b(due mani|two[- ]handed)\b/i)
    row.ammunition = has('ammunition', /\b(munizioni|ammunition)\b/i)
    row.light = has('light', /\b(leggera|light)\b/i)
    row.needsSupport = row.twoHands || row.ammunition
    row.versatile = props?.find(p => p.id === 'versatile')?.detail
      ?? row.attack.properties?.match(/versatile\s*\((\d+d\d+)\)/i)?.[1]
  }
  const hands = resolveHands(items, c.hands)
  const shield = items.some(row => row.shield && row.sides.length)
  const free = handSides.some(side => !hands[side])
  const expert = c.features.some(f => !f.custom && !f.customFeat && baseId(f.id) === 'crossbow_expert')
  const ready = []
  for (const { attack, matches } of profiles) {
    const weapon = attackWeapon(attack)
    const held = handSides.filter(side => matches.some(row => row.sides.includes(side)))
    const source = matches.find(row => row.sides.includes(held[0])) ?? matches.find(row => row.equipped)
    const { twoHands, ammunition, versatile } = matches[0]
    const crossbow = baseId(weapon?.id ?? attack.baseWeaponId)?.endsWith('_crossbow')
    const mastery = attackMastery(attack, c)
    const blocked = !free && held.length
      ? twoHands ? 'twoHands' : ammunition && !(expert && crossbow) ? 'loadingHand' : ''
      : ''
    for (const row of matches) {
      row.icon = attackIcon(attack)
      row.mastery = mastery?.active ? mastery : null
      row.blocked = blocked
    }
    const qty = matches.reduce((n, row) => n + (row.equipped ? Number(row.item.qty ?? 1) : 0), 0)
    // The last thrown copy can still trigger a mastery or a Light follow-up.
    const lightStillOut = c.combat?.thrownLight?.includes(attack.id) &&
      c.combat.thrownWeapons?.some(s => matches.some(row => row.item.id === s.id))
    const previous = c.combat?.strike?.thrown && c.combat.strike.weapon === attack.id || c.combat?.light?.includes(attack.id)
    if (qty > 0 || previous) ready.push({
      attack, weapon, qty, lightStillOut, source, held, matches, free, blocked, twoHands, crossbow,
      versatile: free && held.length ? versatile : null, mastery: mastery?.active ? mastery : null,
      // Multiple attack profiles for the same item do not give extra weapons.
      sourceId: matches[0].item.id,
    })
  }
  const armor = items.find(row => row.equipped && row.armor && row.armor.category !== 'shields')?.armor
  return { items, hands, shield, armor, ready }
}

export function attackChoices(c, equipment, styles) {
  const hasStyle = styles.has('two_weapon_fighting')
  return equipment.ready.map(({ attack: a, weapon, mastery, qty, sourceId, source, lightStillOut,
    held, matches, free, blocked, twoHands, versatile, crossbow }) => {
    const damage = getDamageBonus(a, c)
    const mod = abilityMod(c.abilities[a.ability] ?? 10)
    const reduced = damage - Math.max(0, mod)
    const throwing = thrownSupply(a, weapon, source, qty, styles)
    const drawThrow = !held.length && free && !!throwing
    const throws = {}
    if (throwing) {
      for (const side of held) {
        const row = matches.find(row => row.sides.includes(side))
        throws[side] = row === source ? throwing : thrownSupply(a, weapon, row, qty, styles)
      }
    }
    return {
      id: a.id, profile: a, name: a.name, icon: attackIcon(a), qty, sourceId, lightStillOut, dice: a.damageDice,
      held, drawThrow, blocked, twoHands, versatile, crossbow, throwing, throws,
      supply: weaponSupply(c.equipment, weapon?.id ?? a.baseWeaponId ?? a.weaponId),
      loading: weapon ? weapon.properties.some(p => p.id === 'loading') : /\b(ricarica|loading)\b/i.test(a.properties),
      hit: getAttackBonus(a, c), damage, damageType: a.damageType, mod,
      reference: a.weaponId ? { type: 'weapon', id: a.weaponId } : a.customRef && customReference('weapons', a.customRef),
      extraDamage: hasStyle ? damage : reduced, cleaveDamage: reduced,
      melee: !drawThrow && (weapon ?? getWeapon(a.baseWeaponId))?.kind !== 'ranged',
      light: matches[0].light,
      nick: baseId(mastery?.id) === 'nick',
      mastery: mastery?.name ?? '', masteryId: mastery?.id,
    }
  })
}

// An item can replace one attack or require an entire action. Oil allows both.
const itemUses = {
  attack: ['acid', 'holy_water', 'alchemists_fire', 'net', 'oil', 'torch'],
  bonus: ['tinderbox', 'antitoxin', 'hooded_lantern', 'potion_of_healing', 'basic_poison'],
  action: [
    'climbers_kit', 'healers_kit', 'bell', 'chain', 'rope', 'signal_whistle', 'manacles', 'oil',
    'grappling_hook', 'ball_bearings', 'string', 'iron_spikes', 'hunting_trap', 'caltrops',
  ],
}

export function addItemOptions(items, add) {
  for (const { item, equipped } of items) {
    if (!equipped || item.qty <= 0) continue
    const gear = getRecord('gear', item.ref)
    if (!gear) continue
    const supply = itemSupply(item)
    if (supply && !supply.remaining) continue
    for (const [cost, ids] of Object.entries(itemUses)) {
      if (!ids.includes(baseId(gear.id))) continue
      add('item/' + item.id + '/' + cost, cost === 'bonus' ? 'bonus' : 'action', {
        name: item.name, reference: { type: 'gear', id: gear.id }, description: gear.description,
        usesAttack: cost === 'attack', item, supply, potion: baseId(gear.id) === 'potion_of_healing',
      })
    }
  }
}
