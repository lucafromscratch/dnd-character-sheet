import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'

export const SUPPORTED_EFFECT_TYPES = Object.freeze([
  'modifyAbility',
  'modifyStatistic',
  'grantSkillProficiency',
  'grantSkillExpertise',
  'grantSavingThrowProficiency',
  'grantToolProficiency',
  'grantWeaponProficiency',
  'grantArmorProficiency',
  'grantLanguage',
  'grantSpell',
  'grantAttackCount',
])

const DEFAULT_MODES = Object.freeze({
  modifyAbility: 'add',
  modifyStatistic: 'add',
  grantSkillProficiency: 'grant',
  grantSkillExpertise: 'grant',
  grantSavingThrowProficiency: 'grant',
  grantToolProficiency: 'grant',
  grantWeaponProficiency: 'grant',
  grantArmorProficiency: 'grant',
  grantLanguage: 'grant',
  grantSpell: 'grant',
  grantAttackCount: 'max',
})

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const STATISTIC_TARGETS = Object.freeze(['hp.max', 'speed', 'ac', 'initiativeBonus'])

const isValidValue = (value) =>
  (typeof value === 'string' && value.trim().length > 0) ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  typeof value === 'boolean' ||
  isRecord(value)

export function createEffect(type, target, value, options = {}) {
  return normalizeEffect({
    type,
    target,
    value,
    mode: options.mode ?? DEFAULT_MODES[type],
    source: options.source ?? null,
    level: options.level ?? null,
    choiceId: options.choiceId ?? null,
  })
}

export function validateEffect(effect) {
  if (!isRecord(effect)) return false
  if (!SUPPORTED_EFFECT_TYPES.includes(effect.type)) return false
  if (typeof effect.target !== 'string' || effect.target.trim().length === 0) return false
  if (!isValidValue(effect.value)) return false
  const mode = effect.mode ?? DEFAULT_MODES[effect.type]
  if (effect.type === 'modifyStatistic') {
    if (!STATISTIC_TARGETS.includes(effect.target)) return false
    if (!Number.isFinite(effect.value) || !['add', 'perLevel', 'proficiencyBonus'].includes(mode)) return false
    if (
      effect.level !== undefined &&
      effect.level !== null &&
      (!Number.isInteger(Number(effect.level)) || Number(effect.level) < 1)
    ) return false
  } else if (effect.mode !== undefined && !['add', 'set', 'grant', 'max'].includes(effect.mode)) return false
  if (typeof effect.value === 'boolean' && effect.type !== 'grantSavingThrowProficiency') return false
  if (
    effect.type === 'grantSavingThrowProficiency' &&
    (effect.value !== true || (effect.mode !== undefined && effect.mode !== 'grant'))
  ) return false
  if (effect.level !== undefined && effect.level !== null && !Number.isFinite(Number(effect.level))) return false
  return true
}

export function normalizeEffect(effect) {
  if (!isRecord(effect)) return null

  const type = typeof effect.type === 'string' ? effect.type.trim() : ''
  const target = typeof effect.target === 'string' ? effect.target.trim() : ''
  const normalized = {
    type,
    target,
    value: isRecord(effect.value) ? { ...effect.value } : effect.value,
    mode: effect.mode ?? DEFAULT_MODES[type] ?? null,
    source: typeof effect.source === 'string' && effect.source.trim() ? effect.source : null,
    level: effect.level == null ? null : Number(effect.level),
    choiceId: typeof effect.choiceId === 'string' && effect.choiceId.trim() ? effect.choiceId : null,
  }

  return validateEffect(normalized) ? normalized : null
}

const effectLog = (effect, status, message) => ({
  type: effect?.type ?? null,
  target: effect?.target ?? null,
  source: effect?.source ?? null,
  status,
  message,
})

const appendOperation = (collection, target, operation) => {
  collection[target] ??= []
  collection[target].push(operation)
}

const effectOperation = (effect, operation, value) => ({
  operation,
  value,
  source: effect.source,
})

