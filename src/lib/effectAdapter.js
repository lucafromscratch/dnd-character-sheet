import { SUPPORTED_EFFECT_TYPES, createEffect, normalizeEffect } from './effects.js'
import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'
import { ABILITIES, SKILLS, TOOLS, findSpell } from './dataAccess.js'

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export class FeatChoiceError extends Error {
  constructor(message) {
    super(message)
    this.name = 'FeatChoiceError'
  }
}

export const featChoiceCount = (choice, level = 1) => {
  if (choice?.countBy !== 'proficiencyBonus') return choice?.count
  const characterLevel = Number.isFinite(Number(level)) ? Math.max(1, Number(level)) : 1
  return Math.floor((characterLevel - 1) / 4) + 2
}

const withContext = (context = {}) => ({
  source: context.source ?? null,
  level: context.level ?? null,
  choiceId: context.choiceId ?? null,
})

const reportUnconverted = (onUnconverted, onDiagnostic, field, value, context, reason = 'unconverted_input') => {
  const entry = {
    type: null,
    target: field,
    source: context?.source ?? null,
    status: 'not_converted',
    message: `Formato ${field} non convertito`,
    value,
  }
  if (typeof onUnconverted === 'function') onUnconverted(entry)
  else console.warn(entry.message, entry)
  reportEffectDiagnostic(onDiagnostic, {
    phase: 'normalize',
    status: 'ignored',
    reason,
    context: effectContext(context, { field, input: value }),
    effect: value,
    message: entry.message,
  })
}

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

