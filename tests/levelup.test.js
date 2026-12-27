import { describe, it, expect } from 'vitest'
import { SPELLS as spells, CLASSES, SKILLS, findFeature, getClass } from '../src/lib/dataAccess.js'
import { createDraft, autofillDraft, buildCharacter, validateStep, isDraftComplete } from '../src/lib/characterBuilder.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { getInitiative } from '../src/lib/dndCalc.js'
import { firstClassDraft, levelUpDraft, multiclassDraft, applyLevelUp, validateLevelUp, hpGain, multiclassOptions, totalLevel, removeClassPatch } from '../src/lib/levelUp.js'
import { getSpellSlotTotals } from '../src/lib/spellcasting.js'
import { toCharacterSpell } from '../src/lib/spellCatalog.js'

const start = (classId, level = 1) =>
  normalizeCharacter(buildCharacter(autofillDraft({ ...createDraft(), classId, level, speciesId: 'human', backgroundId: 'soldier' }, spells), spells))

const step = (character, classId) => {
  const draft = autofillDraft(levelUpDraft(character, classId), spells)
  expect(validateLevelUp(draft), `${classId} liv. ${draft.level}`).toEqual([])
  return { ...character, ...applyLevelUp(character, draft, hpGain(character, classId)) }
}

const draftWithAsi = (character, selection) => {
  let draft = autofillDraft(levelUpDraft(character, 'fighter'), spells)
  draft.asi[draft.level] = selection
  if (selection.choice === 'feat') draft = autofillDraft(draft, spells)
  expect(validateLevelUp(draft)).toEqual([])
  return draft
}

describe('scelte condivise tra creazione e avanzamento', () => {
  it('avanza il mago conservando bonus, incantesimi e dadi già spesi senza modificare la scheda iniziale', () => {
    const wizard = start('wizard', 3)
    wizard.initiativeBonus = 3
    wizard.hitDice[0].current = 1
    const original = structuredClone(wizard)
    const draft = autofillDraft(levelUpDraft(wizard, 'wizard'), spells)
    draft.asi[4] = { choice: 'asi', mode: 'plus2', a: 'int' }
    expect(validateLevelUp(draft)).toEqual([])
    const patch = applyLevelUp(wizard, draft, hpGain(wizard, 'wizard'))
    expect(wizard).toEqual(original)
    expect(patch.initiativeBonus).toBe(3)
    expect(patch.hitDice).toEqual([{ ...original.hitDice[0], total: 4, current: 2 }])
    expect(patch.abilities.int).toBe(wizard.abilities.int + 2)
    expect(patch.abilityChoices.at(-1)).toMatchObject({ classId: 'wizard', level: 4, bonuses: { int: 2 } })
    expect(patch.spellcasting.spells).toEqual(expect.arrayContaining(original.spellcasting.spells))
    expect(applyLevelUp({ ...wizard, ...patch }, draft, 5)).toEqual({})
  })

  it('richiede le competenze in entrambi i percorsi e l’equipaggiamento solo in creazione', () => {
    const draft = autofillDraft({
      ...createDraft(), speciesId: 'human', classId: 'fighter', backgroundId: 'soldier',
    }, spells)
    const first = autofillDraft(firstClassDraft(defaultCharacter(), 'fighter'), spells)
    expect(validateStep({ ...draft, classSkills: [] }, 'class')).toContain('skills')
    expect(validateLevelUp({ ...first, classSkills: [] })).toContain('skills')
    expect(validateStep({ ...draft, equipment: '' }, 'class')).toContain('equipment')
    expect(validateLevelUp({ ...first, equipment: '' })).toEqual([])
  })

  it('mantiene i valori manuali e la provenienza dei privilegi quando si aggiunge una classe', () => {
    const manual = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }
    const draft = autofillDraft({
      ...createDraft(), name: 'Aria', speciesId: 'human', classId: 'fighter', backgroundId: 'soldier',
      abilityMethod: 'manual', manual, hpMethod: 'manual', hpTotal: 31,
    }, spells)
    expect(isDraftComplete(draft)).toBe(true)
    expect(draft.manual).toEqual(manual)
    const c = { ...normalizeCharacter(buildCharacter(draft, spells)), acMode: 'manual', ac: 19 }
    expect(c.hp.max).toBe(31)
    const next = autofillDraft(multiclassDraft(c, 'rogue'), spells)
    expect(validateLevelUp(next)).toEqual([])
    const gain = hpGain(c, 'rogue')
    const result = { ...c, ...applyLevelUp(c, next, gain) }
    expect(result).toMatchObject({ ac: 19, acMode: 'manual', hp: { max: 31 + gain }, abilities: c.abilities })
    expect(result.features.map(feature => feature.source)).toEqual(expect.arrayContaining(['class:fighter', 'class:rogue']))
  })
})

