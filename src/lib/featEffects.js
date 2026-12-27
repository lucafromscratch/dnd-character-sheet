import { SUPPORTED_EFFECT_TYPES, createEffect } from './effects.js'
import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'
import { isRecord, withContext, reportUnconverted } from './effectInput.js'

export function normalizeCustomFeatBenefits(benefits, context = {}, onDiagnostic) {
  if (!benefits || typeof benefits !== 'object' || Array.isArray(benefits)) {
    if (benefits != null) reportUnconverted(null, onDiagnostic, 'benefits', benefits, context, 'invalid_value')
    return []
  }
  const ctx = withContext(context)
  const effects = []

  if (benefits.ability && typeof benefits.ability === 'string') {
    const amount = Number(benefits.abilityAmount)
    if (Number.isFinite(amount) && amount > 0) {
      effects.push(createEffect('modifyAbility', benefits.ability, amount, ctx))
    } else {
      reportUnconverted(null, onDiagnostic, 'benefits.abilityAmount', benefits.abilityAmount, ctx, 'invalid_value')
    }
  } else if (benefits.ability != null && benefits.ability !== '') {
    reportUnconverted(null, onDiagnostic, 'benefits.ability', benefits.ability, ctx, 'invalid_value')
  }

  if (benefits.skills != null && !Array.isArray(benefits.skills)) {
    reportUnconverted(null, onDiagnostic, 'benefits.skills', benefits.skills, ctx, 'invalid_value')
  }
  for (const skillId of Array.isArray(benefits.skills) ? benefits.skills : []) {
    if (typeof skillId === 'string' && skillId.trim()) {
      effects.push(createEffect('grantSkillProficiency', skillId, 1, ctx))
    } else {
      reportUnconverted(null, onDiagnostic, 'benefits.skills', skillId, ctx, 'invalid_value')
    }
  }

  if (benefits.expertise != null && !Array.isArray(benefits.expertise)) {
    reportUnconverted(null, onDiagnostic, 'benefits.expertise', benefits.expertise, ctx, 'invalid_value')
  }
  for (const skillId of Array.isArray(benefits.expertise) ? benefits.expertise : []) {
    if (typeof skillId === 'string' && skillId.trim()) {
      effects.push(createEffect('grantSkillExpertise', skillId, 2, ctx))
    } else {
      reportUnconverted(null, onDiagnostic, 'benefits.expertise', skillId, ctx, 'invalid_value')
    }
  }

  if (benefits.languages != null && !Array.isArray(benefits.languages)) {
    reportUnconverted(null, onDiagnostic, 'benefits.languages', benefits.languages, ctx, 'invalid_value')
  }
  for (const language of Array.isArray(benefits.languages) ? benefits.languages : []) {
    if (typeof language === 'string' && language.trim()) {
      effects.push(createEffect('grantLanguage', 'languages', language, ctx))
    } else {
      reportUnconverted(null, onDiagnostic, 'benefits.languages', language, ctx, 'invalid_value')
    }
  }

  if (benefits.cantrips != null && !Array.isArray(benefits.cantrips)) {
    reportUnconverted(null, onDiagnostic, 'benefits.cantrips', benefits.cantrips, ctx, 'invalid_value')
  }
  for (const spellId of Array.isArray(benefits.cantrips) ? benefits.cantrips : []) {
    if (typeof spellId === 'string' && spellId.trim()) {
      effects.push(createEffect(
        'grantSpell',
        'spellcasting.spells',
        { catalogId: spellId, level: 0 },
        ctx,
      ))
    } else {
      reportUnconverted(null, onDiagnostic, 'benefits.cantrips', spellId, ctx, 'invalid_value')
    }
  }

  if (benefits.spells != null && !Array.isArray(benefits.spells)) {
    reportUnconverted(null, onDiagnostic, 'benefits.spells', benefits.spells, ctx, 'invalid_value')
  }
  for (const spellId of Array.isArray(benefits.spells) ? benefits.spells : []) {
    if (typeof spellId === 'string' && spellId.trim()) {
      effects.push(createEffect(
        'grantSpell',
        'spellcasting.spells',
        { catalogId: spellId, level: 1 },
        ctx,
      ))
    } else {
      reportUnconverted(null, onDiagnostic, 'benefits.spells', spellId, ctx, 'invalid_value')
    }
  }

  return effects.filter(Boolean)
}

