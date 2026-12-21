import { bundledSource } from './data/sourceIndex.js'
import { getRecord, provider } from './dataAccess.js'

// The sheet holds IDs only for these fields, so keep their display names even
// when today's built-in catalog is replaced by a smaller one.
const keepLabel = new Set(['classes', 'subclasses', 'species', 'backgrounds', 'choice', 'conditions', 'weapons', 'tools'])
const progression = new Set(['classes', 'subclasses', 'feature', 'choice'])
const sources = new Map([
  ['class', 'classes'], ['subclass', 'subclasses'], ['species', 'species'],
  ['background', 'backgrounds'], ['feat', 'feature'], ['feature', 'feature'],
])

// Some sheet fields can point to more than one catalog collection. Remember
// which one supplied a record so a same-ID entry elsewhere cannot replace it.
const groups = {
  feature: ['features', 'subclassFeatures', 'traits', 'feats'],
  choice: ['feats', 'maneuvers'],
  equipment: ['weapons', 'armor', 'tools', 'gear'],
}

const text = value => typeof value === 'string' ? value : ''
const list = value => Array.isArray(value) ? value : []
const readable = id => text(id).split('__').at(-1).replace(/[_.-]+/g, ' ').replace(/^./, c => c.toUpperCase())
const savedRef = (character, group, id) => character.meta?.catalogRefs?.[group + '/' + id]

function resolve(group, id, collection) {
  const candidates = groups[group] ?? [group]
  const target = candidates.includes(collection) ? collection : candidates.find(g => getRecord(g, id))
  return { target, row: getRecord(target, id) }
}

export function characterLabel(character, group, id) {
  const saved = savedRef(character, group, id)
  const { row } = resolve(group, id, saved?.collection)
  return row?.name || text(saved?.name) || readable(id)
}

export function inspectCharacterCatalog(character) {
  const refs = {}
  const missing = new Map()
  let holdArmorClass = false
  let blockLevelUp = false

  function visit(group, id, { name, optional, equipped, collection, variant } = {}) {
    if (!text(id)) return
    const key = group + '/' + id
    const saved = savedRef(character, group, id)
    const baseId = variant ? id.split(':')[0] : id
    const { target, row } = resolve(group, baseId, collection ?? saved?.collection)
    const option = variant && row?.variants?.find(entry => entry.id === variant)
    const available = row && (!variant || option)
    if (!available && optional && !saved) return
    const sourceId = available ? row.id : baseId
    const source = sourceId.endsWith('@' + bundledSource.id)
      ? { packageId: bundledSource.id, packageName: bundledSource.name }
      : available ? provider(target, sourceId) : saved
    const label = available ? (option ? row.name + ' (' + option.name + ')' : row.name)
      : text(saved?.name) || text(name) || missing.get(key)?.name
    // Only copy labels and provenance, never a package payload or arbitrary imported metadata.
    if (keepLabel.has(group) || source) {
      refs[key] = {
        ...(label && { name: label }),
        ...(groups[group] && target && { collection: target }),
        ...(text(source?.packageId) && { packageId: source.packageId, packageName: text(source.packageName) }),
      }
    }
    if (!available) {
      missing.set(key, { group, id, name: label || readable(id), packageId: text(source?.packageId), packageName: text(source?.packageName) })
      if (progression.has(group)) blockLevelUp = true
      if (equipped || progression.has(group)) holdArmorClass = true
    }
    return row
  }

  function visitSource(source) {
    for (const part of text(source).split('|')) {
      const split = part.indexOf(':')
      const group = sources.get(part.slice(0, split))
      if (split > 0 && group) visit(group, part.slice(split + 1))
    }
  }

  visit('species', character.speciesId)
  visit('backgrounds', character.backgroundId)
  for (const entry of list(character.classes)) {
    if (!entry) continue
    visit('classes', entry.classId)
    visit('subclasses', entry.subclassId)
  }
  for (const feature of list(character.features)) {
    if (!feature) continue
    // Manual features have arbitrary IDs. Only catalog features have typed sources.
    if (!feature.customFeat) {
      const linked = text(feature.source).includes(':') && sources.has(feature.source.split(':')[0])
      visit('feature', feature.id, { name: feature.name, optional: !linked })
    }
    visitSource(feature.source)
  }
  for (const [id, choices] of Object.entries(character.featureChoices ?? {})) {
    if (!Array.isArray(choices) || !choices.length) continue
    const feature = visit('feature', id)
    const catalog = feature?.choice?.catalog
    const collection = catalog === 'fightingStyles' ? 'feats' : catalog === 'maneuvers' ? 'maneuvers' : null
    for (const option of choices) visit('choice', option, { collection })
  }
  for (const spell of list(character.spellcasting?.spells)) {
    if (!spell) continue
    visit('spells', spell.catalogId, { name: spell.name })
    visit('classes', spell.spellList)
    visitSource(spell.source)
  }
  for (const item of list(character.equipment)) {
    if (!item) continue
    visit('equipment', item.ref, { name: item.name, equipped: item.equipped })
  }
  for (const attack of list(character.attacks)) {
    if (!attack) continue
    visit('weapons', attack.weaponId, { name: attack.name })
    visit('masteryRules', attack.mastery)
  }
  for (const id of list(character.weaponMasteries)) visit('weapons', id)
  for (const id of list(character.conditions)) visit('conditions', id)
  // The tool field also allows free text. Only report an unresolved saved reference.
  for (const id of list(character.toolProficiencies)) {
    visit('tools', id, { optional: true, variant: text(id).split(':')[1] })
  }
  for (const [id, entries] of Object.entries(character.skillProfSources ?? {})) {
    visit('skills', id)
    for (const entry of list(entries)) visitSource(entry?.source)
  }
  return { refs, missing: [...missing.values()], blockLevelUp, holdArmorClass }
}

// Recompute from the current sheet, so deleting a reference also drops its hint.
// Keep unresolved hints through autosaves, edits and JSON round trips.
export function withCatalogReferences(character) {
  const { refs } = inspectCharacterCatalog(character)
  return { ...character, meta: { ...character.meta, catalogRefs: refs } }
}
