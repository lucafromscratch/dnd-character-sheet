import { z } from 'zod'
import { hitDieSides } from './hitDice.js'

// Check the shapes consumed by the sheet before migration fills defaults.
// Older exports can be partial. Keep the original data (including extensions)
// and leave catalog resolution and homebrew validation to their own importers.
const text = z.string()
const number = z.number()
const strings = z.array(text)
const dictionary = <T extends z.ZodType>(schema: T) => z.record(text, schema)
const fields = <T extends z.ZodRawShape>(shape: T) => z.object(shape).partial()
const rows = <T extends z.ZodRawShape>(shape: T) => z.array(fields(shape))
const named = {
  id: text, name: text, source: text.nullable(), description: text, notes: text,
  customRef: fields({ group: text, id: text }).nullable(), customOverrides: strings,
}
const storedSchema = fields({
  meta: fields({ id: z.union([text, z.int()]) }),
  name: text, notes: text, portrait: text, languages: text,
  speciesId: text, backgroundId: text, speciesChoices: dictionary(text), speciesSpellChoices: dictionary(text),
  classes: rows({ classId: text, subclassId: text.nullable(), level: number }),
  classGrants: z.array(fields({
    legacy: z.boolean(), multiclass: z.boolean(), hpBase: z.int(), hpAfter: z.int().positive(), castingAbility: text,
    abilities: dictionary(z.int().min(0).max(30)), choices: dictionary(strings),
    savingThrowProfs: strings, languages: strings, weaponMasteries: strings,
    weaponProficiencies: strings, armorProficiencies: strings, toolProficiencies: strings,
    spellIds: strings, manualSpells: strings,
  }).extend({ classId: text })),
  abilities: dictionary(number), savingThrowProfs: dictionary(z.boolean()),
  skillProfSources: dictionary(rows({ source: text.nullable(), level: z.union([z.literal(1), z.literal(2)]) })),
  skillOverrides: dictionary(fields({ mode: text, level: number, value: number })),
  hp: fields({ current: number, max: number, temp: number }),
  deathSaves: fields({ successes: number, failures: number, stable: z.boolean() }),
  hitDice: rows({
    classId: text, die: z.union([text, number]).refine(value => hitDieSides(value) > 0),
    total: number, current: number,
  }),
  conditions: strings, weaponMasteries: strings, armorProficiencies: strings,
  weaponProficiencies: strings, toolProficiencies: strings,
  abilityChoices: rows({ classId: text, level: number, bonuses: dictionary(number) }),
  featureChoices: dictionary(strings),
  features: rows({ ...named, resourceId: text, level: number,
    picks: rows({ type: text, values: strings }),
    choices: rows({ type: text, options: z.union([z.literal('any'), strings]) }),
  }),
  resources: dictionary(fields({ used: number, source: text.nullable() })),
  currency: dictionary(number),
  equipment: rows({ ...named, ref: text.nullable(), qty: number, weight: number }),
  attacks: rows({ ...named, weaponId: text.nullable(), automaticProficiency: z.boolean(), damageDice: text, damageType: text, ability: text }),
  spellcasting: fields({
    ability: text, slots: dictionary(fields({ total: number, used: number })),
    spells: rows({ ...named, catalogId: text.nullable(), level: number, spellList: text.nullable() }),
  }),
  notesData: fields({
    entries: rows({ title: text, body: text, tags: z.array(z.union([text, fields({ name: text })])) }),
    npcs: rows(named), places: rows(named),
  }),
})

export const sheetSchema = storedSchema.extend({
  xp: number, speed: number, exhaustion: number, ac: number, initiativeBonus: number,
  hands: fields({ left: text.nullable(), right: text.nullable() }).nullable(),
  deathSaves: fields({ successes: number, failures: number, stable: z.boolean(), massive: z.boolean() }),
  concentration: z.object({
    name: text.trim().min(1), id: text.optional(), checks: z.array(z.int().positive()).optional(),
  }).nullable(),
  combat: fields({
    thrownWeapons: rows({ id: text, ref: text.nullable(), groundId: text, used: number }),
    ammoSpent: rows({ id: text, ref: text, used: number }),
  }).nullable(),
}).partial()

export type StoredSheet = z.infer<typeof storedSchema>
export type SheetInput = z.infer<typeof sheetSchema>

export function looksLikeSheet(input: unknown): input is Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const row = input as Record<string, unknown>
  if (row.format || row.campaigns || row.entries || (row.manifest && row.data)) return false
  return ['name', 'classes', 'abilities', 'hp', 'speciesId', 'features', 'spellcasting', 'portrait', 'meta']
    .some(field => Object.hasOwn(row, field))
}

// Migration and crash recovery must preserve existing snapshots even if a
// newer external importer would require a correction before accepting them.
export function isStoredSheet(input: unknown): input is StoredSheet {
  return looksLikeSheet(input) && storedSchema.safeParse(input).success
}