describe('privilegi statici al level-up', () => {

  it('conserva la CA manuale e aggiorna quella automatica per ogni classe', () => {
    for (const { id } of CLASSES) {
      const c = start(id)
      expect(step({ ...c, acMode: 'manual', ac: 19 }, id)).toMatchObject({ ac: 19, acMode: 'manual' })
      expect(step({ ...c, acMode: 'automatic', ac: 99 }, id).ac).toBeLessThan(99)
    }
  })

  it('mantiene Difesa nel featureChoices e ricalcola la CA', () => {
    let character = start('fighter', 2)
    character.featureChoices = { fighting_style: ['defense'] }
    const draft = autofillDraft(levelUpDraft(character, 'fighter'), spells)
    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))

    expect(patch.featureChoices.fighting_style).toContain('defense')
    expect(patch.ac).toBeGreaterThanOrEqual(character.ac)
  })
})

describe('avanzamento di livello: dal 1 al 20 per ogni classe', () => {
  for (const cls of CLASSES) {
    it(cls.id, () => {
      let c = start(cls.id, 1)
      for (let level = 2; level <= 20; level++) c = step(c, cls.id)
      expect(c.classes[0].level).toBe(20)
      expect(c.hitDice[0].total).toBe(20)
      expect(c.hp.max).toBeGreaterThan(20 * 3)
      expect(Object.values(c.abilities).every((n) => n <= 30)).toBe(true)
      // stesso risultato del personaggio creato direttamente al 20°: stessi privilegi per nome
      const direct = start(cls.id, 20)
      const names = (x) => [...new Set(x.features.filter((f) => f.source.startsWith('class:') || f.source.startsWith('subclass:')).map((f) => f.id))].sort()
      expect(names(c)).toEqual(names(direct))
    })
  }
})

describe('statistiche permanenti al level-up', () => {
  it('conserva il totale delle vecchie schede con iniziativa modificata e lo zero esplicito', () => {
    const saved = { abilities: { dex: 16 }, initiativeBonus: 4 }
    expect(getInitiative(normalizeCharacter(saved))).toBe(4)
    expect(getInitiative(normalizeCharacter({ ...saved, initiativeBonus: 0 }))).toBe(3)
    expect(getInitiative(normalizeCharacter({ ...saved, initiativeAddDex: false, initiativeBonus: 0 }))).toBe(0)
    expect(getInitiative(normalizeCharacter({ ...saved, initiativeAddDex: true }))).toBe(7)
  })

  it('aggiunge all’iniziativa solo la variazione del modificatore di Destrezza', () => {
    const base = start('fighter', 3)
    const character = { ...base, abilities: { ...base.abilities, dex: 15 }, initiativeBonus: 5 }
    const draft = draftWithAsi(character, { choice: 'asi', mode: 'plus2', a: 'dex' })
    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))
    expect(patch.abilities.dex).toBe(17)
    expect(patch.initiativeBonus).toBe(5)
    expect(getInitiative({ ...character, ...patch }) - getInitiative(character)).toBe(1)
  })

  it('aggiorna il bonus di iniziativa di Allerta quando cambia il bonus di competenza', () => {
    const base = start('fighter', 4)
    const character = {
      ...base,
      initiativeBonus: 2,
      features: [...base.features, { id: 'alert', source: 'background:example' }],
    }
    const draft = autofillDraft(levelUpDraft(character, 'fighter'), spells)
    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))

    expect(patch.initiativeBonus).toBe(3)
  })

})

