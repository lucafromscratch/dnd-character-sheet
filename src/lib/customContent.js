import { z } from 'zod'
import { v4 as uuid } from 'uuid'

// Only transferable fields belong in custom.json. Character state (including notes,
// training, preparation, quantity and equipment links) stays on the sheet.
const id = z.string().regex(/^[a-zA-Z0-9_.-]+$/)
const text = z.string().default('')
const weight = z.number().nonnegative().default(0)
const named = { id, name: z.string().trim().min(1), description: text }
const ids = z.array(z.string()).default([])
const benefits = z.strictObject({
  ability: text, abilityAmount: z.int().min(1).max(2).default(1),
  skills: ids, expertise: ids, tools: ids, languages: ids, weapons: ids, armor: ids,
  spellList: text, spellAbility: text, cantrips: ids, spells: ids, other: text,
})
const armor = z.strictObject({
  category: z.enum(['light', 'medium', 'heavy', 'shields']),
  ac: z.strictObject({
    base: z.int().nonnegative().optional(), addDex: z.boolean().optional(),
    dexMax: z.number().nullish(), bonus: z.int().nonnegative().optional(),
  }),
}).refine(row => row.category === 'shields' ? row.ac.bonus != null : row.ac.base != null)
const definitions = {
  weapons: z.strictObject({
    ...named, weight, damageDice: z.string().trim().min(1), damageType: text,
    properties: text, range: text, mastery: text, baseWeaponId: z.string().optional(),
    extraBonus: z.number().default(0), extraDamageBonus: z.number().default(0),
  }),
  items: z.strictObject({ ...named, weight, armor: armor.optional() }),
  spells: z.strictObject({
    ...named, level: z.int().min(0).max(9), school: text, castingTime: text, range: text,
    duration: text, components: text, ritual: z.boolean().default(false), concentration: z.boolean().default(false),
  }),
  traits: z.strictObject(named),
  feats: z.strictObject({ ...named, benefits }),
}
export const customGroups = Object.keys(definitions)
export const editorKinds = { weapons: 'attack', items: 'item', spells: 'spell', traits: 'feature', feats: 'feature' }
const fields = Object.fromEntries(customGroups.map(group => [group, Object.keys(definitions[group].shape).filter(k => k !== 'id')]))
const collection = schema => z.array(schema).superRefine((rows, ctx) => {
  const seen = new Set()
  rows.forEach(({ id }, index) => {
    if (seen.has(id)) ctx.addIssue({ code: 'custom', path: [index, 'id'], message: 'ID duplicato: ' + id })
    seen.add(id)
  })
}).default([])

export const customSchema = z.strictObject({
  manifest: z.strictObject({ id: z.literal('custom'), schemaVersion: z.literal(1) }),
  data: z.strictObject(Object.fromEntries(customGroups.map(group => [group, collection(definitions[group])]))),
})
export const emptyCustom = () => customSchema.parse({ manifest: { id: 'custom', schemaVersion: 1 }, data: {} })
export const customCount = library => customGroups.reduce((n, key) => n + library.data[key].length, 0)
export const customModel = (library, ref) => ref && customGroups.includes(ref.group)
  ? library.data[ref.group].find(row => row.id === ref.id) : undefined

export function makeModel(group, draft, id = uuid()) {
  const values = Object.fromEntries(fields[group].map(key => [key, draft[key]]))
  if (group === 'weapons' && draft.gear) values.weight = draft.gear.weight
  return definitions[group].parse({ id, ...values })
}

export function linkCustom(entry, group, model) {
  return { ...entry, custom: true, customRef: { group, id: model.id }, customOverrides: [] }
}

// The values on the sheet double as a portable snapshot when the library is
// missing. Override names are explicit so a new revision never looks like an edit.
export function resolveCustom(entry, library, reset = false) {
  const ref = entry?.customRef
  const model = customModel(library, ref)
  if (!model || !entry.custom) return entry
  const overrides = !reset && Array.isArray(entry.customOverrides) ? entry.customOverrides : []
  const result = { ...entry, customOverrides: overrides }
  for (const key of fields[ref.group]) {
    if (overrides.includes(key)) continue
    if (model[key] === undefined) delete result[key]
    else result[key] = structuredClone(model[key])
  }
  if (ref.group === 'spells' && !result.level) result.prepared = true
  return result
}

export function saveLocalChanges(previous, draft, library) {
  const ref = previous?.customRef
  if (!ref || !customGroups.includes(ref.group)) return draft
  const model = customModel(library, ref)
  const overrides = new Set(Array.isArray(previous.customOverrides) ? previous.customOverrides : [])
  for (const key of fields[ref.group]) {
    const value = JSON.stringify(draft[key])
    if (value === JSON.stringify(previous[key])) continue
    if (model && value === JSON.stringify(model[key])) overrides.delete(key)
    else overrides.add(key)
  }
  return { ...draft, customOverrides: [...overrides] }
}

export function syncCustomCharacter(character, library) {
  if (!character) return character
  const sync = entry => resolveCustom(entry, library)
  const attacks = character.attacks.map(sync)
  const linked = new Map(attacks.filter(a => a?.customRef && a.equipmentId).map(a => [a.equipmentId, a]))
  const equipment = character.equipment.map(item => {
    const attack = linked.get(item?.id)
    return attack && item?.custom && !item.ref ? linkedWeaponItem(item, attack) : sync(item)
  })
  return {
    ...character, attacks, equipment, features: character.features.map(sync),
    spellcasting: { ...character.spellcasting, spells: character.spellcasting.spells.map(sync) },
  }
}

export function linkedWeaponItem(item, attack) {
  const { name, notes, description, weight, customRef, customOverrides } = attack
  return { ...item, name, notes, description, weight: weight ?? item.weight, customRef, customOverrides }
}
