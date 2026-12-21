import { customCount, customGroups, customModel, customSchema, emptyCustom, makeModel } from './customContent.js'
import { normalizeCharacter } from './characterModel.js'
import { withCatalogReferences } from './characterCatalog.js'
import { migrateLegacyCharacter } from './legacyMigration.js'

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

// Check the document before filling defaults. Older exports can be partial.
export function isSheet(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      input.format || input.campaigns || input.entries || (input.manifest && input.data)) return false
  if (!['name', 'classes', 'abilities', 'hp', 'speciesId', 'features', 'spellcasting', 'portrait', 'meta']
    .some(field => Object.hasOwn(input, field))) return false
  if (input.name != null && typeof input.name !== 'string') return false
  if (input.notes != null && typeof input.notes !== 'string') return false
  for (const list of [input.classes, input.attacks, input.equipment, input.features, input.spellcasting?.spells]) {
    if (list != null && (!Array.isArray(list) || list.some(item => !item || typeof item !== 'object' || Array.isArray(item)))) return false
  }
  return true
}

export function importSheet(input, current) {
  if (!isSheet(input)) return null
  const sheet = normalizeCharacter(input)
  if (!sheet) return null
  const bundle = sheet.homebrew
  delete sheet.homebrew
  if (bundle === undefined) return { sheet, library: current, conflicts: 0 }

  const incoming = customSchema.parse(bundle)
  const refs = references(sheet)
  const library = structuredClone(current)
  const featIds = new Map()
  let changed = false
  let conflicts = 0
  for (const group of customGroups) {
    const existing = new Map(library.data[group].map(row => [row.id, row]))
    for (const model of incoming.data[group]) {
      const linked = refs[group].get(model.id)
      if (!linked) continue
      const id = destinationId(model, existing, refs[group])
      if (id !== model.id) {
        conflicts++
        for (const entry of linked) {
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
  // Update feat IDs, sources and resource keys together.
  return {
    sheet: featIds.size ? migrateLegacyCharacter(sheet, { featIds }) : sheet,
    library: changed ? library : current, conflicts,
  }
}