const FEAT_BENEFIT_EFFECT_TYPES = Object.freeze({
  abilityIncrease: 'modifyAbility',
  skillProficiency: 'grantSkillProficiency',
  expertise: 'grantSkillExpertise',
  toolProficiency: 'grantToolProficiency',
  weaponProficiency: 'grantWeaponProficiency',
  armorProficiency: 'grantArmorProficiency',
  language: 'grantLanguage',
  spell: 'grantSpell',
  grantSavingThrowProficiency: 'grantSavingThrowProficiency',
})

export const featBenefitValues = (descriptor) => {
  if (typeof descriptor === 'string') return [descriptor]
  if (Array.isArray(descriptor)) return descriptor
  if (!isRecord(descriptor)) return []
  if (typeof descriptor.target === 'string') return [descriptor.target]
  if (typeof descriptor.id === 'string') return [descriptor.id]
  if (typeof descriptor.value === 'string') return [descriptor.value]
  for (const key of ['skill', 'expertise', 'tool', 'weapon', 'armor', 'language', 'ability', 'savingThrow']) {
    if (typeof descriptor[key] === 'string') return [descriptor[key]]
  }
  if (Array.isArray(descriptor.values)) return descriptor.values
  return []
}

const featBenefitValue = (descriptor) => {
  if (isRecord(descriptor)) {
    if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) return descriptor.value
    if (Object.prototype.hasOwnProperty.call(descriptor, 'amount')) return descriptor.amount
  }
  return null
}

