import { z } from 'zod'
import { canonicalSpellId } from './spellIds.js'

// Forma del formato v2. Gli oggetti di gioco conservano anche i campi specifici
// delle singole regole (effetti, scelte, colonne di progressione, ecc.).
const text = z.string().regex(/\S/)
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/)
  .refine(value => !Object.hasOwn(Object.prototype, value) && value !== 'prototype', 'ID riservato')
// Resolve historical spell IDs before duplicate and reference checks.
const spellId = id.overwrite(canonicalSpellId)
const ids = z.array(id)
// Le alternative sono locali alla fonte. Il solo ruleset del manuale non basta.
const proficiencyAlternatives = z.array(z.strictObject({
  type: z.enum(['skill', 'tool', 'savingThrow']),
  id,
  options: z.union([z.literal('any'), z.literal('artisan'), z.array(text).min(1)]),
})).optional()
const count = z.int().nonnegative()
const level = z.int().min(1).max(20)
const named = z.looseObject({
  id, name: text, description: z.string().optional(), page: z.int().positive().nullish(),
})

function collection(record) {
  return z.array(record).superRefine((rows, ctx) => {
    const seen = new Set()
    rows.forEach(({ id }, index) => {
      if (seen.has(id)) ctx.addIssue({ code: 'custom', path: [index, 'id'], message: 'ID duplicato: ' + id })
      seen.add(id)
    })
  })
}

const progression = z.looseObject({
  level, features: ids,
  spellSlots: z.array(count).optional(),
  pactSlots: z.looseObject({ count, level }).optional(),
})
const equipmentOption = z.looseObject({
  gold: count.optional(),
  items: z.array(z.looseObject({ name: text, ref: id.optional(), toolChoice: z.boolean().optional(), quantity: z.int().positive() })).optional(),
})
const characterClass = named.extend({
  proficiencyAlternatives,
  hitDie: z.string().regex(/^d(6|8|10|12)$/),
  primaryAbility: ids, primaryMode: text, savingThrows: ids,
  armorProficiencies: ids, weaponProficiencies: ids, toolProficiencies: ids,
  skillChoices: z.looseObject({ count, options: ids }),
  standardArray: z.record(id, count),
  startingEquipment: z.array(equipmentOption.extend({ id })).min(1),
  subclassLevel: level, weaponMasteryChoices: count,
  columns: z.array(z.looseObject({ key: text, label: text })),
  spellcasting: z.looseObject({ ability: id, type: text, spellList: id }).nullable(),
  levels: z.array(progression).length(20),
  multiclass: z.looseObject({}),
})
const subclass = named.extend({
  classId: id, levels: z.array(progression).min(1),
  spellcasting: z.looseObject({ ability: id, cantripList: id, levels: z.array(z.looseObject({ level })) }).optional(),
})
const background = named.extend({
  proficiencyAlternatives,
  abilityScoreOptions: ids, skillProficiencies: ids, feat: id, featChoice: id.optional(),
  toolProficiency: z.union([z.looseObject({ id }), z.looseObject({ choice: id })]),
  equipment: z.looseObject({ a: equipmentOption, b: equipmentOption }),
})
const feature = named.extend({
  proficiencyAlternatives,
  upgradeOf: id.optional(), sharesPool: id.optional(),
  byClass: z.record(id, z.strictObject({ page: z.int().positive(), description: text })).optional(),
})
const traitOption = named.extend({
  grants: z.array(z.looseObject({ spell: spellId.optional() })).optional(),
})
const trait = named.extend({
  choice: z.discriminatedUnion('type', [
    z.looseObject({ type: z.literal('skill'), options: z.union([ids, z.literal('any')]) }),
    z.looseObject({ type: z.literal('option'), options: collection(traitOption).min(1) }),
    z.looseObject({ type: z.literal('feat'), category: id }),
  ]).optional(),
})
const schoolId = z.enum(['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'])
const spell = named.extend({
  id: spellId,
  level: z.int().min(0).max(9), school: text, schoolId, classes: ids, castingTime: text,
  range: text, duration: text, components: text,
})
const feat = named.extend({
  proficiencyAlternatives,
  category: z.enum(['origin', 'general', 'fighting_style', 'epic_boon']),
  variants: collection(named).optional(),
  prerequisiteFeature: id.optional(),
  prerequisite: z.strictObject({
    raw: text.optional(), level: level.optional(),
    requirement: z.enum(['light', 'medium', 'heavy', 'shields', 'spellcasting', 'fighting_style']).optional(),
    ability: z.strictObject({ anyOf: ids, min: count }).optional(),
  }).optional(),
  choices: collection(z.looseObject({
    id, type: id, options: z.union([z.literal('any'), z.array(text)]),
    schoolIds: z.array(schoolId).optional(),
  }).overwrite(choice => choice.type === 'spell' && Array.isArray(choice.options)
    ? { ...choice, options: choice.options.map(canonicalSpellId) }
    : choice)).optional(),
  benefits: z.array(z.looseObject({ type: id, spell: spellId.optional(), tool: id.optional() })).optional(),
})
const equipment = z.strictObject({
  weapons: collection(named.extend({
    mastery: id, properties: z.array(named), category: text, kind: text, damage: text, damageType: text,
  })),
  armor: collection(named.extend({
    category: text, ac: z.union([z.looseObject({ base: count }), z.looseObject({ bonus: count })]),
  })),
  tools: collection(named.extend({ ability: id, group: text, variants: collection(named).optional() })),
  gear: collection(named),
  weaponProperties: collection(named),
}).partial()

