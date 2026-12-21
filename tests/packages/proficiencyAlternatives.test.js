import { describe, expect, it, vi } from 'vitest'
import { base } from '../../src/lib/data/bundledCatalog.js'
import { composeCatalog } from '../../src/lib/data/composeCatalog.js'

const background = base.backgrounds.find(bg => bg.id === 'criminal')
const pack = options => ({
  manifest: { id: 'demo', name: 'Demo', language: 'it', ruleset: '2024', schemaVersion: 2, version: '1.0.0' },
  data: { backgrounds: [{
    ...background, id: 'demo',
    proficiencyAlternatives: [{ type: 'tool', id: 'thieves_tools', options }],
  }] },
})

describe('Alternative dichiarate dalla fonte', () => {
  it('rifiuta strumenti inesistenti e opzioni duplicate nel pacchetto', () => {
    expect(() => composeCatalog(base, [pack(['missing'])])).toThrow(/proficiencyAlternatives.*missing/)
    expect(() => composeCatalog(base, [pack(['smiths_tools', 'smiths_tools'])])).toThrow(/opzione duplicata/)
  })

  it('sostituisce solo il privilegio autorizzato e non blocca se le alternative sono esaurite', async () => {
    vi.resetModules()
    const { initializeDataRegistry } = await import('../../src/lib/data/dataRegistry.js')
    const { manifest } = pack('any')
    const feature = {
      ...base.features.find(f => f.id === 'second_wind'),
      grants: { skills: ['athletics'] },
      proficiencyAlternatives: [{ type: 'skill', id: 'athletics', options: ['intimidation', 'nature'] }],
    }
    initializeDataRegistry({ base, packages: [{ manifest, data: { features: [feature] } }] })
    const { createDraft, autofillDraft, buildCharacter, draftProficiencies, isDraftComplete } = await import('../../src/lib/characterBuilder.js')
    const d = autofillDraft({ ...createDraft(), speciesId: 'dwarf', classId: 'fighter', backgroundId: 'soldier' })
    const [warning] = draftProficiencies(d).warnings
    expect(warning.options).toEqual(['nature'])
    d.proficiencyReplacements[warning.key] = 'nature'
    const skills = buildCharacter(d).skillProfSources
    expect(skills.athletics.map(s => s.source)).toEqual(['background:soldier'])
    expect(skills.nature.map(s => s.source)).toEqual(['class:fighter'])

    d.backgroundFeatId = 'skilled'
    d.featChoices['background:soldier'] = { proficiencies: ['skill:nature', 'skill:history', 'skill:religion'] }
    const full = autofillDraft(d)
    expect(draftProficiencies(full).warnings[0].options).toEqual([])
    expect(isDraftComplete(full)).toBe(true)
    expect(buildCharacter(full).skillProfSources.nature.map(s => s.source)).toEqual(['feat:skilled'])
  })

  it('rispetta la lista, esclude gli strumenti già scelti e rivaluta la scelta se cambia la fonte', async () => {
    vi.resetModules()
    const { initializeDataRegistry } = await import('../../src/lib/data/dataRegistry.js')
    initializeDataRegistry({ base, packages: [pack(['thieves_tools', 'smiths_tools', 'gaming_set:dice', 'gaming_set:playing_cards'])] })
    const { createDraft, autofillDraft, buildCharacter, isDraftComplete } = await import('../../src/lib/characterBuilder.js')
    const { wizardState } = await import('../../src/components/wizard/wizardState.js')
    const d = autofillDraft({
      ...createDraft(), speciesId: 'dwarf', classId: 'rogue', backgroundId: 'demo', backgroundFeatId: 'skilled',
      featChoices: { 'background:demo': { proficiencies: ['tool:gaming_set:dice', 'skill:nature', 'skill:history'] } },
    })
    const [warning] = wizardState(d, 'background', []).warnings
    expect(warning.options).toEqual(['smiths_tools', 'gaming_set:playing_cards'])
    expect(isDraftComplete(d)).toBe(true)
    expect(buildCharacter(d).toolProficiencies.sort()).toEqual(['gaming_set:dice', 'thieves_tools'])
    d.proficiencyReplacements[warning.key] = 'gaming_set:playing_cards'
    expect(buildCharacter(autofillDraft(d)).toolProficiencies.sort()).toEqual([
      'gaming_set:dice', 'gaming_set:playing_cards', 'thieves_tools',
    ])
    expect(wizardState(d, 'review', []).warnings[0].selected).toBe('gaming_set:playing_cards')
    expect(buildCharacter({ ...d, backgroundId: 'criminal', backgroundFeatId: '' }).toolProficiencies).toEqual(['thieves_tools'])
    d.proficiencyReplacements[warning.key] = 'forgery_kit'
    expect(buildCharacter(d).toolProficiencies).not.toContain('forgery_kit')
  })
})
