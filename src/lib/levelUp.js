// Avanzamento di livello e multiclasse: dalla scheda e dalle scelte dell'utente a una modifica (patch) della scheda.
import { getSpecies, getClass, getSubclass, findFeature, findSubclassFeature, getFeat, SPELLS } from './dataAccess.js'
import { speciesBenefits } from './speciesGrants.js'
import { isLibraryFeat, sheetKnowledge } from './libraryFeats.js'
import { featureTraining } from './proficiencyOverlaps.js'
import { abilityMod } from './dndCalc.js'
import { meetsMulticlassPrerequisites } from './multiclass.js'
import {
  abilityChoices, createDraft, featChoiceSelections, featChoiceState, getRequirements, getProgression, getSpellRequirements,
  selectedFeat, validateClassSelections, applyLibraryFeats, draftProficiencies,
} from './characterBuilder.js'
import { applySpellGrantEffects, fixedSpellGrantEffects } from './spellGrants.js'
import {
  normalizeEffectsInput,
  normalizeFeatBenefits,
  normalizeSavingThrows,
  resolveFeatBenefits,
} from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyEffectPatch, applySavingThrowPatch, applySkillPatch } from './effectPatch.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { inspectCharacterCatalog } from './characterCatalog.js'
import { baseId } from './data/sourceIndex.js'
import { dwarvenToughness, validHitDieRoll } from './hitDice.js'
import { setMaxHitPoints } from './health.js'

const maxHitDie = (classId) => Number(getClass(classId)?.hitDie.slice(1) ?? 0)
const invalidSubclass = draft => draft.subclassId && getSubclass(draft.subclassId)?.classId !== draft.classId
const resolvedFeatBenefitEffects = (feat, selections, context, selectionState, onDiagnostic) => {
  const resolved = resolveFeatBenefits(feat, {
    ...(selections ?? {}),
    ...selectionState,
  }, { onDiagnostic, context })
  return normalizeEffectsInput({
    featBenefits: resolved,
    ...context,
  }, { onDiagnostic })
}
export const totalLevel = (character) => character.classes.reduce((sum, c) => sum + c.level, 0)

const ownedStatisticEffects = (features, onDiagnostic) => features.flatMap((feature) => {
  const feat = getFeat(feature.id)
  const definitions = feature.customFeat ? feature.benefits : feat?.benefits
  const benefits = Array.isArray(definitions)
    ? definitions.filter((benefit) => benefit?.type === 'modifyStatistic')
    : []
  if (!benefits.length) return []
  return normalizeFeatBenefits(benefits, {
    source: feature.customFeat ? feature.source : `feat:${feat.id}`,
    level: feature.level ?? 1,
    choiceId: feat.id,
  }, onDiagnostic)
})

const hpStatisticBonusPerLevel = (features) =>
  ownedStatisticEffects(features).reduce((bonus, effect) =>
    effect.target === 'hp.max' && effect.mode === 'perLevel'
      ? bonus + effect.value
      : bonus, 0)

const knownSavingThrows = character => Object.keys(character.savingThrowProfs ?? {}).filter(id => character.savingThrowProfs[id])

/** Bozza per prendere un livello in più in una classe che il personaggio ha già. */
export const levelUpDraft = (character, classId, libraryFeats = []) => {
  const entry = character.classes.find((c) => c.classId === classId)
  if (!entry || !getClass(classId) || invalidSubclass(entry)) return null
  const level = entry.level + 1
  const choices = Object.values(character.featureChoices ?? {}).flat()
  const maneuverFeature = Object.keys(character.featureChoices ?? {}).find((id) => findSubclassFeature(id)?.choice?.catalog === 'maneuvers')
  return {
    ...createDraft(libraryFeats), knownBenefits: sheetKnowledge(character), classId, level, fromLevel: level, knownAbilities: { ...character.abilities }, knownCharacterLevel: totalLevel(character) + 1, knownArmorProficiencies: [...(character.armorProficiencies ?? [])], knownSpellcasting: Boolean(character.spellcasting?.ability), subclassId: entry.subclassId || '', knownSubclass: entry.subclassId || '', backgroundId: '',
    knownSkills: Object.keys(character.skillProfSources ?? {}),
    knownExpertise: Object.entries(character.skillProfSources ?? {}).filter(([, list]) => list.some((s) => s.level >= 2)).map(([skill]) => skill),
    knownSavingThrows: knownSavingThrows(character),
    knownMasteries: [...(character.weaponMasteries ?? [])], knownStyles: choices,
    knownManeuvers: maneuverFeature ? [...character.featureChoices[maneuverFeature]] : [],
  }
}

