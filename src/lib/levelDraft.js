// @ts-check
/** @import { Character, ClassLevel } from './models' */
import { getClass, getSubclass, findSubclassFeature } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { sheetKnowledge } from './libraryFeats.js'
import { meetsMulticlassPrerequisites } from './multiclass.js'
import { createDraft, getRequirements } from './creationDraft.js'
import { validateClassSelections } from './creationValidation.js'

/** @param {ClassLevel} draft */
export const invalidSubclass = draft => !!draft.subclassId &&
  baseId(getSubclass(draft.subclassId)?.classId) !== baseId(draft.classId)

/** @param {Pick<Character, 'classes'>} character */
export const totalLevel = character => character.classes.reduce((sum, c) => sum + c.level, 0)

/**
 * @param {Character} character
 * @param {string} classId
 * @param {object[]} [libraryFeats]
 */
function classDraft(character, classId, libraryFeats) {
  return {
    ...createDraft(libraryFeats), classId,
    knownSkills: Object.keys(character.skillProfSources ?? {}),
    knownBenefits: sheetKnowledge(character),
    knownSavingThrows: Object.entries(character.savingThrowProfs ?? {}).filter(([, trained]) => trained).map(([id]) => id),
  }
}

/** @param {Character} character */
function knownProgression(character) {
  return {
    knownAbilities: { ...character.abilities },
    knownCharacterLevel: totalLevel(character) + 1,
    knownArmorProficiencies: [...(character.armorProficiencies ?? [])],
    knownSpellcasting: Boolean(character.spellcasting?.ability),
    knownMasteries: [...(character.weaponMasteries ?? [])],
    knownStyles: Object.values(character.featureChoices ?? {}).flat(),
  }
}

/** Bozza per prendere un livello in più in una classe che il personaggio ha già.
 * @param {Character} character
 * @param {string} classId
 * @param {object[]} [libraryFeats]
 */
export const levelUpDraft = (character, classId, libraryFeats = []) => {
  const entry = character.classes.find(c => baseId(c.classId) === baseId(classId))
  if (!entry || !getClass(entry.classId) || invalidSubclass(entry)) return null
  const level = entry.level + 1
  const maneuverFeature = Object.keys(character.featureChoices ?? {}).find(id => findSubclassFeature(id)?.choice?.catalog === 'maneuvers')
  return {
    ...classDraft(character, entry.classId, libraryFeats), ...knownProgression(character),
    level, fromLevel: level, subclassId: entry.subclassId || '', knownSubclass: entry.subclassId || '',
    knownExpertise: Object.entries(character.skillProfSources ?? {})
      .filter(([, list]) => list.some(s => s.level >= 2)).map(([skill]) => skill),
    knownManeuvers: maneuverFeature ? [...character.featureChoices[maneuverFeature]] : [],
  }
}

/** Bozza per aggiungere una nuova classe.
 * @param {Character} character
 * @param {string} classId
 */
export const multiclassDraft = (character, classId) => ({
  ...classDraft(character, classId), ...knownProgression(character), multiclass: true,
})

/** Bozza per la prima classe di una scheda ancora senza classi.
 * @param {Character} character
 * @param {string} classId
 */
export const firstClassDraft = (character, classId) => classDraft(character, classId)

/** Le classi che si possono aggiungere con i relativi prerequisiti.
 * @template {{ id: string }} T
 * @param {Pick<Character, 'classes' | 'abilities'>} character
 * @param {T[]} classes
 */
export const multiclassOptions = (character, classes) =>
  classes.filter(c => !character.classes.some(e => baseId(e.classId) === baseId(c.id))).map(c => ({
    cls: c, allowed: meetsMulticlassPrerequisites([...character.classes.map(e => e.classId), c.id], character.abilities),
  }))

/** @param {ReturnType<typeof createDraft> | null} draft */
export const validateLevelUp = (draft) => {
  if (!draft || !getClass(draft.classId)) return ['class']
  if (invalidSubclass(draft)) return ['subclass']
  const req = getRequirements(draft)
  if (!req) return ['class']
  return validateClassSelections(draft, req, { levelUp: true })
}
