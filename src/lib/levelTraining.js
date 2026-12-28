import { findFeature, findSubclassFeature } from './dataAccess.js'
import { normalizeSavingThrows } from './effectAdapter.js'
import { applyEffectPatch, applySavingThrowPatch, applySkillPatch } from './effectPatch.js'

export function levelTraining(character, draft, {
  req, cls, classSource, existing, normalizeInput, applyEffectsWithDiagnostics, onDiagnostic,
  featBenefitEffectResult, gainedFeatureGrantResult,
}) {
  const classSkillEffects = normalizeInput({
    skillProficiencies: draft.classSkills,
    source: classSource,
    level: draft.level,
  })
  const classSkillEffectResult = applyEffectsWithDiagnostics(classSkillEffects)
  let skillProfSources = applySkillPatch(
    { skillProfSources: character.skillProfSources },
    classSkillEffectResult.patch.skillProfSources,
    { onDiagnostic },
  ).skillProfSources
  const expertiseFeature = req.progression.features.find((feature) => {
    if (feature.level !== draft.level) return false
    const choice = findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice
    return choice?.type === 'expertise'
  })
  const expertiseEffects = normalizeInput({
    choice: { type: 'expertise' },
    selectedChoice: draft.expertise,
    source: expertiseFeature?.source ?? classSource,
    level: draft.level,
    choiceId: expertiseFeature?.id,
  })
  const expertiseEffectResult = applyEffectsWithDiagnostics(expertiseEffects)
  skillProfSources = applySkillPatch(
    { skillProfSources },
    expertiseEffectResult.patch.skillProfSources,
    { onDiagnostic },
  ).skillProfSources
  skillProfSources = applySkillPatch(
    { skillProfSources },
    featBenefitEffectResult.patch.skillProfSources,
    { onDiagnostic },
  ).skillProfSources
  skillProfSources = applySkillPatch(
    { skillProfSources },
    gainedFeatureGrantResult.patch.skillProfSources,
    { onDiagnostic },
  ).skillProfSources
  const proficiencyChoiceEffects = req.profFeatures.flatMap((feature) => {
    const choice = findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice
    const pick = draft.profChoices[feature.id]
    if (choice?.type === 'skill') {
      const selections = Array.isArray(pick?.skills) ? pick.skills : pick?.skill ? [pick.skill] : []
      if (selections.length) {
        return normalizeInput({
          choice,
          selectedChoice: selections,
          source: feature.source,
          level: draft.level,
          choiceId: feature.id,
        })
      }
    }
    if (choice?.skills && pick?.skill) {
      return normalizeInput({
        choice,
        selectedChoice: pick,
        source: classSource,
        level: draft.level,
        choiceId: feature.id,
      })
    }
    return []
  })
  const proficiencyChoiceEffectsResult = applyEffectsWithDiagnostics(proficiencyChoiceEffects)
  skillProfSources = applySkillPatch(
    { skillProfSources },
    proficiencyChoiceEffectsResult.patch.skillProfSources,
    { onDiagnostic },
  ).skillProfSources

  const classProficiencies = character.classes.length === 0
    ? {
        toolProficiencies: cls.toolProficiencies,
        weaponProficiencies: cls.weaponProficiencies,
        armorProficiencies: cls.armorProficiencies,
      }
    : !existing
      ? {
          toolProficiencies: cls.multiclass.tools ?? [],
          weaponProficiencies: cls.multiclass.weapons ?? [],
          armorProficiencies: cls.multiclass.armor ?? [],
        }
      : {}
  const classProficiencyEffects = normalizeInput({
    ...classProficiencies,
    toolProficiencies: [...(classProficiencies.toolProficiencies ?? []), ...draft.toolChoices],
    source: classSource,
    level: draft.level,
  })
  const toolChoiceEffects = Object.entries(draft.profChoices ?? {}).flatMap(([featureId, pick]) =>
    pick?.tool
      ? normalizeInput({
          toolProficiencies: [pick.tool],
          source: classSource,
          level: draft.level,
          choiceId: featureId,
        })
      : [],
  )
  const proficiencyEffectsResult = applyEffectsWithDiagnostics([
    ...classProficiencyEffects,
    ...toolChoiceEffects,
  ])
  const mergeProficiencyPatches = (base = {}, ...extras) => {
    const merged = { ...base }
    for (const extra of extras) {
      for (const [target, operations] of Object.entries(extra ?? {})) {
        merged[target] = [
          ...(Array.isArray(merged[target]) ? merged[target] : merged[target] ? [merged[target]] : []),
          ...(Array.isArray(operations) ? operations : [operations]),
        ]
      }
    }
    return merged
  }
  const featAndClassProficiencyPatch = {
    ...proficiencyEffectsResult.patch,
    toolProficiencies: mergeProficiencyPatches(
      proficiencyEffectsResult.patch.toolProficiencies,
      featBenefitEffectResult.patch.toolProficiencies,
      gainedFeatureGrantResult.patch.toolProficiencies,
    ),
    weaponProficiencies: mergeProficiencyPatches(
      proficiencyEffectsResult.patch.weaponProficiencies,
      featBenefitEffectResult.patch.weaponProficiencies,
      gainedFeatureGrantResult.patch.weaponProficiencies,
    ),
    armorProficiencies: mergeProficiencyPatches(
      proficiencyEffectsResult.patch.armorProficiencies,
      featBenefitEffectResult.patch.armorProficiencies,
      gainedFeatureGrantResult.patch.armorProficiencies,
    ),
  }
  const proficiencies = applyEffectPatch(character, featAndClassProficiencyPatch, { onDiagnostic })

  let savingThrowProfs = character.savingThrowProfs
  const patches = [featAndClassProficiencyPatch, gainedFeatureGrantResult.patch, featBenefitEffectResult.patch]
  if (character.classes.length === 0) {
    // prima classe della scheda: competenze complete
    const savingThrowEffects = normalizeSavingThrows(cls.savingThrows, {
      source: classSource,
      level: draft.level,
    }, onDiagnostic)
    const savingThrowEffectResult = applyEffectsWithDiagnostics(savingThrowEffects)
    patches.push(savingThrowEffectResult.patch)
    savingThrowProfs = applySavingThrowPatch(
      character,
      savingThrowEffectResult.patch.savingThrowProfs,
    ).savingThrowProfs
  }
  savingThrowProfs = applySavingThrowPatch(
    { savingThrowProfs },
    gainedFeatureGrantResult.patch.savingThrowProfs,
  ).savingThrowProfs
  savingThrowProfs = applySavingThrowPatch({ savingThrowProfs }, featBenefitEffectResult.patch.savingThrowProfs).savingThrowProfs

  const featLanguages = applyEffectPatch(character, {
    languages: featBenefitEffectResult.patch.languages,
  }, { onDiagnostic }).languages
  const gainedLanguages = applyEffectPatch(
    { languages: featLanguages },
    { languages: gainedFeatureGrantResult.patch.languages },
    { onDiagnostic },
  ).languages
  return {
    patches,
    savingThrowProfs, skillProfSources, languages: gainedLanguages,
    toolProficiencies: proficiencies.toolProficiencies,
    armorProficiencies: proficiencies.armorProficiencies,
    weaponProficiencies: proficiencies.weaponProficiencies,
  }
}
