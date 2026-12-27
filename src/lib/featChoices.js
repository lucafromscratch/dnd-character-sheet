import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'
import { ABILITIES, SKILLS, TOOLS, findSpell } from './dataAccess.js'
import { isRecord } from './effectInput.js'
import { featBenefitValues } from './featEffects.js'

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
