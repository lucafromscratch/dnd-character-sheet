import {
  getClass, getSpecies, getBackground, getFeat, findFeature, findSubclassFeature,
} from './dataAccess.js'
import { draftFeat } from './libraryFeats.js'
import { hpIssue } from './creationHp.js'
import { lineageSpellChoice } from './speciesGrants.js'
import {
  ABILITY_IDS, STANDARD_ARRAY, POINT_BUY, STEPS, LANGUAGE_COUNT, pointBuyCost, hasValidFeatChoices,
  draftTools, getRequirements, eligibleGeneralFeats, getSpellRequirements,
  getBackgroundSpellRequirements, skillConflicts, speciesTraits, selectedFeatChoiceEntries,
} from './creationDraft.js'

const missingFeatChoiceErrors = (draft, phases) => selectedFeatChoiceEntries(draft)
  .filter(({ phase, feat, key }) =>
    phases.includes(phase) && !hasValidFeatChoices(draft, feat, key)
  )
  .map(({ feat }) => `featChoices:${feat.id}`)

// Validazione condivisa delle scelte di classe: stesso core per il passo 'class' della
// creazione e per il level-up. Con { levelUp: true } si omettono i controlli solo-creazione
// (equipment e skillConflict). Il check 'level' (1-20) resta in validateStep, è creation-only.
export const validateClassSelections = (draft, req, { levelUp = false } = {}) => {
  const errors = []
  if (req.needsSubclass && !draft.subclassId) errors.push('subclass')
  if (draft.classSkills.length !== req.skills) errors.push('skills')
  if (draft.expertise.length !== req.expertise) errors.push('expertise')
  if (draft.masteries.length !== req.masteries) errors.push('masteries')
  if (req.toolChoice && draft.toolChoices.length !== req.toolChoice.count) errors.push('tools')
  if (draftTools(draft, req.progression).conflicts.length) errors.push('toolConflict')
  if (draft.maneuvers.length !== req.maneuvers) errors.push('maneuvers')
  for (const f of req.styleFeatures) if (!draft.styles[f.id]) errors.push(`style:${f.id}`)
  for (const f of req.profFeatures) {
    const pick = draft.profChoices[f.id] || {}
    const need = findSubclassFeature(f.id)?.choice ?? findFeature(f.id)?.choice
    if (need?.type === 'skill') {
      const selections = Array.isArray(pick.skills) ? pick.skills : pick.skill ? [pick.skill] : []
      if (selections.length !== (need.count ?? 1)) errors.push(`prof:${f.id}`)
    } else if ((need?.skills && !pick.skill) || (need?.tools && !pick.tool)) errors.push(`prof:${f.id}`)
  }
  for (const level of req.asiLevels) {
    const pick = draft.asi[level]
    if (pick?.choice === 'feat') {
      const feat = eligibleGeneralFeats(draft).find((candidate) => candidate.id === pick.feat)
      if (!feat) errors.push(`asi:${level}`)
      else if (!hasValidFeatChoices(draft, feat, `asi:${level}:${feat.id}`)) errors.push(`featChoices:${feat.id}`)
    } else if (!pick?.a || (pick.mode !== 'plus2' && (!pick.b || pick.b === pick.a))) errors.push(`asi:${level}`)
  }
  if (req.epicBoon && !draft.boon) errors.push('boon')
  else if (req.epicBoon && !hasValidFeatChoices(draft, getFeat(draft.boon), `boon:${draft.boon}`)) {
    errors.push(`featChoices:${draft.boon}`)
  }
  if (!levelUp) {
    if (!req.levelUp && !draft.multiclass && !getClass(draft.classId).startingEquipment.some((o) => o.id === draft.equipment)) errors.push('equipment')
    if (skillConflicts(draft).length) errors.push('skillConflict')
  }
  return errors
}

