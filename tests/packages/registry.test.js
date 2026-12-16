import { describe, expect, it, vi } from 'vitest'
import { base, legacyIds } from '../../src/lib/data/bundledCatalog.js'

async function newRegistry() {
  vi.resetModules()
  return import('../../src/lib/data/dataRegistry.js')
}

describe('Data registry bootstrap', () => {
  it('publishes the complete catalog once, with separate namespaces for duplicate IDs', async () => {
    const { getDataRegistry, initializeDataRegistry } = await newRegistry()
    expect(getDataRegistry).toThrow(/Initialize/)
    expect(() => initializeDataRegistry({ base: {} })).toThrow(/Missing catalog/)
    expect(getDataRegistry).toThrow(/Initialize/)
    const registry = initializeDataRegistry({ base, legacyIds })
    expect(getDataRegistry()).toBe(registry)
    expect(registry.get('spells', 'shield')).toHaveProperty('schoolId', 'abjuration')
    expect(registry.get('armor', 'shield')).toHaveProperty('ac.bonus', 2)
    expect(registry.get('classes', 'constructor')).toBeNull()
    expect(() => initializeDataRegistry({ base })).toThrow(/already initialized/)
  })

  it('initializes every consumer from the composed snapshot before the app loads', async () => {
    const { initializeDataRegistry } = await newRegistry()
    const reduced = { ...base }
    delete reduced.maneuvers
    const fighter = base.classes.find(c => c.id === 'fighter')
    const pack = {
      manifest: { id: 'test', name: 'Test', version: '1.0.0', language: 'it', ruleset: '2024', schemaVersion: 2 },
      data: {
        classes: [{ ...fighter, name: 'Classe di prova' }],
        spells: [{ ...base.spells[0], id: 'test_spell', name: 'Incantesimo di prova' }],
        equipment: { gear: [{ ...base.equipment.gear[0], page: null }] },
        rules: { ...base.rules, pointBuy: { ...base.rules.pointBuy, budget: 44 } },
        referenceSections: { ...base.referenceSections, gear: { ...base.referenceSections.gear, defaultPage: 987 } },
      },
    }
    initializeDataRegistry({ base: reduced, packages: [pack], legacyIds })
    const data = await import('../../src/lib/dataAccess.js')
    const { className, gameDataText } = await import('../../src/i18n/index.js')
    const { POINT_BUY } = await import('../../src/lib/characterBuilder.js')
    const { buildReferenceEntries } = await import('../../src/lib/reference.js')
    const { validateGameData } = await import('../../src/lib/validateData.js')
    expect(validateGameData()).toEqual([])
    expect(data.MANEUVERS).toEqual([])
    expect(data.getClass('fighter').name).toBe('Classe di prova')
    expect(className('fighter')).toBe('Classe di prova')
    expect(gameDataText('spells', 'test_spell')).toBe('Incantesimo di prova')
    expect(await data.loadSpells()).toContain(data.findSpell('test_spell'))
    expect(POINT_BUY.budget).toBe(44)
    expect(buildReferenceEntries().find(entry => entry.type === 'gear').page).toBe(987)
    expect(base.classes.find(c => c.id === 'fighter').name).toBe('Guerriero')
  })
})
