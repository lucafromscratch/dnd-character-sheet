// Modello della bozza e regole condivise tra creazione e avanzamento.
import { FEATS, getClass } from './dataAccess.js'
import { acquireFeat, libraryOptions } from './libraryFeats.js'
import { hpMethod } from './creationHp.js'
import { FeatChoiceError, resolveFeatBenefits } from './effectAdapter.js'
import { POINT_BUY, emptyScores, suggestedScores, finalScores } from './creationAbilities.js'
import { getProgression, featChoiceSelections, selectedFeatChoiceEntries } from './creationChoices.js'
import { featChoiceState } from './creationTraining.js'
import { getSpellRequirements } from './creationSpells.js'

export {
  ABILITY_IDS, STANDARD_ARRAY, POINT_BUY, suggestedScores, pointBuyCost, baseScores, backgroundBonuses,
  applyAbilityEffects, asiBonuses, finalScores,
} from './creationAbilities.js'
export {
  getProgression, speciesTraits, featChoiceSelections, selectedFeat, abilityChoices,
  selectedFeatChoiceEntries, backgroundAlternatives, startingLanguages, chooseBackgroundFeat,
} from './creationChoices.js'
export {
  takenSkills, featChoiceState, classSkillOptions, toolChoiceOptions, choiceToolId, draftProficiencies,
  draftTools, masteryOptions, isWeaponProficient, trainedWithWeapon, skillConflicts,
} from './creationTraining.js'
export { getSpellRequirements, spellOptions, getBackgroundSpellRequirements } from './creationSpells.js'

export const STEPS = ['species', 'class', 'background', 'abilities', 'spells', 'review']
export const LANGUAGE_COUNT = 2

/** @param {object[]} [libraryFeats] */
export const createDraft = (libraryFeats = []) => ({
  libraryFeats, backgroundFeatId: '',
  name: '', alignment: '', languages: [],
  speciesId: '', speciesChoices: {}, speciesSpellChoices: {}, speciesSpellcastingAbility: '',
  classId: '', level: 1, subclassId: '',
  classSkills: [], expertise: [], masteries: [], toolChoices: [], styles: {}, maneuvers: [], profChoices: {},
  featChoices: {}, proficiencyReplacements: {},
  asi: {}, boon: '', equipment: 'a', hpRolls: null, hpTotal: null,
  backgroundId: '', bgAbility: { mode: 'plus2plus1', plus2: '', plus1: '' }, bgTool: '', bgEquipment: 'a',
  bgSpells: { cantrips: [], spell: '', ability: '' },
  customFeat: null, useCustomFeat: false,
  abilityMethod: 'standard', standard: {}, pointBuy: emptyScores(POINT_BUY.min), manual: emptyScores(10),
  spells: { cantrips: [], prepared: [] },
})

export const hasValidFeatChoices = (draft, feat, key) => {
  if (key.startsWith('background:') && !feat.model &&
      (feat.category !== 'origin' || (!feat.repeatable && Object.values(draft.speciesChoices).includes(feat.id)))) return false
  if (feat?.model) {
    const chosen = selectedFeatChoiceEntries(draft).filter(e => e.feat.id === feat.id)
    if (chosen.length > 1 || draft.knownBenefits?.feats?.includes(feat.id)) return false
    if (feat.category === 'general' && !key.startsWith('asi:')) return false
  }
  if (!Array.isArray(feat?.choices) || !feat.choices.length) return true
  try {
    resolveFeatBenefits(feat, {
      ...(featChoiceSelections(draft, feat, key) ?? {}),
      ...featChoiceState(draft, key),
    }, { context: { level: draft.knownCharacterLevel ?? draft.level } })
    return true
  } catch (error) {
    if (error instanceof FeatChoiceError) return false
    throw error
  }
}

export function applyLibraryFeats(character, draft, strict = true) {
  if (!draft.libraryFeats?.length) return character
  let result = character
  for (const { feat, key, phase } of selectedFeatChoiceEntries(draft)) {
    if (!feat.model) continue
    const source = phase === 'species' ? 'species:' + draft.speciesId
      : phase === 'background' ? 'background:' + draft.backgroundId : 'class:' + draft.classId
    const level = phase === 'class' ? draft.knownCharacterLevel ?? Number(key.split(':')[1]) : 1
    try {
      if (!hasValidFeatChoices(draft, feat, key)) throw new FeatChoiceError('Scelte non valide per ' + feat.name)
      result = acquireFeat(result, feat.model, featChoiceSelections(draft, feat, key), source, level)
    } catch (error) {
      if (strict || !(error instanceof FeatChoiceError)) throw error
    }
  }
  return result
}

