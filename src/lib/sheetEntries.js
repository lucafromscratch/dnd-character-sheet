import { v4 as uuid } from 'uuid'
import { linkedWeaponItem, linkCustom } from './customContent.js'
import { findItem, getWeapon, visibleId } from './dataAccess.js'
import { attackWeapon } from './attackDetails.js'
import { handKey } from './combatHands.js'

// Le copie hanno identità propria. Non ereditano fonti, consumi, concessioni
// o identificativi usati per deduplicare il catalogo durante un avanzamento.
export function personalCopy(kind, entry, name) {
  const copy = { id: uuid(), name, custom: true }
  if (kind === 'feature') return { ...copy, description: entry.description ?? '', source: '' }
  if (kind === 'spell') {
    const { level, school, castingTime, range, components, duration, ritual, concentration, description } = entry
    return { ...copy, level, school, castingTime, range, components, duration, ritual, concentration, description, prepared: level === 0 }
  }
  if (kind === 'attack') {
    const { ability, proficient, extraBonus, extraDamageBonus, damageDice, damageType, range, properties, mastery, notes } = entry
    return { ...copy, ability, proficient, extraBonus, extraDamageBonus, damageDice, damageType, range, properties, mastery, notes,
      baseWeaponId: entry.weaponId }
  }
  if (kind === 'item') {
    const base = findItem(entry.ref)
    const armor = base?.kind === 'armor' ? { category: base.category, ac: { ...base.ac } } : null
    return { ...copy, qty: 1, weight: entry.weight ?? 0, equipped: false, notes: entry.notes ?? '',
      ...(armor && { armor }) }
  }
  throw new TypeError('Unknown entry type')
}

export function itemReference(item) {
  const record = findItem(item.ref)
  if (!record) return null
  // Le armi usano già "kind" per distinguere mischia e distanza.
  return { type: getWeapon(item.ref) ? 'weapon' : record.kind, id: item.ref }
}

export function armorRecord(item) {
  if (item?.custom && item.armor?.ac) return item.armor
  const record = findItem(item?.ref)
  return record?.kind === 'armor' ? record : null
}

// A standalone attack can occupy a hand just like an inventory item.
export function releaseHandsPatch(character, field, item, left = 0) {
  const key = handKey(field, item)
  const hands = character.hands
  if (!hands || (hands.right !== key && hands.left !== key)) return {}
  const next = { ...hands }
  if (hands.right === key && !left) next.right = null
  if (hands.left === key && (!left || (left === 1 && hands.right === key))) next.left = null
  return { hands: next }
}

// A manual removal drops the whole row, including empty stacks. A sale
// must still be covered by the selected stack when the user confirms.
export function removeEquipmentPatch(character, id, sold) {
  const item = character.equipment.find(row => row.id === id)
  if (!item) return null
  const available = item.qty ?? 1
  const selling = sold !== undefined
  if (selling && (!Number.isSafeInteger(available) || !Number.isSafeInteger(sold) || sold < 1 || sold > available)) return null
  const left = selling ? available - sold : 0
  const equipment = left
    ? character.equipment.map(row => row === item ? { ...row, qty: left } : row)
    : character.equipment.filter(row => row !== item)
  const patch = { equipment, ...releaseHandsPatch(character, 'equipment', item, left) }
  if (left) return patch

  // Preserve independent attack profiles, but do not wield a sold weapon.
  const weapon = selling && getWeapon(item.ref) && visibleId('weapons', item.ref)
  const last = weapon && !equipment.some(row => row.ref && visibleId('weapons', row.ref) === weapon)
  patch.attacks = character.attacks.map(attack => {
    if (attack.equipmentId != null && attack.equipmentId === id) {
      const { equipmentId, ...unlinked } = attack
      return selling ? { ...unlinked, equipped: false } : unlinked
    }
    if (last && !attack.equipmentId && visibleId('weapons', attackWeapon(attack)?.id) === weapon) {
      return { ...attack, equipped: false }
    }
    return attack
  })
  return patch
}

// Lo zaino contiene il peso e la quantità. I numeri per i tiri restano negli
// attacchi. Solo le varianti create insieme condividono nome e note.
export function personalWeaponPatch(character, draft) {
  const { gear, equipmentId, ...attack } = draft
  const existing = character.attacks.find(a => a.id === attack.id)
  if (existing?.weaponId) throw new Error('Cannot replace a catalog weapon')
  const patch = {}
  if (gear) {
    const linked = character.equipment.find(item => item.id === existing?.equipmentId && item.custom && !item.ref)
    let item = {
      id: linked?.id ?? uuid(), custom: true, equipped: linked?.equipped ?? false,
      qty: gear.qty, weight: gear.weight, name: attack.name, notes: attack.notes, description: attack.description,
    }
    if (attack.customRef) item = linkedWeaponItem(item, attack)
    attack.equipmentId = item.id
    patch.equipment = linked ? character.equipment.map(row => row.id === item.id ? item : row) : [...character.equipment, item]
  }
  patch.attacks = existing ? character.attacks.map(row => row.id === attack.id ? attack : row) : [...character.attacks, attack]
  return patch
}

// Each use gets its own identity, even when two characters carry the same model.
export function fromCustomModel(group, model, training = {}) {
  const entry = linkCustom({ ...structuredClone(model), id: uuid() }, group, model)
  if (group === 'weapons') return { ...entry, notes: '', ability: training.ability ?? 'str', proficient: training.proficient ?? false }
  if (group === 'items') return { ...entry, notes: '', qty: 1, equipped: false }
  if (group === 'spells') return { ...entry, prepared: entry.level === 0 }
  return { ...entry, source: '', customFeat: group === 'feats' }
}