const normalizeProficiencyList = (type, value, field, context, onUnconverted, onDiagnostic) => {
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

const featBenefitValues = (descriptor) => {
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

const choiceSelectionArray = (selection) =>
  Array.isArray(selection) ? selection : selection == null ? [] : [selection]

const featToolIds = new Set(TOOLS.flatMap((tool) => [
  tool.id,
  ...(tool.variants ?? []).map((variant) => `${tool.id}:${variant.id}`),
]))
const featSkillIds = new Set(SKILLS.map((skill) => skill.id))
const featAbilityIds = new Set(ABILITIES.map((ability) => ability.id))

const isValidFeatChoiceOption = (choice, value, selections) => {
  if (Array.isArray(choice.options) && !choice.options.includes(value)) return false
  if (choice.options === 'any' && choice.type === 'skillOrTool') {
    if (typeof value !== 'string') return false
    const [kind, ...idParts] = value.split(':')
    const id = idParts.join(':')
    if (kind === 'skill') return featSkillIds.has(id)
    if (kind === 'tool') return featToolIds.has(id)
    return false
  }
  if (choice.options !== 'any' && !Array.isArray(choice.options)) return false

  if (choice.type === 'ability' || choice.type === 'savingThrow') {
    return featAbilityIds.has(value)
  }
  if (choice.type === 'skill' || choice.type === 'expertise') {
    return featSkillIds.has(value)
  }
  if (choice.type === 'tool') return featToolIds.has(value)
  if (choice.type === 'spell') {
    const spell = findSpell(value)
    if (!spell) return false
    if (Number.isFinite(Number(choice.level)) && spell.level !== Number(choice.level)) return false
    if (Array.isArray(choice.schoolIds) && !choice.schoolIds.includes(spell.schoolId)) return false
    if (choice.ritual === true && spell.ritual !== true) return false

    const listChoiceId = choice.spellListChoice
    if (typeof listChoiceId === 'string') {
      const selectedList = selections[listChoiceId]
      if (typeof selectedList === 'string' && !spell.classes.includes(selectedList)) return false
    }
    return true
  }
  if (choice.type === 'spellList') return true
  return choice.options !== 'any'
}

const resolveFeatBenefitsCore = (feat, selections = {}, { onDiagnostic, context = {} } = {}) => {
  if (!isRecord(feat)) throw new TypeError('feat deve essere un oggetto')
  if (!isRecord(selections)) throw new TypeError('selections deve essere un oggetto')

  const choices = Array.isArray(feat.choices) ? feat.choices : []
  const choicesById = new Map()
  const knownSkills = new Set(Array.isArray(selections.skillProficiencies)
    ? selections.skillProficiencies
    : [])

  for (const choice of choices) {
    if (!isRecord(choice) || typeof choice.id !== 'string' || !choice.id.trim()) {
      throw new TypeError('Ogni scelta del talento deve avere un id valido')
    }
    const id = choice.id.trim()
    if (choicesById.has(id)) throw new Error(`Scelta duplicata nel talento: ${id}`)
    choicesById.set(id, choice)

    if (choice.countBy !== undefined && choice.countBy !== 'proficiencyBonus') {
      throw new TypeError(`Conteggio dinamico non supportato per la scelta: ${id}`)
    }
    const count = featChoiceCount(choice, context.level)
    if (!Number.isInteger(count) || count < 1) {
      throw new TypeError(`Numero di selezioni non valido per la scelta: ${id}`)
    }
  }

  const resolvedSelections = new Map()
  for (const choice of choices) {
    const id = choice.id
    if (!Object.prototype.hasOwnProperty.call(selections, id)) {
      throw new FeatChoiceError(`Scelta obbligatoria mancante: ${id}`)
    }

    const values = choiceSelectionArray(selections[id])
    const count = featChoiceCount(choice, context.level)
    if (values.length !== count) {
      const optionLabel = count === 1 ? 'opzione' : 'opzioni'
      throw new FeatChoiceError(`Scelta "${id}" richiede ${count} ${optionLabel}`)
    }

    for (const value of values) {
      if (typeof value !== 'string' || !value.trim()) {
        throw new FeatChoiceError(`Opzione non valida per la scelta "${id}"`)
      }
      if (!isValidFeatChoiceOption(choice, value, selections)) {
        throw new FeatChoiceError(`Opzione non valida per la scelta "${id}": ${value}`)
      }
    }
    if (choice.allowDuplicates !== true && new Set(values).size !== values.length) {
      throw new FeatChoiceError(`Le opzioni della scelta "${id}" devono essere diverse`)
    }
    resolvedSelections.set(id, count === 1 ? values[0] : values)
  }

  const benefits = Array.isArray(feat.benefits)
    ? feat.benefits
    : isRecord(feat.benefits)
      ? [feat.benefits]
      : []

  const knownExpertise = new Set(Array.isArray(selections.skillExpertise)
    ? selections.skillExpertise
    : [])
  const grantedSkills = new Set(knownSkills)
  const expertiseCapableChoices = new Set(benefits
    .filter((benefit) => isRecord(benefit) && benefit.type === 'skillProficiencyOrExpertise')
    .map((benefit) => benefit.choice)
    .filter((choiceId) => typeof choiceId === 'string'))

  for (const choice of choices) {
    const values = choiceSelectionArray(resolvedSelections.get(choice.id))
    if (choice.type === 'skillOrTool') {
      for (const value of values) {
        const [kind, ...idParts] = value.split(':')
        if (kind === 'skill' && knownSkills.has(idParts.join(':'))) {
          throw new FeatChoiceError(`La scelta "${choice.id}" non può selezionare un'abilità già competente: ${idParts.join(':')}`)
        }
      }
    } else if (choice.type === 'skill' && !expertiseCapableChoices.has(choice.id)) {
      for (const skill of values) {
        if (knownSkills.has(skill)) {
          throw new FeatChoiceError(`La scelta "${choice.id}" non può selezionare un'abilità già competente: ${skill}`)
        }
      }
    }
  }

  for (const benefit of benefits) {
    if (!isRecord(benefit)) continue
    if (benefit.type !== 'skillProficiency' && benefit.type !== 'skillProficiencyOrExpertise') continue
    const values = typeof benefit.choice === 'string'
    ? choiceSelectionArray(resolvedSelections.get(benefit.choice))
    : featBenefitValues(benefit)
    for (const skill of values) {
      if (featSkillIds.has(skill)) grantedSkills.add(skill)
    }
  }

  for (const choice of choices) {
    if (choice.type !== 'expertise') continue
    for (const skill of choiceSelectionArray(resolvedSelections.get(choice.id))) {
      if (!grantedSkills.has(skill)) {
        throw new FeatChoiceError(`La scelta "${choice.id}" richiede competenza nella skill: ${skill}`)
      }
      if (knownExpertise.has(skill)) {
        throw new FeatChoiceError(`La scelta "${choice.id}" non può selezionare una skill già in maestria: ${skill}`)
      }
    }
  }

  const knownSavingThrows = new Set(Array.isArray(selections.savingThrowProficiencies)
    ? selections.savingThrowProficiencies
    : [])
  for (const benefit of benefits) {
    if (!isRecord(benefit) || benefit.type !== 'grantSavingThrowProficiency' ||
      typeof benefit.choice !== 'string') continue
    const choice = choicesById.get(benefit.choice)
    const savingThrow = resolvedSelections.get(benefit.choice)
    if (choice?.type === 'ability' && knownSavingThrows.has(savingThrow)) {
      throw new FeatChoiceError(`La scelta "${benefit.choice}" richiede un tiro salvezza non competente: ${savingThrow}`)
    }
  }

  const resolved = []

  for (const benefit of benefits) {
    if (!isRecord(benefit)) throw new TypeError('Ogni benefit del talento deve essere un oggetto')
    if (typeof benefit.choice !== 'string' || !benefit.choice.trim()) {
      const resolvedBenefit = { ...benefit }
      if (typeof resolvedBenefit.abilityChoice === 'string') {
        const abilityChoice = choicesById.get(resolvedBenefit.abilityChoice)
        if (!abilityChoice || abilityChoice.type !== 'ability') {
          throw new Error(`Scelta della caratteristica da incantatore non valida: ${resolvedBenefit.abilityChoice}`)
        }
        resolvedBenefit.ability = resolvedSelections.get(resolvedBenefit.abilityChoice)
        delete resolvedBenefit.abilityChoice
      }
      if (typeof resolvedBenefit.spellListChoice === 'string') {
        const spellListChoice = choicesById.get(resolvedBenefit.spellListChoice)
        if (!spellListChoice || spellListChoice.type !== 'spellList') {
          throw new Error(`Scelta della lista degli incantesimi non valida: ${resolvedBenefit.spellListChoice}`)
        }
        resolvedBenefit.spellList = resolvedSelections.get(resolvedBenefit.spellListChoice)
        delete resolvedBenefit.spellListChoice
      }
      resolved.push(resolvedBenefit)
      continue
    }

    const choiceId = benefit.choice.trim()
    if (!choicesById.has(choiceId)) {
      throw new Error(`Il benefit riferimento una scelta inesistente: ${choiceId}`)
    }
    const choice = choicesById.get(choiceId)
    if (!resolvedSelections.has(choiceId)) {
      throw new Error(`Scelta obbligatoria mancante: ${choiceId}`)
    }

    const selected = resolvedSelections.get(choiceId)
    const values = choiceSelectionArray(selected)
    const type = benefit.type

    for (const value of values) {
      const resolvedBenefit = { ...benefit }
      delete resolvedBenefit.choice

      if (choice.type === 'ability') {
        if (type === 'grantSavingThrowProficiency') resolvedBenefit.savingThrow = value
        else resolvedBenefit.ability = value
      } else if (choice.type === 'skill') {
        if (type === 'skillProficiencyOrExpertise') {
          resolvedBenefit.type = Array.isArray(selections.skillProficiencies) &&
            selections.skillProficiencies.includes(value)
            ? 'expertise'
            : 'skillProficiency'
        }
        resolvedBenefit.skill = value
      } else if (choice.type === 'expertise') {
        resolvedBenefit.skill = value
      } else if (choice.type === 'tool') {
        resolvedBenefit.tool = value
      } else if (choice.type === 'weapon') {
        resolvedBenefit.weapon = value
      } else if (choice.type === 'armor') {
        resolvedBenefit.armor = value
      } else if (choice.type === 'language') {
        resolvedBenefit.language = value
      } else if (choice.type === 'savingThrow') {
        resolvedBenefit.savingThrow = value
      } else if (choice.type === 'spell') {
        resolvedBenefit.spell = value
        if (Number.isFinite(Number(choice.level))) resolvedBenefit.level = Number(choice.level)
        if (Number.isFinite(Number(benefit.level))) resolvedBenefit.level = Number(benefit.level)
        if (typeof choice.spellListChoice === 'string') {
          resolvedBenefit.spellList = resolvedSelections.get(choice.spellListChoice)
        }
      } else if (choice.type === 'skillOrTool' && type === 'skillOrToolProficiency') {
        const [kind, ...idParts] = value.split(':')
        const id = idParts.join(':')
        if (kind === 'skill') {
          resolvedBenefit.type = 'skillProficiency'
          resolvedBenefit.skill = id
        } else if (kind === 'tool') {
          resolvedBenefit.type = 'toolProficiency'
          resolvedBenefit.tool = id
        } else {
          throw new Error(`Opzione non valida per la scelta "${choiceId}": ${value}`)
        }
      } else {
        throw new TypeError(`Tipo di scelta talento non supportato: ${choice.type}`)
      }

      if (type === 'abilityIncrease' && typeof resolvedBenefit.ability !== 'string') continue
      if (type === 'spell' && typeof resolvedBenefit.spell !== 'string') continue
      if (typeof resolvedBenefit.abilityChoice === 'string') {
        const abilityChoice = choicesById.get(resolvedBenefit.abilityChoice)
        if (!abilityChoice || abilityChoice.type !== 'ability') {
          throw new Error(`Scelta della caratteristica da incantatore non valida: ${resolvedBenefit.abilityChoice}`)
        }
        resolvedBenefit.ability = resolvedSelections.get(resolvedBenefit.abilityChoice)
        delete resolvedBenefit.abilityChoice
      }
      if (typeof resolvedBenefit.abilityChoice === 'string') {
        const abilityChoice = choicesById.get(resolvedBenefit.abilityChoice)
        if (!abilityChoice || abilityChoice.type !== 'ability') {
          throw new Error(`Scelta della caratteristica da incantatore non valida: ${resolvedBenefit.abilityChoice}`)
        }
        resolvedBenefit.ability = resolvedSelections.get(resolvedBenefit.abilityChoice)
        delete resolvedBenefit.abilityChoice
      }

      resolved.push(resolvedBenefit)
    }
  }

  const unique = []
  const seen = new Set()
  for (const benefit of resolved) {
    if (benefit.type === 'abilityIncrease' && typeof benefit.ability === 'string') {
      const existing = unique.find((entry) =>
        entry.type === 'abilityIncrease' && entry.ability === benefit.ability
      )
      if (existing) {
        existing.value = Number(existing.value ?? 1) + Number(benefit.value ?? 1)
        continue
      }
    }
    const key = JSON.stringify(benefit)
    if (seen.has(key)) {
      reportEffectDiagnostic(onDiagnostic, {
        phase: 'resolve',
        status: 'no_change',
        reason: 'duplicate_benefit',
        context: {
          ...effectContext(context),
          featId: feat.id,
          selections,
        },
        effect: benefit,
        message: 'Benefit duplicato durante la risoluzione',
      })
      continue
    }
    seen.add(key)
    unique.push(benefit)
  }
  return unique
}

export function resolveFeatBenefits(feat, selections = {}, { onDiagnostic, context = {} } = {}) {
  try {
    return resolveFeatBenefitsCore(feat, selections, { onDiagnostic, context })
  } catch (error) {
    const missing = error instanceof FeatChoiceError && /mancante|richiede \d+/.test(error.message)
    reportEffectDiagnostic(onDiagnostic, {
      phase: 'resolve',
      status: error instanceof FeatChoiceError ? 'ignored' : 'error',
      reason: missing
        ? 'missing_choice'
        : error instanceof FeatChoiceError
          ? 'invalid_choice'
          : 'resolution_error',
      context: {
        ...effectContext(context),
        featId: feat?.id ?? null,
        selections,
      },
      effect: feat,
      message: error.message,
    })
    throw error
  }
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
