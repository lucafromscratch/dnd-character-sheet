// Logica pura della creazione guidata: dalla bozza (draft) con le scelte dell'utente alla scheda completa.
// Nessun accesso a DOM o storage, così si può testare con vitest per ogni classe e livello.
import { v4 as uuidv4 } from 'uuid'
import {
  RULES as rules, getClass, getSpecies, getBackground, getFeat, findFeature, findSubclassFeature,
  findItem, getWeapon,
} from './dataAccess.js'
import { draftFeat, isLibraryFeat } from './libraryFeats.js'
import { hpMethod, hpIssue, startingHp } from './creationHp.js'
import { fromCustomModel } from './sheetEntries.js'
import { speciesBenefits, lineageSpellChoice } from './speciesGrants.js'
import { featureTraining } from './proficiencyOverlaps.js'
import { abilityMod } from './dndCalc.js'
import { calculateArmorClass } from './armorClass.js'
import { distanceTextToFeet } from './distance.js'
import { toCharacterSpell } from './spellCatalog.js'
import { applySpellGrantEffects, fixedSpellGrantEffects } from './spellGrants.js'
import { FeatChoiceError, normalizeEffectsInput, resolveFeatBenefits } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import {
  applyEffectPatch, applyArmorProficiencyPatch, applyLanguagePatch, applySavingThrowPatch,
  applySkillPatch, applyToolProficiencyPatch, applyWeaponProficiencyPatch,
} from './effectPatch.js'
import { get } from 'svelte/store'
import { skillName, toolName, t } from '../i18n/index.js'
import {
  ABILITY_IDS, finalScores, getProgression, featChoiceState, featChoiceSelections, selectedFeat,
  abilityChoices, applyLibraryFeats, draftProficiencies, trainedWithWeapon, getSpellRequirements,
  getBackgroundSpellRequirements, applyAbilityEffects, speciesTraits,
} from './creationDraft.js'

// Conserva il punto di ingresso usato dal wizard e dai test dei pacchetti.
export {
  ABILITY_IDS, STANDARD_ARRAY, POINT_BUY, STEPS, LANGUAGE_COUNT, createDraft, suggestedScores,
  pointBuyCost, baseScores, backgroundBonuses, asiBonuses, finalScores, getProgression, takenSkills,
  featChoiceState, featChoiceSelections, selectedFeat, abilityChoices, hasValidFeatChoices,
  applyLibraryFeats, classSkillOptions, toolChoiceOptions, choiceToolId, draftProficiencies, draftTools,
  masteryOptions, isWeaponProficient, trainedWithWeapon, getRequirements, eligibleGeneralFeats, getSpellRequirements,
  spellOptions, backgroundAlternatives, startingLanguages, chooseBackgroundFeat,
  getBackgroundSpellRequirements, skillConflicts, resetClassChoices, pruneDraft,
} from './creationDraft.js'
export { autofillDraft } from './creationAutofill.js'
export { validateClassSelections, validateStep, isDraftComplete } from './creationValidation.js'

// ---------------------------------------------------------------- equipaggiamento, CA, attacchi

export const startingEquipment = (draft) => {
  const cls = getClass(draft.classId)
  const bg = getBackground(draft.backgroundId)
  const classOption = cls?.startingEquipment.find((o) => o.id === draft.equipment) ?? { items: [], gold: 0 }
  const bgOption = draft.bgEquipment === 'b' ? bg?.equipment.b : bg?.equipment.a
  const items = [...(classOption.items ?? []), ...(bgOption?.items ?? [])].map((item) => {
    return item.toolChoice && draft.bgTool ? { ...item, name: toolName(draft.bgTool), ref: undefined } : item
  })
  return { items, gold: (classOption.gold ?? 0) + (bgOption?.gold ?? 0) }
}

