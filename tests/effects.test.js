import { describe, expect, it, vi } from 'vitest'
import { FEATS as feats, SKILLS, TOOLS, SPELLS as spells } from '../src/lib/dataAccess.js'
import {
  SUPPORTED_EFFECT_TYPES,
  applyEffects,
  createEffect,
  normalizeEffect,
  validateEffect,
} from '../src/lib/effects.js'
import {
  normalizeChoice,
  normalizeCustomFeatBenefits,
  normalizeEffectsInput,
  normalizeFeatBenefits,
  normalizeGrant,
  resolveFeatBenefits,
  resolvedFeatBenefitEffects,
  FeatChoiceError,
  featChoiceCount,
  normalizeSavingThrows,
} from '../src/lib/effectAdapter.js'
import { fixedSpellGrantEffects } from '../src/lib/spellGrants.js'
import { normalizeUses } from '../src/lib/resourceDefinitions.js'

describe('effects base', () => {
  it('crea e normalizza un effect supportato senza mutarlo', () => {
    const effect = createEffect('modifyAbility', 'str', 2, { source: 'talento', mode: 'add' })

    expect(effect).toEqual({
      type: 'modifyAbility',
      target: 'str',
      value: 2,
      mode: 'add',
      source: 'talento',
      level: null,
      choiceId: null,
    })
    expect(validateEffect(effect)).toBe(true)
    expect(normalizeEffect(effect)).toEqual(effect)
  })

  it('rifiuta effect sconosciuti o incompleti', () => {
    expect(validateEffect(createEffect('unknownEffect', 'field', 1))).toBe(false)
    expect(normalizeEffect({ type: 'grantSpell', target: '', value: 'guidance' })).toBeNull()
    expect(createEffect('modifyStatistic', 'hp.current', 2)).toBeNull()
    expect(createEffect('modifyStatistic', 'speed', 'fast')).toBeNull()
  })

  it('normalizza le modifiche numeriche alle statistiche permanenti', () => {
    expect(validateEffect({ type: 'modifyStatistic', target: 'speed', value: 10 })).toBe(true)
    expect(normalizeEffect({ type: 'modifyStatistic', target: 'speed', value: 10 }))
      .toMatchObject({ mode: 'add', target: 'speed', value: 10 })

    const effects = [
      createEffect('modifyStatistic', 'hp.max', 2, { mode: 'perLevel', level: 1 }),
      createEffect('modifyStatistic', 'speed', 10),
      createEffect('modifyStatistic', 'initiativeBonus', 1, { mode: 'proficiencyBonus' }),
    ]
    const result = applyEffects(effects)

    expect(result.patch.statistics).toEqual({
      'hp.max': [{ operation: 'perLevel', value: 2, source: null, level: 1 }],
      speed: [{ operation: 'add', value: 10, source: null, level: null }],
      initiativeBonus: [{ operation: 'proficiencyBonus', value: 1, source: null, level: null }],
    })
    expect(result.applied).toEqual(effects)
    expect(result.skipped).toEqual([])
  })

  it('crea e applica grantSavingThrowProficiency', () => {
    const effect = createEffect(
      'grantSavingThrowProficiency',
      'con',
      true,
      { source: 'class:barbarian' },
    )

    expect(effect).toEqual({
      type: 'grantSavingThrowProficiency',
      target: 'con',
      value: true,
      mode: 'grant',
      source: 'class:barbarian',
      level: null,
      choiceId: null,
    })
    expect(applyEffects([effect])).toEqual({
      patch: {
        savingThrowProfs: {
          con: [{ operation: 'grant', value: true, source: 'class:barbarian' }],
        },
      },
      applied: [effect],
      skipped: [],
      logs: [{
        type: 'grantSavingThrowProficiency',
        target: 'con',
        source: 'class:barbarian',
        status: 'applied',
        message: 'Effect grantSavingThrowProficiency applicato alla patch',
      }],
    })
    expect(createEffect('grantSavingThrowProficiency', 'con', false)).toBeNull()
    expect(createEffect('grantSavingThrowProficiency', 'con', 1)).toBeNull()
    expect(createEffect('grantSavingThrowProficiency', 'con', true, { mode: 'set' })).toBeNull()
  })

  it('mantiene una lista chiusa di tipi supportati', () => {
    expect(SUPPORTED_EFFECT_TYPES).toEqual([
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
  })

  it('produca solo patch, applied, skipped e logs', () => {
    const result = applyEffects([
      createEffect('modifyAbility', 'con', 1, { source: 'origin' }),
      { type: 'unknownEffect', target: 'field', value: 1 },
    ])

    expect(result).toEqual(expect.objectContaining({
      patch: expect.any(Object),
      applied: expect.any(Array),
      skipped: expect.any(Array),
      logs: expect.any(Array),
    }))
    expect(result).not.toHaveProperty('character')
    expect(result.patch.abilities.con).toEqual([
      { operation: 'add', value: 1, source: 'origin' },
    ])
    expect(result.applied).toHaveLength(1)
    expect(result.skipped).toHaveLength(1)
    expect(result.logs.map((log) => log.status)).toEqual(['applied', 'skipped'])
  })

  it('conserva due bonus alla stessa caratteristica', () => {
    const result = applyEffects([
      createEffect('modifyAbility', 'str', 2, { source: 'background' }),
      createEffect('modifyAbility', 'str', 1, { source: 'feat' }),
    ])

    expect(result.patch.abilities.str).toEqual([
      { operation: 'add', value: 2, source: 'background' },
      { operation: 'add', value: 1, source: 'feat' },
    ])
  })

  it('conserva due fonti sulla stessa competenza', () => {
    const result = applyEffects([
      createEffect('grantSkillProficiency', 'athletics', 1, { source: 'class:fighter' }),
      createEffect('grantSkillProficiency', 'athletics', 1, { source: 'feat:skilled' }),
    ])

    expect(result.patch.skillProfSources.athletics).toEqual([
      { operation: 'grant', level: 1, source: 'class:fighter' },
      { operation: 'grant', level: 1, source: 'feat:skilled' },
    ])
  })

  it('normalizza proficienze non skill mantenendo source e level nella patch', () => {
    const effects = normalizeEffectsInput({
      grants: {
        tools: 'thieves_tools',
      },
      weaponProficiencies: ['simple', 'martial'],
      armorProficiencies: ['light'],
      source: 'class:rogue',
      level: 3,
    })
    const result = applyEffects(effects)
    const operation = { operation: 'grant', value: 1, level: 3, source: 'class:rogue' }

    expect(effects.map(({ type, target, source, level }) => [type, target, source, level])).toEqual([
      ['grantToolProficiency', 'thieves_tools', 'class:rogue', 3],
      ['grantWeaponProficiency', 'simple', 'class:rogue', 3],
      ['grantWeaponProficiency', 'martial', 'class:rogue', 3],
      ['grantArmorProficiency', 'light', 'class:rogue', 3],
    ])
    expect(result.patch).toEqual({
      toolProficiencies: { thieves_tools: [operation] },
      weaponProficiencies: { simple: [operation], martial: [operation] },
      armorProficiencies: { light: [operation] },
    })
  })

  describe('talenti del catalogo attivo', () => {
    it('mantiene uno schema coerente in tutti i record del catalogo', () => {
      const ids = new Set()
      const categories = new Set(['origin', 'general', 'fighting_style', 'epic_boon'])

      for (const feat of feats) {
        expect(feat.id).toMatch(/^[a-z0-9_]+$/)
        expect(ids.has(feat.id)).toBe(false)
        ids.add(feat.id)
        expect(categories.has(feat.category)).toBe(true)
        expect(Number.isInteger(feat.page)).toBe(true)
        if (feat.repeatable !== undefined) expect(feat.repeatable).toBe(true)
        if (feat.prerequisite !== undefined) {
          expect(feat.prerequisite).toEqual(expect.objectContaining({ raw: expect.any(String) }))
        }
        if (feat.choices !== undefined) expect(Array.isArray(feat.choices)).toBe(true)
        if (feat.benefits !== undefined) {
          expect(Array.isArray(feat.benefits)).toBe(true)
        }
      }
    })

    it('risolve e normalizza tutti i benefit in effect già supportati', () => {
      const skillIds = SKILLS.map(({ id }) => id)
      const toolIds = TOOLS.flatMap((tool) => [
        tool.id,
        ...(tool.variants ?? []).map((variant) => `${tool.id}:${variant.id}`),
      ])
      const anyAbility = ['str', 'dex', 'con', 'int', 'wis', 'cha']
      const benefitEffectTypes = {
        modifyStatistic: 'modifyStatistic',
        abilityIncrease: 'modifyAbility',
        skillProficiency: 'grantSkillProficiency',
        skillProficiencyOrExpertise: 'grantSkillProficiency',
        expertise: 'grantSkillExpertise',
        toolProficiency: 'grantToolProficiency',
        weaponProficiency: 'grantWeaponProficiency',
        armorProficiency: 'grantArmorProficiency',
        language: 'grantLanguage',
        spell: 'grantSpell',
        grantSavingThrowProficiency: 'grantSavingThrowProficiency',
      }

      for (const feat of feats) {
        const selections = {
          skillProficiencies: [],
          skillExpertise: [],
          savingThrowProficiencies: [],
        }
        for (const choice of feat.choices ?? []) {
          const count = featChoiceCount(choice, 4)
          let options = choice.options
          if (options === 'any') {
            if (choice.type === 'ability' || choice.type === 'savingThrow') options = anyAbility
            else if (choice.type === 'skill' || choice.type === 'expertise') options = skillIds
            else if (choice.type === 'tool') options = toolIds
            else if (choice.type === 'skillOrTool') {
              options = [
                ...skillIds.map((id) => `skill:${id}`),
                ...toolIds.map((id) => `tool:${id}`),
              ]
            } else if (choice.type === 'spellList') options = ['cleric', 'druid', 'wizard']
            else if (choice.type === 'spell') {
              const listId = choice.spellListChoice ? selections[choice.spellListChoice] : null
              options = spells
                .filter((spell) => choice.level == null || spell.level === Number(choice.level))
                .filter((spell) => !choice.schoolIds || choice.schoolIds.includes(spell.schoolId))
                .filter((spell) => choice.ritual !== true || spell.ritual === true)
                .filter((spell) => !listId || spell.classes.includes(listId))
                .map(({ id }) => id)
            }
          }

          const values = options.slice(0, count)
          expect(values).toHaveLength(count)
          selections[choice.id] = count === 1 ? values[0] : values
        }

        const resolved = resolveFeatBenefits(feat, selections)
        const expectedTypes = resolved.flatMap((benefit) =>
          Array.from(
            { length: Array.isArray(benefit.values) ? benefit.values.length : 1 },
            () => benefitEffectTypes[benefit.type],
          ),
        )
        expect(
          expectedTypes.every((type) => SUPPORTED_EFFECT_TYPES.includes(type)),
          `${feat.id}: ${resolved.map(({ type }) => type).join(', ')}`,
        ).toBe(true)

        const effects = normalizeFeatBenefits(resolved, { source: `feat:${feat.id}` })
        expect(effects.map(({ type }) => type).sort()).toEqual(expectedTypes.sort())
      }
    })
  })

  it('conserva grant multipli dello stesso o di diversi incantesimi', () => {
    const result = applyEffects([
      createEffect('grantSpell', 'spellcasting.spells', { catalogId: 'shield', level: 1 }, { source: 'class:wizard' }),
      createEffect('grantSpell', 'spellcasting.spells', { catalogId: 'shield', level: 1 }, { source: 'feat:magic' }),
      createEffect('grantSpell', 'spellcasting.spells', { catalogId: 'light', level: 0 }, { source: 'species:elf' }),
    ])

    expect(result.patch.spellcasting.spells).toEqual([
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'class:wizard' },
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' },
      { operation: 'grant', catalogId: 'light', level: 0, source: 'species:elf' },
    ])
  })

  it('conserva più grant di lingua', () => {
    const result = applyEffects([
      createEffect('grantLanguage', 'languages', 'Elfico', { source: 'species:elf' }),
      createEffect('grantLanguage', 'languages', 'Draconico', { source: 'feat:linguist' }),
    ])

    expect(result.patch.languages).toEqual([
      { operation: 'grant', value: 'Elfico', source: 'species:elf' },
      { operation: 'grant', value: 'Draconico', source: 'feat:linguist' },
    ])
  })

  it('mantiene fuori dal flusso effects i grant di risorse', () => {
    const result = applyEffects([
      { type: 'grantResourcePool', target: 'rage', value: { uses: 2 }, source: 'class:barbarian' },
      createEffect('grantAttackCount', 'attacksPerAttackAction', 2, { source: 'class:fighter' }),
      createEffect('grantAttackCount', 'attacksPerAttackAction', 3, { source: 'class:fighter' }),
    ])

    expect(result.patch).not.toHaveProperty('resources')
    expect(result.skipped).toEqual([
      expect.objectContaining({ reason: 'unsupported_effect' }),
    ])
    expect(result.patch.attacksPerAttackAction).toEqual([
      { operation: 'max', value: 2, source: 'class:fighter' },
      { operation: 'max', value: 3, source: 'class:fighter' },
    ])
  })

  it('accumula le patch normalizzate da fonti simulate senza sovrascriverle', () => {
    const speciesEffects = normalizeEffectsInput({
      source: 'species:future',
      level: 1,
      benefits: {
        ability: 'str',
        abilityAmount: 1,
        skills: ['arcana'],
        cantrips: ['light'],
      },
    })
    const backgroundEffects = normalizeEffectsInput({
      source: 'background:future',
      level: 1,
      benefits: {
        ability: 'str',
        abilityAmount: 2,
        skills: ['arcana'],
        cantrips: ['light'],
      },
    })

    const result = applyEffects([...speciesEffects, ...backgroundEffects])

    expect(result.patch.abilities.str).toEqual([
      { operation: 'add', value: 1, source: 'species:future' },
      { operation: 'add', value: 2, source: 'background:future' },
    ])
    expect(result.patch.skillProfSources.arcana).toEqual([
      { operation: 'grant', level: 1, source: 'species:future' },
      { operation: 'grant', level: 1, source: 'background:future' },
    ])
    expect(result.patch.spellcasting.spells).toEqual([
      { operation: 'grant', catalogId: 'light', level: 0, source: 'species:future' },
      { operation: 'grant', catalogId: 'light', level: 0, source: 'background:future' },
    ])
    expect([...speciesEffects, ...backgroundEffects].map(({ source, level }) => [source, level]))
      .toEqual([
        ['species:future', 1],
        ['species:future', 1],
        ['species:future', 1],
        ['background:future', 1],
        ['background:future', 1],
        ['background:future', 1],
      ])
  })

  it('registra e ignora effects non supportati', () => {
    const effects = normalizeEffectsInput({
      effects: [{ type: 'grantFutureFeature', target: 'future', value: 'example' }],
    })

    expect(applyEffects(effects)).toEqual({
      patch: {},
      applied: [],
      skipped: [{
        effect: { type: 'grantFutureFeature', target: 'future', value: 'example' },
        reason: 'unsupported_effect',
      }],
      logs: [{
        type: 'grantFutureFeature',
        target: 'future',
        source: null,
        status: 'skipped',
        message: 'Effect grantFutureFeature non supportato',
      }],
    })
  })

  it('riporta effects applicati e ignorati con le rispettive ragioni', () => {
    const diagnostics = []
    const validEffect = createEffect('modifyAbility', 'str', 1)
    const unknownEffect = { type: 'grantFutureFeature', target: 'future', value: 'example' }
    const result = applyEffects([validEffect, unknownEffect], {
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    })

    expect(result.applied).toEqual([validEffect])
    expect(result.skipped).toEqual([{
      effect: unknownEffect,
      reason: 'unsupported_effect',
    }])
    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        phase: 'apply',
        status: 'received',
        context: expect.any(Object),
        effect: validEffect,
      }),
      expect.objectContaining({
        phase: 'patch',
        status: 'generated',
        context: expect.any(Object),
        effect: validEffect,
      }),
      expect.objectContaining({
        phase: 'apply',
        status: 'ignored',
        reason: 'unknown_effect_type',
        context: expect.any(Object),
        effect: unknownEffect,
      }),
    ]))
  })

  it('distingue input ricevuto, effect normalizzato e patch generata', () => {
    const diagnostics = []
    const effects = normalizeEffectsInput({
      effects: [createEffect('modifyAbility', 'str', 1, { source: 'class:fighter' })],
    }, { onDiagnostic: (event) => diagnostics.push(event) })

    applyEffects(effects, { onDiagnostic: (event) => diagnostics.push(event) })

    expect(diagnostics.map(({ phase, status }) => [phase, status])).toEqual([
      ['normalize', 'received'],
      ['normalize', 'normalized'],
      ['apply', 'received'],
      ['patch', 'generated'],
    ])
    expect(diagnostics.every((event) =>
      ['phase', 'status', 'reason', 'context', 'effect'].every((field) =>
        Object.prototype.hasOwnProperty.call(event, field)
      )
    )).toBe(true)
  })

  it('riporta benefit duplicati scartati durante la risoluzione', () => {
    const diagnostics = []
    const benefit = { type: 'skillProficiency', skill: 'athletics' }

    expect(resolveFeatBenefits({
      id: 'feat_duplicate',
      choices: [],
      benefits: [benefit, benefit],
    }, {}, {
      onDiagnostic: (event) => diagnostics.push(event),
      context: { source: 'feat:feat_duplicate', level: 4, choiceId: 'feat_duplicate' },
    })).toEqual([benefit])

    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'resolve',
      status: 'no_change',
      reason: 'duplicate_benefit',
      context: expect.objectContaining({
        source: 'feat:feat_duplicate',
        level: 4,
        choiceId: 'feat_duplicate',
      }),
    }))
  })

  it('riporta errori di risoluzione prima di rilanciarli', () => {
    const diagnostics = []

    expect(() => resolveFeatBenefits(null, {}, {
      onDiagnostic: (event) => diagnostics.push(event),
    })).toThrow('feat deve essere un oggetto')
    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'resolve',
      status: 'error',
      reason: 'resolution_error',
    }))
  })

  it('genera warning diagnostici per input non convertiti e cataloghi mancanti', () => {
    const diagnostics = []
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      normalizeEffectsInput({
        grants: { unsupported: ['value'] },
      }, { onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) })
      expect(fixedSpellGrantEffects(
        { spell: 'unknown_spell' },
        { source: 'feat:test' },
        [],
        { onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
      )).toEqual([])

      expect(warn).toHaveBeenCalled()
      expect(diagnostics).toEqual(expect.arrayContaining([
        expect.objectContaining({
          phase: 'normalize',
          status: 'ignored',
          reason: 'unknown_grant_key',
        }),
        expect.objectContaining({
          phase: 'resolve',
          status: 'ignored',
          reason: 'catalog_missing',
        }),
      ]))
    } finally {
      warn.mockRestore()
    }
  })

  it('restituisce una patch vuota per una lista vuota', () => {
    expect(applyEffects([])).toEqual({
      patch: {},
      applied: [],
      skipped: [],
      logs: [],
    })
  })
})

