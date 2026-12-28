import { RULES as rules, getClass, getBackground } from './dataAccess.js'
import { normalizeEffectsInput } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyEffectPatch } from './effectPatch.js'
import { getProgression } from './creationChoices.js'

export const ABILITY_IDS = ['str', 'dex', 'con', 'int', 'wis', 'cha']
export const STANDARD_ARRAY = rules.standardArray
export const POINT_BUY = rules.pointBuy

export const emptyScores = (value) => Object.fromEntries(ABILITY_IDS.map((id) => [id, value]))

/** Distribuzione consigliata del Manuale per la classe (serie standard). */
export const suggestedScores = (classId) => ({ ...(getClass(classId)?.standardArray ?? {}) })

// ---------------------------------------------------------------- punteggi di caratteristica
export const pointBuyCost = (scores) => ABILITY_IDS.reduce((sum, id) => sum + (POINT_BUY.costs[scores[id]] ?? 0), 0)

export const baseScores = (draft) => {
  if (draft.abilityMethod === 'pointbuy') return { ...draft.pointBuy }
  if (draft.abilityMethod === 'manual') return { ...draft.manual }
  return Object.fromEntries(ABILITY_IDS.map((id) => [id, draft.standard[id] ?? 8]))
}

const backgroundAbilityEffects = (draft, onDiagnostic) => {
  const background = getBackground(draft.backgroundId)
  if (!background) return []

  const { mode, plus2, plus1 } = draft.bgAbility
  const selectedChoice = mode === 'plus1x3'
    ? { mode, abilities: background.abilityScoreOptions }
    : mode === 'plus2plus1'
      ? plus2 && plus1
        ? { mode, a: plus2, b: plus1 }
        : null
    : plus2 && plus1 && plus2 !== plus1
      ? { mode: 'plus2plus1', a: plus2, b: plus1 }
      : plus2
        ? { mode: 'plus2', a: plus2 }
        : plus1
          ? { mode: 'split', a: plus1 }
          : null
  if (!selectedChoice) return []

  return normalizeEffectsInput({
    choice: { type: 'abilityScoreImprovement' },
    selectedChoice,
    source: `background:${background.id}`,
    level: 1,
    choiceId: 'backgroundAbility',
  }, { onDiagnostic })
}

export const backgroundBonuses = (draft, { onDiagnostic } = {}) => {
  const abilityPatch = applyEffects(
    backgroundAbilityEffects(draft, onDiagnostic),
    { onDiagnostic },
  ).patch.abilities
  return applyAbilityEffects(emptyScores(0), abilityPatch, onDiagnostic)
}

const asiEffectPatch = (draft, levels, onDiagnostic) => {
  const source = draft.classId ? `class:${draft.classId}` : null
  // Durante la creazione si possono consultare i talenti prima di scegliere un aumento.
  // Le scelte mancanti sono gestite da validateClassSelections.
  const selectedLevels = levels.filter(level => {
    const pick = draft.asi[level]
    return pick && (pick.a || pick.choice === 'feat' || pick.mode === 'plus1x3')
  })
  const effects = selectedLevels.flatMap((level) => normalizeEffectsInput({
    choice: { type: 'abilityScoreImprovement' },
    selectedChoice: draft.asi[level],
    source,
    level,
    choiceId: 'asi',
  }, { onDiagnostic }))
  return applyEffects(effects, { onDiagnostic }).patch.abilities
}

export const applyAbilityEffects = (scores, patch, onDiagnostic) => {
  const abilities = applyEffectPatch(
    { abilities: scores },
    { abilities: patch },
    { onDiagnostic },
  ).abilities
  return Object.fromEntries(ABILITY_IDS.map((id) => [id, abilities[id]]))
}

export const asiBonuses = (draft, levels, { onDiagnostic } = {}) => {
  const abilities = applyEffectPatch(
    { abilities: emptyScores(0) },
    { abilities: asiEffectPatch(draft, levels, onDiagnostic) },
    { onDiagnostic },
  ).abilities
  return abilities
}

export const originScores = (draft, { onDiagnostic } = {}) => {
  const base = baseScores(draft)
  const backgroundPatch = applyEffects(
    backgroundAbilityEffects(draft, onDiagnostic),
    { onDiagnostic },
  ).patch.abilities
  return applyAbilityEffects(base, backgroundPatch, onDiagnostic)
}

export const finalScores = (draft, { onDiagnostic } = {}) => {
  const progression = getProgression(draft)
  return applyAbilityEffects(
    originScores(draft, { onDiagnostic }),
    asiEffectPatch(draft, progression?.asiLevels ?? [], onDiagnostic),
    onDiagnostic,
  )
}
