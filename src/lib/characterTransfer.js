import { z } from 'zod'
import { v4 as uuid } from 'uuid'
import { customCount, customGroups, customModel, customSchema, emptyCustom, makeModel } from './customContent.js'
import { normalizeMigratedCharacter } from './characterModel.js'
import { withCatalogReferences } from './characterCatalog.js'
import { migrateLegacyCharacter } from './legacyMigration.js'
import { hitDieSides } from './hitDice.js'
import { checkCharacterValues } from './characterIntegrity.js'

// Only follow links on the sheet. A weapon can have two links, one on the
// attack and one on the inventory item, but needs only one definition.
function references(sheet) {
  const groups = Object.fromEntries(customGroups.map(group => [group, new Map()]))
  const collect = (entries, allowed) => {
    for (const entry of entries ?? []) {
      const ref = entry?.customRef
      if (!entry?.custom || !ref?.id || !allowed.includes(ref.group)) continue
      const refs = groups[ref.group]
      if (!refs.has(ref.id)) refs.set(ref.id, [])
      refs.get(ref.id).push(entry)
    }
  }
  collect(sheet.attacks, ['weapons'])
  collect(sheet.equipment, ['items', 'weapons'])
  collect(sheet.features, ['traits', 'feats'])
  collect(sheet.spellcasting?.spells, ['spells'])
  return groups
}

export function exportSheet(character, library, attribution) {
  const sheet = withCatalogReferences(character)
  const output = { ...sheet, meta: { ...sheet.meta, srdAttribution: attribution.trim() } }
  delete output.portraitKey
  const embedded = emptyCustom()
  const refs = references(sheet)
  for (const group of customGroups) {
    for (const [id, entries] of refs[group]) {
      let model = customModel(library, { group, id })
      if (!model) {
        // Deleted or missing model. Recover only reusable fields from the
        // snapshot, never a feat's character-specific selections or spent uses.
        const entry = entries[0]
        const draft = entry.acquired ? { ...entry, benefits: entry.acquired.template } : entry
        try {
          model = makeModel(group, draft, id)
        } catch (error) {
          if (!error.issues) throw error
          // An incomplete snapshot (e.g. inventory item without its attack)
          // still travels on the sheet, but cannot become a library model.
          continue
        }
      }
      embedded.data[group].push(model)
    }
  }
  if (customCount(embedded)) output.homebrew = embedded
  else delete output.homebrew
  return output
}

// Parsed models have canonical field order. Reimporting the same sheet reuses
// its previous copy even if the original ID is occupied by a different model.
function destinationId(model, existing, reserved) {
  for (let i = 1; ; i++) {
    const id = i === 1 ? model.id : model.id + '-import-' + i
    if (i > 1 && reserved.has(id)) continue
    const local = existing.get(id)
    if (!local || JSON.stringify(local) === JSON.stringify({ ...model, id })) return id
  }
}

// Check the shapes consumed by the sheet before migration fills defaults.
// Older exports can be partial. Keep the original data (including extensions)
// and leave catalog resolution and homebrew validation to their own importers.
const text = z.string()
const number = z.number()
const strings = z.array(text)
const dictionary = schema => z.record(text, schema)
const fields = shape => z.object(shape).partial()
const rows = shape => z.array(fields(shape))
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

const sheetSchema = storedSchema.extend({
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

function reviewSheet(input) {
  const result = sheetSchema.safeParse(input)
  if (!result.success) return { invalid: result.error.issues[0].path.join('.') }
  // Keep extension fields that Zod does not know, including homebrew models.
  const sheet = migrateLegacyCharacter(structuredClone(input))
  if (Object.keys(input.resources ?? {}).length !== Object.keys(sheet.resources ?? {}).length) {
    return { invalid: 'resources' }
  }
  return checkCharacterValues(sheet)
}

export function invalidSheetField(input) {
  const { invalid, repairs } = reviewSheet(input)
  return invalid ?? repairs?.[0]?.field ?? null
}

function looksLikeSheet(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      input.format || input.campaigns || input.entries || (input.manifest && input.data)) return false
  if (!['name', 'classes', 'abilities', 'hp', 'speciesId', 'features', 'spellcasting', 'portrait', 'meta']
    .some(field => Object.hasOwn(input, field))) return false
  return true
}

// Migration and crash recovery must preserve existing snapshots even if a
// newer external importer would require a correction before accepting them.
export function isStoredSheet(input) {
  return looksLikeSheet(input) && storedSchema.safeParse(input).success
}

export function isSheet(input) {
  return looksLikeSheet(input) && invalidSheetField(input) === null
}

export function importSheet(input, current) {
  const { repairs, ...result } = prepareSheet(input, current)
  return repairs?.length === 0 ? result : null
}

// A prepared import is never persisted until all repairs have been approved.
export function prepareSheet(input, current) {
  if (!looksLikeSheet(input)) return { invalid: '' }
  const review = reviewSheet(input)
  if (!review.sheet) return review
  const { repairs } = review
  const sheet = normalizeMigratedCharacter(review.sheet)
  // Older exports can omit row keys. Assign them once before saving, so
  // editing or removing one anonymous row cannot change all its siblings.
  for (const rows of [sheet.equipment, sheet.attacks, sheet.spellcasting.spells]) {
    for (const row of rows) row.id ??= uuid()
  }
  const bundle = sheet.homebrew
  delete sheet.homebrew
  if (bundle === undefined) return { sheet, library: current, conflicts: 0, repairs }

  const incoming = customSchema.parse(bundle)
  const refs = references(sheet)
  const featIds = new Map()
  const { library, conflicts } = importModels(current, incoming, refs, featIds)
  // Update feat IDs, sources and resource keys together.
  return {
    repairs,
    sheet: featIds.size ? migrateLegacyCharacter(sheet, { featIds }) : sheet,
    library, conflicts,
  }
}

// With no sheet filter, include unused models from a complete library too.
export function importModels(current, incoming, refs, featIds) {
  const library = structuredClone(current)
  let changed = false
  let conflicts = 0
  for (const group of customGroups) {
    const existing = new Map(library.data[group].map(row => [row.id, row]))
    const reserved = refs?.[group] ?? new Set(incoming.data[group].map(row => row.id))
    for (const model of incoming.data[group]) {
      const linked = refs?.[group].get(model.id)
      if (refs && !linked) continue
      const id = destinationId(model, existing, reserved)
      if (id !== model.id) {
        conflicts++
        for (const entry of linked ?? []) {
          if (group === 'feats' && entry.id === 'homebrew/' + model.id) {
            featIds.set(entry.id, 'homebrew/' + id)
          }
          entry.customRef = { group, id }
        }
      }
      if (!existing.has(id)) {
        const row = { ...model, id }
        existing.set(id, row)
        library.data[group].push(row)
        changed = true
      }
    }
  }
  return { library: changed ? library : current, conflicts }
}