export function normalizeFeatBenefits(featBenefits, context = {}, onDiagnostic) {
  if (featBenefits == null) return []
  const ctx = withContext(context)
  const effects = []

  const add = (type, target, value, options = {}) => {
    if (typeof target !== 'string' || !target.trim() || value == null) {
      reportUnconverted(null, onDiagnostic, 'featBenefits', { type, target, value }, ctx, 'unresolved_effect')
      return
    }
    const effect = createEffect(type, target.trim(), value, { ...ctx, ...options })
    if (!effect) {
      reportUnconverted(null, onDiagnostic, 'featBenefits', { type, target, value }, ctx, 'invalid_effect')
      return
    }
    effects.push(effect)
  }

  const addMapped = (benefitType, descriptor) => {
    const type = FEAT_BENEFIT_EFFECT_TYPES[benefitType]
    if (!type) return

    if (benefitType === 'abilityIncrease') {
      if (typeof descriptor === 'string') {
        add(type, descriptor, 1)
        return
      }
      if (isRecord(descriptor)) {
        const target = descriptor.target ?? descriptor.ability
        const value = Number(featBenefitValue(descriptor) ?? descriptor.amount ?? 1)
        if (typeof target === 'string' && Number.isFinite(value) && value > 0) add(type, target, value)
      }
      return
    }

    if (benefitType === 'grantSavingThrowProficiency') {
      if (isRecord(descriptor)) {
        const target = descriptor.target ?? descriptor.savingThrow
        if (typeof target === 'string') add(type, target, true)
      }
      return
    }

    if (benefitType === 'spell') {
      const entries = Array.isArray(descriptor) ? descriptor : [descriptor]
      for (const entry of entries) {
        if (typeof entry === 'string') {
          add(type, 'spellcasting.spells', { catalogId: entry, level: ctx.level ?? null })
        } else if (isRecord(entry)) {
          const catalogId = entry.catalogId ?? entry.id ?? entry.spell ?? entry.target
          if (typeof catalogId !== 'string') continue
          const level = entry.level != null && Number.isFinite(Number(entry.level))
            ? Number(entry.level)
            : (ctx.level ?? null)
          const value = { catalogId, level }
          for (const key of ['ability', 'spellList', 'known', 'prepared']) {
            if (entry[key] !== undefined) value[key] = entry[key]
          }
          add(type, 'spellcasting.spells', value)
        }
      }
      return
    }

    for (const target of featBenefitValues(descriptor)) {
      if (typeof target !== 'string' || !target.trim()) continue
      if (benefitType === 'skillProficiency') add(type, target, 1)
      else if (benefitType === 'expertise') add(type, target, 2)
      else if (benefitType === 'language') add(type, 'languages', target)
      else add(type, target, 1)
    }
  }

  if (Array.isArray(featBenefits)) {
    for (const descriptor of featBenefits) {
      if (!isRecord(descriptor)) {
        reportUnconverted(null, onDiagnostic, 'featBenefits', descriptor, ctx, 'invalid_value')
        continue
      }
      if (SUPPORTED_EFFECT_TYPES.includes(descriptor.type) &&
          typeof descriptor.target === 'string') {
        const effect = createEffect(
          descriptor.type,
          descriptor.target,
          descriptor.value,
          { ...ctx, mode: descriptor.mode },
        )
        if (effect) effects.push(effect)
        else reportUnconverted(null, onDiagnostic, 'featBenefits', descriptor, ctx, 'invalid_effect')
        continue
      }
      if (typeof descriptor.type === 'string' && FEAT_BENEFIT_EFFECT_TYPES[descriptor.type]) {
        const before = effects.length
        addMapped(descriptor.type, descriptor)
        if (effects.length === before) {
          reportUnconverted(null, onDiagnostic, 'featBenefits', descriptor, ctx, 'unresolved_effect')
        }
        continue
      }
      let converted = false
      for (const benefitType of Object.keys(FEAT_BENEFIT_EFFECT_TYPES)) {
        if (Object.prototype.hasOwnProperty.call(descriptor, benefitType)) {
          converted = true
          addMapped(benefitType, descriptor[benefitType])
        }
      }
      if (!converted) {
        reportUnconverted(null, onDiagnostic, 'featBenefits', descriptor, ctx, 'unknown_benefit_type')
      }
    }
  } else if (isRecord(featBenefits)) {
    const supportedBenefitTypes = new Set(Object.keys(FEAT_BENEFIT_EFFECT_TYPES))
    for (const benefitType of Object.keys(featBenefits)) {
      if (!supportedBenefitTypes.has(benefitType)) {
        reportUnconverted(null, onDiagnostic, `featBenefits.${benefitType}`, featBenefits[benefitType], ctx, 'unknown_benefit_type')
      }
    }
    for (const benefitType of Object.keys(FEAT_BENEFIT_EFFECT_TYPES)) {
      if (Object.prototype.hasOwnProperty.call(featBenefits, benefitType)) {
        const descriptor = featBenefits[benefitType]
        const entries = Array.isArray(descriptor) ? descriptor : [descriptor]
        entries.forEach((entry) => addMapped(benefitType, entry))
      }
    }

    for (const benefitType of Object.keys(FEAT_BENEFIT_EFFECT_TYPES)) {
      const descriptor = featBenefits[benefitType]
      if (descriptor == null) continue
      const alreadyHandled = Object.prototype.hasOwnProperty.call(featBenefits, benefitType)
      if (!alreadyHandled) addMapped(benefitType, descriptor)
    }
  }

  const unique = []
  const seen = new Set()
  for (const effect of effects.filter(Boolean)) {
    const valueKey = typeof effect.value === 'object'
      ? JSON.stringify(effect.value)
      : String(effect.value)
    const key = `${effect.type}|${effect.target}|${valueKey}|${effect.mode}`
    if (seen.has(key)) {
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'normalize',
        status: 'no_change',
        reason: 'duplicate_effect',
        context: effectContext(effect, { type: effect.type }),
        effect,
        message: 'Effect duplicato durante la normalizzazione',
      })
      continue
    }
    seen.add(key)
    unique.push(effect)
  }
  return unique
}
