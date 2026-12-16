import { describe, expect, it } from 'vitest'
import { migrateLegacyCharacter } from '../src/lib/legacyMigration.js'
import { normalizeCharacter } from '../src/lib/characterModel.js'
import { getDataRegistry } from '../src/lib/data/dataRegistry.js'
import { getCharacterResourcePools, getSpent } from '../src/lib/resources.js'
import { levelUpDraft } from '../src/lib/levelUp.js'
import { toolName } from '../src/i18n/index.js'

describe('Stable English catalog IDs', () => {
  it('resolves every compatibility alias directly to a current record in its own collection', () => {
    const { get, catalog, legacyIds } = getDataRegistry()
    const nested = {
      toolVariants: new Set(catalog.equipment.tools.flatMap(tool => (tool.variants ?? []).map(row => row.id))),
      traitOptions: new Set(catalog.traits.flatMap(trait => trait.choice?.type === 'option'
        ? trait.choice.options.map(row => row.id) : [])),
    }
    const invalid = []
    for (const [group, aliases] of Object.entries(legacyIds)) {
      const exists = id => nested[group]?.has(id) ?? Boolean(get(group, id))
      for (const [old, id] of Object.entries(aliases)) {
        if (exists(old) || !exists(id) || Object.hasOwn(aliases, id)) invalid.push([group, old, id])
      }
    }
    expect(invalid).toEqual([])
  })

  it('migrates an Italian character, keeping its choices and spent uses through repeated loads', () => {
    const saved = {
      name: 'guerriero', notes: 'class:guerriero', backgroundId: 'soldato', speciesId: 'nano',
      classes: [{ classId: 'guerriero', subclassId: 'campione', level: 3 }],
      hitDice: [{ classId: 'guerriero', die: 'd10', total: 3, current: 2 }],
      features: [
        { id: 'recuperare_energie', source: 'class:guerriero' },
        { id: 'campione__critico_migliorato', source: 'subclass:campione' },
        { id: 'nano__robustezza_nanica', source: 'species:nano' },
      ],
      resources: { recuperare_energie: { used: 1 } },
      featureChoices: {
        stile_di_combattimento: ['difesa'],
      },
      skillProfSources: { athletics: [{ source: 'background:soldato', level: 1 }] },
      conditions: ['avvelenato'],
      weaponMasteries: ['ascia'], toolProficiencies: ['gioco:dadi', 'strumento_musicale:liuto'],
      equipment: [{ id: 'uuid1', ref: 'scudo', name: 'Scudo personale' }],
      attacks: [{ id: 'uuid2', weaponId: 'ascia', mastery: 'vessazione' }],
      spellcasting: { spells: [
        { id: 'uuid3', catalogId: 'guida', source: 'species:nano|feat:iniziato_alla_magia', spellList: 'chierico' },
      ] },
    }
    const original = structuredClone(saved)
    const sheet = normalizeCharacter(saved)
    expect(saved).toEqual(original)
    expect(normalizeCharacter(JSON.parse(JSON.stringify(sheet)))).toEqual(sheet)
    expect(sheet).toMatchObject({
      name: 'guerriero', notes: 'class:guerriero', backgroundId: 'soldier', speciesId: 'dwarf',
      classes: [{ classId: 'fighter', subclassId: 'champion', level: 3 }],
      hitDice: [{ classId: 'fighter', current: 2 }],
      features: [
        { id: 'second_wind', source: 'class:fighter' },
        { id: 'champion__improved_critical', source: 'subclass:champion' },
        { id: 'dwarf__dwarven_toughness', source: 'species:dwarf' },
      ],
      resources: { second_wind: { used: 1 } },
      skillProfSources: { athletics: [{ source: 'background:soldier', level: 1 }] },
      conditions: ['poisoned'], weaponMasteries: ['handaxe'],
      toolProficiencies: ['gaming_set:dice', 'musical_instrument:lute'],
      equipment: [{ id: 'uuid1', ref: 'shield', name: 'Scudo personale' }],
      attacks: [{ id: 'uuid2', weaponId: 'handaxe', mastery: 'vex' }],
      spellcasting: { spells: [
        { id: 'uuid3', catalogId: 'guidance', source: 'species:dwarf|feat:magic_initiate', spellList: 'cleric' },
      ] },
    })
    expect(toolName(sheet.toolProficiencies[1])).toBe('Strumento musicale (Liuto)')
    expect(sheet.featureChoices).toEqual({ fighting_style: ['defense'] })
    expect(levelUpDraft(sheet, 'fighter')).toMatchObject({ level: 4, knownManeuvers: [] })
    const pool = getCharacterResourcePools(sheet).find(row => row.id === 'second_wind')
    expect(pool.total).toBe(2)
    expect(pool.total - getSpent(sheet, pool.id)).toBe(1)
  })

  it('keeps early English saves, including their short subclass and trait IDs', () => {
    const sheet = migrateLegacyCharacter({
      classes: [{ classId: 'fighter', subclassId: 'champion' }, { classId: 'wizard', subclassId: 'evocation' }],
      speciesId: 'elf',
      features: [{ id: 'subclass_choice' }, { id: 'keen_senses' }, { id: 'improved_critical' }],
    })
    expect(sheet.classes[1].subclassId).toBe('evoker')
    expect(sheet.features.map(record => record.id)).toEqual([
      'subclass_fighter', 'elf__keen_senses', 'champion__improved_critical',
    ])
  })

  it('only rewrites references in custom benefits, leaving free text and unknown IDs alone', () => {
    const saved = {
      classes: [{ classId: 'custom.moon', level: 3 }],
      features: [{
        id: 'guida', customFeat: true, source: 'Manuale personale', name: 'Scudo',
        benefits: { tools: ['gioco:dadi'], cantrips: ['guida'], spells: ['scudo', 'custom.sun'], spellList: 'mago', other: 'scudo' },
      }],
    }
    const next = migrateLegacyCharacter(saved)
    expect(next.classes).toEqual(saved.classes)
    expect(next.features).toEqual([{
      ...saved.features[0],
      benefits: { tools: ['gaming_set:dice'], cantrips: ['guidance'], spells: ['shield', 'custom.sun'], spellList: 'wizard', other: 'scudo' },
    }])
  })
})