export const inventoryItem = (item) => {
  const found = item.ref ? findItem(item.ref) : null
  const note = found?.pack ? `${get(t)('inventory.contains')}: ${found.pack.map((p) => `${p.quantity > 1 ? p.quantity + ' ' : ''}${p.name}`).join(', ')}` : ''
  return {
    id: uuidv4(), name: item.name, qty: item.quantity ?? 1, weight: found?.weight ?? 0,
    equipped: false, notes: note, ref: item.ref,
  }
}

export const attackFromWeapon = (weapon, scores, proficient, id = uuidv4()) => {
  const finesse = weapon.properties.some((p) => p.id === 'finesse')
  const ranged = weapon.kind === 'ranged'
  const ability = ranged || (finesse && abilityMod(scores.dex) > abilityMod(scores.str)) ? 'dex' : 'str'
  const reach = weapon.properties.some((p) => p.id === 'reach')
  const thrown = weapon.properties.find((p) => p.id === 'thrown')
  const range = thrown?.detail ?? (ranged ? weapon.properties.find((p) => p.id === 'ammunition')?.detail : undefined)
  const normal = range?.match(/gittata\s*(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)/i)
  return {
    id, weaponId: weapon.id, name: weapon.name, ability, proficient, extraBonus: 0,
    damageDice: weapon.damage, extraDamageBonus: 0, damageType: weapon.damageType,
    range: distanceTextToFeet(normal ? `${normal[1]} m` : reach ? '3 m' : '1,5 m'),
    properties: weapon.properties.map((p) => (p.detail ? `${p.name} (${p.detail})` : p.name)).join(', '),
    mastery: weapon.mastery, notes: '',
  }
}

// Training is personal even when the weapon definition is shared.
export function customWeaponFor(character, model) {
  const base = getWeapon(model.baseWeaponId)
  if (!base) return fromCustomModel('weapons', model)
  const proficient = trainedWithWeapon(character, base)
  return fromCustomModel('weapons', model, attackFromWeapon(base, character.abilities, proficient))
}

/** Indossa la migliore armatura (e lo scudo) per cui la classe ha competenza. */
const autoEquip = (inventory, scores, classId) => {
  const cls = getClass(classId)
  const armors = inventory.map((i) => ({ i, a: findItem(i.ref) })).filter((x) => x.a?.kind === 'armor' && cls.armorProficiencies.includes(x.a.category))
  const body = armors.filter((x) => x.a.category !== 'shields')
  const best = body.sort((x, y) => computeArmorClass(scores, classId, [y.i]) - computeArmorClass(scores, classId, [x.i]))[0]
  const shield = armors.find((x) => x.a.category === 'shields')
  if (best) best.i.equipped = true
  if (shield) shield.i.equipped = true
  inventory.filter((i) => getWeapon(i.ref)).forEach((i) => { i.equipped = true })
}

// ---------------------------------------------------------------- scheda finale
const hpBonusPerLevel = (draft) => {
  let bonus = 0
  if (speciesTraits(draft).some((t) => t.id.endsWith('__dwarven_toughness'))) bonus += 1
  return bonus
}

const resolvedFeatBenefitEffects = (feat, selections, context, selectionState, strict, onDiagnostic) => {
  let resolved
  try {
    resolved = resolveFeatBenefits(feat, {
      ...(selections ?? {}),
      ...selectionState,
    }, { onDiagnostic, context })
  } catch (error) {
    if (strict || !(error instanceof FeatChoiceError)) throw error
    return []
  }
  return normalizeEffectsInput({
    featBenefits: resolved,
    ...context,
  }, { onDiagnostic })
}

const collectFeatureEffects = (feature, level, sourceFallback, spellCatalog, onDiagnostic) => {
  const source = feature.id ?? sourceFallback
  const effects = normalizeEffectsInput({
    benefits: feature.benefits ?? {},
    source,
    level,
  }, { onDiagnostic })
  effects.push(...fixedSpellGrantEffects(feature.grants, { source, level }, spellCatalog, { onDiagnostic }))
  return applyEffects(effects, { onDiagnostic })
}

