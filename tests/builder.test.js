import { describe, it, expect } from 'vitest'
import { SPELLS as spells, CLASSES, SPECIES, BACKGROUNDS } from '../src/lib/dataAccess.js'
import { validateGameData } from '../src/lib/validateData.js'
import {
  resetClassChoices, pruneDraft, getRequirements,
  ABILITY_IDS, baseScores, backgroundBonuses, createDraft, autofillDraft, validateStep, STEPS, buildCharacter, isDraftComplete, getSpellRequirements, getBackgroundSpellRequirements,
} from '../src/lib/characterBuilder.js'
import { normalizeCharacter } from '../src/lib/characterModel.js'
import { getSpellSlotTotals } from '../src/lib/spellcasting.js'
import { createCustomFeat, customFeatSummary } from '../src/lib/customFeat.js'

const make = (classId, level, speciesId = 'human', backgroundId = 'soldier') =>
  autofillDraft({ ...createDraft(), classId, level, speciesId, backgroundId }, spells)

describe('modifiche alla bozza', () => {
  it('non propone incantesimi per un livello assente dalla progressione', () => {
    expect(getSpellRequirements({ ...createDraft(), classId: 'wizard', level: 21 })).toBeNull()
  })

  it('ricalcola le scelte al cambio di livello e classe senza alterare la bozza precedente', () => {
    const wizard = make('wizard', 4)
    const original = structuredClone(wizard)
    const reduced = pruneDraft({ ...wizard, level: 1 })
    const requirements = getSpellRequirements(reduced)
    expect(reduced.spells.cantrips).toHaveLength(requirements.cantrips)
    expect(reduced.spells.prepared).toHaveLength(requirements.prepared)
    expect(reduced.subclassId).toBe('')
    expect(reduced.asi).toEqual({})
    const fighter = resetClassChoices(reduced, 'fighter')
    expect(getSpellRequirements(fighter)).toBeNull()
    expect(getRequirements(fighter).masteries).toBeGreaterThan(0)
    expect(fighter).toMatchObject({
      speciesChoices: wizard.speciesChoices, bgAbility: wizard.bgAbility, languages: wizard.languages,
      classSkills: [], spells: { cantrips: [], prepared: [] },
    })
    expect(wizard).toEqual(original)
  })
})

describe('privilegi statici di classe e sottoclasse', () => {
  it('concede Druidico durante la creazione', () => {
    const draft = make('druid', 1)
    const character = normalizeCharacter(buildCharacter(draft, spells))

    expect(character.languages).toContain('Druidico')
  })

  it('concede Gergo Ladresco durante la creazione', () => {
    const draft = make('rogue', 1)
    const character = normalizeCharacter(buildCharacter(draft, spells))

    expect(character.languages).toContain('Gergo Ladresco')
  })

  it('applica il bonus Difesa solo con armatura', () => {
    let draft = make('fighter', 1)
    draft.styles = { fighting_style: 'defense' }
    draft = autofillDraft(draft, spells)
    const character = normalizeCharacter(buildCharacter(draft, spells))

    expect(character.featureChoices.fighting_style).toContain('defense')
    expect(character.ac).toBeGreaterThanOrEqual(12)
  })
})

describe('dati di gioco', () => {
  it('non ha riferimenti spezzati', () => {
    expect(validateGameData()).toEqual([])
  })
})

describe('creazione guidata: ogni classe a più livelli', () => {
  for (const cls of CLASSES) {
    for (const level of [1, 3, 5, 11, 20]) {
      it(`${cls.id} livello ${level}`, () => {
        const draft = make(cls.id, level)
        for (const step of STEPS) expect(validateStep(draft, step), `${step}`).toEqual([])
        const c = normalizeCharacter(buildCharacter(draft, spells))
        expect(c.classes).toEqual([{ classId: cls.id, level, subclassId: draft.subclassId || '' }])
        expect(c.hp.max).toBeGreaterThanOrEqual(level)
        expect(c.ac).toBeGreaterThanOrEqual(10)
        expect(c.features.length).toBeGreaterThan(3)
        expect(Object.values(c.abilities).every((n) => n >= 3 && n <= 30)).toBe(true)
        const req = getSpellRequirements(draft)
        if (req) expect(c.spellcasting.spells).toHaveLength(req.cantrips + req.prepared)
      })
    }
  }
})