describe('ASI al level up via effects', () => {
  it('applica una sola volta i due punti scelti sulla stessa caratteristica', () => {
    const original = start('fighter', 3)
    const character = { ...original, abilities: { ...original.abilities, str: 15 } }
    const draft = draftWithAsi(character, { choice: 'asi', mode: 'plus2', a: 'str' })
    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))

    expect(patch.abilities.str).toBe(17)
    expect(patch).not.toHaveProperty('asi')
    expect(patch).not.toHaveProperty('effects')
  })

  it('propaga gli outcome dei reducer durante il level-up', () => {
    const character = start('fighter', 3)
    const draft = draftWithAsi(character, { choice: 'asi', mode: 'plus2', a: 'str' })
    const diagnostics = []

    applyLevelUp(character, draft, hpGain(character, 'fighter'), {
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    })

    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'outcome',
      status: 'applied',
      context: expect.any(Object),
      effect: expect.any(Object),
    }))
  })

  it('non supera 20 quando l’ASI aumenta una caratteristica già al massimo', () => {
    const original = start('fighter', 3)
    const character = { ...original, abilities: { ...original.abilities, str: 20 } }
    const draft = draftWithAsi(character, { choice: 'asi', mode: 'plus2', a: 'str' })
    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))

    expect(patch.abilities.str).toBe(20)
  })

  it('applica una sola volta i benefici statici dei Doni prioritari al level-up', () => {
    const cases = [
      {
        featId: 'boon_of_combat_prowess',
        selections: { ability: 'str' },
      },
    ]

    for (const testCase of cases) {
      const original = start('fighter', 18)
      const character = {
        ...original,
        abilities: { ...original.abilities, str: 29 },
      }
      const draft = autofillDraft(levelUpDraft(character, 'fighter'), spells)
      draft.boon = testCase.featId
      draft.featChoices = {
        [`boon:${testCase.featId}`]: testCase.selections,
      }
      expect(validateLevelUp(draft)).toEqual([])

      const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))

      expect(patch.abilities.str).toBe(30)
      expect(patch.features.filter(({ id }) => id === testCase.featId)).toHaveLength(1)
    }
  })

  it('ricalcola i PF retroattivi quando l’ASI aumenta il modificatore di Costituzione', () => {
    const original = start('fighter', 3)
    const character = { ...original, abilities: { ...original.abilities, con: 13 } }
    const draft = draftWithAsi(character, { choice: 'asi', mode: 'split', a: 'con', b: 'dex' })
    const gainedHp = hpGain(character, 'fighter')
    const patch = applyLevelUp(character, draft, gainedHp)

    expect(patch.abilities.con).toBe(14)
    expect(patch.hp.max).toBe(character.hp.max + gainedHp + 4)
    expect(patch.hp.current).toBe(character.hp.current + gainedHp + 4)
  })
})


describe('multiclasse', () => {
  it('aggiunge un livello da ladro a un guerriero e dà le competenze di multiclasse', () => {
    let c = start('fighter', 3)
    c = { ...c, abilities: { ...c.abilities, dex: 14 } }
    const draft = autofillDraft(multiclassDraft(c, 'rogue'), spells)
    expect(validateLevelUp(draft)).toEqual([])
    const next = { ...c, ...applyLevelUp(c, draft, hpGain(c, 'rogue')) }
    expect(next.classes.map((e) => `${e.classId}${e.level}`)).toEqual(['fighter3', 'rogue1'])
    expect(next.toolProficiencies).toContain('thieves_tools')
    expect(totalLevel(next)).toBe(4)
  })
  it('i requisiti di caratteristica bloccano le classi non consentite', () => {
    const c = start('fighter', 1)
    const weak = { ...c, abilities: { str: 8, dex: 8, con: 10, int: 8, wis: 8, cha: 8 } }
    const options = multiclassOptions(weak, CLASSES)
    expect(options.find((o) => o.cls.id === 'wizard').allowed).toBe(false)
    expect(options.every((o) => o.cls.id !== 'fighter')).toBe(true)
  })
  it('combina gli slot di mago e paladino con la tabella combinata', () => {
    expect(getSpellSlotTotals([{ classId: 'wizard', level: 3 }, { classId: 'paladin', level: 4 }]).slots.slice(0, 3)).toEqual([4, 3, 2])
  })
  it('rimuove una classe con i suoi privilegi', () => {
    let c = start('fighter', 3)
    const draft = autofillDraft(multiclassDraft({ ...c, abilities: { ...c.abilities, dex: 14 } }, 'rogue'), spells)
    c = { ...c, ...applyLevelUp({ ...c, abilities: { ...c.abilities, dex: 14 } }, draft, 5) }
    const next = { ...c, ...removeClassPatch(c, 'rogue') }
    expect(next.classes).toHaveLength(1)
    expect(next.features.some((f) => f.source === 'class:rogue')).toBe(false)
  })
})

