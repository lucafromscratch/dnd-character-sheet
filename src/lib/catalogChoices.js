import { customSource } from './data/sourceIndex.js'
import { variants, origins, visibleId, pinnedId } from './dataAccess.js'

const groups = {
  weapon: 'weapons', armor: 'armor', gear: 'gear', tool: 'tools', spell: 'spells',
  class: 'classes', subclass: 'subclasses', species: 'species', feat: 'feats', background: 'backgrounds',
  trait: 'traits', traitOption: 'traits', classFeature: 'features', subclassFeature: 'subclassFeatures',
  condition: 'conditions', rule: 'masteryRules',
}

export function sourceAddress(type, id) {
  if (type === 'rule' && id.startsWith('property-')) return ['weaponProperties', id.slice(9)]
  if (type === 'rule' && !origins('masteryRules', id).length) return ['maneuvers', id]
  return [groups[type], id]
}

export function selectedSources(type, id) {
  const sources = origins(...sourceAddress(type, id))
  const pinned = id?.split('@')[1]
  return pinned ? sources.filter(source => source.id === pinned) : sources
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

export function customChoices(library, categories) {
  const types = { weapons: 'weapon', items: 'gear', spells: 'spell', traits: 'trait', feats: 'feat' }
  return categories.flatMap(group => library.data[group].map(model => ({
    ...model, model, customGroup: group, kind: model.armor ? 'armor' : types[group],
    id: '~' + group + '.' + model.id, sources: [customSource],
  })))
}
