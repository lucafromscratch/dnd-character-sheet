import { getFeat, visibleId } from './dataAccess.js'
import { proficiencyBonus } from './dndCalc.js'
import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const abilityMaximum = (source) => {
  const featId = typeof source === 'string' && source.startsWith('feat:')
    ? source.slice('feat:'.length)
    : ''
  return getFeat(featId).category === 'epic_boon' ? 30 : 20
}

const reportOutcome = (onDiagnostic, status, reason, effect, message, context = {}) =>
  reportEffectDiagnostic(onDiagnostic, {
    phase: 'outcome',
    status,
    reason,
    context: effectContext(effect, context),
    effect,
    message,
  })

export function applyAbilityPatch(character, abilityPatch, { onDiagnostic } = {}) {
  const abilities = { ...(character.abilities ?? {}) }

  if (isRecord(abilityPatch)) {
    for (const [ability, rawOperations] of Object.entries(abilityPatch)) {
      const operations = Array.isArray(rawOperations) ? rawOperations : [rawOperations]
      for (const operation of operations) {
        const effect = isRecord(operation)
          ? {
              type: 'modifyAbility',
              target: ability,
              value: operation.value,
              mode: operation.operation,
              source: operation.source ?? null,
              level: operation.level ?? null,
              choiceId: operation.choiceId ?? null,
            }
          : { type: 'modifyAbility', target: ability, value: operation }
        if (!isRecord(operation) || !Number.isFinite(operation.value)) {
          reportOutcome(onDiagnostic, 'ignored', 'invalid_operation', effect, 'Operazione sulla caratteristica non valida')
          continue
        }

        if (operation.operation === 'set') {
          const previous = abilities[ability]
          abilities[ability] = operation.value
          if (Object.is(previous, operation.value)) {
            reportOutcome(onDiagnostic, 'no_change', 'value_unchanged', effect, 'La caratteristica aveva già questo valore')
          } else {
            reportOutcome(onDiagnostic, 'applied', null, effect, 'Modifica alla caratteristica applicata')
          }
        } else if (operation.operation === 'add' && Number.isFinite(abilities[ability])) {
          const current = abilities[ability]
          let maximum
          try {
            maximum = abilityMaximum(operation.source)
          } catch (error) {
            reportOutcome(onDiagnostic, 'error', 'ability_limit_resolution_error', effect, error.message)
            throw error
          }
          const updated = Math.min(Math.max(current, maximum), current + operation.value)
          abilities[ability] = updated
          if (Object.is(current, updated)) {
            const atMaximum = operation.value > 0 && current >= maximum
            reportOutcome(
              onDiagnostic,
              'no_change',
              atMaximum ? 'ability_at_maximum' : 'value_unchanged',
              effect,
              atMaximum ? 'La caratteristica è già al limite massimo' : 'La modifica non cambia il valore',
              { maximum },
            )
          } else {
            reportOutcome(onDiagnostic, 'applied', null, effect, 'Modifica alla caratteristica applicata', { maximum })
          }
        } else {
          reportOutcome(
            onDiagnostic,
            'ignored',
            operation.operation === 'add' ? 'missing_ability_value' : 'invalid_operation',
            effect,
            'Operazione sulla caratteristica non applicabile',
          )
        }
      }
    }
  }

  return { ...character, abilities }
}