// ---------------------------------------------------------------- validazione per passo
export const validateStep = (draft, step) => {
  const errors = []
  if (step === 'species') {
    const species = getSpecies(draft.speciesId)
    if (!species) return ['species']
    for (const trait of speciesTraits(draft)) {
      if (trait.choice && !draft.speciesChoices[trait.id]) errors.push(`trait:${trait.id}`)
      if (trait.choice?.type === 'feat' && draft.speciesChoices[trait.id]) {
        const feat = draftFeat(draft, draft.speciesChoices[trait.id])
        if (!hasValidFeatChoices(draft, feat, `species:${trait.id}`)) errors.push(`featChoices:${feat.id}`)
      }
    }
    const lineage = speciesTraits(draft).find((trait) => ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id))
    if (lineage && !draft.speciesSpellcastingAbility) errors.push('speciesSpellcastingAbility')
    const selectedLineage = lineage?.choice?.options.find((option) => option.id === draft.speciesChoices[lineage.id])
    if (lineageSpellChoice(selectedLineage) && !draft.speciesSpellChoices?.[lineage.id]) errors.push(`speciesSpell:${lineage.id}`)
  }
  if (step === 'class') {
    const req = getRequirements(draft)
    if (!req) return ['class']
    if (!Number.isInteger(draft.level) || draft.level < 1 || draft.level > 20) errors.push('level')
    errors.push(...validateClassSelections(draft, req))
  }
  if (step === 'background') {
    const bg = getBackground(draft.backgroundId)
    if (!bg) return ['background']
    const { mode, plus2, plus1 } = draft.bgAbility
    if (mode !== 'plus1x3') {
      if (!plus2 || !plus1 || plus2 === plus1) errors.push('bgAbility')
      if ([plus2, plus1].some((id) => id && !bg.abilityScoreOptions.includes(id))) errors.push('bgAbility')
    }
    if ((bg.toolProficiency.variant || bg.toolProficiency.choice) && !draft.bgTool) errors.push('bgTool')
    if (draftTools(draft).conflicts.length) errors.push('toolConflict')
    if (draft.languages.length !== LANGUAGE_COUNT) errors.push('languages')
    const spellReq = getBackgroundSpellRequirements(draft)
    if (spellReq && (draft.bgSpells?.cantrips?.length ?? 0) !== spellReq.cantrips) errors.push('originCantrips')
    if (spellReq && !draft.bgSpells?.spell) errors.push('originSpell')
    if (skillConflicts(draft).length) errors.push('skillConflict')
    errors.push(...missingFeatChoiceErrors(draft, ['background']))
  }
  if (step === 'abilities') {
    if (draft.abilityMethod === 'standard' && new Set(ABILITY_IDS.map((id) => draft.standard[id])).size !== 6) errors.push('standard')
    if (draft.abilityMethod === 'standard' && !ABILITY_IDS.every((id) => STANDARD_ARRAY.includes(draft.standard[id]))) errors.push('standard')
    if (draft.abilityMethod === 'pointbuy' && pointBuyCost(draft.pointBuy) > POINT_BUY.budget) errors.push('pointbuy')
    if (draft.abilityMethod === 'manual' && !ABILITY_IDS.every((id) => draft.manual[id] >= 3 && draft.manual[id] <= 18)) errors.push('manual')
  }
  if (step === 'spells') {
    const req = getSpellRequirements(draft)
    if (req) {
      if (draft.spells.cantrips.length !== req.cantrips) errors.push('cantrips')
      if (draft.spells.prepared.length !== req.prepared) errors.push('prepared')
    }
  }
  if (step === 'class' || step === 'review') {
    const issue = hpIssue(draft)
    if (issue) errors.push(issue)
  }
  if (step === 'review') {
    if (!draft.name.trim()) errors.push('name')
    errors.push(...missingFeatChoiceErrors(draft, ['species', 'background', 'class']))
  }
  return errors
}

export const isDraftComplete = (draft) => STEPS.every((step) => validateStep(draft, step).length === 0)