describe('skill di classe al level up via effects', () => {
  it('concede la skill della prima classe con source e livello previsti senza cambiare il modello', () => {
    const character = normalizeCharacter(defaultCharacter())
    const draft = autofillDraft(firstClassDraft(character, 'fighter'), spells)
    const skill = draft.classSkills[0]
    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))
    const updated = normalizeCharacter({ ...character, ...patch })

    expect(patch.skillProfSources[skill]).toEqual([
      { source: 'class:fighter', level: 1 },
    ])
    expect(updated).not.toHaveProperty('effects')
    expect(Object.keys(updated).sort()).toEqual(Object.keys(character).sort())
  })

  it('concede skill da multiclasse, preserva le altre fonti e deduplica grant della stessa source', () => {
    const character = start('fighter', 3)
    const draft = autofillDraft(
      multiclassDraft({ ...character, abilities: { ...character.abilities, dex: 14 } }, 'rogue'),
      spells,
    )
    const skill = draft.classSkills[0]
    draft.classSkills.push(skill)
    const characterWithOtherSource = {
      ...character,
      skillProfSources: {
        ...character.skillProfSources,
        [skill]: [
          ...(character.skillProfSources[skill] ?? []),
          { source: 'background:soldier', level: 1 },
        ],
      },
    }
    const patch = applyLevelUp(characterWithOtherSource, draft, hpGain(character, 'rogue'))
    const updated = normalizeCharacter({ ...characterWithOtherSource, ...patch })

    expect(patch.skillProfSources[skill]).toEqual([
      { source: 'background:soldier', level: 1 },
      { source: 'class:rogue', level: 1 },
    ])
    expect(patch.skillProfSources[skill].filter(({ source }) => source === 'class:rogue'))
      .toHaveLength(1)
    expect(Object.keys(updated).sort()).toEqual(Object.keys(characterWithOtherSource).sort())
  })
})


describe('expertise al level up via effects', () => {
  it('promuove la fonte esistente, aggiunge expertise senza competenza precedente e non altera il modello persistito', () => {
    const original = start('rogue', 5)
    const proficientSkill = Object.entries(original.skillProfSources)
      .find(([, sources]) => sources.some((entry) => entry.source === 'class:rogue' && entry.level === 1))[0]
    const unproficientSkill = SKILLS.find(({ id }) => !original.skillProfSources[id]).id
    const character = {
      ...original,
      skillProfSources: {
        ...original.skillProfSources,
        [proficientSkill]: [
          ...original.skillProfSources[proficientSkill],
          { source: 'background:soldier', level: 1 },
        ],
      },
    }
    const draft = autofillDraft(levelUpDraft(character, 'rogue'), spells)
    draft.expertise = [proficientSkill, unproficientSkill]
    expect(validateLevelUp(draft)).toEqual([])

    const patch = applyLevelUp(character, draft, hpGain(character, 'rogue'))
    const updated = normalizeCharacter({ ...character, ...patch })

    expect(patch.skillProfSources[proficientSkill]).toEqual([
      { source: 'class:rogue', level: 2 },
      { source: 'background:soldier', level: 1 },
    ])
    expect(patch.skillProfSources[proficientSkill].filter(({ source }) => source === 'class:rogue'))
      .toHaveLength(1)
    expect(patch.skillProfSources[unproficientSkill]).toEqual([
      { source: 'class:rogue', level: 2 },
    ])
    expect(updated).not.toHaveProperty('effects')
    expect(updated).not.toHaveProperty('expertise')
    expect(Object.keys(updated).sort()).toEqual(Object.keys(character).sort())
  })
})

