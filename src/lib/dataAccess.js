import { getDataRegistry } from './data/dataRegistry.js'
import { baseId, bundledSource, phbId } from './data/sourceIndex.js'

const registry = getDataRegistry()
const { catalog } = registry
export const { books, variants } = registry

// Keep the original ID on the sheet and the registry exact. Match by collection
// as well as ID (e.g. "shield" is both a spell and a piece of armor).
const coreBooks = books.filter(book => book.id === bundledSource.id || book.id === phbId)
const fallback = coreBooks.length === 1 && !coreBooks[0].supplement ? coreBooks[0] : null
const inactiveSuffix = '@' + (fallback?.id === bundledSource.id ? phbId : bundledSource.id)

export function sheetRecordId(group, id) {
  if (!fallback || typeof id !== 'string' || !id.endsWith(inactiveSuffix)) return id
  const target = id.slice(0, -inactiveSuffix.length) + '@' + fallback.id
  return registry.get(group, target) ? target : id
}

// Manual links, badges and game rules must all follow the same edition.
const forSheet = lookup => (group, id, ...args) => lookup(group, sheetRecordId(group, id), ...args)
const get = forSheet(registry.get)
export const visibleId = forSheet(registry.visibleId)
export const origins = forSheet(registry.origins)
export const provider = forSheet(registry.provider)
export const pinnedId = forSheet(registry.pinnedId)
export const relatedId = forSheet(registry.relatedId)
export const getRecord = get
export const RULES = catalog.rules
export const REFERENCE_SECTIONS = catalog.referenceSections
export const ABILITIES = catalog.abilities
export const SKILLS = catalog.skills
export const CONDITIONS = catalog.conditions
export const CLASSES = catalog.classes
export const FEATURES = catalog.features
export const SPECIES = catalog.species
export const TRAITS = catalog.traits
export const BACKGROUNDS = catalog.backgrounds
export const SUBCLASSES = catalog.subclasses
export const SUBCLASS_FEATURES = catalog.subclassFeatures
export const FEATS = catalog.feats
export const FIGHTING_STYLES = FEATS.filter((f) => f.category === 'fighting_style')
export const EPIC_BOONS = FEATS.filter((f) => f.category === 'epic_boon')
export const ORIGIN_FEATS = FEATS.filter((f) => f.category === 'origin')
export const MANEUVERS = catalog.maneuvers
export const MASTERY_RULES = catalog.masteryRules
export const SPELLS = catalog.spells
export const SPELL_LIST_IDS = [...new Set(CLASSES.map(cls => cls.spellcasting?.spellList).filter(Boolean))]
export const WEAPONS = catalog.equipment.weapons
export const WEAPON_PROPERTIES = catalog.equipment.weaponProperties
export const ARMORS = catalog.equipment.armor
export const TOOLS = catalog.equipment.tools
export const GEAR = catalog.equipment.gear

export const getClass = (id) => get('classes', id)
export const getSubclass = (id) => get('subclasses', id)
export const getSubclassesForClass = (classId) => SUBCLASSES.filter((s) => s.classId === baseId(classId))
export const getSpecies = (id) => get('species', id)
export const getBackground = (id) => get('backgrounds', id)
export const getSkill = (id) => get('skills', id)
export const getWeapon = (id) => get('weapons', id)
export const getTool = (id) => get('tools', id)
export const findFeature = (id, classId) => {
  const feature = get('features', id)
  const variant = feature?.byClass?.[baseId(classId)]
  return variant ? { ...feature, ...variant } : feature
}
export const findSubclassFeature = (id) => get('subclassFeatures', id)
export const findFeat = (id) => get('feats', id)
export const findTrait = (id) => {
  const traitId = typeof id === 'object' && id !== null ? id.id : id
  return get('traits', traitId)
}
const getFeature = (id, classId) => findFeature(id, classId) ?? { id, name: id }
const getSubclassFeature = (id) => findSubclassFeature(id) ?? { id, name: id }
export const getTrait = (id) => {
  const override = typeof id === 'object' && id !== null ? id : null
  const traitId = override?.id ?? id
  const base = findTrait(traitId) ?? { id: traitId, name: traitId }
  const result = override ? { ...base, ...override } : base
  if (traitId === 'darkvision' && result.range) {
    return { ...result, description: `Entro ${result.range} metri vedi nella luce fioca come se fosse luce intensa e nell’oscurità come se fosse luce fioca.` }
  }
  return result
}
export const getFeat = (id) => get('feats', id) ?? { id, name: id }
/** Cerca un oggetto in tutto il catalogo equipaggiamento (armi, armature, strumenti, oggetti). */
export const findItem = (id) => {
  for (const [collection, kind] of [['weapons', 'weapon'], ['armor', 'armor'], ['tools', 'tool'], ['gear', 'gear']]) {
    const item = get(collection, id)
    if (item) return { kind, ...item }
  }
  return null
}

// ---------------------------------------------------------------- livelli di classe
export const getClassLevelFeatures = (classId, level) => {
  const entry = getClass(classId)?.levels.find((l) => l.level === level)
  return entry ? entry.features.map(id => getFeature(id, classId)) : []
}
export const getSubclassLevelFeatures = (subclassId, level) => {
  const entry = getSubclass(subclassId)?.levels.find((l) => l.level === level)
  return entry ? entry.features.map(getSubclassFeature) : []
}
/** Valore di una colonna della tabella di classe (es. 'rage', 'weaponMastery', 'cantripsKnown'). */
export const getClassLevelValue = (classId, level, column) => getClass(classId)?.levels.find((l) => l.level === level)?.[column]

/** Progressione incantesimi di una sottoclasse (Cavaliere Mistico, Mistificatore Arcano), o null. */
export const getSubclassSpellEntry = (subclassId, level) => {
  const sub = getSubclass(subclassId)
  return sub?.spellcasting?.levels.find((l) => l.level === level) ?? null
}
/** Dadi psionici della sottoclasse a un dato livello di classe, o null. */
export const getPsionicDice = (subclassId, level) => {
  const sub = getSubclass(subclassId)
  if (!sub?.psionicDice) return null
  let result = null
  for (const entry of sub.psionicDice) if (entry.level <= level) result = entry
  return result
}

// ---------------------------------------------------------------- incantesimi
export const findSpell = (id) => get('spells', id)
export const loadSpells = async () => SPELLS
