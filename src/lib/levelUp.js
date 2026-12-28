// Avanzamento di livello e multiclasse: dalla scheda e dalle scelte dell'utente a una modifica (patch) della scheda.
import { getClass } from './dataAccess.js'
import { abilityMod } from './dndCalc.js'
import { abilityChoices, getRequirements, applyLibraryFeats, draftProficiencies } from './creationDraft.js'
import { normalizeEffectsInput } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyEffectPatch } from './effectPatch.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { inspectCharacterCatalog } from './characterCatalog.js'
import { baseId } from './data/sourceIndex.js'
import { dwarvenToughness, validHitDieRoll } from './hitDice.js'
import { setMaxHitPoints } from './health.js'
import { hasLivingHitPoints } from './characterNumbers.js'
import { invalidSubclass, totalLevel } from './levelDraft.js'
import { levelFeatures, levelChoices, levelSpells, ownedStatisticEffects } from './levelFeatures.js'
import { levelTraining } from './levelTraining.js'
import { refreshAttackTraining } from './creationTraining.js'
import { recordClassGrants, sameClass } from './classGrants.js'

export {
  totalLevel, levelUpDraft, multiclassDraft, firstClassDraft, multiclassOptions, validateLevelUp,
} from './levelDraft.js'
export { newFeatures } from './levelFeatures.js'
export { removeClassPatch } from './classRemoval.js'

const maxHitDie = (classId) => Number(getClass(classId)?.hitDie.slice(1) ?? 0)

const hpStatisticBonusPerLevel = (features) =>
  ownedStatisticEffects(features).reduce((bonus, effect) =>
    effect.target === 'hp.max' && effect.mode === 'perLevel'
      ? bonus + effect.value
      : bonus, 0)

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

function advanceClass(character, draft, cls, existing) {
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
  return { classes, hitDice }
}

/**
 * Calcola la modifica da applicare alla scheda (da passare a updateCharacter).
 * `hp` è l'esito di hpGain; per un nuovo personaggio multiclasse il primo livello non dà il massimo del dado.
 */
export function applyLevelUp(character, draft, hp, { onDiagnostic, keepHp = false } = {}) {
  if (!draft || !getClass(draft.classId) || invalidSubclass(draft) || !hasLivingHitPoints(character.hp) ||
      character.classes.some(c => !Number.isInteger(c.level) || c.level < 1) ||
      inspectCharacterCatalog(character).blockLevelUp) return {}
  const existing = character.classes.find(c => sameClass(c.classId, draft.classId))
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
  const { classes, hitDice } = advanceClass(character, draft, cls, existing)
  const { features, gainedFeatures, gainedFeatureGrantResult, featBenefitEffects } = levelFeatures(character, draft, {
    req, classSource, characterLevelAfter, normalizeInput, applyEffectsWithDiagnostics, onDiagnostic,
  })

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

  const { patches, ...training } = levelTraining(character, draft, {
    req, cls, classSource, existing, normalizeInput, applyEffectsWithDiagnostics, onDiagnostic,
    featBenefitEffectResult, gainedFeatureGrantResult,
  })
  const featureChoices = levelChoices(character, draft, req.progression)
  const spellcasting = levelSpells(character, draft, {
    features, gainedFeatures, characterLevelAfter, featBenefitEffectResult, onDiagnostic,
  })
  const nextHp = firstClass
    ? (keepHp ? character.hp : setMaxHitPoints(character, updatedStatistics.hp.max).hp)
    : { ...updatedStatistics.hp, current: character.hp.current + hp + retroactive }
  if (!hasLivingHitPoints(nextHp)) return {}
  const result = {
    classes, hitDice, features, abilities,
    abilityChoices: [...(character.abilityChoices ?? []), ...abilityChoices(draft, req.asiLevels)],
    hp: nextHp,
    speed: updatedStatistics.speed,
    initiativeBonus: updatedStatistics.initiativeBonus,
    ...training,
    weaponMasteries: [...character.weaponMasteries, ...draft.masteries], featureChoices, spellcasting,
  }
  const updated = applyLibraryFeats({ ...character, ...result }, draft)
  // Library feats track their own score increases, but their spell grants
  // can merge with manual entries just like those from the class.
  updated.classGrants = recordClassGrants(character, { ...result, spellcasting: updated.spellcasting }, draft, {
    patches, baseScores: character.abilities, choices: featureChoices,
    hp: firstClass && keepHp ? null : hp - hpStatisticBonusPerLevel(character.features),
  })
  // A new class can be reversed even on top of a manually entered maximum.
  // Advance a previous checkpoint only while it still matches the sheet.
  updated.classGrants = updated.classGrants.map(row => {
    const acquired = draft.multiclass && sameClass(row.classId, draft.classId)
    if (!acquired && row.hpAfter !== character.hp.max) return row
    return { ...row, hpAfter: updated.hp.max }
  })
  const ac = updated.acMode === 'manual' ? updated.ac : calculateCharacterArmorClass(updated)
  return {
    ...Object.fromEntries(Object.keys(result).map(key => [key, updated[key]])),
    classGrants: updated.classGrants, ac, attacks: refreshAttackTraining(updated),
  }
}