describe('equivalenza effects tra creazione e level up', () => {
  it('produce gli stessi grant di competenze, expertise, tiri salvezza e proficiency non skill', () => {
    const created = start('rogue', 6)
    let leveled = start('rogue', 1)
    for (let level = 2; level <= 6; level++) leveled = step(leveled, 'rogue')

    expect(leveled.skillProfSources).toEqual(created.skillProfSources)
    expect(leveled.savingThrowProfs).toEqual(created.savingThrowProfs)
    expect(leveled.toolProficiencies).toEqual(created.toolProficiencies)
    expect(leveled.weaponProficiencies).toEqual(created.weaponProficiencies)
    expect(leveled.armorProficiencies).toEqual(created.armorProficiencies)
    expect(leveled).not.toHaveProperty('effects')
    expect(created).not.toHaveProperty('effects')
  })

  it('produce gli stessi spell grant con source senza persistere patch o effects', () => {
    const nextLevelFeatures = getClass('fighter').levels.find(({ level }) => level === 2).features
    const featureRecord = findFeature(nextLevelFeatures[0])
    const hadGrants = Object.prototype.hasOwnProperty.call(featureRecord, 'grants')
    const originalGrants = featureRecord.grants

    featureRecord.grants = [{ spell: 'identify' }]
    try {
      const created = start('fighter', 2)
      const character = start('fighter', 1)
      const draft = autofillDraft(levelUpDraft(character, 'fighter'), spells)
      const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))
      const leveled = normalizeCharacter({ ...character, ...patch })
      const spellData = (spellcasting) => spellcasting.spells.map(({ id, ...spell }) => spell)

      expect(spellData(leveled.spellcasting)).toEqual(spellData(created.spellcasting))
      expect(leveled.spellcasting.spells[0].source).toBe('class:fighter')
      expect(leveled.spellcasting.spells[0]).not.toHaveProperty('operation')
      expect(leveled).not.toHaveProperty('effects')
      expect(created).not.toHaveProperty('effects')
    } finally {
      if (hadGrants) featureRecord.grants = originalGrants
      else delete featureRecord.grants
    }
  })
})

describe('grant spell automatici delle feature al level up', () => {
  it('applica il grant automatico, conserva la source e non duplica una spell già scelta', () => {
    const character = start('fighter', 1)
    const nextLevelFeatures = getClass('fighter').levels.find(({ level }) => level === 2).features
    const featureRecord = findFeature(nextLevelFeatures[0])
    const hadGrants = Object.prototype.hasOwnProperty.call(featureRecord, 'grants')
    const originalGrants = featureRecord.grants
    const selectedSpell = toCharacterSpell(spells.find((spell) => spell.id === 'identify'))
    const characterWithSpell = {
      ...character,
      spellcasting: {
        ...character.spellcasting,
        spells: [selectedSpell],
      },
    }

    featureRecord.grants = [
      { spell: 'identify' },
      { spellChoice: { class: 'wizard', level: 0 } },
    ]
    try {
      const draft = autofillDraft(levelUpDraft(characterWithSpell, 'fighter'), spells)
      const patch = applyLevelUp(characterWithSpell, draft, hpGain(characterWithSpell, 'fighter'))
      const updated = normalizeCharacter({ ...characterWithSpell, ...patch })

      expect(patch.spellcasting.spells).toHaveLength(1)
      expect(patch.spellcasting.spells[0]).toMatchObject({
        ...selectedSpell,
        source: 'class:fighter',
      })
      expect(updated.spellcasting.spells).toEqual(patch.spellcasting.spells)
      expect(Object.keys(updated.spellcasting).sort()).toEqual(['ability', 'slots', 'spells'])
      expect(updated.spellcasting.spells[0]).not.toHaveProperty('operation')
    } finally {
      if (hadGrants) featureRecord.grants = originalGrants
      else delete featureRecord.grants
    }
  })

  it('una feature senza grant non modifica le spell scelte dal giocatore', () => {
    const character = start('bard', 1)
    const draft = autofillDraft(levelUpDraft(character, 'bard'), spells)
    const patch = applyLevelUp(character, draft, hpGain(character, 'bard'))

    expect(patch.spellcasting.spells).toEqual(character.spellcasting.spells)
  })
})