export function applyStatisticPatch(character, statisticPatch, { level, previousLevel, onDiagnostic } = {}) {
  const updated = {
    ...character,
    hp: { ...(character.hp ?? {}) },
  }
  const targets = new Set(['hp.max', 'speed', 'ac', 'initiativeBonus'])

  if (isRecord(statisticPatch)) {
    for (const [target, rawOperations] of Object.entries(statisticPatch)) {
      const operations = Array.isArray(rawOperations) ? rawOperations : [rawOperations]
      for (const operation of operations) {
        const effect = isRecord(operation)
          ? {
              type: 'modifyStatistic',
              target,
              value: operation.value,
              mode: operation.operation,
              source: operation.source ?? null,
              level: operation.level ?? null,
            }
          : { type: 'modifyStatistic', target, value: operation }
        if (
          !targets.has(target) ||
          !isRecord(operation) ||
          !Number.isFinite(operation.value) ||
          !['add', 'perLevel', 'proficiencyBonus'].includes(operation.operation)
        ) {
          reportOutcome(onDiagnostic, 'ignored', 'invalid_operation', effect, 'Operazione sulla statistica non valida')
          continue
        }

        const currentLevel = Number(level)
        if (!Number.isInteger(currentLevel) || currentLevel < 1) {
          reportOutcome(onDiagnostic, 'ignored', 'missing_character_level', effect, 'Livello personaggio non disponibile')
          continue
        }
        const acquiredAt = Number.isInteger(operation.level) && operation.level > 0
          ? operation.level
          : 1
        const hasPreviousLevel = Number.isInteger(previousLevel) && previousLevel >= 0
        let delta

        if (operation.operation === 'add') {
          delta = hasPreviousLevel && acquiredAt <= previousLevel ? 0 : operation.value
        } else if (operation.operation === 'perLevel') {
          delta = operation.value * (
            hasPreviousLevel && acquiredAt <= previousLevel
              ? Math.max(0, currentLevel - previousLevel)
              : currentLevel
          )
        } else {
          delta = operation.value * (
            hasPreviousLevel && acquiredAt <= previousLevel
              ? proficiencyBonus(currentLevel) - proficiencyBonus(previousLevel)
              : proficiencyBonus(currentLevel)
          )
        }

        const current = target === 'hp.max' ? updated.hp.max : updated[target]
        if (!Number.isFinite(current)) {
          reportOutcome(onDiagnostic, 'ignored', 'missing_statistic_value', effect, 'Valore derivato non disponibile')
          continue
        }
        const value = current + delta
        if (target === 'hp.max') updated.hp.max = value
        else updated[target] = value
        reportOutcome(
          onDiagnostic,
          delta === 0 ? 'no_change' : 'applied',
          delta === 0 ? 'value_unchanged' : null,
          effect,
          delta === 0 ? 'La statistica aveva già questo valore' : 'Modifica alla statistica applicata',
          { delta },
        )
      }
    }
  }

  return updated
}

export function applySkillPatch(character, skillPatch, { onDiagnostic } = {}) {
  const skillProfSources = { ...(character.skillProfSources ?? {}) }

  if (isRecord(skillPatch)) {
    for (const [skill, rawGrants] of Object.entries(skillPatch)) {
      const grants = Array.isArray(rawGrants) ? rawGrants : [rawGrants]
      const sources = [...(Array.isArray(skillProfSources[skill]) ? skillProfSources[skill] : [])]

      for (const grant of grants) {
        const effect = isRecord(grant)
          ? {
              type: grant.level === 2 ? 'grantSkillExpertise' : 'grantSkillProficiency',
              target: skill,
              value: grant.level,
              source: grant.source ?? null,
              level: grant.level ?? null,
              choiceId: grant.choiceId ?? null,
            }
          : { type: 'grantSkillProficiency', target: skill, value: grant }
        if (!isRecord(grant) || grant.operation !== 'grant' || ![1, 2].includes(grant.level)) {
          reportOutcome(onDiagnostic, 'ignored', 'invalid_grant', effect, 'Grant di competenza non valido')
          continue
        }

        const source = grant.source ?? null
        const existingIndex = sources.findIndex((entry) => entry?.source === source)
        const ownedLevel = Math.max(0, ...sources.map((entry) => Number(entry?.level) || 0))

        if (existingIndex === -1) {
          sources.push({ source, level: grant.level })
          if (ownedLevel >= grant.level) {
            reportOutcome(
              onDiagnostic,
              'merged',
              'grant_already_owned_source_added',
              effect,
              'Competenza già posseduta; aggiunta una nuova fonte',
              { ownedLevel },
            )
          } else {
            reportOutcome(onDiagnostic, 'applied', null, effect, 'Competenza applicata')
          }
        } else if ((sources[existingIndex]?.level ?? 0) < grant.level) {
          sources[existingIndex] = { ...sources[existingIndex], source, level: grant.level }
          reportOutcome(onDiagnostic, 'applied', 'proficiency_upgraded', effect, 'Competenza promossa')
        } else {
          reportOutcome(onDiagnostic, 'no_change', 'source_already_present', effect, 'La fonte possiede già questa competenza')
        }
      }

      skillProfSources[skill] = sources
    }
  }

  return { ...character, skillProfSources }
}

export function applySavingThrowPatch(character, savingThrowPatch) {
  const savingThrowProfs = { ...(character.savingThrowProfs ?? {}) }

  if (isRecord(savingThrowPatch)) {
    for (const [ability, rawGrants] of Object.entries(savingThrowPatch)) {
      const grants = Array.isArray(rawGrants) ? rawGrants : [rawGrants]
      if (grants.some((grant) =>
        isRecord(grant) && grant.operation === 'grant' && grant.value === true
      )) {
        savingThrowProfs[ability] = true
      }
    }
  }

  return { ...character, savingThrowProfs }
}

