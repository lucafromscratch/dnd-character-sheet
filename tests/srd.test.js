import { describe, expect, it } from 'vitest'
import { base } from '../src/lib/data/bundledCatalog.js'
import { findFeat, findFeature, findSpell, getClassLevelFeatures } from '../src/lib/dataAccess.js'
import { getDataRegistry } from '../src/lib/data/dataRegistry.js'
import { buildReferenceEntries } from '../src/lib/reference.js'
import { autofillDraft, buildCharacter, createDraft, STEPS, validateStep } from '../src/lib/characterBuilder.js'
import { normalizeCharacter } from '../src/lib/characterModel.js'
import { inspectCharacterCatalog } from '../src/lib/characterCatalog.js'

describe('SRD 5.2.1 italiano', () => {
  it('avvia il catalogo incluso senza alcun pacchetto locale', () => {
    const { catalog, provider } = getDataRegistry()
    expect(catalog.classes).toHaveLength(12)
    expect(catalog.subclasses).toHaveLength(12)
    expect(catalog.species).toHaveLength(9)
    expect(catalog.backgrounds).toHaveLength(4)
    expect(catalog.feats).toHaveLength(17)
    expect(catalog.spells).toHaveLength(339)
    expect(provider('classes', 'fighter')).toBeNull()
  })

  it('usa i nomi e le descrizioni della versione italiana', () => {
    expect(findSpell('minor_illusion').name).toBe('Illusione minore')
    expect(findSpell('speak_with_animals').name).toBe('Parlare con gli animali')
    expect(findSpell('hellish_rebuke').name).toBe('Intimorire infernale')
    expect(findFeat('skilled').description).toContain('Ripetibile')
    expect(findFeat('boon_of_combat_prowess').description).toContain('Mira impareggiabile')
    expect(findFeat('magic_initiate').description).toContain('Cambio incantesimo')
  })

  it('distribuisce una sola sottoclasse per classe e le origini SRD', () => {
    expect(base.subclasses.map(s => s.classId).sort()).toEqual(base.classes.map(c => c.id).sort())
    expect(base.species.map(s => s.id).sort()).toEqual([
      'dragonborn', 'dwarf', 'elf', 'gnome', 'goliath', 'halfling', 'human', 'orc', 'tiefling',
    ])
    expect(base.backgrounds.map(b => b.id).sort()).toEqual(['acolyte', 'criminal', 'sage', 'soldier'])
    expect(base.maneuvers).toEqual([])
    for (const section of Object.values(base.referenceSections)) expect(section.pages).toContain('SRD 5.2.1')
  })

  it('conserva nomi, livelli, pagine e paragrafi finali del documento italiano', () => {
    const counts = Array(10).fill(0)
    for (const spell of base.spells) {
      counts[spell.level]++
      expect(spell.page).toBeGreaterThanOrEqual(121)
      expect(spell.page).toBeLessThanOrEqual(201)
      expect(spell.description.trim()).not.toBe('')
      expect(spell.description).not.toMatch(/[\u00ad\ufffd]/)
    }
    expect(counts).toEqual([27, 57, 57, 42, 34, 38, 31, 20, 17, 16])
    expect(findSpell('arcane_hand')).toMatchObject({ name: 'Mano arcana', page: 163 })
    expect(findSpell('mage_hand')).toMatchObject({ page: 164, description: expect.stringContaining('5 chilogrammi.') })
    expect(findSpell('identify')).toMatchObject({ page: 153, description: expect.stringContaining('se ce ne sono.') })
  })

  it('mostra le regole della classe scelta anche per i privilegi con ID condiviso', () => {
    const fighter = findFeature('weapon_mastery', 'fighter')
    expect(fighter.description).toContain('tre tipi di armi')
    expect(findFeature('weapon_mastery', 'barbarian').description).toContain('due tipi di armi')
    expect(getClassLevelFeatures('fighter', 1)).toContainEqual(fighter)
    const entries = buildReferenceEntries()
    const firstLevel = entries.find(e => e.id === 'class:fighter').sections[0]
    expect(firstLevel.children).toContainEqual({ title: fighter.name, description: fighter.description })
    const record = entries.find(e => e.id === 'classFeature:weapon_mastery')
    expect(record.sections).toContainEqual({ title: 'Guerriero', description: fighter.description })
  })

  for (const { id: speciesId } of base.species) {
    it('crea schede senza pacchetti per tutti i background con ' + speciesId, () => {
      for (const { id: backgroundId } of base.backgrounds) {
        const draft = autofillDraft({
          ...createDraft(), classId: 'fighter', level: 5, speciesId, backgroundId,
        }, base.spells)
        for (const step of STEPS) expect(validateStep(draft, step), backgroundId + '/' + step).toEqual([])
        const sheet = normalizeCharacter(buildCharacter(draft, base.spells))
        expect(inspectCharacterCatalog(sheet).missing, backgroundId).toEqual([])
        expect(sheet.features.find(f => f.id === 'weapon_mastery').description).toContain('tre tipi di armi')
      }
    })
  }
})