describe('tiri salvezza al level up via effects', () => {
  it('concede i tiri salvezza della prima classe mantenendo quelli già presenti', () => {
    const character = normalizeCharacter({
      ...defaultCharacter(),
      savingThrowProfs: { str: false, dex: false, con: false, int: false, wis: true, cha: false },
    })
    const draft = autofillDraft(firstClassDraft(character, 'fighter'), spells)
    expect(validateLevelUp(draft)).toEqual([])

    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))
    const updated = normalizeCharacter({ ...character, ...patch })

    expect(patch.savingThrowProfs).toEqual({
      str: true,
      dex: false,
      con: true,
      int: false,
      wis: true,
      cha: false,
    })
    expect(updated).not.toHaveProperty('effects')
    expect(Object.keys(updated).sort()).toEqual(Object.keys(character).sort())
  })

  it('non concede i tiri salvezza della nuova classe multiclasse e conserva quelli esistenti', () => {
    const original = start('fighter', 3)
    const character = {
      ...original,
      abilities: { ...original.abilities, dex: 14 },
      savingThrowProfs: { ...original.savingThrowProfs, wis: true },
    }
    const draft = autofillDraft(multiclassDraft(character, 'rogue'), spells)
    expect(validateLevelUp(draft)).toEqual([])

    const patch = applyLevelUp(character, draft, hpGain(character, 'rogue'))
    const updated = normalizeCharacter({ ...character, ...patch })

    expect(patch.savingThrowProfs).toEqual(character.savingThrowProfs)
    expect(patch.savingThrowProfs.dex).toBe(false)
    expect(patch.savingThrowProfs.int).toBe(false)
    expect(updated).not.toHaveProperty('effects')
    expect(Object.keys(updated).sort()).toEqual(Object.keys(character).sort())
  })
})

describe('proficienze di classe al level up via effects', () => {
  it('concede le proficienze della prima classe preservando quelle già presenti e deduplicando', () => {
    const character = normalizeCharacter({
      ...defaultCharacter(),
      toolProficiencies: ['arnesi_da_fabbro'],
      weaponProficiencies: ['simple', 'simple'],
      armorProficiencies: ['light', 'light'],
    })
    const draft = autofillDraft(firstClassDraft(character, 'fighter'), spells)
    expect(validateLevelUp(draft)).toEqual([])

    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))
    const cls = getClass('fighter')
    const updated = normalizeCharacter({ ...character, ...patch })

    expect(patch.toolProficiencies).toEqual([...new Set([
      ...character.toolProficiencies,
      ...cls.toolProficiencies,
      ...draft.toolChoices,
    ])])
    expect(patch.weaponProficiencies).toEqual([...new Set([
      ...character.weaponProficiencies,
      ...cls.weaponProficiencies,
    ])])
    expect(patch.armorProficiencies).toEqual([...new Set([
      ...character.armorProficiencies,
      ...cls.armorProficiencies,
    ])])
    expect(updated).not.toHaveProperty('effects')
    expect(Object.keys(updated).sort()).toEqual(Object.keys(character).sort())
  })

  it('concede le weapon e armor proficiency della classe multiclasse senza rimuovere le precedenti', () => {
    const original = start('rogue', 3)
    const character = {
      ...original,
      abilities: { ...original.abilities, dex: Math.max(13, original.abilities.dex) },
    }
    const draft = autofillDraft(multiclassDraft(character, 'fighter'), spells)
    expect(validateLevelUp(draft)).toEqual([])

    const patch = applyLevelUp(character, draft, hpGain(character, 'fighter'))
    const fighter = getClass('fighter')

    expect(patch.weaponProficiencies).toEqual([...new Set([
      ...character.weaponProficiencies,
      ...fighter.multiclass.weapons,
    ])])
    expect(patch.armorProficiencies).toEqual([...new Set([
      ...character.armorProficiencies,
      ...fighter.multiclass.armor,
    ])])
  })
})

describe('punti ferita', () => {
  it('usa la media del dado più Costituzione e non scende sotto 1', () => {
    const c = start('wizard', 1)
    expect(hpGain({ ...c, abilities: { ...c.abilities, con: 3 } }, 'wizard')).toBe(1)
    expect(hpGain({ ...c, abilities: { ...c.abilities, con: 14 } }, 'fighter')).toBe(8)
  })
})
