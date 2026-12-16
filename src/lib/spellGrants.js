import { normalizeEffectsInput } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'
import { applyEffectPatch } from './effectPatch.js'
import { toCharacterSpell } from './spellCatalog.js'

const reportDiagnostic = (onDiagnostic, context, grant, reason, message, status = 'ignored') =>
  reportEffectDiagnostic(onDiagnostic, {
    phase: 'resolve',
    status,
    reason,
    context: effectContext(context, { type: 'grantSpell', target: 'spellcasting.spells' }),
    effect: grant,
    message,
  })

export const fixedSpellGrantEffects = (grants, context, spellCatalog, { onDiagnostic } = {}) => {
  const entries = Array.isArray(grants)
    ? grants
    : grants && typeof grants === 'object' && grants.spell
      ? (Array.isArray(grants.spell) ? grants.spell : [grants.spell])
        .map((spell) => typeof spell === 'string' ? { spell } : spell)
      : []

  return entries.flatMap((grant) => {
    if (!grant || typeof grant !== 'object' || typeof grant.spell !== 'string') {
      reportDiagnostic(onDiagnostic, context, grant, 'invalid_grant', 'Grant spell non valido')
      return []
    }
    if (grant.spellChoice) {
      reportDiagnostic(onDiagnostic, context, grant, 'unresolved_spell_choice', 'La scelta dell’incantesimo non è stata risolta')
      return []
    }
    const availableLevel = context.grantLevel ?? context.level
    if (Number.isFinite(Number(grant.level)) && Number(grant.level) > availableLevel) {
      reportDiagnostic(onDiagnostic, context, grant, 'grant_not_yet_available', 'Grant spell non ancora disponibile')
      return []
    }

    if (!Array.isArray(spellCatalog) || spellCatalog.length === 0) {
      reportDiagnostic(
        onDiagnostic,
        context,
        grant,
        'catalog_missing',
        `Catalogo incantesimi mancante per ${grant.spell}`,
      )
      return []
    }

    const spell = spellCatalog.find((entry) => entry.id === grant.spell)
    if (!spell) {
      reportDiagnostic(
        onDiagnostic,
        context,
        grant,
        'catalog_entry_missing',
        `Incantesimo ${grant.spell} non presente nel catalogo`,
      )
      return []
    }

    const spellGrant = {
      id: grant.spell,
      level: grant.level != null && Number.isFinite(Number(grant.level)) ? Number(grant.level) : spell.level,
    }
    for (const key of ['ability', 'spellList', 'known', 'prepared']) {
      if (grant[key] !== undefined) spellGrant[key] = grant[key]
    }
    return normalizeEffectsInput({
      grants: { spell: spellGrant },
      ...context,
    }, { onDiagnostic })
  })
}

export const applySpellGrantEffects = ({
  effects,
  spells,
  spellCatalog,
  additionalSpellPatch = [],
  options = {},
  onDiagnostic,
}) => {
  const effectResult = applyEffects(effects, { onDiagnostic })
  const spellPatch = [
    ...(effectResult.patch.spellcasting?.spells ?? []),
    ...additionalSpellPatch,
  ]
  const updated = applyEffectPatch(
    { spellcasting: { spells } },
    { spellcasting: { spells: spellPatch } },
    { onDiagnostic },
  ).spellcasting.spells

  return updated.map((spell) => {
    const grantMetadata = ['ability', 'spellList', 'known']
      .some((key) => Object.prototype.hasOwnProperty.call(spell, key))
    if ((!grantMetadata && spell.id) || !spell.catalogId) return spell
    if (!Array.isArray(spellCatalog)) {
      if (spell.id) return spell
      const error = new TypeError('Catalogo incantesimi non valido')
      reportDiagnostic(
        onDiagnostic,
        { source: spell.source, level: spell.level },
        spell,
        'catalog_missing',
        error.message,
        'error',
      )
      throw error
    }
    const catalogSpell = spellCatalog.find((entry) => entry.id === spell.catalogId)
    if (!catalogSpell) {
      if (spell.id) return spell
      reportDiagnostic(
        onDiagnostic,
        { source: spell.source, level: spell.level },
        spell,
        'catalog_entry_missing',
        `Incantesimo ${spell.catalogId} non presente nel catalogo`,
        'error',
      )
      return spell
    }

    const resolved = spell.id
      ? { ...spell }
      : toCharacterSpell(catalogSpell, { prepared: spell.prepared ?? true })
    for (const key of ['ability', 'spellList', 'known', 'prepared']) {
      if (Object.prototype.hasOwnProperty.call(spell, key)) resolved[key] = spell[key]
    }
    if (spell.source) resolved.source = spell.source
    const sources = typeof spell.source === 'string' ? spell.source.split('|') : []
    if (sources.includes(options.speciesSource) && options.speciesAbility) {
      resolved.ability = options.speciesAbility
    }
    return resolved
  })
}