describe('completamento automatico in più riprese', () => {
  it('classe prima, background dopo: nessuna abilità ripetuta', () => {
    for (const cls of CLASSES) for (const bg of BACKGROUNDS) {
      const first = autofillDraft({ ...createDraft(), speciesId: 'elf', classId: cls.id, level: 3 }, spells)
      const second = autofillDraft({ ...first, backgroundId: bg.id }, spells)
      expect(validateStep(second, 'class'), `${cls.id}/${bg.id}`).toEqual([])
      expect(validateStep(second, 'background'), `${cls.id}/${bg.id}`).toEqual([])
    }
  })
})

describe('regole specifiche', () => {
  it('mantiene i tiri salvezza della classe come mappa booleana tramite effects', () => {
    for (const cls of CLASSES) {
      const character = buildCharacter(make(cls.id, 1), spells)
      const expected = Object.fromEntries(
        ABILITY_IDS.map((abilityId) => [abilityId, cls.savingThrows.includes(abilityId)]),
      )

      expect(character.savingThrowProfs).toEqual(expected)
      expect(Object.values(character.savingThrowProfs).every((value) => typeof value === 'boolean')).toBe(true)
    }
  })

  it('applica gli ASI della creazione tramite effects e salva solo i punteggi finali', () => {
    const draft = make('fighter', 4)
    draft.asi[4] = { choice: 'asi', mode: 'split', a: 'str', b: 'dex' }
    const base = baseScores(draft)
    const background = backgroundBonuses(draft)

    const character = buildCharacter(draft, spells)
    const expected = Object.fromEntries(ABILITY_IDS.map((id) => [
      id,
      Math.min(20, base[id] + background[id] + (['str', 'dex'].includes(id) ? 1 : 0)),
    ]))

    expect(character.abilities).toEqual(expected)
    expect(character).not.toHaveProperty('asi')
  })

  it('applica tramite effects le competenze scelte per la classe una sola volta', () => {
    const draft = make('fighter', 1)
    const character = buildCharacter(draft, spells)

    for (const skill of draft.classSkills) {
      expect(character.skillProfSources[skill]).toEqual([{
        source: 'class:fighter',
        level: 1,
      }])
    }
  })

  it('applica proficienze di classe e scelte di strumento tramite effects senza duplicarle', () => {
    const fighterDraft = make('fighter', 1)
    const fighter = buildCharacter(fighterDraft, spells)
    const fighterClass = CLASSES.find((cls) => cls.id === 'fighter')

    expect(fighter.weaponProficiencies).toEqual(fighterClass.weaponProficiencies)
    expect(fighter.armorProficiencies).toEqual(fighterClass.armorProficiencies)

    const bardDraft = make('bard', 1)
    const bard = buildCharacter(bardDraft, spells)
    const bardClass = CLASSES.find((cls) => cls.id === 'bard')
    const background = BACKGROUNDS.find((item) => item.id === bardDraft.backgroundId)
    const backgroundTools = [
      ...(background.toolProficiency.id && !background.toolProficiency.variant ? [background.toolProficiency.id] : []),
      ...(bardDraft.bgTool ? [bardDraft.bgTool] : []),
    ]
    for (const tool of [...bardClass.toolProficiencies, ...bardDraft.toolChoices, ...backgroundTools]) {
      expect(bard.toolProficiencies.filter((id) => id === tool)).toHaveLength(1)
    }
  })

  it('applica tramite effects le expertise di classe come livello 2 della stessa fonte', () => {
    const draft = make('bard', 3)
    const character = buildCharacter(draft, spells)

    expect(draft.expertise.length).toBeGreaterThan(0)
    for (const skill of draft.expertise) {
      expect(character.skillProfSources[skill]).toContainEqual({
        source: 'class:bard',
        level: 2,
      })
      expect(character.skillProfSources[skill].filter(({ source }) => source === 'class:bard'))
        .toHaveLength(1)
    }
  })

  it('applica tramite effects le competenze di specie e background con la fonte corretta', () => {
    const speciesDraft = make('fighter', 1, 'elf', 'soldier')
    const speciesSkill = speciesDraft.speciesChoices['elf__keen_senses']
    const speciesCharacter = buildCharacter(speciesDraft, spells)

    expect(speciesCharacter.skillProfSources[speciesSkill]).toContainEqual({
      source: 'species:elf',
      level: 1,
    })

    const backgroundDraft = make('fighter', 1, 'human', 'acolyte')
    const backgroundCharacter = buildCharacter(backgroundDraft, spells)

    for (const skill of BACKGROUNDS.find((background) => background.id === 'acolyte').skillProficiencies) {
      expect(backgroundCharacter.skillProfSources[skill]).toContainEqual({
        source: 'background:acolyte',
        level: 1,
      })
    }
  })

  it('applica via effects i benefici del pacchetto di tutti i background', () => {
    for (const background of BACKGROUNDS) {
      const draft = make('fighter', 1, 'human', background.id)
      const character = buildCharacter(draft, spells)
      const source = `background:${background.id}`
      const base = baseScores(draft)
      const bonuses = backgroundBonuses(draft)
      const expectedAbilities = Object.fromEntries(ABILITY_IDS.map((id) => [
        id,
        Math.min(20, base[id] + bonuses[id]),
      ]))
      const tool = background.toolProficiency.id && !background.toolProficiency.variant
        ? background.toolProficiency.id
        : draft.bgTool

      expect(character.abilities, background.id).toEqual(expectedAbilities)
      for (const skill of background.skillProficiencies) {
        expect(character.skillProfSources[skill], `${background.id}/${skill}`).toContainEqual({
          source,
          level: 1,
        })
      }
      expect(character.toolProficiencies.filter((id) => id === tool), background.id).toHaveLength(1)
      expect(character.languages.split(',').map((language) => language.trim()), background.id)
        .toEqual(expect.arrayContaining(draft.languages))
      expect(character.features, background.id).toContainEqual(expect.objectContaining({
        id: background.feat,
        source,
      }))
    }
  })

  it('aggiunge un talento custom opzionale con benefici selezionabili o vuoti', () => {
    const draft = make('fighter', 1)
    draft.customFeat = createCustomFeat()
    draft.useCustomFeat = true

    expect(validateStep(draft, 'background')).toEqual([])
    const features = buildCharacter(draft, spells).features
    expect(features).toContainEqual(expect.objectContaining({
      id: draft.customFeat.id,
      customFeat: true,
      source: 'background:soldier',
      benefits: draft.customFeat.benefits,
    }))
    const backgroundFeatId = BACKGROUNDS.find((background) => background.id === draft.backgroundId).feat
    expect(features.some((feature) => feature.id === backgroundFeatId)).toBe(false)

    draft.customFeat.benefits.skills = ['furtivita']
    expect(buildCharacter(draft, spells).features.find((feature) => feature.id === draft.customFeat.id).benefits.skills)
      .toEqual(['furtivita'])
  })

  it('mantiene il funzionamento del talento statico attore', () => {
    const draft = make('fighter', 4)
    draft.asi[4] = { choice: 'feat', feat: 'actor' }
    const character = buildCharacter(draft, spells)

    expect(character.features).toContainEqual(expect.objectContaining({
      id: 'actor',
      source: 'class:fighter',
    }))
  })

  it('applica una sola volta Iniziato alla magia per Accolito e Sapiente', () => {
    const variants = [
      { backgroundId: 'acolyte', list: 'cleric' },
      { backgroundId: 'sage', list: 'wizard' },
    ]

    for (const variant of variants) {
      const draft = make('fighter', 1, 'human', variant.backgroundId)
      const cantrips = spells
        .filter((spell) => spell.level === 0 && spell.classes.includes(variant.list))
        .slice(0, 2)
        .map(({ id }) => id)
      const spell = spells.find((entry) =>
        entry.level === 1 && entry.classes.includes(variant.list)
      ).id
      draft.bgSpells = { cantrips, spell, ability: 'wis' }

      const character = buildCharacter(draft, spells)
      expect(character.spellcasting.spells.filter(({ catalogId }) =>
        [...cantrips, spell].includes(catalogId)
      )).toHaveLength(3)
      for (const catalogId of [...cantrips, spell]) {
        const grants = character.spellcasting.spells.filter((entry) => entry.catalogId === catalogId)
        expect(grants).toHaveLength(1)
        expect(grants[0].source.split('|')).toContain('feat:magic_initiate')
        expect(grants[0]).toMatchObject({
          ability: 'wis',
          known: true,
          prepared: true,
          spellList: variant.list,
        })
      }
    }
  })

  it('applica una sola volta i benefici statici dei Doni prioritari', () => {
    const cases = [
      {
        featId: 'boon_of_combat_prowess',
        selections: { ability: 'str' },
        effectCount: 1,
      },
    ]

    for (const testCase of cases) {
      const draft = make('fighter', 20)
      draft.boon = testCase.featId
      draft.featChoices = {
        [`boon:${testCase.featId}`]: testCase.selections,
      }
      const baseline = buildCharacter({ ...draft, boon: '' }, spells)
      const diagnostics = []
      const character = buildCharacter(draft, spells, {
        onDiagnostic: (event) => diagnostics.push(event),
      })
      const source = `feat:${testCase.featId}`
      const featEffects = diagnostics.filter((event) =>
        event.phase === 'patch' && event.context.source === source
      )

      expect(character.features.filter(({ id }) => id === testCase.featId)).toHaveLength(1)
      expect(character.abilities.str).toBe(Math.min(30, baseline.abilities.str + 1))
      expect(featEffects).toHaveLength(testCase.effectCount)
      expect(featEffects.filter(({ effect }) =>
        effect.type === 'modifyAbility' && effect.target === 'str'
      )).toHaveLength(1)
    }
  })

  it('propaga gli outcome dei reducer durante la creazione', () => {
    const diagnostics = []

    buildCharacter(make('fighter', 1), spells, {
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    })

    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'outcome',
      status: 'applied',
      context: expect.any(Object),
      effect: expect.any(Object),
    }))
  })

  it('applica tramite effects i bonus alle caratteristiche, proficiency ed expertise del talento custom', () => {
    const draft = make('fighter', 1)
    const baseline = buildCharacter(draft, spells)
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      benefits: {
        ability: 'str',
        abilityAmount: 1,
        skills: ['arcana'],
        expertise: ['history'],
      },
    }

    const character = buildCharacter(draft, spells)

    expect(character.abilities.str).toBe(Math.min(20, baseline.abilities.str + 1))
    expect(character.skillProfSources.arcana).toContainEqual({
      source: draft.customFeat.id,
      level: 1,
    })
    expect(character.skillProfSources.history).toContainEqual({
      source: draft.customFeat.id,
      level: 2,
    })
    expect(character.features.find((feature) => feature.id === draft.customFeat.id).benefits)
      .toEqual(draft.customFeat.benefits)
  })

  it('applica tutti i benefici dello stesso tipo', () => {
    const draft = make('fighter', 1)
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      benefits: { skills: ['arcana', 'history'] },
    }

    const character = buildCharacter(draft, spells)

    expect(character.skillProfSources.arcana).toContainEqual({
      source: draft.customFeat.id,
      level: 1,
    })
    expect(character.skillProfSources.history).toContainEqual({
      source: draft.customFeat.id,
      level: 1,
    })
  })

  it('aggiunge tramite effects trucchetti e incantesimi del talento custom', () => {
    const draft = make('fighter', 1)
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      benefits: {
        cantrips: ['minor_illusion'],
        spells: ['identify'],
      },
    }

    const character = buildCharacter(draft, spells)
    const customSpells = character.spellcasting.spells
      .filter((spell) => spell.source === draft.customFeat.id)

    expect(customSpells.map(({ catalogId, level }) => ({ catalogId, level }))).toEqual([
      { catalogId: 'minor_illusion', level: 0 },
      { catalogId: 'identify', level: 1 },
    ])
    expect(character.features.find((feature) => feature.id === draft.customFeat.id).benefits)
      .toEqual(draft.customFeat.benefits)
  })

  it('applica tramite effects i grant fissi di una feature e risolve i dati dal catalogo', () => {
    const draft = make('fighter', 1)
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      grants: { spell: 'identify' },
      benefits: {},
    }

    const character = buildCharacter(draft, spells)
    const granted = character.spellcasting.spells.find((spell) => spell.source === draft.customFeat.id)
    const saved = normalizeCharacter(character)
    const savedGrant = saved.spellcasting.spells.find((spell) => spell.source === draft.customFeat.id)

    expect(granted).toMatchObject({
      catalogId: 'identify',
      name: spells.find((spell) => spell.id === 'identify').name,
      level: 1,
      source: draft.customFeat.id,
    })
    expect(granted.id).toBeTruthy()
    expect(granted).not.toHaveProperty('operation')
    expect(saved.spellcasting).toEqual(expect.objectContaining({
      ability: character.spellcasting.ability,
      slots: {},
    }))
    expect(Object.keys(saved.spellcasting).sort()).toEqual(['ability', 'slots', 'spells'])
    expect(savedGrant).toEqual(granted)
  })

  it('conserva metadati statici nei grant di incantesimi', () => {
    const draft = make('fighter', 1)
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      grants: {
        spell: [{
          spell: 'identify',
          level: 1,
          ability: 'int',
          spellList: 'wizard',
          known: true,
          prepared: true,
        }],
      },
      benefits: {},
    }

    const granted = buildCharacter(draft, spells).spellcasting.spells
      .find((spell) => spell.source === draft.customFeat.id)

    expect(granted).toMatchObject({
      catalogId: 'identify',
      ability: 'int',
      spellList: 'wizard',
      known: true,
      prepared: true,
    })
  })

  it('unifica la spell concessa da specie e feature conservando entrambe le source', () => {
    const draft = make('fighter', 1, 'gnome')
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      grants: { spell: 'minor_illusion' },
      benefits: {},
    }

    const character = buildCharacter(draft, spells)
    const grants = character.spellcasting.spells.filter((spell) => spell.catalogId === 'minor_illusion')

    expect(grants).toHaveLength(1)
    expect(grants[0].source.split('|')).toEqual(['species:gnome', draft.customFeat.id])
    expect(grants[0].name).toBe(spells.find((spell) => spell.id === 'minor_illusion').name)
  })

  it('non applica i benefits se il talento custom non è attivo', () => {
    const draft = make('fighter', 1)
    const baseline = buildCharacter(draft, spells)
    draft.customFeat = {
      ...createCustomFeat(),
      benefits: {
        ability: 'str',
        abilityAmount: 2,
        skills: ['arcana'],
        languages: ['Draconico'],
        cantrips: ['minor_illusion'],
      },
    }

    const character = buildCharacter(draft, spells)

    expect(character.abilities).toEqual(baseline.abilities)
    expect(character.skillProfSources).toEqual(baseline.skillProfSources)
    expect(character.languages).toBe(baseline.languages)
    expect(character.spellcasting.spells.map((spell) => spell.catalogId))
      .toEqual(baseline.spellcasting.spells.map((spell) => spell.catalogId))
    expect(character.features.some((feature) => feature.customFeat)).toBe(false)
  })

  it('ignora nell’applicazione i benefits non supportati senza perdere i dati', () => {
    const draft = make('fighter', 1)
    draft.useCustomFeat = true
    draft.customFeat = {
      ...createCustomFeat(),
      benefits: { tools: ['forgery_kit'], other: 'Beneficio descrittivo' },
    }

    const character = buildCharacter(draft, spells)
    const feature = character.features.find((item) => item.id === draft.customFeat.id)

    expect(feature.benefits).toEqual(draft.customFeat.benefits)
    expect(() => buildCharacter(draft, spells)).not.toThrow()
  })

  it('non cambia gli altri risultati del personaggio con un talento custom senza benefits', () => {
    const draft = make('fighter', 1)
    const baseline = buildCharacter(draft, spells)
    draft.useCustomFeat = true
    draft.customFeat = { ...createCustomFeat(), benefits: undefined }

    const character = buildCharacter(draft, spells)
    const { features: baselineFeatures, ...baselineResults } = baseline
    const { features, ...characterResults } = character
    const comparableResults = ({ equipment, attacks, ...results }) => ({
      ...results,
      equipment: equipment.map(({ id, ...item }) => item),
      attacks: attacks.map(({ id, ...attack }) => attack),
    })

    expect(comparableResults(characterResults)).toEqual(comparableResults(baselineResults))
    expect(features).not.toEqual(baselineFeatures)
    expect(features.some((feature) => feature.customFeat)).toBe(true)
  })

  it('il talento custom sostituisce anche le scelte di incantesimo del background', () => {
    const draft = make('fighter', 1, 'human', 'acolyte')
    draft.useCustomFeat = true
    draft.customFeat = createCustomFeat()
    const savedCantrips = ['guidance', 'sacred_flame']
    draft.bgSpells.cantrips = savedCantrips

    expect(getBackgroundSpellRequirements(draft)).toBeNull()
    expect(validateStep(draft, 'background')).toEqual([])
    expect(buildCharacter(draft, spells).features.some((feature) => feature.id === 'magic_initiate')).toBe(false)
    expect(buildCharacter(draft, spells).spellcasting.spells.some((spell) => draft.bgSpells.cantrips.includes(spell.catalogId))).toBe(false)
    expect(autofillDraft(draft, spells).bgSpells.cantrips).toEqual(savedCantrips)
    draft.useCustomFeat = false
    expect(buildCharacter(draft, spells).features.some((feature) => feature.id === 'magic_initiate')).toBe(true)
    expect(buildCharacter(draft, spells).spellcasting.spells
      .some((spell) => savedCantrips.includes(spell.catalogId))).toBe(true)
  })

  it('riassume i benefici selezionati del talento custom', () => {
    const summary = customFeatSummary({
      ability: 'int',
      abilityAmount: 2,
      spellList: 'wizard',
      cantrips: ['minor_illusion'],
    }, spells)

    expect(summary).toContain('Aumento di caratteristica: Intelligenza +2')
    const cantrip = spells.find(spell => spell.id === 'minor_illusion')
    expect(summary.some(line => line.includes(cantrip.name))).toBe(true)
    expect(customFeatSummary({})).toEqual([])
  })

  it('sceglie e salva i trucchetti del talento del background', () => {
    const draft = make('fighter', 1, 'human', 'acolyte')
    const req = getBackgroundSpellRequirements(draft)
    const clericCantrips = spells.filter((spell) => spell.level === 0 && spell.classes.includes(req.list))
    const chosen = clericCantrips.slice(2, 4).map((spell) => spell.id)
    const chosenSpell = spells.find((spell) => spell.level === 1 && spell.classes.includes(req.list)).id
    draft.bgSpells.cantrips = chosen
    draft.bgSpells.spell = chosenSpell

    expect(req).toEqual({ list: 'cleric', cantrips: 2, spell: 1 })
    expect(validateStep(draft, 'background')).toEqual([])
    expect(validateStep({ ...draft, bgSpells: { cantrips: [] } }, 'background')).toContain('originCantrips')
    expect(validateStep({ ...draft, bgSpells: { cantrips: chosen } }, 'background')).toContain('originSpell')
    expect(buildCharacter(draft, spells).spellcasting.spells
      .filter((spell) => [...chosen, chosenSpell].includes(spell.catalogId))
      .map((spell) => spell.catalogId)).toEqual([...chosen, chosenSpell])
    const grantedSpell = buildCharacter(draft, spells).spellcasting.spells.find((spell) => spell.catalogId === chosenSpell)
    expect(grantedSpell.source.split('|')).toContain('feat:magic_initiate')
    expect(buildCharacter(draft, spells).spellcasting.spells.filter((spell) => spell.catalogId === chosenSpell)).toHaveLength(1)
  })

  it('rispetta i requisiti dei background e delle specie', () => {
    for (const bg of BACKGROUNDS) for (const sp of SPECIES) {
      const d = make('fighter', 1, sp.id, bg.id)
      expect(isDraftComplete(d), `${sp.id}/${bg.id}`).toBe(true)
    }
  })
  it('il guerriero di livello 1 parte con 10 + Cos PF di dado e indossa armatura e scudo', () => {
    const c = buildCharacter(make('fighter', 1), spells)
    expect(c.hp.max).toBe(10 + Math.floor((c.abilities.con - 10) / 2))
    expect(c.equipment.some((i) => i.equipped && /armatura|cotta|maglia|cuoio/i.test(i.name))).toBe(true)
  })
  it('la gnoma guerriera riceve gli incantesimi corretti per il lignaggio scelto', () => {
    const forest = make('fighter', 1, 'gnome')
    expect(forest.speciesSpellcastingAbility).toBe('int')
    const forestCharacter = buildCharacter(forest, spells)
    expect(forestCharacter.spellcasting.spells.map((spell) => spell.catalogId)).toEqual(['minor_illusion', 'speak_with_animals'])
    expect(forestCharacter.spellcasting.spells.every((spell) => spell.ability === 'int')).toBe(true)
    expect(forestCharacter.spellcasting.spells.every((spell) => spell.source === 'species:gnome')).toBe(true)

    const rock = make('fighter', 1, 'gnome')
    rock.speciesChoices['gnome__gnomish_lineage'] = 'rock_gnome'
    const rockCharacter = buildCharacter(rock, spells)
    expect(rockCharacter.spellcasting.spells.map((spell) => spell.catalogId)).toEqual(['mending', 'prestidigitation'])
    expect(validateStep(rock, 'species')).toEqual([])
  })

  it('applica i grant di specie sbloccati al livello e non duplica una spell scelta dalla classe', () => {
    const draft = make('druid', 1, 'gnome')
    draft.spells.cantrips[0] = 'minor_illusion'

    const character = buildCharacter(draft, spells)
    const granted = character.spellcasting.spells.filter((spell) => spell.catalogId === 'minor_illusion')

    expect(granted).toHaveLength(1)
    expect(granted[0].source).toBe('species:gnome')
    expect(granted[0].name).toBe(spells.find((spell) => spell.id === 'minor_illusion').name)
    expect(granted[0].id).toBeTruthy()
    expect(granted[0].prepared).toBe(true)
    expect(granted[0]).not.toHaveProperty('ability')
  })

  it('mantiene le spell scelte dal giocatore sul percorso diretto', () => {
    const draft = make('bard', 1)
    const chosenIds = [...draft.spells.cantrips, ...draft.spells.prepared]

    const character = buildCharacter(draft, spells)
    const chosenSpells = character.spellcasting.spells.filter((spell) => chosenIds.includes(spell.catalogId))

    expect(chosenSpells.map((spell) => spell.catalogId)).toEqual(chosenIds)
    expect(chosenSpells.every((spell) => !spell.source)).toBe(true)
    expect(chosenSpells.every((spell) => spell.prepared)).toBe(true)
  })

  it('applica i grant fissi di un lignaggio solo quando il livello li sblocca', () => {
    const firstLevel = buildCharacter(make('fighter', 1, 'elf'), spells)
    const thirdLevel = buildCharacter(make('fighter', 3, 'elf'), spells)
    const firstLevelIds = firstLevel.spellcasting.spells.map((spell) => spell.catalogId)
    const thirdLevelIds = thirdLevel.spellcasting.spells.map((spell) => spell.catalogId)

    expect(firstLevelIds).toContain('dancing_lights')
    expect(firstLevelIds).not.toContain('faerie_fire')
    expect(thirdLevelIds).toContain('faerie_fire')
    expect(thirdLevel.spellcasting.spells.find((spell) => spell.catalogId === 'faerie_fire').source)
      .toBe('species:elf')
  })

  it('slot: singolo incantatore usa la sua tabella, il warlock usa Magia del Patto', () => {
    expect(getSpellSlotTotals([{ classId: 'wizard', level: 5 }]).slots.slice(0, 3)).toEqual([4, 3, 2])
    expect(getSpellSlotTotals([{ classId: 'paladin', level: 5 }]).slots.slice(0, 2)).toEqual([4, 2])
    expect(getSpellSlotTotals([{ classId: 'warlock', level: 5 }]).pact).toEqual({ count: 2, level: 3 })
    expect(getSpellSlotTotals([{ classId: 'wizard', level: 3 }, { classId: 'paladin', level: 4 }]).slots.slice(0, 3)).toEqual([4, 3, 2])
  })
  it('la scheda in inglese salvata prima della migrazione si apre ancora', () => {
    const old = normalizeCharacter({ classes: [{ classId: 'fighter', level: 3, subclassId: 'champion' }], speciesId: 'elf', backgroundId: 'soldier', features: [{ id: 'second_wind', name: 'x', source: 'class:fighter' }] })
    expect(old.classes[0]).toMatchObject({ classId: 'fighter', subclassId: 'champion' })
    expect(old.speciesId).toBe('elf')
    expect(old.features[0]).toMatchObject({ id: 'second_wind', source: 'class:fighter' })
  })
})