const applyProficiencyPatch = (character, field, proficiencyPatch) => {
  const proficiencies = [...new Set(Array.isArray(character[field]) ? character[field] : [])]

  if (isRecord(proficiencyPatch)) {
    for (const [proficiency, rawGrants] of Object.entries(proficiencyPatch)) {
      if (!proficiency.trim()) continue
      const grants = Array.isArray(rawGrants) ? rawGrants : [rawGrants]
      if (grants.some((grant) => isRecord(grant) && grant.operation === 'grant')) {
        proficiencies.push(proficiency)
      }
    }
  }

  return { ...character, [field]: [...new Set(proficiencies)] }
}

export const applyToolProficiencyPatch = (character, patch) =>
  applyProficiencyPatch(character, 'toolProficiencies', patch)

export const applyWeaponProficiencyPatch = (character, patch) =>
  applyProficiencyPatch(character, 'weaponProficiencies', patch)

export const applyArmorProficiencyPatch = (character, patch) =>
  applyProficiencyPatch(character, 'armorProficiencies', patch)

export function applyLanguagePatch(character, languagePatch, { onDiagnostic } = {}) {
  const languages = typeof character.languages === 'string'
    ? character.languages.split(',').map((language) => language.trim()).filter(Boolean)
    : []
  const seen = new Set(languages.map((language) => language.toLowerCase()))

  for (const grant of Array.isArray(languagePatch) ? languagePatch : []) {
    const effect = isRecord(grant)
      ? {
          type: 'grantLanguage',
          target: 'languages',
          value: grant.value,
          source: grant.source ?? null,
          level: grant.level ?? null,
          choiceId: grant.choiceId ?? null,
        }
      : { type: 'grantLanguage', target: 'languages', value: grant }
    if (!isRecord(grant) || grant.operation !== 'grant' || typeof grant.value !== 'string') {
      reportOutcome(onDiagnostic, 'ignored', 'invalid_grant', effect, 'Grant di lingua non valido')
      continue
    }
    const language = grant.value.trim()
    if (!language) {
      reportOutcome(onDiagnostic, 'ignored', 'invalid_grant', effect, 'Grant di lingua vuoto')
      continue
    }

    const key = language.toLowerCase()
    if (seen.has(key)) {
      reportOutcome(onDiagnostic, 'no_change', 'grant_already_owned', effect, 'La lingua è già posseduta')
      continue
    }
    seen.add(key)
    languages.push(language)
    reportOutcome(onDiagnostic, 'applied', null, effect, 'Lingua applicata')
  }

  return { ...character, languages: languages.join(', ') }
}

