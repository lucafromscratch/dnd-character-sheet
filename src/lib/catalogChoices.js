import { customSource } from './data/sourceIndex.js'
import { variants, origins, visibleId, pinnedId, relatedId, sheetRecordId } from './dataAccess.js'

const groups = {
  weapon: 'weapons', armor: 'armor', gear: 'gear', tool: 'tools', spell: 'spells',
  class: 'classes', subclass: 'subclasses', species: 'species', feat: 'feats', background: 'backgrounds',
  trait: 'traits', traitOption: 'traits', classFeature: 'features', subclassFeature: 'subclassFeatures',
  condition: 'conditions', rule: 'masteryRules',
}

export function sourceAddress(type, id) {
  if (type === 'rule' && id?.startsWith('property-')) return ['weaponProperties', id.slice(9)]
  if (type === 'rule' && !origins('masteryRules', id).length) return ['maneuvers', id]
  return [groups[type], id]
}

export function selectedSources(type, id) {
  if (!id) return []
  if (id.startsWith('~')) return [customSource]
  const [group, record] = sourceAddress(type, id)
  const linked = sheetRecordId(group, record)
  const sources = origins(group, linked)
  const pinned = linked.split('@')[1]
  return pinned ? sources.filter(source => source.id === pinned) : sources
}

// A manual link may point to a specific rule inside a chapter. Resolve the
// rule in the same edition as its parent before falling back to the chapter.
export function referenceSources(reference) {
  if (!reference) return []
  if (typeof reference === 'string') return selectedSources(...reference.split(':'))
  const { type, id, feature, anchor } = reference
  const child = type === 'species' ? anchor : feature
  const target = { class: 'classFeature', subclass: 'subclassFeature', species: 'trait' }[type]
  if (child && target) {
    const sources = selectedSources(target, relatedId(groups[type], id, groups[target], child))
    if (sources.length) return sources
  }
  return selectedSources(type, id)
}

export function referenceKey(type, id) {
  const [group, record] = sourceAddress(type, id)
  const prefix = group === 'weaponProperties' ? 'property-' : ''
  return type + ':' + prefix + visibleId(group, record)
}

export function catalogChoices(kind) {
  const group = groups[kind]
  return variants(group).map(row => ({ ...row, kind, sources: origins(group, row.id) }))
}

export function selectChoice(item, source) {
  if (item.customGroup) return item
  return { ...item, id: pinnedId(groups[item.kind], item.id, source) }
}

const types = { weapons: 'weapon', items: 'gear', spells: 'spell', traits: 'trait', feats: 'feat' }
export function customReference(group, model) {
  return { type: model.armor ? 'armor' : types[group], id: '~' + group + '.' + model.id }
}

export function customChoices(library, categories) {
  return categories.flatMap(group => library.data[group].map(model => {
    const { type, id } = customReference(group, model)
    return { ...model, model, customGroup: group, kind: type, id, sources: [customSource] }
  }))
}
