import { describe, expect, it } from 'vitest'
import { inspectCharacterCatalog, characterLabel, withCatalogReferences } from '../src/lib/characterCatalog.js'
import { normalizeCharacter } from '../src/lib/characterModel.js'
import { calculateCharacterArmorClass } from '../src/lib/armorClass.js'
import { applyLevelUp, hpGain, levelUpDraft, multiclassOptions, newFeatures, validateLevelUp } from '../src/lib/levelUp.js'
import { autofillDraft, buildCharacter, createDraft } from '../src/lib/characterBuilder.js'
import { CLASSES, SPELLS, SUBCLASSES } from '../src/lib/dataAccess.js'

describe('Incomplete character catalogs', () => {
  it('resolves generated characters across the available subclasses', () => {
    for (const { id, classId } of SUBCLASSES) {
      const draft = autofillDraft({
        ...createDraft(), speciesId: 'human', backgroundId: 'soldier', level: 5, classId, subclassId: id,
      }, SPELLS)
      const sheet = normalizeCharacter(buildCharacter(draft, SPELLS))
      expect(inspectCharacterCatalog(sheet).missing, id).toEqual([])
    }
  })

  it('does not treat manual entries, notes or unrelated old hints as catalog references', () => {
    const sheet = normalizeCharacter({
      meta: { catalogRefs: { 'classes/old': { packageName: 'Old' } } },
      name: 'custom_class', notes: 'class:lost',
      toolProficiencies: ['Set personale'],
      features: [{ id: 'my_manual_entry', source: 'Altro' }, { id: 'custom', customFeat: true, source: 'Altro' }],
      equipment: [{ id: 'item', name: 'Pietra' }], attacks: [{ id: 'attack', name: 'Esempio' }],
      spellcasting: { spells: [{ id: 'spell', name: 'Luce blu' }] },
    })
    expect(inspectCharacterCatalog(sheet).missing).toEqual([])
    expect(sheet.meta.catalogRefs).toEqual({})
  })

  it('migrates before lookup, deduplicates absent references and protects multiclass progression', () => {
    const sheet = normalizeCharacter({
      classes: [{ classId: 'guerriero', level: 1 }, { classId: 'lost_class', level: 2 }],
      features: [{ id: 'lost_feature', name: 'Segreto', source: 'class:lost_class' }],
      skillProfSources: { athletics: [{ source: 'class:lost_class', level: 1 }] },
      resources: { lost_feature: { used: 2 } },
    })
    const status = inspectCharacterCatalog(sheet)
    expect(status.blockLevelUp).toBe(true)
    expect(status.missing.map(row => row.id)).toEqual(['lost_class', 'lost_feature'])
    expect(status.missing[1].name).toBe('Segreto')
    expect(characterLabel(sheet, 'classes', 'lost_class')).toBe('Lost class')
    expect(hpGain(sheet, 'lost_class')).toBe(0)
    expect(levelUpDraft(sheet, 'lost_class')).toBeNull()
    expect(validateLevelUp(null)).toEqual(['class'])
    expect(newFeatures(sheet, { classId: 'lost_class' })).toEqual([])
    expect(multiclassOptions(sheet, CLASSES).some(o => o.allowed)).toBe(false)
    expect(applyLevelUp(sheet, levelUpDraft(sheet, 'fighter'), 4)).toEqual({})
    expect(sheet.resources.lost_feature.used).toBe(2)
  })

  it('preserves AC when equipment is unavailable and leaves unrelated advancement accessible', () => {
    const sheet = normalizeCharacter({
      ac: 18, acMode: 'automatic', classes: [{ classId: 'fighter', level: 1 }],
      equipment: [{ id: 'item', ref: 'example_armor', name: 'Armatura', equipped: true }],
      spellcasting: { spells: [{ id: 'spell', catalogId: 'example_spell', name: 'Eco' }] },
    })
    const status = inspectCharacterCatalog(sheet)
    expect(status).toMatchObject({ holdArmorClass: true, blockLevelUp: false })
    expect(status.missing.map(row => row.name)).toEqual(['Eco', 'Armatura'])
    expect(calculateCharacterArmorClass(sheet)).toBe(18)
    expect(calculateCharacterArmorClass({ ...sheet, equipment: [] })).toBe(10)
    expect(levelUpDraft(sheet, 'fighter').level).toBe(2)
  })

  it('does not retain stale or arbitrary data supplied in imported hints', () => {
    const sheet = normalizeCharacter({
      speciesId: 'lost_species',
      meta: { catalogRefs: { 'species/lost_species': {
        name: 'Popolo perduto', packageId: 'other', packageName: 'Altro', data: ['ignored'],
      } } },
    })
    expect(sheet.meta.catalogRefs['species/lost_species']).not.toHaveProperty('data')
    expect(withCatalogReferences({ ...sheet, speciesId: '' }).meta.catalogRefs).toEqual({})
  })
})