export function applyEffects(effects, { onDiagnostic } = {}) {
  const patch = {}
  const applied = []
  const skipped = []
  const logs = []

  if (!Array.isArray(effects)) {
    reportEffectDiagnostic(onDiagnostic, {
      phase: 'apply',
      status: 'ignored',
      reason: 'invalid_effect_collection',
      context: { stage: 'engine' },
      effect: effects,
      message: 'La lista degli effects non è valida',
    })
  }

  for (const rawEffect of Array.isArray(effects) ? effects : []) {
    reportEffectDiagnostic(onDiagnostic, {
      phase: 'apply',
      status: 'received',
      context: effectContext(rawEffect, { type: rawEffect?.type ?? null, stage: 'engine' }),
      effect: rawEffect,
    })
    if (
      isRecord(rawEffect) &&
      typeof rawEffect.type === 'string' &&
      rawEffect.type.trim() &&
      !SUPPORTED_EFFECT_TYPES.includes(rawEffect.type.trim())
    ) {
      skipped.push({
        effect: rawEffect,
        reason: 'unsupported_effect',
      })
      const message = `Effect ${rawEffect.type} non supportato`
      logs.push(effectLog(rawEffect, 'skipped', message))
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'apply',
        status: 'ignored',
        reason: 'unknown_effect_type',
        context: effectContext(rawEffect, { type: rawEffect.type }),
        effect: rawEffect,
        message,
      })
      continue
    }

    const effect = normalizeEffect(rawEffect)
    if (!effect) {
      skipped.push({
        effect: rawEffect,
        reason: 'invalid_effect',
      })
      const message = 'Effect non valido o formato non riconosciuto'
      logs.push(effectLog(rawEffect, 'skipped', message))
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'apply',
        status: 'ignored',
        reason: 'invalid_effect',
        context: effectContext(rawEffect, { type: rawEffect?.type ?? null }),
        effect: rawEffect,
        message,
      })
      continue
    }

    let handled = true

    switch (effect.type) {
      case 'modifyAbility': {
        patch.abilities ??= {}
        appendOperation(patch.abilities, effect.target, effectOperation(effect, effect.mode, effect.value))
        break
      }
      case 'modifyStatistic': {
        patch.statistics ??= {}
        appendOperation(patch.statistics, effect.target, {
          ...effectOperation(effect, effect.mode, effect.value),
          level: effect.level,
        })
        break
      }
      case 'grantSkillProficiency': {
        patch.skillProfSources ??= {}
        appendOperation(patch.skillProfSources, effect.target, { operation: 'grant', level: 1, source: effect.source })
        break
      }
      case 'grantSkillExpertise': {
        patch.skillProfSources ??= {}
        appendOperation(patch.skillProfSources, effect.target, { operation: 'grant', level: 2, source: effect.source })
        break
      }
      case 'grantSavingThrowProficiency': {
        patch.savingThrowProfs ??= {}
        appendOperation(patch.savingThrowProfs, effect.target, {
          operation: 'grant',
          value: true,
          source: effect.source,
        })
        break
      }
      case 'grantToolProficiency':
      case 'grantWeaponProficiency':
      case 'grantArmorProficiency': {
        const patchKey = {
          grantToolProficiency: 'toolProficiencies',
          grantWeaponProficiency: 'weaponProficiencies',
          grantArmorProficiency: 'armorProficiencies',
        }[effect.type]
        patch[patchKey] ??= {}
        appendOperation(patch[patchKey], effect.target, {
          operation: 'grant',
          value: effect.value,
          level: effect.level,
          source: effect.source,
        })
        break
      }
      case 'grantLanguage': {
        patch.languages ??= []
        patch.languages.push(effectOperation(effect, 'grant', effect.value))
        break
      }
      case 'grantSpell': {
        patch.spellcasting ??= {}
        patch.spellcasting.spells ??= []
        const spell = isRecord(effect.value)
          ? effect.value
          : { catalogId: effect.value, level: effect.level ?? null }
        patch.spellcasting.spells.push({
          operation: 'grant',
          catalogId: spell.catalogId ?? spell.id ?? null,
          level: spell.level ?? null,
          ...(spell.ability ? { ability: spell.ability } : {}),
          ...(spell.spellList ? { spellList: spell.spellList } : {}),
          ...(spell.known !== undefined ? { known: spell.known } : {}),
          ...(spell.prepared !== undefined ? { prepared: spell.prepared } : {}),
          source: effect.source,
        })
        break
      }
      case 'grantAttackCount': {
        patch.attacksPerAttackAction ??= []
        patch.attacksPerAttackAction.push(effectOperation(effect, 'max', effect.value))
        break
      }
      default:
        handled = false
    }

    if (handled) {
      applied.push(effect)
      const message = `Effect ${effect.type} applicato alla patch`
      logs.push(effectLog(effect, 'applied', message))
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'patch',
        status: 'generated',
        context: effectContext(effect, { type: effect.type }),
        effect,
        message,
      })
    } else {
      skipped.push({
        effect,
        reason: 'unsupported_effect',
      })
      const message = `Effect ${effect.type} non supportato`
      logs.push(effectLog(effect, 'skipped', message))
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'apply',
        status: 'ignored',
        reason: 'unhandled_effect_type',
        context: effectContext(effect, { type: effect.type }),
        effect,
        message,
      })
    }
  }

  return { patch, applied, skipped, logs }
}
