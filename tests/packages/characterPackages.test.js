import { describe, expect, it, vi } from 'vitest'
import { base, legacyIds } from '../../src/lib/data/bundledCatalog.js'

const pack = {
  manifest: { id: 'extra', name: 'Espansione', version: '1.0.0', language: 'it', ruleset: '2024', schemaVersion: 2 },
  data: {
    subclasses: [{
      id: 'scout', name: 'Esploratore', classId: 'fighter',
      levels: [{ level: 3, features: ['scout__tactics'] }],
    }],
    subclassFeatures: [{ id: 'scout__tactics', name: 'Tattiche', choice: { catalog: 'maneuvers', count: 1 } }],
    backgrounds: [{ ...base.backgrounds[0], id: 'messenger', name: 'Messaggero' }],
    maneuvers: [{ id: 'signal', name: 'Segnale' }],
  },
}

async function boot(packages = []) {
  vi.resetModules()
  const { initializeDataRegistry } = await import('../../src/lib/data/dataRegistry.js')
  initializeDataRegistry({ base, legacyIds, packages })
  return {
    ...await import('../../src/lib/characterCatalog.js'),
    ...await import('../../src/lib/characterModel.js'),
    ...await import('../../src/lib/levelUp.js'),
  }
}

describe('Character package references', () => {
  it('restores a saved custom subclass after the package is removed and reinstalled', async () => {
    const full = await boot([pack])
    const sheet = full.normalizeCharacter({
      name: 'Aria', backgroundId: 'messenger', speciesId: 'dwarf', notes: 'Note personali',
      classes: [{ classId: 'fighter', level: 3, subclassId: 'scout' }],
      features: [{ id: 'scout__tactics', source: 'subclass:scout' }],
      featureChoices: { scout__tactics: ['signal'] },
      resources: { scout__tactics: { used: 2 } },
    })
    expect(full.inspectCharacterCatalog(sheet).missing).toEqual([])
    expect(sheet.meta.catalogRefs['subclasses/scout']).toMatchObject({ packageId: 'extra', packageName: 'Espansione' })
    const partial = await boot()
    const old = partial.normalizeCharacter(JSON.parse(JSON.stringify(sheet)))
    const status = partial.inspectCharacterCatalog(old)
    expect(status.blockLevelUp).toBe(true)
    expect(status.missing.map(row => row.id).sort()).toEqual(['messenger', 'scout', 'scout__tactics', 'signal'])
    expect(status.missing.every(row => row.packageId === 'extra')).toBe(true)
    expect(partial.characterLabel(old, 'backgrounds', 'messenger')).toBe('Messaggero')
    expect(partial.characterLabel(old, 'choice', 'signal')).toBe('Segnale')
    expect(partial.levelUpDraft(old, 'fighter')).toBeNull()
    expect(partial.validateLevelUp({ classId: 'fighter', subclassId: 'scout' })).toEqual(['subclass'])
    expect(partial.applyLevelUp(old, full.levelUpDraft(sheet, 'fighter'), 6)).toEqual({})
    const saved = partial.withCatalogReferences({ ...old, name: 'Aria II' })
    expect(saved.meta.catalogRefs).toEqual(sheet.meta.catalogRefs)
    const restored = await boot([pack])
    const ready = restored.normalizeCharacter(JSON.parse(JSON.stringify(saved)))
    expect(restored.inspectCharacterCatalog(ready).missing).toEqual([])
    expect(restored.levelUpDraft(ready, 'fighter').knownManeuvers).toEqual(['signal'])
    expect(ready).toMatchObject({ name: 'Aria II', notes: 'Note personali', resources: sheet.resources })
  })

  it('tracks the winning provider and accepts a matching ID from another package or the base', async () => {
    const override = {
      manifest: { ...pack.manifest, id: 'last', name: 'Secondo' },
      data: { backgrounds: pack.data.backgrounds, species: [base.species[0]] },
    }
    const full = await boot([pack, override])
    const original = full.normalizeCharacter({ backgroundId: 'messenger', speciesId: base.species[0].id })
    expect(original.meta.catalogRefs['backgrounds/messenger'].packageId).toBe('last')
    const next = await boot([pack])
    const saved = next.normalizeCharacter(original)
    expect(next.inspectCharacterCatalog(saved).missing).toEqual([])
    expect(saved.meta.catalogRefs['backgrounds/messenger'].packageId).toBe('extra')
    expect(saved.meta.catalogRefs['species/' + saved.speciesId]).not.toHaveProperty('packageId')
  })

  it('distinguishes an unavailable tool variant from a manual proficiency', async () => {
    const tool = base.equipment.tools.find(row => row.id === 'musical_instrument')
    const extended = { ...tool, variants: [...tool.variants, { id: 'bell', name: 'Campana di prova' }] }
    const full = await boot([{ manifest: pack.manifest, data: { equipment: { tools: [extended] } } }])
    const original = full.normalizeCharacter({ toolProficiencies: ['musical_instrument:bell', 'Oggetto personale'] })
    const reduced = await boot()
    const saved = reduced.normalizeCharacter(original)
    const status = reduced.inspectCharacterCatalog(saved)
    expect(status.missing).toHaveLength(1)
    expect(status.missing[0]).toMatchObject({
      id: 'musical_instrument:bell', name: tool.name + ' (Campana di prova)', packageId: 'extra',
    })
    expect(status.blockLevelUp).toBe(false)
  })
})