const applySkillEffects = (skillSources, patch, onDiagnostic) => {
  if (!patch) return skillSources
  return applySkillPatch({ skillProfSources: skillSources }, patch, { onDiagnostic }).skillProfSources
}

const applyLanguageEffects = (languages, patch, onDiagnostic) => {
  if (!patch) return languages
  return applyLanguagePatch({ languages }, patch, { onDiagnostic }).languages
}

export function buildCharacter(draft, spellCatalog = [], { strictFeatChoices = false, onDiagnostic } = {}) {
  const species = getSpecies(draft.speciesId)
  const bg = getBackground(draft.backgroundId)
  const cls = getClass(draft.classId)
  const progression = getProgression(draft)
  const normalizeInput = (input) => normalizeEffectsInput(input, { onDiagnostic })
  const { resolveEffects } = draftProficiencies(draft, progression)
  const applyEffectsWithDiagnostics = (effects) => applyEffects(resolveEffects(effects), { onDiagnostic })
  let scores = finalScores(draft, { onDiagnostic })
  const level = draft.level
  const features = []
  let skillSources = {}
  const originEffects = []
  const featBenefitEffects = []
  let customFeatEffectResult = null
  const spellGrantEffects = []
  const addSpellGrants = (grants, source) => {
    const effects = fixedSpellGrantEffects(grants, { source, level }, spellCatalog, { onDiagnostic })
    spellGrantEffects.push(...effects)
    return effects
  }
  const featureChoices = {}

  const seenFeatureSpellGrants = new Set()
  for (const feature of progression.features) {
    const key = `${feature.id}|${feature.source}`
    if (seenFeatureSpellGrants.has(key)) continue
    seenFeatureSpellGrants.add(key)
    addSpellGrants(
      (findFeature(feature.id) ?? findSubclassFeature(feature.id))?.grants,
      feature.source,
    )
  }

  // specie
  const speciesSource = `species:${species.id}`
  const { speed, traits } = speciesBenefits(species, draft.speciesChoices, level)
  for (const trait of traits) {
    addSpellGrants(trait.grants, speciesSource)
    const pick = draft.speciesChoices[trait.id]
    const feature = { id: trait.id, name: trait.name, source: speciesSource, description: trait.description }
    if (trait.choice?.type === 'option') {
      const option = trait.choice.options.find((o) => o.id === pick)
      addSpellGrants(option?.grants, speciesSource)
      feature.name = `${trait.name} (${option?.name ?? pick})`
      feature.description = [trait.description, option?.summary].filter(Boolean).join('\n\n')
      if (['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id)) {
        const abilityLabel = { int: 'Intelligenza', wis: 'Saggezza', cha: 'Carisma' }[draft.speciesSpellcastingAbility]
        feature.description += `\n\nCaratteristica da incantatore: ${abilityLabel ?? 'non selezionata'}.`
        if (trait.id === 'elf__elven_lineage') feature.description += ' Gli incantesimi del lignaggio sono sempre preparati; puoi lanciarli una volta senza slot per riposo lungo oppure usando gli slot appropriati.'
      }
    } else if (trait.choice?.type === 'skill') {
      feature.name = `${trait.name} (${skillName(pick)})`
      originEffects.push(...normalizeInput({
        choice: trait.choice,
        selectedChoice: pick,
        source: speciesSource,
        level,
      }))
    } else if (trait.choice?.type === 'feat') {
      const feat = draftFeat(draft, pick)
      if (feat.model) {
        feature.name = trait.name + ' (' + feat.name + ')'
        features.push(feature)
        continue
      }
      addSpellGrants(feat.grants, speciesSource)
      const selections = featChoiceSelections(draft, feat, `species:${trait.id}`)
      featBenefitEffects.push(...resolvedFeatBenefitEffects(feat, selections, {
        source: `feat:${feat.id}`,
        level: 1,
        choiceId: trait.id,
      }, featChoiceState(draft, `species:${trait.id}`), strictFeatChoices, onDiagnostic))
      feature.name = `${trait.name} (${feat.name})`
      features.push(selectedFeat(feat, speciesSource, selections))
    }
    features.push(feature)
  }

  // background
  const bgSource = `background:${bg.id}`
  originEffects.push(...normalizeInput({
    skillProficiencies: bg.skillProficiencies,
    languages: draft.languages,
    source: bgSource,
    level,
  }))
  const backgroundToolEffects = normalizeInput({
    grants: {
      tools: [
        ...(bg.toolProficiency.id && !bg.toolProficiency.variant ? [bg.toolProficiency.id] : []),
        ...(draft.bgTool ? [draft.bgTool] : []),
      ],
    },
    source: bgSource,
    level,
  })
  if (!draft.useCustomFeat && !isLibraryFeat(draft.backgroundFeatId)) {
    const bgFeat = getFeat(draft.backgroundFeatId || bg.feat)
    const variant = !draft.backgroundFeatId && bgFeat.variants?.find((v) => v.id === bg.featChoice)
    const selections = featChoiceSelections(draft, bgFeat, `background:${bg.id}`)
    const chosen = selectedFeat(bgFeat, bgSource, selections)
    if (variant) chosen.name += ` (${variant.name})`
    features.push(chosen)
    addSpellGrants(bgFeat.grants, bgSource)
    featBenefitEffects.push(...resolvedFeatBenefitEffects(bgFeat, selections, {
      source: `feat:${bgFeat.id}`,
      level: 1,
      choiceId: bgFeat.id,
    }, featChoiceState(draft, bgSource), strictFeatChoices, onDiagnostic))
  }
  if (draft.useCustomFeat && !draft.backgroundFeatId && draft.customFeat) {
    const benefits = draft.customFeat.benefits ?? {}
    features.push({
      id: draft.customFeat.id,
      name: String(draft.customFeat.name ?? '').trim() || get(t)('customFeat.defaultName'),
      source: bgSource,
      description: draft.customFeat.description ?? '',
      customFeat: true,
      benefits,
    })
    customFeatEffectResult = collectFeatureEffects(draft.customFeat, level, bgSource, spellCatalog, onDiagnostic)
  }

  const originEffectsResult = applyEffectsWithDiagnostics(originEffects)
  skillSources = applySkillEffects(skillSources, originEffectsResult.patch.skillProfSources, onDiagnostic)

  // classe
  const classSource = `class:${cls.id}`
  const classSavingThrowEffects = normalizeInput({
    savingThrows: cls.savingThrows,
    source: classSource,
    level,
  })
  const classSavingThrowEffectsResult = applyEffectsWithDiagnostics(classSavingThrowEffects)
  let savingThrowProfs = applySavingThrowPatch(
    { savingThrowProfs: Object.fromEntries(ABILITY_IDS.map((id) => [id, false])) },
    classSavingThrowEffectsResult.patch.savingThrowProfs,
  ).savingThrowProfs
  const classSkillEffects = normalizeInput({
    skillProficiencies: draft.classSkills,
    source: classSource,
    level,
  })
  const classSkillEffectsResult = applyEffectsWithDiagnostics(classSkillEffects)
  skillSources = applySkillEffects(skillSources, classSkillEffectsResult.patch.skillProfSources, onDiagnostic)
  const expertiseFeature = progression.features.find((feature) => {
    const choice = findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice
    return choice?.type === 'expertise'
  })
  const expertiseEffects = normalizeInput({
    choice: { type: 'expertise' },
    selectedChoice: draft.expertise,
    source: expertiseFeature?.source ?? classSource,
    level,
    choiceId: expertiseFeature?.id,
  })
  const expertiseEffectsResult = applyEffectsWithDiagnostics(expertiseEffects)
  skillSources = applySkillEffects(skillSources, expertiseEffectsResult.patch.skillProfSources, onDiagnostic)
  const classProficiencyEffects = normalizeInput({
    toolProficiencies: [...cls.toolProficiencies, ...draft.toolChoices],
    weaponProficiencies: cls.weaponProficiencies,
    armorProficiencies: cls.armorProficiencies,
    source: classSource,
    level,
  })
  const proficiencyChoiceEffects = progression.proficiencyChoiceFeatures.flatMap((feature) => {
    const choice = findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice
    const pick = draft.profChoices[feature.id]
    if (choice?.type === 'skill' && Array.isArray(pick?.skills)) {
      return normalizeInput({
        choice,
        selectedChoice: pick.skills,
        source: feature.source,
        level: feature.level,
        choiceId: feature.id,
      })
    }
    if (choice?.type === 'skill' && pick?.skill) {
      return normalizeInput({
        choice,
        selectedChoice: pick.skill,
        source: feature.source,
        level: feature.level,
        choiceId: feature.id,
      })
    }
    if (choice?.type === 'proficiencies' && (pick?.skill || pick?.tool)) {
      return normalizeInput({
        choice,
        selectedChoice: pick,
        source: classSource,
        level,
        choiceId: feature.id,
      })
    }
    return []
  })
  const featureGrantEffects = progression.features.flatMap((feature) => {
    const { grants } = featureTraining(feature)
    if (!grants) return []
    return normalizeInput({
      grants,
      choiceId: feature.id,
      source: feature.source,
      level: feature.level,
    })
  })
  const classProficienciesEffectsResult = applyEffectsWithDiagnostics([
    ...backgroundToolEffects,
    ...classProficiencyEffects,
    ...proficiencyChoiceEffects,
    ...featureGrantEffects,
  ])
  skillSources = applySkillEffects(skillSources, classProficienciesEffectsResult.patch.skillProfSources, onDiagnostic)
  savingThrowProfs = applySavingThrowPatch(
    { savingThrowProfs },
    classProficienciesEffectsResult.patch.savingThrowProfs,
  ).savingThrowProfs
  let toolProficiencies = applyToolProficiencyPatch(
    { toolProficiencies: [] },
    classProficienciesEffectsResult.patch.toolProficiencies,
  ).toolProficiencies
  let weaponProficiencies = applyWeaponProficiencyPatch(
    { weaponProficiencies: [] },
    classProficienciesEffectsResult.patch.weaponProficiencies,
  ).weaponProficiencies
  let armorProficiencies = applyArmorProficiencyPatch(
    { armorProficiencies: [] },
    classProficienciesEffectsResult.patch.armorProficiencies,
  ).armorProficiencies
  const seen = new Set(features.map((f) => `${f.id}|${f.source}`))
  for (const f of progression.features) {
    const record = findFeature(f.id, f.classId) ?? findSubclassFeature(f.id)
    if (record?.choice?.type === 'abilityScoreImprovement' || f.id.startsWith('subclass_') || record?.choice?.category === 'epic_boon') continue
    const key = `${f.id}|${f.source}`
    if (seen.has(key)) continue
    seen.add(key)
    features.push({ id: f.id, name: f.name, source: f.source, level: f.level, description: record?.description ?? '' })
  }
  for (const [featureId, styleId] of Object.entries(draft.styles)) {
    featureChoices[featureId] = [...(featureChoices[featureId] ?? []), styleId]
  }
  if (progression.maneuverFeature && draft.maneuvers.length) featureChoices[progression.maneuverFeature.id] = [...draft.maneuvers]
  if (draft.boon) {
    const boon = getFeat(draft.boon)
    addSpellGrants(boon.grants, classSource)
    const selections = featChoiceSelections(draft, boon, `boon:${boon.id}`)
    featBenefitEffects.push(...resolvedFeatBenefitEffects(boon, selections, {
      source: `feat:${boon.id}`,
      level: 19,
      choiceId: boon.id,
    }, featChoiceState(draft, `boon:${boon.id}`), strictFeatChoices, onDiagnostic))
    features.push(selectedFeat(boon, classSource, selections, 19))
  }
  for (const level of progression.asiLevels) {
    const pick = draft.asi[level]
    if (pick?.choice !== 'feat' || !pick.feat) continue
    if (isLibraryFeat(pick.feat)) continue
    const feat = getFeat(pick.feat)
    addSpellGrants(feat.grants, classSource)
    const selections = featChoiceSelections(draft, feat, `asi:${level}:${feat.id}`)
    featBenefitEffects.push(...resolvedFeatBenefitEffects(feat, selections, {
      source: `feat:${feat.id}`,
      level,
      choiceId: feat.id,
    }, featChoiceState(draft, `asi:${level}:${feat.id}`), strictFeatChoices, onDiagnostic))
    features.push(selectedFeat(feat, classSource, selections, level))
  }

  if (customFeatEffectResult) {
    scores = applyAbilityEffects(scores, customFeatEffectResult.patch.abilities, onDiagnostic)
    skillSources = applySkillEffects(skillSources, customFeatEffectResult.patch.skillProfSources, onDiagnostic)
  }
  const featBenefitEffectResult = applyEffectsWithDiagnostics(featBenefitEffects)
  if (Object.keys(featBenefitEffectResult.patch.abilities ?? {}).length) {
    scores = applyAbilityEffects(scores, featBenefitEffectResult.patch.abilities, onDiagnostic)
  }
  skillSources = applySkillEffects(skillSources, featBenefitEffectResult.patch.skillProfSources, onDiagnostic)
  savingThrowProfs = applySavingThrowPatch({ savingThrowProfs }, featBenefitEffectResult.patch.savingThrowProfs).savingThrowProfs
  toolProficiencies = applyToolProficiencyPatch(
    { toolProficiencies },
    featBenefitEffectResult.patch.toolProficiencies,
  ).toolProficiencies
  weaponProficiencies = applyWeaponProficiencyPatch(
    { weaponProficiencies },
    featBenefitEffectResult.patch.weaponProficiencies,
  ).weaponProficiencies
  armorProficiencies = applyArmorProficiencyPatch(
    { armorProficiencies },
    featBenefitEffectResult.patch.armorProficiencies,
  ).armorProficiencies

  // PF e dadi vita
  const baseMaxHp = startingHp(draft, abilityMod(scores.con) + hpBonusPerLevel(draft))

  // equipaggiamento
  const equipment = startingEquipment(draft)
  const inventory = equipment.items.map(inventoryItem)
  autoEquip(inventory, scores, cls.id)
  const statisticPatch = {}
  for (const patch of [customFeatEffectResult?.patch.statistics, featBenefitEffectResult.patch.statistics]) {
    for (const [target, operations] of Object.entries(patch ?? {})) {
      statisticPatch[target] = [
        ...(statisticPatch[target] ?? []),
        ...(Array.isArray(operations) ? operations : [operations]),
      ]
    }
  }
  const statisticCharacter = applyEffectPatch({
    hp: { max: baseMaxHp },
    ac: calculateArmorClass(scores, cls.id, inventory.filter((i) => i.equipped))
      + (Object.values(draft.styles).includes('defense') &&
        inventory.some((item) => item.equipped && findItem(item.ref)?.kind === 'armor' && findItem(item.ref)?.category !== 'shields')
        ? 1
        : 0),
    speed,
    initiativeBonus: 0,
  }, { statistics: statisticPatch }, { level, onDiagnostic })
  const attacks = []
  const attackedWeapons = new Set()
  for (const item of inventory) {
    const weapon = item.ref ? getWeapon(item.ref) : null
    if (weapon && !attackedWeapons.has(weapon.id)) {
      attackedWeapons.add(weapon.id)
      const proficient = trainedWithWeapon({ weaponProficiencies, classes: [{ classId: cls.id }] }, weapon)
      attacks.push(attackFromWeapon(weapon, scores, proficient))
    }
  }

  // incantesimi
  const spellReq = getSpellRequirements(draft)
  const backgroundSpells = getBackgroundSpellRequirements(draft)
    ? [...(draft.bgSpells?.cantrips ?? []), ...(draft.bgSpells?.spell ? [draft.bgSpells.spell] : [])]
    : []
  const chosen = [...draft.spells.cantrips, ...draft.spells.prepared, ...backgroundSpells]
  const backgroundSpellSet = new Set(backgroundSpells)
  const lineageTrait = speciesTraits(draft).find((trait) => ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id))
  const lineageOption = lineageTrait?.choice?.options.find(option => option.id === draft.speciesChoices[lineageTrait.id])
  const chosenLineageCantrip = lineageSpellChoice(lineageOption) && draft.speciesSpellChoices?.[lineageTrait.id]
  const lineageSpellSet = new Set(chosenLineageCantrip ? [chosenLineageCantrip] : [])
  const spellIds = [...new Set([...chosen, ...(chosenLineageCantrip ? [chosenLineageCantrip] : [])])]
  let spellList = spellIds.map((id) => spellCatalog.find((s) => s.id === id)).filter(Boolean).map((s) => {
    const spell = toCharacterSpell(s)
    if (lineageSpellSet.has(s.id)) return { ...spell, ability: draft.speciesSpellcastingAbility ?? '', source: `species:${species.id}` }
    if (backgroundSpellSet.has(s.id)) return { ...spell, source: `background:${bg.id}` }
    return spell
  })

  let languages = applyLanguageEffects(rules.languages.common, originEffectsResult.patch.languages, onDiagnostic)
  languages = applyLanguageEffects(languages, classProficienciesEffectsResult.patch.languages, onDiagnostic)
  languages = applyLanguageEffects(languages, featBenefitEffectResult.patch.languages, onDiagnostic)
  spellList = applySpellGrantEffects({
    effects: spellGrantEffects,
    spells: spellList,
    spellCatalog,
    onDiagnostic,
    additionalSpellPatch: [
      ...(customFeatEffectResult?.patch.spellcasting?.spells ?? []),
      ...(featBenefitEffectResult.patch.spellcasting?.spells ?? []),
    ],
    options: {
      speciesSource,
      speciesAbility: draft.speciesSpellcastingAbility,
    },
  })
  if (customFeatEffectResult) {
    languages = applyLanguageEffects(languages, customFeatEffectResult.patch.languages, onDiagnostic)
  }

  const character = applyLibraryFeats({
    name: draft.name.trim(),
    alignment: rules.alignments.find((a) => a.id === draft.alignment)?.name ?? '',
    speciesChoices: { ...draft.speciesChoices },
    speciesSpellChoices: { ...draft.speciesSpellChoices },
    speciesSpellcastingAbility: draft.speciesSpellcastingAbility,
    speciesId: species.id, backgroundId: bg.id, xp: rules.xpByLevel[level - 1] ?? 0,
    classes: [{ classId: cls.id, level, subclassId: draft.subclassId || '' }],
    abilities: scores,
    savingThrowProfs,
    skillProfSources: skillSources,
    hp: { current: statisticCharacter.hp.max, max: statisticCharacter.hp.max, temp: 0 },
    ac: statisticCharacter.ac, acMode: 'automatic',
    speed: statisticCharacter.speed,
    initiativeBonus: statisticCharacter.initiativeBonus, initiativeAddDex: true,
    hitDice: [{ classId: cls.id, die: cls.hitDie, total: level, current: level }],
    attacks, equipment: inventory,
    currency: { cp: 0, sp: 0, ep: 0, gp: equipment.gold, pp: 0 },
    spellcasting: { ability: spellReq?.ability ?? draft.speciesSpellcastingAbility ?? '', slots: {}, spells: spellList },
    features, featureChoices, abilityChoices: abilityChoices(draft, progression.asiLevels),
    armorProficiencies, weaponProficiencies,
    toolProficiencies, weaponMasteries: [...draft.masteries], languages,
  }, draft, strictFeatChoices)
  // Manual HP is the final total, including Constitution and all feat bonuses.
  if (hpMethod(draft) === 'manual' && !hpIssue(draft)) {
    character.hp = { current: draft.hpTotal, max: draft.hpTotal, temp: 0 }
  }
  return character
}