export function applySpellPatch(character, spellPatch, { onDiagnostic } = {}) {
  const spells = []
  const spellIndexes = new Map()
  const spellSourceSeparator = '|'
  const spellKey = (spell) => {
    if (!isRecord(spell) || typeof spell.catalogId !== 'string' || !spell.catalogId.trim()) return null
    return visibleId('spells', spell.catalogId.trim())
  }
  const mergeSources = (...sources) => {
    const values = sources.flatMap((source) =>
      typeof source === 'string' && source.trim()
        ? source.split(spellSourceSeparator).map((value) => value.trim()).filter(Boolean)
        : [],
    )
    const unique = [...new Set(values)]
    return unique.length ? unique.join(spellSourceSeparator) : null
  }
  const addSpell = (spell) => {
    const key = spellKey(spell)
    if (!key) {
      spells.push(spell)
      return { status: 'applied', reason: null }
    }

    const index = spellIndexes.get(key)
    if (index === undefined) {
      spellIndexes.set(key, spells.length)
      spells.push(spell)
      return { status: 'applied', reason: null }
    }

    const existing = spells[index]
    const source = mergeSources(existing.source, spell.source)
    const merged = {
      ...existing,
      ...(source ? { source } : {}),
      ...(spell.ability && !existing.ability ? { ability: spell.ability } : {}),
      ...(spell.spellList && !existing.spellList ? { spellList: spell.spellList } : {}),
      ...(spell.known === true ? { known: true } : {}),
      ...(spell.prepared === true ? { prepared: true } : {}),
    }
    const changed = Object.keys(merged).some((key) => merged[key] !== existing[key])
    if (changed) spells[index] = merged
    if (source && source !== existing.source) {
      return { status: 'merged', reason: 'duplicate_spell_source_added' }
    }
    if (changed) return { status: 'merged', reason: 'duplicate_spell_metadata_added' }
    return { status: 'no_change', reason: 'spell_already_granted' }
  }

  for (const spell of Array.isArray(character.spellcasting?.spells) ? character.spellcasting.spells : []) {
    addSpell(spell)
  }

  for (const grant of Array.isArray(spellPatch) ? spellPatch : []) {
    const effect = isRecord(grant)
      ? {
          type: 'grantSpell',
          target: 'spellcasting.spells',
          value: {
            catalogId: grant.catalogId,
            level: grant.level ?? null,
            ...(grant.ability ? { ability: grant.ability } : {}),
            ...(grant.spellList ? { spellList: grant.spellList } : {}),
            ...(grant.known !== undefined ? { known: grant.known } : {}),
            ...(grant.prepared !== undefined ? { prepared: grant.prepared } : {}),
          },
          source: grant.source ?? null,
          level: grant.level ?? null,
          choiceId: grant.choiceId ?? null,
        }
      : { type: 'grantSpell', target: 'spellcasting.spells', value: grant }
    if (!isRecord(grant) || grant.operation !== 'grant' || typeof grant.catalogId !== 'string') {
      reportOutcome(onDiagnostic, 'ignored', 'invalid_grant', effect, 'Grant di incantesimo non valido')
      continue
    }
    const catalogId = grant.catalogId.trim()
    if (!catalogId) {
      reportOutcome(onDiagnostic, 'ignored', 'invalid_grant', effect, 'Identificatore dell’incantesimo vuoto')
      continue
    }

    const outcome = addSpell({
      catalogId,
      level: Number.isFinite(grant.level) ? grant.level : null,
      source: typeof grant.source === 'string' && grant.source.trim() ? grant.source : null,
      ...(grant.ability ? { ability: grant.ability } : {}),
      ...(grant.spellList ? { spellList: grant.spellList } : {}),
      ...(grant.known !== undefined ? { known: grant.known } : {}),
      ...(grant.prepared !== undefined ? { prepared: grant.prepared } : {}),
    })
    reportOutcome(
      onDiagnostic,
      outcome.status,
      outcome.reason,
      effect,
      outcome.status === 'applied'
        ? 'Incantesimo applicato'
        : outcome.status === 'merged'
          ? 'Incantesimo duplicato; aggiunta una nuova fonte'
          : 'Incantesimo già posseduto dalla stessa fonte',
    )
  }

  return {
    ...character,
    spellcasting: {
      ...(character.spellcasting ?? {}),
      spells,
    },
  }
}

export function applyAttackCountPatch(character, attackCountPatch) {
  let attacksPerAttackAction = Number.isFinite(character.attacksPerAttackAction)
    ? Math.max(1, character.attacksPerAttackAction)
    : 1

  for (const grant of Array.isArray(attackCountPatch) ? attackCountPatch : []) {
    if (isRecord(grant) && grant.operation === 'max' && Number.isFinite(grant.value)) {
      attacksPerAttackAction = Math.max(attacksPerAttackAction, grant.value)
    }
  }

  return { ...character, attacksPerAttackAction }
}

export function applyEffectPatch(character, patch, { level, previousLevel, onDiagnostic } = {}) {
  let updated = applyAbilityPatch(character, patch?.abilities, { onDiagnostic })
  if (patch?.statistics) {
    updated = applyStatisticPatch(updated, patch.statistics, { level, previousLevel, onDiagnostic })
  }
  updated = applySavingThrowPatch(updated, patch?.savingThrowProfs)
  updated = applySkillPatch(updated, patch?.skillProfSources, { onDiagnostic })
  if (patch?.toolProficiencies) updated = applyToolProficiencyPatch(updated, patch.toolProficiencies)
  if (patch?.weaponProficiencies) updated = applyWeaponProficiencyPatch(updated, patch.weaponProficiencies)
  if (patch?.armorProficiencies) updated = applyArmorProficiencyPatch(updated, patch.armorProficiencies)
  updated = applyLanguagePatch(updated, patch?.languages, { onDiagnostic })
  updated = applySpellPatch(updated, patch?.spellcasting?.spells, { onDiagnostic })
  if (Array.isArray(patch?.attacksPerAttackAction)) {
    updated = applyAttackCountPatch(updated, patch.attacksPerAttackAction)
  }
  return updated
}