/** Bozza per aggiungere una nuova classe (primo livello come multiclasse). */
export const multiclassDraft = (character, classId) => ({
  ...createDraft(), classId, level: 1, multiclass: true, knownAbilities: { ...character.abilities }, knownCharacterLevel: totalLevel(character) + 1, knownArmorProficiencies: [...(character.armorProficiencies ?? [])], knownSpellcasting: Boolean(character.spellcasting?.ability), backgroundId: '',
  knownBenefits: sheetKnowledge(character), knownSavingThrows: knownSavingThrows(character),
  knownSkills: Object.keys(character.skillProfSources ?? {}), knownMasteries: [...(character.weaponMasteries ?? [])],
  knownStyles: Object.values(character.featureChoices ?? {}).flat(),
})

/** Bozza per la prima classe di una scheda ancora senza classi (scheda vuota). */
export const firstClassDraft = (character, classId) => ({
  ...createDraft(), classId, level: 1, backgroundId: '', knownSkills: Object.keys(character.skillProfSources ?? {}),
  knownBenefits: sheetKnowledge(character), knownSavingThrows: knownSavingThrows(character),
})

/** Le classi che si possono aggiungere, con il motivo se non si può (requisiti di caratteristica non soddisfatti). */
export const multiclassOptions = (character, classes) =>
  classes.filter((c) => !character.classes.some((e) => e.classId === c.id)).map((c) => ({
    cls: c, allowed: meetsMulticlassPrerequisites([...character.classes.map((e) => e.classId), c.id], character.abilities),
  }))

/** PF guadagnati: media del dado (o tiro), Costituzione e bonus statici per livello. */
export const hpGain = (character, classId, { method = 'average', roll } = {}) => {
  const die = maxHitDie(classId)
  if (!die) return 0
  const bonusPerLevel = dwarvenToughness(character.features) + hpStatisticBonusPerLevel(character.features)
  // il primo livello del primo personaggio dà sempre il massimo del dado
  if (character.classes.length === 0) return Math.max(1, die + abilityMod(character.abilities.con) + bonusPerLevel)
  if (method === 'roll' && !validHitDieRoll(roll, die)) return null
  const base = method === 'roll' ? roll : Math.floor(die / 2) + 1
  return Math.max(1, base + abilityMod(character.abilities.con) + bonusPerLevel)
}

export const validateLevelUp = (draft) => {
  if (!draft || !getClass(draft.classId)) return ['class']
  if (invalidSubclass(draft)) return ['subclass']
  const req = getRequirements(draft)
  if (!req) return ['class']
  return validateClassSelections(draft, req, { levelUp: true })
}

/** Privilegi nuovi che il livello concede (senza i segnaposto delle scelte, che compaiono come scelta effettuata). */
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

/**
 * Calcola la modifica da applicare alla scheda (da passare a updateCharacter).
 * `hp` è l'esito di hpGain; per un nuovo personaggio multiclasse il primo livello non dà il massimo del dado.
 */
