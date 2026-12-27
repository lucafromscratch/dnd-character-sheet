import { createEffect } from './effects.js'
import { isRecord, withContext, reportUnconverted } from './effectInput.js'

const normalizeProficiencyGrant = (type, value, field, context, onUnconverted, onDiagnostic) => {
  const ids = typeof value === 'string'
    ? [value]
    : Array.isArray(value)
      ? value
      : null
  if (!ids) {
    reportUnconverted(onUnconverted, onDiagnostic, field, value, context)
    return []
  }

  return ids.flatMap((id) => {
    if (typeof id !== 'string' || !id.trim()) {
      reportUnconverted(onUnconverted, onDiagnostic, field, id, context, 'invalid_value')
      return []
    }
    return [createEffect(type, id, 1, context)].filter(Boolean)
  })
}

export const normalizeProficiencyList = (type, value, field, context, onUnconverted, onDiagnostic) => {
  if (value == null) return []
  if (!Array.isArray(value)) {
    reportUnconverted(onUnconverted, onDiagnostic, field, value, context, 'invalid_value')
    return []
  }
  return normalizeProficiencyGrant(type, value, field, context, onUnconverted, onDiagnostic)
}

export function normalizeGrant(grants, context = {}, onUnconverted, onDiagnostic) {
  if (grants == null) return []
  if (!isRecord(grants)) {
    reportUnconverted(onUnconverted, onDiagnostic, 'grants', grants, context, 'invalid_value')
    return []
  }
  const ctx = withContext(context)
  const effects = []
  const supportedGrantKeys = new Set([
    'attacksPerAttackAction',
    'ability',
    'known',
    'level',
    'prepared',
    'spell',
    'spellList',
    'tools',
    'skills',
    'expertise',
    'languages',
    'weapons',
    'armor',
    'savingThrows',
  ])
  for (const key of Object.keys(grants)) {
    if (!supportedGrantKeys.has(key)) {
      reportUnconverted(onUnconverted, onDiagnostic, `grants.${key}`, grants[key], ctx, 'unknown_grant_key')
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(grants, 'attacksPerAttackAction') &&
    !(typeof grants.attacksPerAttackAction === 'number' &&
      Number.isFinite(grants.attacksPerAttackAction) &&
      grants.attacksPerAttackAction > 0)
  ) {
    reportUnconverted(
      onUnconverted,
      onDiagnostic,
      'grants.attacksPerAttackAction',
      grants.attacksPerAttackAction,
      ctx,
      'invalid_value',
    )
  }

  if (typeof grants.attacksPerAttackAction === 'number' &&
      Number.isFinite(grants.attacksPerAttackAction) &&
      grants.attacksPerAttackAction > 0) {
    effects.push(createEffect(
      'grantAttackCount',
      'attacksPerAttackAction',
      grants.attacksPerAttackAction,
      ctx,
    ))
  }

  if (Object.prototype.hasOwnProperty.call(grants, 'tools')) {
    effects.push(...normalizeProficiencyGrant(
      'grantToolProficiency',
      grants.tools,
      'grants.tools',
      ctx,
      onUnconverted,
      onDiagnostic,
    ))
  }

  for (const [key, type] of [
    ['skills', 'grantSkillProficiency'],
    ['expertise', 'grantSkillExpertise'],
  ]) {
    if (Object.prototype.hasOwnProperty.call(grants, key)) {
      effects.push(...normalizeProficiencyGrant(
        type,
        grants[key],
        `grants.${key}`,
        ctx,
        onUnconverted,
        onDiagnostic,
      ))
    }
  }

  if (Object.prototype.hasOwnProperty.call(grants, 'languages')) {
    effects.push(...normalizeLanguages(grants.languages, ctx, onDiagnostic))
  }
  if (Object.prototype.hasOwnProperty.call(grants, 'weapons')) {
    effects.push(...normalizeProficiencyList(
      'grantWeaponProficiency',
      grants.weapons,
      'grants.weapons',
      ctx,
      onUnconverted,
      onDiagnostic,
    ))
  }
  if (Object.prototype.hasOwnProperty.call(grants, 'armor')) {
    effects.push(...normalizeProficiencyList(
      'grantArmorProficiency',
      grants.armor,
      'grants.armor',
      ctx,
      onUnconverted,
      onDiagnostic,
    ))
  }
  if (Object.prototype.hasOwnProperty.call(grants, 'savingThrows')) {
    effects.push(...normalizeSavingThrows(grants.savingThrows, ctx, onDiagnostic))
  }

  const spellGrants = Array.isArray(grants.spell) ? grants.spell : [grants.spell]
  for (const entry of spellGrants) {
    const spellId = typeof entry === 'string' ? entry : entry?.catalogId ?? entry?.id ?? entry?.spell
    if (typeof spellId === 'string' && spellId.trim()) {
      const value = {
        catalogId: spellId,
        level: entry?.level != null && Number.isFinite(Number(entry.level))
          ? Number(entry.level)
          : grants.level ?? ctx.level ?? null,
      }
      for (const key of ['ability', 'spellList', 'known', 'prepared']) {
        if (entry?.[key] !== undefined) value[key] = entry[key]
        else if (grants[key] !== undefined) value[key] = grants[key]
      }
      effects.push(createEffect(
        'grantSpell',
        'spellcasting.spells',
        value,
        ctx,
      ))
    } else if (entry != null) {
      reportUnconverted(onUnconverted, onDiagnostic, 'grants.spell', entry, ctx, 'invalid_value')
    }
  }

  return effects.filter(Boolean)
}

export function normalizeChoice(choice, selection, context = {}, onUnconverted, onDiagnostic) {
  if (!choice || typeof choice !== 'object') return []
  const ctx = withContext(context)
  const effects = []
  const supportedChoiceTypes = new Set([
    'abilityScoreImprovement',
    'expertise',
    'proficiencies',
    'skill',
  ])
  if (!supportedChoiceTypes.has(choice.type)) {
    reportUnconverted(onUnconverted, onDiagnostic, 'choice', choice, ctx, 'unknown_choice_type')
    return effects
  }

  if (selection == null) {
    reportUnconverted(onUnconverted, onDiagnostic, `choice.${choice.type}`, selection, ctx, 'missing_choice')
    return effects
  }

  if (choice.type === 'abilityScoreImprovement') {
    if (selection?.choice === 'feat') return effects

    if (selection?.mode === 'plus2plus1') {
      if (selection.a && selection.b && selection.a !== selection.b) {
        effects.push(createEffect('modifyAbility', selection.a, 2, ctx))
        effects.push(createEffect('modifyAbility', selection.b, 1, ctx))
      } else {
        reportUnconverted(onUnconverted, onDiagnostic, 'choice.abilityScoreImprovement', selection, ctx, 'invalid_choice')
      }
    } else if (selection?.mode === 'plus1x3') {
      if (
        Array.isArray(selection.abilities) &&
        selection.abilities.length === 3 &&
        selection.abilities.every((ability) => typeof ability === 'string' && ability.trim()) &&
        new Set(selection.abilities).size === 3
      ) {
        for (const ability of selection.abilities) {
          effects.push(createEffect('modifyAbility', ability, 1, ctx))
        }
      } else {
        reportUnconverted(onUnconverted, onDiagnostic, 'choice.abilityScoreImprovement', selection, ctx, 'invalid_choice')
      }
    } else if (selection?.mode === 'plus2' && selection.a) {
      effects.push(createEffect('modifyAbility', selection.a, 2, ctx))
    } else if (selection?.a) {
      effects.push(createEffect('modifyAbility', selection.a, 1, ctx))
      if (selection.b && selection.b !== selection.a) {
        effects.push(createEffect('modifyAbility', selection.b, 1, ctx))
      }
    } else {
      reportUnconverted(onUnconverted, onDiagnostic, 'choice.abilityScoreImprovement', selection, ctx, 'invalid_choice')
    }
  }

  if (choice.type === 'expertise') {
    const selections = Array.isArray(selection) ? selection : selection ? [selection] : []
    for (const skillId of selections) {
      if (typeof skillId === 'string' && skillId.trim()) {
        effects.push(createEffect('grantSkillExpertise', skillId, 2, ctx))
      } else {
        reportUnconverted(onUnconverted, onDiagnostic, 'choice.expertise.selection', skillId, ctx, 'invalid_choice')
      }
    }
    // Un array vuoto è uno stato legittimo (selezione non ancora effettuata): non
    // segnalare. La completezza delle scelte resta responsabilità della validazione.
    if (!selections.length && !(Array.isArray(selection) && selection.length === 0)) {
      reportUnconverted(onUnconverted, onDiagnostic, 'choice.expertise.selection', selection, ctx, 'missing_choice')
    }
  }

  if (choice.type === 'proficiencies') {
    const picks = selection && typeof selection === 'object'
      ? (Array.isArray(selection) ? selection : [selection])
      : []
    if (selection != null && typeof selection !== 'object') {
      reportUnconverted(onUnconverted, onDiagnostic, 'choice.proficiencies.selection', selection, ctx, 'invalid_choice')
    } else if (selection == null) {
      reportUnconverted(onUnconverted, onDiagnostic, 'choice.proficiencies.selection', selection, ctx, 'missing_choice')
    }
    for (const pick of picks) {
      if (!isRecord(pick)) {
        reportUnconverted(onUnconverted, onDiagnostic, 'choice.proficiencies.selection', pick, ctx, 'invalid_choice')
        continue
      }
      if (pick?.skill) {
        effects.push(createEffect('grantSkillProficiency', pick.skill, 1, ctx))
      }
      if (pick?.tool) {
        effects.push(createEffect('grantToolProficiency', pick.tool, 1, ctx))
      }
      for (const key of Object.keys(pick)) {
        if (key !== 'skill' && key !== 'tool') {
          reportUnconverted(onUnconverted, onDiagnostic, `choice.proficiencies.selection.${key}`, pick[key], ctx, 'unknown_choice_field')
        }
      }
    }
  }

  if (choice.type === 'skill') {
    const selections = Array.isArray(selection) ? selection : selection ? [selection] : []
    for (const skillId of selections) {
      if (typeof skillId === 'string' && skillId.trim()) {
        effects.push(createEffect('grantSkillProficiency', skillId, 1, ctx))
      } else {
        reportUnconverted(onUnconverted, onDiagnostic, 'choice.skill.selection', skillId, ctx, 'invalid_choice')
      }
    }
    if (!selections.length) {
      reportUnconverted(onUnconverted, onDiagnostic, 'choice.skill.selection', selection, ctx, 'missing_choice')
    }
  }

  return effects.filter(Boolean)
}

export function normalizeSkillProficiencies(skillIds, context = {}, onDiagnostic) {
  if (!Array.isArray(skillIds)) {
    if (skillIds != null) reportUnconverted(null, onDiagnostic, 'skillProficiencies', skillIds, context, 'invalid_value')
    return []
  }
  const ctx = withContext(context)

  return skillIds.flatMap((skillId) => {
    if (typeof skillId !== 'string' || !skillId.trim()) {
      reportUnconverted(null, onDiagnostic, 'skillProficiencies', skillId, ctx, 'invalid_value')
      return []
    }
    return [createEffect('grantSkillProficiency', skillId, 1, ctx)].filter(Boolean)
  })
}

export function normalizeLanguages(languageIds, context = {}, onDiagnostic) {
  if (languageIds == null) return []
  const languages = typeof languageIds === 'string'
    ? [languageIds]
    : Array.isArray(languageIds)
      ? languageIds
      : null
  if (!languages) {
    reportUnconverted(null, onDiagnostic, 'languages', languageIds, context, 'invalid_value')
    return []
  }

  const ctx = withContext(context)
  return languages.flatMap((language) => {
    if (typeof language !== 'string' || !language.trim()) {
      reportUnconverted(null, onDiagnostic, 'languages', language, ctx, 'invalid_value')
      return []
    }
    return [createEffect('grantLanguage', 'languages', language.trim(), ctx)].filter(Boolean)
  })
}

export function normalizeSavingThrows(savingThrows, context = {}, onDiagnostic) {
  if (!Array.isArray(savingThrows)) {
    if (savingThrows != null) reportUnconverted(null, onDiagnostic, 'savingThrows', savingThrows, context, 'invalid_value')
    return []
  }
  const ctx = withContext(context)

  return savingThrows.flatMap((abilityId) => {
    if (typeof abilityId !== 'string' || !abilityId.trim()) {
      reportUnconverted(null, onDiagnostic, 'savingThrows', abilityId, ctx, 'invalid_value')
      return []
    }
    return [createEffect('grantSavingThrowProficiency', abilityId, true, ctx)].filter(Boolean)
  })
}
