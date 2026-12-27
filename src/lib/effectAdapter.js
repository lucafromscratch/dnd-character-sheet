import { FeatChoiceError, resolveFeatBenefits } from './featChoices.js'
import { normalizeEffect } from './effects.js'
import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'
import { withContext, reportUnconverted } from './effectInput.js'
import {
  normalizeProficiencyList, normalizeGrant, normalizeChoice, normalizeSkillProficiencies,
  normalizeLanguages, normalizeSavingThrows,
} from './effectGrants.js'
import { normalizeCustomFeatBenefits, normalizeFeatBenefits } from './featEffects.js'

export { FeatChoiceError, featChoiceCount, resolveFeatBenefits } from './featChoices.js'
export {
  normalizeGrant, normalizeChoice, normalizeSkillProficiencies, normalizeLanguages, normalizeSavingThrows,
} from './effectGrants.js'
export { normalizeCustomFeatBenefits, normalizeFeatBenefits } from './featEffects.js'

export function normalizeEffectsInput(input = {}, { onUnconverted, onDiagnostic } = {}) {
  if (!input || typeof input !== 'object') {
    reportEffectDiagnostic(onDiagnostic, {
      phase: 'normalize',
      status: 'ignored',
      reason: 'invalid_input',
      context: {},
      effect: input,
      message: 'Input degli effects non valido',
    })
    return []
  }

  const context = withContext(input)
  const effects = []

  if (Array.isArray(input.effects)) {
    for (const effect of input.effects) {
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'normalize',
        status: 'received',
        context: effectContext(input, { type: effect?.type ?? null }),
        effect,
      })
      const normalized = normalizeEffect(effect)
      if (normalized) {
        effects.push(normalized)
      } else if (
        effect &&
        typeof effect === 'object' &&
        !Array.isArray(effect) &&
        typeof effect.type === 'string' &&
        effect.type.trim()
      ) {
        effects.push({ ...effect })
      } else {
        reportUnconverted(onUnconverted, onDiagnostic, 'effects', effect, context, 'invalid_effect')
      }
    }
  }

  effects.push(...normalizeGrant(input.grants, context, onUnconverted, onDiagnostic))
  effects.push(...normalizeChoice(input.choice, input.selectedChoice, context, onUnconverted, onDiagnostic))
  effects.push(...normalizeSkillProficiencies(input.skillProficiencies, context, onDiagnostic))
  effects.push(...normalizeLanguages(input.languages, context, onDiagnostic))
  effects.push(...normalizeProficiencyList(
    'grantToolProficiency',
    input.toolProficiencies,
    'toolProficiencies',
    context,
    onUnconverted,
    onDiagnostic,
  ))
  effects.push(...normalizeProficiencyList(
    'grantWeaponProficiency',
    input.weaponProficiencies,
    'weaponProficiencies',
    context,
    onUnconverted,
    onDiagnostic,
  ))
  effects.push(...normalizeProficiencyList(
    'grantArmorProficiency',
    input.armorProficiencies,
    'armorProficiencies',
    context,
    onUnconverted,
    onDiagnostic,
  ))
  effects.push(...normalizeSavingThrows(input.savingThrows, context, onDiagnostic))
  effects.push(...normalizeFeatBenefits(input.featBenefits, context, onDiagnostic))
  effects.push(...normalizeCustomFeatBenefits(input.benefits, context, onDiagnostic))

  if (typeof onDiagnostic === 'function') {
    for (const effect of effects) {
      if (!normalizeEffect(effect)) continue
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'normalize',
        status: 'normalized',
        context: effectContext(effect, { type: effect.type }),
        effect,
      })
    }
  }

  return effects
}

export function resolvedFeatBenefitEffects(feat, selections, context, selectionState, { strict = true, onDiagnostic } = {}) {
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