/** Quanto serve scegliere per ogni parte della classe. */
export const getRequirements = (draft) => {
  const progression = getProgression(draft)
  if (!progression) return null
  const { cls } = progression
  const levelUp = (draft.fromLevel ?? 1) > 1
  return {
    progression, levelUp,
    skills: levelUp ? 0 : draft.multiclass ? cls.multiclass.skills?.count ?? 0 : cls.skillChoices.count,
    expertise: progression.expertiseCount,
    masteries: levelUp ? progression.weaponMasteryNew : progression.weaponMasteryCount,
    toolChoice: levelUp ? null : draft.multiclass ? cls.multiclass.toolChoice ?? null : cls.toolChoice ?? null,
    maneuvers: progression.maneuverCount,
    styleFeatures: progression.styleChoiceFeatures,
    profFeatures: progression.proficiencyChoiceFeatures,
    asiLevels: progression.asiLevels,
    epicBoon: progression.epicBoon,
    needsSubclass: progression.needsSubclass,
    // Da scegliere adesso: la classe ha una sottoclasse e il personaggio non l'ha ancora.
    chooseSubclass: progression.needsSubclass && !draft.knownSubclass,
  }
}

/** Talenti generali selezionabili per un aumento, filtrati sui prerequisiti noti. */
export const eligibleGeneralFeats = (draft, scores = draft.knownAbilities ?? finalScores(draft)) => FEATS.filter((feat) => {
  if (feat.category !== 'general') return false
  const prereq = feat.prerequisite
  if (!prereq) return true
  const characterLevel = draft.knownCharacterLevel ?? draft.level
  if (prereq.level && characterLevel < prereq.level) return false
  if (prereq.ability) {
    const ids = prereq.ability.anyOf ?? []
    if (!ids.some((id) => (scores[id] ?? 0) >= prereq.ability.min)) return false
  }
  // Match rule identifiers, independently of the Italian prerequisite text.
  const requirement = prereq.requirement
  if (requirement === 'spellcasting') return Boolean(draft.knownSpellcasting || getSpellRequirements(draft))
  if (requirement === 'fighting_style') return Boolean(draft.knownStyles?.length || Object.keys(draft.styles ?? {}).length)
  if (requirement) {
    const armor = new Set([...(draft.knownArmorProficiencies ?? []), ...(getClass(draft.classId)?.armorProficiencies ?? [])])
    return armor.has(requirement)
  }
  return true
}).concat(libraryOptions(draft))

/** Cambia classe azzerando le scelte che dipendevano dalla classe precedente. */
export const resetClassChoices = (draft, classId) => ({
  ...draft, classId, hpMethod: 'average', hpRolls: null, hpTotal: null, subclassId: '', classSkills: [], expertise: [], masteries: [], toolChoices: [], styles: {}, maneuvers: [],
  profChoices: {}, asi: {}, boon: '', equipment: 'a', standard: suggestedScores(classId), spells: { cantrips: [], prepared: [] },
})

/** Dopo un cambio di livello o sottoclasse toglie le scelte che non servono più e ritaglia quelle in eccesso. */
export const pruneDraft = (draft) => {
  const d = { ...draft }
  const req = getRequirements(d)
  if (!req) return d
  if (d.hpRolls) d.hpRolls = Array.from({ length: d.level - 1 }, (_, i) => d.hpRolls[i] ?? null)
  if (d.level === 1 && hpMethod(d) === 'roll') d.hpMethod = 'average'
  if (!req.needsSubclass) d.subclassId = ''
  const next = getRequirements(d)
  d.classSkills = d.classSkills.slice(0, next.skills)
  d.expertise = d.expertise.slice(0, next.expertise)
  d.masteries = d.masteries.slice(0, next.masteries)
  d.maneuvers = d.maneuvers.slice(0, next.maneuvers)
  d.toolChoices = d.toolChoices.slice(0, next.toolChoice?.count ?? 0)
  d.styles = Object.fromEntries(Object.entries(d.styles).filter(([id]) => next.styleFeatures.some((f) => f.id === id)))
  d.profChoices = Object.fromEntries(Object.entries(d.profChoices).filter(([id]) => next.profFeatures.some((f) => f.id === id)))
  d.asi = Object.fromEntries(Object.entries(d.asi).filter(([lv]) => next.asiLevels.includes(Number(lv))))
  if (!next.epicBoon) d.boon = ''
  const spellReq = getSpellRequirements(d)
  d.spells = {
    cantrips: d.spells.cantrips.slice(0, spellReq?.cantrips ?? 0),
    prepared: d.spells.prepared.slice(0, spellReq?.prepared ?? 0),
  }
  return d
}
