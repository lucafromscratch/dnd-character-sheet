import { getSpecies, findFeature, findSubclassFeature, getFeat, SPELLS } from './dataAccess.js'
import { speciesBenefits } from './speciesGrants.js'
import { isLibraryFeat } from './libraryFeats.js'
import { featureTraining } from './proficiencyOverlaps.js'
import {
  featChoiceSelections, featChoiceState, getProgression, getSpellRequirements, selectedFeat,
} from './creationDraft.js'
import { applySpellGrantEffects, fixedSpellGrantEffects } from './spellGrants.js'
import { normalizeFeatBenefits, resolvedFeatBenefitEffects } from './effectAdapter.js'
import { invalidSubclass } from './levelDraft.js'

export const newFeatures = (character, draft) => {
  if (!draft || invalidSubclass(draft)) return []
  const progression = getProgression(draft)
  if (!progression) return []
  const entry = character.classes.find((c) => c.classId === draft.classId)
  const subclassIsNew = Boolean(draft.subclassId && !entry?.subclassId)
  return progression.features
    .filter((f) => (f.source.startsWith('subclass:') && subclassIsNew) || f.level >= (draft.fromLevel ?? 1))
    .filter((f) => {
      const record = findFeature(f.id) ?? findSubclassFeature(f.id)
      return !(record?.choice?.type === 'abilityScoreImprovement' || f.id.startsWith('subclass_') || record?.choice?.category === 'epic_boon')
    })
    .filter((f, i, all) => all.findIndex((g) => g.id === f.id && g.source === f.source) === i)
    .filter((f) => !character.features.some((e) => e.id === f.id && e.source === f.source))
}

export function levelFeatures(character, draft, { req, classSource, characterLevelAfter, normalizeInput, applyEffectsWithDiagnostics, onDiagnostic }) {
  const gainedFeatures = newFeatures(character, draft)
  const features = [...character.features, ...gainedFeatures.map((f) => ({ id: f.id, name: f.name, source: f.source, level: f.level }))]
  const gainedFeatureGrantEffects = gainedFeatures.flatMap((feature) => {
    const { grants } = featureTraining(feature)
    if (!grants) return []
    return normalizeInput({
      grants,
      choiceId: feature.id,
      source: feature.source,
      level: feature.level,
    })
  })
  const gainedFeatureGrantResult = applyEffectsWithDiagnostics(gainedFeatureGrantEffects)
  const featBenefitEffects = []
  for (const level of req.asiLevels) {
    const pick = draft.asi[level]
    if (pick?.choice !== 'feat' || !pick.feat) continue
    if (isLibraryFeat(pick.feat)) continue
    const feat = getFeat(pick.feat)
    const selections = featChoiceSelections(draft, feat, `asi:${level}:${feat.id}`)
    features.push(selectedFeat(feat, classSource, selections, characterLevelAfter))
    featBenefitEffects.push(...resolvedFeatBenefitEffects(feat, selections, {
      source: `feat:${feat.id}`,
      level: characterLevelAfter,
      choiceId: feat.id,
    }, featChoiceState(draft, `asi:${level}:${feat.id}`), { onDiagnostic }))
  }
  if (draft.boon) {
    const boon = getFeat(draft.boon)
    const selections = featChoiceSelections(draft, boon, `boon:${boon.id}`)
    features.push(selectedFeat(boon, classSource, selections, characterLevelAfter))
    featBenefitEffects.push(...resolvedFeatBenefitEffects(boon, selections, {
      source: `feat:${boon.id}`,
      level: characterLevelAfter,
      choiceId: boon.id,
    }, featChoiceState(draft, `boon:${boon.id}`), { onDiagnostic }))
  }
  return { features, gainedFeatures, gainedFeatureGrantResult, featBenefitEffects }
}

export function levelChoices(character, draft, progression) {
  const featureChoices = { ...character.featureChoices }
  for (const [featureId, styleId] of Object.entries(draft.styles)) featureChoices[featureId] = [...(featureChoices[featureId] ?? []), styleId]
  if (progression.maneuverFeature && draft.maneuvers.length) {
    const id = progression.maneuverFeature.id
    featureChoices[id] = [...(featureChoices[id] ?? []), ...draft.maneuvers]
  }
  return featureChoices
}

export function levelSpells(character, draft, { features, gainedFeatures, characterLevelAfter, featBenefitEffectResult, onDiagnostic }) {
  const spellReq = getSpellRequirements(draft)
  let spellcasting = !character.spellcasting.ability && spellReq?.ability
    ? { ...character.spellcasting, ability: spellReq.ability }
    : character.spellcasting
  const spellGrantEffects = gainedFeatures.flatMap((feature) => {
    const record = findFeature(feature.id) ?? findSubclassFeature(feature.id)
    return fixedSpellGrantEffects(record?.grants, {
      source: feature.source,
      level: characterLevelAfter,
      grantLevel: draft.level,
    }, SPELLS, { onDiagnostic })
  })
  // I benefici della specie dipendono dal livello totale, anche in multiclasse.
  const species = getSpecies(character.speciesId)
  const speciesSource = 'species:' + character.speciesId
  const lineage = speciesBenefits(species, character.speciesChoices, characterLevelAfter)
  for (const trait of lineage.traits) {
    if (trait.level === characterLevelAfter && !features.some(f => f.source === speciesSource && f.id === trait.id)) {
      features.push({ id: trait.id, source: speciesSource, level: trait.level, name: trait.name, description: trait.description })
    }
    const option = trait.choice?.type === 'option' && trait.choice.options.find(o => o.id === character.speciesChoices?.[trait.id])
    for (const grants of [trait.grants, option?.grants]) {
      if (!Array.isArray(grants)) continue
      const gained = grants.filter(grant => grant.spell && (grant.level ?? trait.level) === characterLevelAfter)
      spellGrantEffects.push(...fixedSpellGrantEffects(gained, {
        source: speciesSource, level: characterLevelAfter, grantLevel: characterLevelAfter,
      }, SPELLS, { onDiagnostic }))
    }
  }
  // Un'unica passata su grant dei privilegi e incantesimi dei talenti: il patch degli effects
  // dei talenti è già calcolato sopra (featBenefitEffectResult), quindi passa come
  // additionalSpellPatch invece di rieseguire applyEffects e duplicarne le diagnostiche.
  // Stesso pattern di characterBuilder.js.
  const featSpellPatch = featBenefitEffectResult.patch.spellcasting?.spells ?? []
  if (spellGrantEffects.length || featSpellPatch.length) {
    spellcasting = {
      ...spellcasting,
      spells: applySpellGrantEffects({
        effects: spellGrantEffects,
        spells: spellcasting.spells,
        spellCatalog: SPELLS,
        onDiagnostic,
        additionalSpellPatch: featSpellPatch,
        options: { speciesSource, speciesAbility: character.speciesSpellcastingAbility },
      }),
    }
  }
  return spellcasting
}

export const ownedStatisticEffects = (features, onDiagnostic) => features.flatMap((feature) => {
  const feat = getFeat(feature.id)
  const definitions = feature.customFeat ? feature.benefits : feat?.benefits
  const benefits = Array.isArray(definitions)
    ? definitions.filter((benefit) => benefit?.type === 'modifyStatistic')
    : []
  if (!benefits.length) return []
  return normalizeFeatBenefits(benefits, {
    source: feature.customFeat ? feature.source : `feat:${feat.id}`,
    // Its original acquisition level can exceed the current level after
    // removing another class. This benefit has already been applied.
    level: 1,
    choiceId: feature.id,
  }, onDiagnostic)
})