const rules = z.strictObject({
  languages: z.strictObject({ common: text, standard: z.array(text), rare: z.array(text) }),
  alignments: collection(named),
  xpByLevel: z.array(count).length(20),
  pointBuy: z.strictObject({ budget: count, min: count, max: count, costs: z.record(id, count) }),
  standardArray: z.array(count).length(6),
})
const section = z.looseObject({
  defaultPage: z.int().positive().optional(), title: text, introduction: z.string(), pages: z.string().optional(),
  sections: z.array(z.looseObject({ title: text, text: z.string() })),
})
const referenceSections = z.strictObject({
  class: section.extend({ classDescriptions: z.record(id, z.string()) }),
  subclass: section, species: section, background: section, feat: section, spell: section,
  weapon: section, armor: section, tool: section, gear: section, condition: section, rule: section,
})

// Un pacchetto può fornire solo alcune collezioni. La composizione avviene
// prima della verifica dei riferimenti verso il resto del catalogo.
export const catalogSchema = z.strictObject({
  abilities: collection(named.extend({ short: text })),
  skills: collection(named.extend({ ability: id })),
  conditions: collection(named),
  classes: collection(characterClass),
  features: collection(feature),
  subclasses: collection(subclass),
  subclassFeatures: collection(feature),
  species: collection(named.extend({
    speed: count, size: text, creatureType: text, traits: z.array(z.union([id, z.looseObject({ id })])),
  })),
  traits: collection(trait),
  backgrounds: collection(background),
  feats: collection(feat),
  equipment,
  maneuvers: collection(named),
  masteryRules: collection(named),
  spells: collection(spell),
  rules,
  referenceSections,
}).partial()

const aliases = z.record(id, id)
const legacyIds = z.strictObject({
  classes: aliases, subclasses: aliases, species: aliases, backgrounds: aliases,
  features: aliases, subclassFeatures: aliases, feats: aliases, traits: aliases,
  spells: aliases, gear: aliases, armor: aliases, weaponProperties: aliases,
  maneuvers: aliases, traitOptions: aliases, toolVariants: aliases,
  conditions: aliases, weapons: aliases, masteryRules: aliases, tools: aliases,
})

export const packageSchema = z.strictObject({
  manifest: z.strictObject({
    id, name: text, version: z.string().regex(/^\d+\.\d+\.\d+$/),
    schemaVersion: z.literal(2), language: z.literal('it'), ruleset: z.enum(['2024', '2014']),
    supplement: z.boolean().optional(),
    attribution: text.optional(), shortName: text.max(20).optional(),
  }),
  data: catalogSchema.refine(data => Object.keys(data).some(key =>
    key !== 'equipment' || Object.keys(data.equipment).length > 0), 'Pacchetto senza collezioni'),
  compatibility: z.strictObject({ legacyIds }).optional(),
})
