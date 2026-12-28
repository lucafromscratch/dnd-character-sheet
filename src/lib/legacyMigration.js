import { canonicalSpellId } from './data/spellIds.js'
import { getDataRegistry } from './data/dataRegistry.js'

// Both pre-localization English saves and Italian saves point directly at
// canonical IDs. Only catalog references are rewritten, never free text or UUIDs.
const { legacyIds: ids } = getDataRegistry()
const featureIds = { ...ids.features, ...ids.subclassFeatures, ...ids.traits, ...ids.feats }
const itemIds = { ...ids.weapons, ...ids.armor, ...ids.tools, ...ids.gear }
const choiceIds = { ...ids.feats, ...ids.maneuvers }
const sources = new Map([
  ['class', ids.classes], ['subclass', ids.subclasses], ['species', ids.species],
  ['background', ids.backgrounds], ['feat', ids.feats], ['feature', featureIds],
])

function lookup(table, value) {
  return table && typeof value === 'string' && Object.hasOwn(table, value) ? table[value] : value
}

function sourceId(value, libraryId) {
  if (typeof value !== 'string') return value
  return value.split('|').map(part => {
    const colon = part.indexOf(':')
    if (colon < 0) return libraryId(part)
    const type = part.slice(0, colon)
    return type + ':' + lookup(sources.get(type), part.slice(colon + 1))
  }).join('|')
}

function toolId(value) {
  if (typeof value !== 'string') return value
  const [base, variant, ...rest] = value.split(':')
  const tool = lookup(ids.tools, base)
  if (variant === undefined) return tool
  if (rest.length || !['gaming_set', 'musical_instrument'].includes(tool)) return value
  return tool + ':' + lookup(ids.toolVariants, variant)
}

function remapFields(record, fields) {
  if (!record || typeof record !== 'object') return record
  const result = { ...record }
  for (const [field, convert] of Object.entries(fields)) {
    if (Object.hasOwn(record, field)) result[field] = convert(record[field])
  }
  return result
}

const list = convert => values => Array.isArray(values) ? values.map(convert) : values
const spellId = value => canonicalSpellId(lookup(ids.spells, value))
const ref = table => value => lookup(table, value)
const entries = (key, convert) => obj => Object.fromEntries(
  Object.entries(obj ?? {}).map(([id, value]) => [key(id), convert(value)]),
)

function withoutSuggestions(choice) {
  if (!choice?.suggested) return choice
  const { suggested, ...rest } = choice
  return rest
}

function customBenefits(value) {
  return remapFields(value, {
    spellList: ref(ids.classes), cantrips: list(spellId), spells: list(spellId),
    tools: list(toolId),
  })
}

export function migrateLegacyCharacter(value, { featIds } = {}) {
  const classId = ref(ids.classes)
  const firstClass = classId(value?.classes?.[0]?.classId)
  // Only rename linked feats, together with the grants and uses owned by them.
  const renamed = new Map(featIds)
  if (Array.isArray(value?.features)) {
    for (const f of value.features) {
      if (f?.customRef?.group === 'feats' && f.id === 'custom/' + f.customRef.id) {
        renamed.set(f.id, 'homebrew/' + f.customRef.id)
      }
    }
  }
  const libraryId = id => renamed.get(id) ?? id
  const source = id => sourceId(id, libraryId)
  const featureId = id => id === 'subclass_choice' && firstClass
    ? 'subclass_' + firstClass
    : lookup(featureIds, libraryId(id))
  const withSource = record => remapFields(record, { source })
  return remapFields(value, {
    speciesId: ref(ids.species),
    speciesChoices: entries(id => id, libraryId),
    backgroundId: ref(ids.backgrounds),
    classes: list(entry => remapFields(entry, { classId, subclassId: ref(ids.subclasses) })),
    classGrants: list(entry => remapFields(entry, {
      classId, choices: entries(featureId, list(ref(choiceIds))),
      weaponMasteries: list(ref(ids.weapons)), toolProficiencies: list(toolId),
    })),
    hitDice: list(entry => remapFields(entry, { classId })),
    conditions: list(ref(ids.conditions)),
    weaponMasteries: list(ref(ids.weapons)),
    toolProficiencies: list(toolId),
    attacks: list(attack => remapFields(attack, { weaponId: ref(ids.weapons), mastery: ref(ids.masteryRules) })),
    equipment: list(item => remapFields(item, { ref: ref(itemIds) })),
    features: list(feature => remapFields(feature, {
      source, resourceId: featureId,
      ...(feature?.customFeat ? { id: libraryId, benefits: customBenefits, choices: list(withoutSuggestions) } : { id: featureId }),
    })),
    featureChoices: entries(featureId, list(ref(choiceIds))),
    resources: entries(featureId, withSource),
    skillProfSources: entries(id => id, list(withSource)),
    spellcasting: casting => remapFields(casting, {
      spells: list(spell => remapFields(spell, {
        catalogId: spellId, spellList: classId, source,
      })),
    }),
  })
}
