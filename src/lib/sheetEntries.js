import { v4 as uuid } from 'uuid'
import { linkedWeaponItem, linkCustom } from './customContent.js'
import { findItem, getWeapon } from './dataAccess.js'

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