describe('adapter legacy', () => {
  it('normalizza le expertise con fonte e livello del contesto', () => {
    expect(normalizeEffectsInput({
      choice: { type: 'expertise' },
      selectedChoice: ['perception'],
      source: 'class:bard',
      level: 3,
    })).toEqual([
      expect.objectContaining({
        type: 'grantSkillExpertise',
        target: 'perception',
        value: 2,
        mode: 'grant',
        source: 'class:bard',
        level: 3,
      }),
    ])
  })

  it('normalizza le competenze di background con source e level', () => {
    expect(normalizeEffectsInput({
      skillProficiencies: ['insight', 'religion'],
      source: 'background:acolyte',
      level: 1,
    })).toEqual([
      expect.objectContaining({
        type: 'grantSkillProficiency',
        target: 'insight',
        value: 1,
        mode: 'grant',
        source: 'background:acolyte',
        level: 1,
      }),
      expect.objectContaining({
        type: 'grantSkillProficiency',
        target: 'religion',
        value: 1,
        mode: 'grant',
        source: 'background:acolyte',
        level: 1,
      }),
    ])
  })

  it('normalizza i tiri salvezza della classe in grantSavingThrowProficiency', () => {
    expect(normalizeEffectsInput({
      savingThrows: ['str', 'con'],
      source: 'class:barbarian',
      level: 1,
    })).toEqual([
      expect.objectContaining({
        type: 'grantSavingThrowProficiency',
        target: 'str',
        value: true,
        mode: 'grant',
        source: 'class:barbarian',
        level: 1,
      }),
      expect.objectContaining({
        type: 'grantSavingThrowProficiency',
        target: 'con',
        value: true,
        mode: 'grant',
        source: 'class:barbarian',
        level: 1,
      }),
    ])
    expect(normalizeSavingThrows(null)).toEqual([])
  })

  it('converte attacksPerAttackAction in grantAttackCount', () => {
    const effects = normalizeGrant(
      { attacksPerAttackAction: 2 },
      { source: 'class:fighter' },
    )

    expect(effects).toEqual([
      expect.objectContaining({
        type: 'grantAttackCount',
        target: 'attacksPerAttackAction',
        value: 2,
        mode: 'max',
      }),
    ])
  })

  it('converte grant.spell in grantSpell senza creare effect generici', () => {
    const effects = normalizeGrant(
      { spell: 'dancing_lights', level: 1 },
      { source: 'species:elf' },
    )

    expect(effects[0]).toEqual(expect.objectContaining({
      type: 'grantSpell',
      target: 'spellcasting.spells',
      mode: 'grant',
      value: { catalogId: 'dancing_lights', level: 1 },
    }))
  })

  it('converte choice expertise e ASI', () => {
    expect(normalizeChoice(
      { type: 'expertise', count: 2 },
      ['perception', 'stealth'],
      { source: 'class:bard' },
    ).map((effect) => [effect.type, effect.target, effect.value])).toEqual([
      ['grantSkillExpertise', 'perception', 2],
      ['grantSkillExpertise', 'stealth', 2],
    ])

    expect(normalizeChoice(
      { type: 'abilityScoreImprovement' },
      { mode: 'plus2', a: 'str' },
      { source: 'class:fighter', level: 4, choiceId: 'asi' },
    )[0]).toEqual(expect.objectContaining({
      type: 'modifyAbility',
      target: 'str',
      value: 2,
      mode: 'add',
      source: 'class:fighter',
      level: 4,
      choiceId: 'asi',
    }))

    expect(normalizeChoice(
      { type: 'abilityScoreImprovement' },
      { mode: 'plus2plus1', a: 'str', b: 'con' },
      { source: 'background:soldier', level: 1 },
    ).map(({ type, target, value }) => [type, target, value])).toEqual([
      ['modifyAbility', 'str', 2],
      ['modifyAbility', 'con', 1],
    ])
    expect(normalizeChoice(
      { type: 'abilityScoreImprovement' },
      { mode: 'plus1x3', abilities: ['str', 'con', 'wis'] },
      { source: 'background:soldier', level: 1 },
    ).map(({ target, value }) => [target, value])).toEqual([
      ['str', 1],
      ['con', 1],
      ['wis', 1],
    ])

    const invalidChoiceDiagnostics = []
    expect(normalizeChoice(
      { type: 'abilityScoreImprovement' },
      { mode: 'plus2plus1', a: 'str', b: 'str' },
      { source: 'background:soldier' },
      (entry) => invalidChoiceDiagnostics.push(entry),
    )).toEqual([])
    expect(invalidChoiceDiagnostics[0]).toMatchObject({
      status: 'not_converted',
      target: 'choice.abilityScoreImprovement',
      value: { mode: 'plus2plus1', a: 'str', b: 'str' },
    })
  })

  it('normalizza le lingue scelte come grantLanguage', () => {
    expect(normalizeEffectsInput({
      languages: ['Elfico', 'Nanico'],
      source: 'background:acolyte',
      level: 1,
    })).toEqual([
      expect.objectContaining({
        type: 'grantLanguage',
        target: 'languages',
        value: 'Elfico',
        source: 'background:acolyte',
      }),
      expect.objectContaining({
        type: 'grantLanguage',
        target: 'languages',
        value: 'Nanico',
        source: 'background:acolyte',
      }),
    ])
  })

  it('converte choice proficiencies in proficienze specifiche', () => {
    const effects = normalizeChoice(
      { type: 'proficiencies', skills: ['athletics'], tools: [] },
      { skill: 'athletics', tool: 'arnesi_da_fabbro' },
      { source: 'class:fighter' },
    )

    expect(effects).toEqual([
      expect.objectContaining({
        type: 'grantSkillProficiency',
        target: 'athletics',
        value: 1,
      }),
      expect.objectContaining({
        type: 'grantToolProficiency',
        target: 'arnesi_da_fabbro',
        value: 1,
      }),
    ])
  })

  it('registra grant non convertiti senza creare effect generici', () => {
    const logs = []
    const effects = normalizeEffectsInput({
      grants: {
        tools: ['arnesi_da_fabbro'],
        unrecognized: ['value'],
      },
      source: 'class:fighter',
    }, { onUnconverted: (entry) => logs.push(entry) })

    expect(effects).toEqual([
      expect.objectContaining({
        type: 'grantToolProficiency',
        target: 'arnesi_da_fabbro',
      }),
    ])
    expect(logs).toEqual([
      expect.objectContaining({
        target: 'grants.unrecognized',
        source: 'class:fighter',
        status: 'not_converted',
      }),
    ])
  })

  it('registra choice non riconosciute senza creare effect generici', () => {
    const logs = []
    const effects = normalizeEffectsInput({
      choice: { type: 'weaponTraining' },
      selectedChoice: { weapon: 'martial' },
      source: 'class:fighter',
    }, { onUnconverted: (entry) => logs.push(entry) })

    expect(effects).toEqual([])
    expect(logs).toEqual([
      expect.objectContaining({
        target: 'choice',
        status: 'not_converted',
      }),
    ])
  })

  it('normalizza uses come definizione risorsa, non come effect', () => {
    const definition = normalizeUses(
      { base: 2, recharge: 'long' },
      { resourceId: 'rage', name: 'Ira', source: 'class:barbarian' },
    )

    expect(definition).toEqual({
      id: 'rage',
      name: 'Ira',
      max: 2,
      recovery: 'long',
      source: 'class:barbarian',
    })
  })

  it('converte i benefici dei talenti custom nei tipi supportati', () => {
    const effects = normalizeCustomFeatBenefits({
      ability: 'int',
      abilityAmount: 2,
      skills: ['arcana'],
      expertise: ['history'],
      languages: ['Draconico'],
      cantrips: ['guidance'],
      spells: ['identify'],
      tools: ['forgery_kit'],
      weapons: ['martial'],
      armor: ['light'],
      other: 'testo libero',
    }, { source: 'talento-custom' })

    expect(effects.map((effect) => effect.type)).toEqual([
      'modifyAbility',
      'grantSkillProficiency',
      'grantSkillExpertise',
      'grantLanguage',
      'grantSpell',
      'grantSpell',
    ])
  })

  it('normalizza i benefit descrittivi dei talenti statici negli effect esistenti', () => {
    const input = {
      abilityIncrease: { target: 'str', value: 1 },
      skillProficiency: ['athletics', 'athletics'],
      expertise: 'stealth',
      toolProficiency: 'forgery_kit',
      weaponProficiency: 'martial',
      armorProficiency: 'medium',
      language: 'Draconico',
      spell: { id: 'identify', level: 1 },
    }

    const effects = normalizeFeatBenefits(input, {
      source: 'feat:example',
      level: 4,
      choiceId: 'ability',
    })

    expect(effects.map(({ type, target, value }) => ({ type, target, value }))).toEqual([
      { type: 'modifyAbility', target: 'str', value: 1 },
      { type: 'grantSkillProficiency', target: 'athletics', value: 1 },
      { type: 'grantSkillExpertise', target: 'stealth', value: 2 },
      { type: 'grantToolProficiency', target: 'forgery_kit', value: 1 },
      { type: 'grantWeaponProficiency', target: 'martial', value: 1 },
      { type: 'grantArmorProficiency', target: 'medium', value: 1 },
      { type: 'grantLanguage', target: 'languages', value: 'Draconico' },
      {
        type: 'grantSpell',
        target: 'spellcasting.spells',
        value: { catalogId: 'identify', level: 1 },
      },
    ])
    expect(effects.every((effect) =>
      effect.source === 'feat:example' &&
      effect.level === 4 &&
      effect.choiceId === 'ability'
    )).toBe(true)

    expect(normalizeFeatBenefits({
      skillProficiency: ['athletics', 'athletics'],
    }, { source: 'feat:duplicate' })).toHaveLength(1)
  })

  it('risolve una scelta ability e la accetta nel normalizer', () => {
    const feat = {
      choices: [{
        id: 'abilityChoice',
        type: 'ability',
        count: 1,
        options: ['str', 'dex', 'int'],
      }],
      benefits: [{
        type: 'abilityIncrease',
        choice: 'abilityChoice',
        value: 1,
      }],
    }
    const resolved = resolveFeatBenefits(feat, { abilityChoice: 'int' })
    expect(resolved).toEqual([{
      type: 'abilityIncrease',
      ability: 'int',
      value: 1,
    }])
    expect(normalizeFeatBenefits(resolved, { source: 'feat:test', level: 4 })[0])
      .toMatchObject({
        type: 'modifyAbility',
        target: 'int',
        value: 1,
        source: 'feat:test',
        level: 4,
      })
  })

  it('risolve una scelta skill e una scelta tool', () => {
    const feat = {
      choices: [
        { id: 'skillChoice', type: 'skill', count: 1, options: ['arcana', 'history'] },
        { id: 'toolChoice', type: 'tool', count: 1, options: ['forgery_kit'] },
      ],
      benefits: [
        { type: 'skillProficiency', choice: 'skillChoice' },
        { type: 'toolProficiency', choice: 'toolChoice' },
      ],
    }
    const resolved = resolveFeatBenefits(feat, {
      skillChoice: 'arcana',
      toolChoice: 'forgery_kit',
    })
    expect(resolved).toEqual([
      { type: 'skillProficiency', skill: 'arcana' },
      { type: 'toolProficiency', tool: 'forgery_kit' },
    ])
    expect(normalizeFeatBenefits(resolved).map((effect) => effect.type)).toEqual([
      'grantSkillProficiency',
      'grantToolProficiency',
    ])
  })

  it('risolve una scelta spell e preserva il livello', () => {
    const feat = {
      choices: [{
        id: 'spellChoice',
        type: 'spell',
        count: 1,
        level: 1,
        options: ['identify', 'shield'],
      }],
      benefits: [{ type: 'spell', choice: 'spellChoice' }],
    }
    const resolved = resolveFeatBenefits(feat, { spellChoice: 'identify' })
    expect(resolved).toEqual([{
      type: 'spell',
      spell: 'identify',
      level: 1,
    }])
    expect(normalizeFeatBenefits(resolved, { source: 'feat:magic', level: 4 }))
      .toEqual([
        expect.objectContaining({
          type: 'grantSpell',
          target: 'spellcasting.spells',
          value: { catalogId: 'identify', level: 1 },
          source: 'feat:magic',
          level: 4,
        }),
      ])
  })

  it('lascia invariato un benefit senza scelta', () => {
    const feat = {
      choices: [],
      benefits: [
        { type: 'language', language: 'Draconico' },
      ],
    }
    const snapshot = structuredClone(feat)
    expect(resolveFeatBenefits(feat, {})).toEqual([
      { type: 'language', language: 'Draconico' },
    ])
    expect(feat).toEqual(snapshot)
  })

  it('segnala una volta le scelte mancanti e le tollera solo in anteprima', () => {
    const feat = {
      id: 'studio',
      choices: [{ id: 'pick', type: 'skill', count: 1, options: ['arcana'] }],
      benefits: [{ type: 'skillProficiency', choice: 'pick' }],
    }
    const context = { source: 'feat:studio', level: 4 }
    const onDiagnostic = vi.fn()
    const preview = { strict: false, onDiagnostic }
    expect(resolvedFeatBenefitEffects(feat, {}, context, {}, preview)).toEqual([])
    expect(onDiagnostic).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      phase: 'resolve', reason: 'missing_choice', context: expect.objectContaining({ ...context, featId: feat.id }),
    }))
    expect(() => resolvedFeatBenefitEffects(feat, {}, context, {})).toThrow(FeatChoiceError)
    expect(() => resolvedFeatBenefitEffects(null, {}, context, {}, preview)).toThrow(TypeError)
    const resolved = resolvedFeatBenefitEffects(feat, { pick: 'arcana' }, context, {})
    expect(resolved).toEqual([expect.objectContaining({ ...context, type: 'grantSkillProficiency', target: 'arcana' })])
  })

  it('segnala una scelta mancante', () => {
    const feat = {
      choices: [{ id: 'skillChoice', type: 'skill', count: 1, options: 'any' }],
      benefits: [{ type: 'skillProficiency', choice: 'skillChoice' }],
    }
    expect(() => resolveFeatBenefits(feat, {}))
      .toThrow('Scelta obbligatoria mancante: skillChoice')
  })

  it('segnala un’opzione non valida', () => {
    const feat = {
      choices: [{ id: 'toolChoice', type: 'tool', count: 1, options: ['forgery_kit'] }],
      benefits: [{ type: 'toolProficiency', choice: 'toolChoice' }],
    }
    expect(() => resolveFeatBenefits(feat, { toolChoice: 'arnesi_da_sarto' }))
      .toThrow('Opzione non valida per la scelta "toolChoice": arnesi_da_sarto')
  })

  it('risolve le competenze indipendenti di Abile', () => {
    const cases = [
      {
        id: 'skilled',
        selections: {
          proficiencies: ['skill:arcana', 'tool:thieves_tools', 'skill:history'],
        },
        expected: [
          { type: 'skillProficiency', skill: 'arcana' },
          { type: 'toolProficiency', tool: 'thieves_tools' },
          { type: 'skillProficiency', skill: 'history' },
        ],
      },
    ]

    for (const testCase of cases) {
      const feat = feats.find((entry) => entry.id === testCase.id)
      const snapshot = structuredClone(feat)
      const resolved = resolveFeatBenefits(feat, testCase.selections)
      expect(resolved).toEqual(testCase.expected)
      expect(normalizeFeatBenefits(resolved).map(({ type, target }) => [type, target]))
        .toEqual(testCase.expected.map((benefit) => [
          {
            abilityIncrease: 'modifyAbility',
            skillProficiency: 'grantSkillProficiency',
            toolProficiency: 'grantToolProficiency',
          }[benefit.type],
          benefit.ability ?? benefit.skill ?? benefit.tool,
        ]))
      expect(feat).toEqual(snapshot)
    }
  })

  it('mantiene migrati i benefici statici rappresentabili dei talenti prioritari', () => {
    const initiatoList = 'wizard'
    const initiatoCantrips = spells
      .filter((spell) => spell.level === 0 && spell.classes.includes(initiatoList))
      .slice(0, 2)
      .map(({ id }) => id)
    const initiatoSpell = spells.find((spell) =>
      spell.level === 1 && spell.classes.includes(initiatoList)
    ).id
    const cases = [
      {
        id: 'skilled',
        selections: { proficiencies: ['skill:arcana', 'tool:thieves_tools', 'skill:history'] },
        effectCount: 3,
      },
      {
        id: 'boon_of_combat_prowess',
        selections: { ability: 'str' },
        effectCount: 1,
      },
      {
        id: 'magic_initiate',
        selections: {
          ability: 'int',
          spellList: initiatoList,
          cantrips: initiatoCantrips,
          spell: initiatoSpell,
        },
        effectCount: 3,
      },
    ]

    for (const testCase of cases) {
      const feat = feats.find(({ id }) => id === testCase.id)
      const originalDescription = feat.description
      expect(feat.choices?.length, testCase.id).toBeGreaterThan(0)
      expect(feat.benefits?.length, testCase.id).toBeGreaterThan(0)

      const resolved = resolveFeatBenefits(feat, testCase.selections)
      const effects = normalizeFeatBenefits(resolved, {
        source: `feat:${feat.id}`,
        level: feat.category === 'epic_boon' ? 20 : 4,
      })

      expect(effects, testCase.id).toHaveLength(testCase.effectCount)
      expect(effects.every(({ type }) => SUPPORTED_EFFECT_TYPES.includes(type)), testCase.id).toBe(true)
      expect(effects.every(({ source }) => source === `feat:${feat.id}`), testCase.id).toBe(true)
      expect(feat.description, testCase.id).toBe(originalDescription)
      expect(feat.description, testCase.id).toMatch(/\S/)
    }
  })

  it('accetta effects nuovi e legacy senza creare effect generici', () => {
    const effects = normalizeEffectsInput({
      effects: [{ type: 'grantLanguage', target: 'languages', value: 'Elfico' }],
      grants: { attacksPerAttackAction: 3 },
      uses: { recharge: 'short' },
      resourceId: 'second_wind',
    })

    expect(effects.map((effect) => effect.type)).toEqual([
      'grantLanguage',
      'grantAttackCount',
    ])
  })
})
