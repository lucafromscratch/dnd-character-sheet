import {
  getClass, getSubclass, getSubclassesForClass, getClassLevelFeatures, getSubclassLevelFeatures, getClassLevelValue,
} from './dataAccess.js'
import { getResourceFeatureRecord } from './resources.js'

/** Quante scelte "totali" concede un privilegio a un dato livello (valore base + incrementi per livello). */
export const choiceTotal = (choice, grantLevel, level) => {
  if (!choice || level < grantLevel) return 0
  let total = Number(choice.count ?? 0)
  for (const [lv, amount] of Object.entries(choice.byLevel || {})) if (Number(lv) <= level) total += Number(amount)
  return total
}

/**
 * Tutto ciò che una classe concede fino a `entry.level` e le scelte che ne derivano.
 * `fromLevel` limita le scelte a quelle sbloccate da quel livello in poi: 1 per la creazione,
 * il nuovo livello per un avanzamento (così il level-up chiede solo le scelte nuove).
 */
export const buildClassProgression = (entry, fromLevel = 1) => {
  const cls = getClass(entry.classId)
  if (!cls) return null
  const level = entry.level
  const entries = cls.levels.filter((l) => l.level <= level)
  const subclassOptions = getSubclassesForClass(cls.id)
  const needsSubclass = level >= cls.subclassLevel && subclassOptions.length > 0
  const subclass = needsSubclass && entry.subclassId ? getSubclass(entry.subclassId) : null
  const classFeatures = entries.flatMap((l) => getClassLevelFeatures(cls.id, l.level)
    .map((feature) => ({ ...feature, source: `class:${cls.id}`, classId: cls.id, level: l.level })))
  const subclassFeatures = subclass
    ? entries.flatMap((l) => getSubclassLevelFeatures(subclass.id, l.level)
      .map((feature) => ({ ...feature, source: `subclass:${subclass.id}`, classId: cls.id, level: l.level })))
    : []
  const features = [...classFeatures, ...subclassFeatures]
  // Lo stesso privilegio può comparire a più livelli (es. Maestria): le scelte si contano dal primo
  const firstOccurrence = features.filter((f, i) => features.findIndex((g) => g.id === f.id) === i)
  const choiceOf = (feature) => getResourceFeatureRecord(feature.id)?.choice
  const isNew = (feature) => feature.level >= fromLevel
  const delta = (feature, choice) => choiceTotal(choice, feature.level, level) - choiceTotal(choice, feature.level, fromLevel - 1)

  const asiLevels = features.filter((f) => choiceOf(f)?.type === 'abilityScoreImprovement' && isNew(f)).map((f) => f.level)
  const epicBoon = features.some((f) => choiceOf(f)?.type === 'feat' && choiceOf(f).category === 'epic_boon' && isNew(f))
  const styleChoiceFeatures = features.filter((f) => choiceOf(f)?.catalog === 'fightingStyles' && isNew(f))
  const maneuverFeature = firstOccurrence.find((f) => choiceOf(f)?.catalog === 'maneuvers')
  const maneuverCount = maneuverFeature ? delta(maneuverFeature, choiceOf(maneuverFeature)) : 0
  const expertiseCount = firstOccurrence.filter((f) => choiceOf(f)?.type === 'expertise')
    .reduce((sum, f) => sum + delta(f, choiceOf(f)), 0)
  const proficiencyChoiceFeatures = features.filter((f) =>
    ['proficiencies', 'skill'].includes(choiceOf(f)?.type) && isNew(f)
  )
  const weaponMasteryCount = getClassLevelValue(cls.id, level, 'weaponMastery') ?? 0
  const weaponMasteryBefore = fromLevel > 1 ? getClassLevelValue(cls.id, fromLevel - 1, 'weaponMastery') ?? 0 : 0

  return {
    entry, cls, entries, subclassOptions, needsSubclass, subclass, features,
    asiLevels, epicBoon, styleChoiceFeatures, maneuverFeature, maneuverCount, expertiseCount, proficiencyChoiceFeatures,
    weaponMasteryCount, weaponMasteryNew: Math.max(0, weaponMasteryCount - weaponMasteryBefore),
  }
}
