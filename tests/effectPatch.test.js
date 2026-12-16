import { describe, expect, it } from 'vitest'
import {
  applyAbilityPatch,
  applyAttackCountPatch,
  applyEffectPatch,
  applyLanguagePatch,
  applySavingThrowPatch,
  applyStatisticPatch,
  applySkillPatch,
  applySpellPatch,
  applyToolProficiencyPatch,
  applyWeaponProficiencyPatch,
  applyArmorProficiencyPatch,
} from '../src/lib/effectPatch.js'
import { applyEffects, createEffect } from '../src/lib/effects.js'
import { calculateCharacterArmorClass } from '../src/lib/armorClass.js'

const createCharacter = () => ({
  abilities: { str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
  savingThrowProfs: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
  skillProfSources: {
    stealth: [{ source: 'background:criminal', level: 1 }],
  },
  languages: 'Comune, Elfico',
  spellcasting: {
    ability: 'int',
    slots: {},
    spells: [{ catalogId: 'light', level: 0, name: 'Luce' }],
  },
})

describe('effect patch helpers', () => {
  it('mantiene i modificatori statici alla CA nel ricalcolo automatico', () => {
    const character = {
      abilities: { dex: 10, con: 10, wis: 10 },
      classes: [],
      equipment: [],
      features: [{
        id: 'custom-defense',
        customFeat: true,
        benefits: [{ type: 'modifyStatistic', target: 'ac', value: 1 }],
      }],
    }

    expect(calculateCharacterArmorClass(character)).toBe(11)
  })

  it('applica bonus alle statistiche permanenti e calcola quelli scalari al livello', () => {
    const character = {
      hp: { max: 40 },
      speed: 30,
      ac: 15,
      initiativeBonus: 2,
    }
    const diagnostics = []
    const updated = applyStatisticPatch(character, {
      'hp.max': [{ operation: 'perLevel', value: 2, source: 'feat:tough', level: 1 }],
      speed: [{ operation: 'add', value: 10, source: 'feat:example_speed', level: 5 }],
      ac: [{ operation: 'add', value: 1, source: 'feature:armor', level: 4 }],
      initiativeBonus: [{
        operation: 'proficiencyBonus',
        value: 1,
        source: 'feat:alert',
        level: 1,
      }],
    }, {
      level: 5,
      previousLevel: 4,
      onDiagnostic: (event) => diagnostics.push(event),
    })

    expect(updated).toEqual({
      hp: { max: 42 },
      speed: 40,
      ac: 15,
      initiativeBonus: 3,
    })
    expect(character).toEqual({
      hp: { max: 40 },
      speed: 30,
      ac: 15,
      initiativeBonus: 2,
    })
    expect(diagnostics.map(({ status }) => status)).toEqual([
      'applied',
      'applied',
      'no_change',
      'applied',
    ])
  })

  it('applica il massimo degli attacchi senza mutare il personaggio originale', () => {
    const character = { attacksPerAttackAction: 1 }

    const updated = applyAttackCountPatch(character, [
      { operation: 'max', value: 2 },
      { operation: 'max', value: 4 },
      { operation: 'max', value: 3 },
    ])

    expect(updated.attacksPerAttackAction).toBe(4)
    expect(character.attacksPerAttackAction).toBe(1)
  })

  it('applica operazioni add e set senza mutare il personaggio originale', () => {
    const character = createCharacter()
    const original = structuredClone(character)

    const updated = applyAbilityPatch(character, {
      str: [{ operation: 'add', value: 2 }],
      dex: [{ operation: 'set', value: 15 }],
    })

    expect(updated.abilities).toEqual({ ...character.abilities, str: 12, dex: 15 })
    expect(character).toEqual(original)
    expect(updated.abilities).not.toBe(character.abilities)
  })

  it('somma più bonus alla stessa caratteristica', () => {
    const updated = applyAbilityPatch(createCharacter(), {
      str: [
        { operation: 'add', value: 2, source: 'background' },
        { operation: 'add', value: 1, source: 'feat' },
      ],
    })

    expect(updated.abilities.str).toBe(13)
  })

  it('limita gli incrementi dei talenti ordinari a 20 e dei Doni epici a 30', () => {
    const character = {
      ...createCharacter(),
      abilities: { ...createCharacter().abilities, str: 20 },
    }

    expect(applyAbilityPatch(character, {
      str: [{ operation: 'add', value: 1, source: 'feat:grappler' }],
    }).abilities.str).toBe(20)
    expect(applyAbilityPatch(character, {
      str: [{ operation: 'add', value: 1, source: 'feat:boon_of_fate' }],
    }).abilities.str).toBe(21)
    expect(applyAbilityPatch({ ...character, abilities: { ...character.abilities, str: 30 } }, {
      str: [{ operation: 'add', value: 1, source: 'feat:boon_of_fate' }],
    }).abilities.str).toBe(30)
  })

  it('applica grant ai tiri salvezza mantenendo booleani e immutabilità', () => {
    const character = createCharacter()
    const original = structuredClone(character)

    const updated = applySavingThrowPatch(character, {
      con: [{ operation: 'grant', value: true, source: 'class:barbarian' }],
    })

    expect(updated.savingThrowProfs).toEqual({
      str: false,
      dex: false,
      con: true,
      int: false,
      wis: false,
      cha: false,
    })
    expect(typeof updated.savingThrowProfs.con).toBe('boolean')
    expect(character).toEqual(original)
  })

  it('deduplica le proficiency non skill e conserva il modello a liste di ID', () => {
    const character = {
      toolProficiencies: ['thieves_tools', 'thieves_tools'],
      weaponProficiencies: ['simple'],
      armorProficiencies: ['light'],
    }
    const original = structuredClone(character)
    const toolPatch = {
      thieves_tools: [{ operation: 'grant', value: 1, level: 3, source: 'class:rogue' }],
      arnesi_da_fabbro: [{ operation: 'grant', value: 1, level: 3, source: 'class:rogue' }],
    }
    const weaponPatch = {
      simple: [{ operation: 'grant', value: 1, level: 3, source: 'class:rogue' }],
      martial: [{ operation: 'grant', value: 1, level: 3, source: 'class:rogue' }],
    }
    const armorPatch = {
      light: [{ operation: 'grant', value: 1, level: 3, source: 'class:rogue' }],
      medium: [{ operation: 'grant', value: 1, level: 3, source: 'class:rogue' }],
    }
    const tools = applyToolProficiencyPatch(character, toolPatch)
    const weapons = applyWeaponProficiencyPatch(character, weaponPatch)
    const armor = applyArmorProficiencyPatch(character, armorPatch)

    expect(tools.toolProficiencies).toEqual(['thieves_tools', 'arnesi_da_fabbro'])
    expect(weapons.weaponProficiencies).toEqual(['simple', 'martial'])
    expect(armor.armorProficiencies).toEqual(['light', 'medium'])
    expect(character).toEqual(original)
    expect(tools.toolProficiencies.every((id) => typeof id === 'string')).toBe(true)
  })

  it('applica set e poi add alla stessa caratteristica in ordine', () => {
    const updated = applyAbilityPatch(createCharacter(), {
      dex: [
        { operation: 'set', value: 15, source: 'feature:set' },
        { operation: 'add', value: 2, source: 'feature:add' },
      ],
    })

    expect(updated.abilities.dex).toBe(17)
  })

  it('aggiunge fonti di competenza e promuove la stessa fonte a expertise senza duplicarla', () => {
    const character = createCharacter()

    const updated = applySkillPatch(character, {
      stealth: [{ operation: 'grant', level: 2, source: 'background:criminal' }],
      arcana: [
        { operation: 'grant', level: 1, source: 'feat:scholar' },
        { operation: 'grant', level: 1, source: 'class:wizard' },
        { operation: 'grant', level: 2, source: 'feat:scholar' },
      ],
    })

    expect(updated.skillProfSources).toEqual({
      stealth: [{ source: 'background:criminal', level: 2 }],
      arcana: [
        { source: 'feat:scholar', level: 2 },
        { source: 'class:wizard', level: 1 },
      ],
    })
    expect(character.skillProfSources.stealth).toEqual([
      { source: 'background:criminal', level: 1 },
    ])
  })

  it('unisce grant della stessa lingua da fonti diverse senza duplicarla', () => {
    const character = createCharacter()

    const updated = applyLanguagePatch(character, [
      { operation: 'grant', value: 'Elfico', source: 'species:elf' },
      { operation: 'grant', value: 'Draconico', source: 'feat:linguist' },
      { operation: 'grant', value: 'Draconico', source: 'background:scholar' },
    ])

    expect(updated.languages).toBe('Comune, Elfico, Draconico')
    expect(character.languages).toBe('Comune, Elfico')
  })

  it('riporta outcome applied, no_change e merged per proficiency ed expertise', () => {
    const diagnostics = []
    const character = createCharacter()
    const updated = applySkillPatch(character, {
      stealth: [
        { operation: 'grant', level: 1, source: 'background:criminal' },
        { operation: 'grant', level: 2, source: 'background:criminal' },
        { operation: 'grant', level: 1, source: 'class:rogue' },
        { operation: 'grant', level: 1, source: 'class:rogue' },
      ],
      arcana: [{ operation: 'grant', level: 1, source: 'feat:scholar' }],
    }, { onDiagnostic: (event) => diagnostics.push(event) })

    expect(updated.skillProfSources.stealth).toEqual([
      { source: 'background:criminal', level: 2 },
      { source: 'class:rogue', level: 1 },
    ])
    expect(diagnostics.map(({ status, reason }) => [status, reason])).toEqual([
      ['no_change', 'source_already_present'],
      ['applied', 'proficiency_upgraded'],
      ['merged', 'grant_already_owned_source_added'],
      ['no_change', 'source_already_present'],
      ['applied', null],
    ])
    expect(diagnostics.every((event) =>
      event.phase === 'outcome' &&
      event.context &&
      Object.prototype.hasOwnProperty.call(event, 'effect')
    )).toBe(true)
  })

  it('riporta le spell duplicate quando aggiunge una source o non cambia nulla', () => {
    const diagnostics = []
    const updated = applySpellPatch(createCharacter(), [
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'class:wizard' },
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' },
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' },
    ], { onDiagnostic: (event) => diagnostics.push(event) })

    expect(updated.spellcasting.spells[1].source).toBe('class:wizard|feat:magic')
    expect(diagnostics.map(({ status, reason }) => [status, reason])).toEqual([
      ['applied', null],
      ['merged', 'duplicate_spell_source_added'],
      ['no_change', 'spell_already_granted'],
    ])
  })

  it('riporta lingue già possedute e nuove lingue', () => {
    const diagnostics = []
    const updated = applyLanguagePatch(createCharacter(), [
      { operation: 'grant', value: 'Elfico', source: 'species:elf' },
      { operation: 'grant', value: 'Draconico', source: 'feat:linguist' },
      { operation: 'grant', value: 'draconico', source: 'background:scholar' },
    ], { onDiagnostic: (event) => diagnostics.push(event) })

    expect(updated.languages).toBe('Comune, Elfico, Draconico')
    expect(diagnostics.map(({ status, reason }) => [status, reason])).toEqual([
      ['no_change', 'grant_already_owned'],
      ['applied', null],
      ['no_change', 'grant_already_owned'],
    ])
  })

  it('riporta quando un incremento di caratteristica è bloccato dal limite', () => {
    const diagnostics = []
    const character = {
      ...createCharacter(),
      abilities: { ...createCharacter().abilities, str: 20 },
    }

    applyAbilityPatch(character, {
      str: [{ operation: 'add', value: 1, source: 'feat:grappler' }],
      dex: [{ operation: 'add', value: 1, source: 'class:rogue' }],
    }, { onDiagnostic: (event) => diagnostics.push(event) })

    expect(diagnostics.map(({ status, reason }) => [status, reason])).toEqual([
      ['no_change', 'ability_at_maximum'],
      ['applied', null],
    ])
  })

  it('distingue la patch generata dall’operazione poi ignorata dal reducer', () => {
    const diagnostics = []
    const effect = createEffect('modifyAbility', 'str', 1, {
      mode: 'max',
      source: 'class:fighter',
    })
    const result = applyEffects([effect], {
      onDiagnostic: (event) => diagnostics.push(event),
    })
    const updated = applyEffectPatch(
      { abilities: { str: 10 } },
      result.patch,
      { onDiagnostic: (event) => diagnostics.push(event) },
    )

    expect(updated.abilities.str).toBe(10)
    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'patch',
      status: 'generated',
      effect,
    }))
    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'outcome',
      status: 'ignored',
      reason: 'invalid_operation',
      effect: expect.objectContaining({ type: 'modifyAbility', mode: 'max' }),
    }))
  })

  it('deduplica gli incantesimi da fonti diverse conservando tutte le source', () => {
    const character = createCharacter()

    const updated = applySpellPatch(character, [
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'class:wizard' },
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' },
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' },
    ])

    expect(updated.spellcasting.spells).toEqual([
      { catalogId: 'light', level: 0, name: 'Luce' },
      { catalogId: 'shield', level: 1, source: 'class:wizard|feat:magic' },
    ])
    expect(character.spellcasting.spells).toHaveLength(1)
  })

  it('unisce una spell esistente e i grant senza alterare gli altri dati della spell', () => {
    const character = {
      ...createCharacter(),
      spellcasting: {
        ability: 'int',
        slots: {},
        spells: [{
          id: 'player-choice',
          catalogId: 'shield',
          level: 1,
          name: 'Scudo',
          prepared: true,
        }],
      },
    }

    const updated = applySpellPatch(character, [
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'species:gnome' },
      { operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' },
    ])

    expect(updated.spellcasting.spells).toEqual([{
      id: 'player-choice',
      catalogId: 'shield',
      level: 1,
      name: 'Scudo',
      prepared: true,
      source: 'species:gnome|feat:magic',
    }])
    expect(character.spellcasting.spells[0]).not.toHaveProperty('source')
  })

  it('applica insieme i campi supportati senza mutare il personaggio originale', () => {
    const character = createCharacter()
    const original = structuredClone(character)

    const updated = applyEffectPatch(character, {
      abilities: { wis: [{ operation: 'add', value: 1 }] },
      savingThrowProfs: { con: [{ operation: 'grant', value: true, source: 'class:barbarian' }] },
      skillProfSources: { arcana: [{ operation: 'grant', level: 1, source: 'feat:scholar' }] },
      languages: [{ operation: 'grant', value: 'Draconico', source: 'feat:linguist' }],
      spellcasting: {
        spells: [{ operation: 'grant', catalogId: 'shield', level: 1, source: 'feat:magic' }],
      },
    })

    expect(updated.abilities.wis).toBe(11)
    expect(updated.savingThrowProfs.con).toBe(true)
    expect(updated.skillProfSources.arcana).toEqual([{ source: 'feat:scholar', level: 1 }])
    expect(updated.languages).toBe('Comune, Elfico, Draconico')
    expect(updated.spellcasting.spells[1]).toEqual({
      catalogId: 'shield',
      level: 1,
      source: 'feat:magic',
    })
    expect(character).toEqual(original)
  })

  it("con una patch vuota restituisce un personaggio equivalente e non muta l'originale", () => {
    const character = createCharacter()
    const original = structuredClone(character)

    const updated = applyEffectPatch(character, {})

    expect(updated).toEqual(character)
    expect(updated).not.toBe(character)
    expect(character).toEqual(original)
  })
})
