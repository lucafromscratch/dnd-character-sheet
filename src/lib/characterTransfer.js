import { v4 as uuid } from 'uuid'
import { customCount, customGroups, customModel, customSchema, emptyCustom, makeModel } from './customContent.js'
import { normalizeMigratedCharacter } from './characterModel.js'
import { withCatalogReferences } from './characterCatalog.js'
import { migrateLegacyCharacter } from './legacyMigration.js'
import { checkCharacterValues } from './characterIntegrity.js'
import { looksLikeSheet, sheetSchema } from './sheetSchema.ts'

export { isStoredSheet } from './sheetSchema.ts'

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