export function applyLevelUp(character, draft, hp, { onDiagnostic, keepHp = false } = {}) {
  if (!draft || !getClass(draft.classId) || invalidSubclass(draft) || inspectCharacterCatalog(character).blockLevelUp) return {}
  const existing = character.classes.find(c => c.classId === draft.classId)
  const characterLevelAfter = totalLevel(character) + 1
  const firstClass = character.classes.length === 0
  // La classe scelta o un'altra classe potrebbero essere state rimosse a bozza aperta.
  if (draft.level !== (existing?.level ?? 0) + 1 || characterLevelAfter > 20 ||
      (draft.knownCharacterLevel != null && draft.knownCharacterLevel !== characterLevelAfter) ||
      Boolean(draft.multiclass) !== (!firstClass && !existing) ||
      !Number.isSafeInteger(hp) || hp < 1) return {}
  const normalizeInput = (input) => normalizeEffectsInput(input, { onDiagnostic })
  const cls = getClass(draft.classId)
  const req = getRequirements(draft)
  const { resolveEffects } = draftProficiencies(draft, req.progression)
  const applyEffectsWithDiagnostics = (effects) => applyEffects(resolveEffects(effects), { onDiagnostic })
  const classSource = `class:${cls.id}`

  const classes = existing
    ? character.classes.map((c) => (c === existing ? { ...c, level: draft.level, subclassId: c.subclassId || draft.subclassId } : c))
    : [...character.classes, { classId: cls.id, level: 1, subclassId: '' }]
  // Se manca il conteggio precedente, solo il nuovo dado è sicuramente disponibile.
  // Il riposo lungo ripristinerà anche gli altri dadi della classe.
  const hitDice = [...character.hitDice]
  const index = hitDice.findIndex(d => baseId(d.classId) === baseId(cls.id))
  const previous = hitDice[index]
  const updatedDie = {
    ...previous, classId: previous?.classId ?? draft.classId, die: previous?.die ?? cls.hitDie,
    total: (previous?.total ?? existing?.level ?? 0) + 1, current: (previous?.current ?? 0) + 1,
  }
  if (index < 0) hitDice.push(updatedDie)
  else hitDice[index] = updatedDie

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
    }, featChoiceState(draft, `asi:${level}:${feat.id}`), onDiagnostic))
  }
  if (draft.boon) {
    const boon = getFeat(draft.boon)
    const selections = featChoiceSelections(draft, boon, `boon:${boon.id}`)
    features.push(selectedFeat(boon, classSource, selections, characterLevelAfter))
    featBenefitEffects.push(...resolvedFeatBenefitEffects(boon, selections, {
      source: `feat:${boon.id}`,
      level: characterLevelAfter,
      choiceId: boon.id,
    }, featChoiceState(draft, `boon:${boon.id}`), onDiagnostic))
  }

  // Gli ASI passano dagli effects; i PF si adeguano poi al nuovo modificatore di Costituzione.
  const asiEffects = req.asiLevels.flatMap((level) => normalizeInput({
    choice: { type: 'abilityScoreImprovement' },
    selectedChoice: draft.asi[level],
    source: classSource,
    level: draft.level,
    choiceId: 'asi',
  }))
  const asiEffectResult = applyEffectsWithDiagnostics(asiEffects)
  const featBenefitEffectResult = applyEffectsWithDiagnostics(featBenefitEffects)
  const combinedAbilityPatch = { ...(asiEffectResult.patch.abilities ?? {}) }
  for (const [ability, operations] of Object.entries(featBenefitEffectResult.patch.abilities ?? {})) {
    combinedAbilityPatch[ability] = [
      ...(combinedAbilityPatch[ability] ?? []),
      ...(Array.isArray(operations) ? operations : [operations]),
    ]
  }
  const combinedEffectPatch = {
    ...asiEffectResult.patch,
    ...featBenefitEffectResult.patch,
    abilities: combinedAbilityPatch,
  }
  const patchedAbilities = applyEffectPatch(character, combinedEffectPatch, { onDiagnostic }).abilities
  const abilities = { ...character.abilities }
  for (const ability of Object.keys(combinedAbilityPatch)) {
    abilities[ability] = patchedAbilities[ability]
  }
  const levelsAfter = classes.reduce((sum, c) => sum + c.level, 0)
  const retroactive = (abilityMod(abilities.con) - abilityMod(character.abilities.con)) * levelsAfter
  const maxHp = (firstClass ? 0 : character.hp.max) + hp - hpStatisticBonusPerLevel(character.features) + retroactive
  const ownedStatisticPatch = applyEffectsWithDiagnostics(
    ownedStatisticEffects(character.features, onDiagnostic),
  ).patch.statistics
  const statisticPatch = {}
  for (const patch of [ownedStatisticPatch, featBenefitEffectResult.patch.statistics]) {
    for (const [target, operations] of Object.entries(patch ?? {})) {
      statisticPatch[target] = [
        ...(statisticPatch[target] ?? []),
        ...(Array.isArray(operations) ? operations : [operations]),
      ]
    }
  }
  const updatedStatistics = applyEffectPatch({
    hp: { ...character.hp, max: maxHp },
    ac: character.ac,
    speed: character.speed,
    initiativeBonus: character.initiativeBonus ?? 0,
  }, { statistics: statisticPatch }, {
    level: levelsAfter,
    previousLevel: totalLevel(character),
    onDiagnostic,
  })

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
  if (character.classes.length === 0) {
    // prima classe della scheda: competenze complete
    const savingThrowEffects = normalizeSavingThrows(cls.savingThrows, {
      source: classSource,
      level: draft.level,
    }, onDiagnostic)
    const savingThrowEffectResult = applyEffectsWithDiagnostics(savingThrowEffects)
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

  const featureChoices = { ...character.featureChoices }
  for (const [featureId, styleId] of Object.entries(draft.styles)) featureChoices[featureId] = [...(featureChoices[featureId] ?? []), styleId]
  if (req.progression.maneuverFeature && draft.maneuvers.length) {
    const id = req.progression.maneuverFeature.id
    featureChoices[id] = [...(featureChoices[id] ?? []), ...draft.maneuvers]
  }

  const spellReq = getSpellRequirements(draft)
  let spellcasting = !character.spellcasting.ability && spellReq?.ability
    ? { ...character.spellcasting, ability: spellReq.ability }
    : character.spellcasting
  const spellGrantEffects = gainedFeatures.flatMap((feature) => {
    const record = findFeature(feature.id) ?? findSubclassFeature(feature.id)
    return fixedSpellGrantEffects(record?.grants, {
      source: feature.source,
      level: levelsAfter,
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
  const featLanguages = applyEffectPatch(character, {
    languages: featBenefitEffectResult.patch.languages,
  }, { onDiagnostic }).languages
  const gainedLanguages = applyEffectPatch(
    { languages: featLanguages },
    { languages: gainedFeatureGrantResult.patch.languages },
    { onDiagnostic },
  ).languages
  const updatedCharacterForArmor = {
    ...character,
    classes,
    abilities,
    equipment: character.equipment,
    featureChoices,
  }
  const ac = character.acMode === 'manual' ? character.ac : calculateCharacterArmorClass(updatedCharacterForArmor)

  const startingHp = firstClass && !keepHp ? setMaxHitPoints(character, updatedStatistics.hp.max).hp : character.hp
  const result = {
    classes, hitDice, features, abilities,
    abilityChoices: [...(character.abilityChoices ?? []), ...abilityChoices(draft, req.asiLevels)],
    hp: firstClass ? startingHp : { ...updatedStatistics.hp, current: character.hp.current + hp + retroactive },
    ac,
    speed: updatedStatistics.speed,
    initiativeBonus: updatedStatistics.initiativeBonus,
    savingThrowProfs, skillProfSources,
    toolProficiencies: proficiencies.toolProficiencies,
    armorProficiencies: proficiencies.armorProficiencies,
    weaponProficiencies: proficiencies.weaponProficiencies,
    languages: gainedLanguages,
    weaponMasteries: [...character.weaponMasteries, ...draft.masteries], featureChoices, spellcasting,
  }
  const updated = applyLibraryFeats({ ...character, ...result }, draft)
  return Object.fromEntries(Object.keys(result).map(key => [key, updated[key]]))
}

// Per un privilegio condiviso (es. Stile di combattimento), le fonti e le
// scelte seguono l'ordine di acquisizione, che può differire dall'ordine delle classi.
function remainingChoices(character, ownedBy) {
  const choices = { ...character.featureChoices }
  const grants = [...character.features, ...character.classes.flatMap(c => getProgression(c)?.features ?? [])]
  for (const [id, values] of Object.entries(choices)) {
    const sources = [...new Set(grants
      .filter(f => baseId(f.id) === baseId(id) && f.source && !f.custom && !f.customFeat)
      .map(f => f.source))]
    if (!sources.some(ownedBy)) continue
    if (sources.every(ownedBy)) delete choices[id]
    // Non perdere scelte di altre classi se una vecchia scheda è incompleta.
    else if (values.length === sources.length) choices[id] = values.filter((_, i) => !ownedBy(sources[i]))
  }
  return choices
}

/** Rimuove una classe con i suoi dadi vita e privilegi. I PF massimi restano invariati: si correggono a mano. */
export const removeClassPatch = (character, classId) => {
  const ownedBy = source => baseId(source) === 'class:' + baseId(classId) ||
    (source?.startsWith('subclass:') && getSubclass(source.slice(9))?.classId === baseId(classId))
  return {
    classes: character.classes.filter((c) => c.classId !== classId),
    hitDice: character.hitDice.filter((d) => baseId(d.classId) !== baseId(classId)),
    features: character.features.filter((f) => !ownedBy(f.source)),
    featureChoices: remainingChoices(character, ownedBy),
    abilityChoices: (character.abilityChoices ?? []).filter(choice => choice.classId !== classId),
  }
}
