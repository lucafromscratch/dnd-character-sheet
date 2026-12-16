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

function sourceId(value) {
  if (typeof value !== 'string') return value
  return value.split('|').map(part => {
    const colon = part.indexOf(':')
    if (colon < 0) return part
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

function customBenefits(value) {
  return remapFields(value, {
    spellList: ref(ids.classes), cantrips: list(spellId), spells: list(spellId),
    tools: list(toolId),
  })
}

export function migrateLegacyCharacter(value) {
  const classId = ref(ids.classes)
  const firstClass = classId(value?.classes?.[0]?.classId)
  const featureId = id => id === 'subclass_choice' && firstClass
    ? 'subclass_' + firstClass
    : lookup(featureIds, id)
  const withSource = record => remapFields(record, { source: sourceId })
  return remapFields(value, {
    speciesId: ref(ids.species),
    backgroundId: ref(ids.backgrounds),
    classes: list(entry => remapFields(entry, { classId, subclassId: ref(ids.subclasses) })),
    hitDice: list(entry => remapFields(entry, { classId })),
    conditions: list(ref(ids.conditions)),
    weaponMasteries: list(ref(ids.weapons)),
    toolProficiencies: list(toolId),
    attacks: list(attack => remapFields(attack, { weaponId: ref(ids.weapons), mastery: ref(ids.masteryRules) })),
    equipment: list(item => remapFields(item, { ref: ref(itemIds) })),
    features: list(feature => remapFields(feature, {
      source: sourceId, resourceId: featureId,
      ...(feature?.customFeat ? { benefits: customBenefits } : { id: featureId }),
    })),
    featureChoices: entries(featureId, list(ref(choiceIds))),
    resources: entries(featureId, withSource),
    skillProfSources: entries(id => id, list(withSource)),
    spellcasting: casting => remapFields(casting, {
      spells: list(spell => remapFields(spell, {
        catalogId: spellId, spellList: classId, source: sourceId,
      })),
    }),
  })
}
