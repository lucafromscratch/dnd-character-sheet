import { afterEach, describe, it, expect, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { base } from '../../src/lib/data/bundledCatalog.js'
import { savePackages, readPackages } from '../../src/lib/data/packageStorage.js'
import { boot } from './boot.js'

const dagger = base.equipment.weapons.find(row => row.id === 'dagger')
const pack = (id, data, extra = {}) => ({
  manifest: { id, name: 'Manuale ' + id, schemaVersion: 2, version: '1.0.0', language: 'it', ruleset: '2024', ...extra },
  data,
})
const weapons = (...rows) => ({ equipment: { weapons: rows } })

describe('versioni e fonti', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps variants selectable, groups exact matches and follows the selected source after reordering', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const first = pack('first', weapons({ ...dagger, damage: '2d8' }), { shortName: 'A' })
    const other = pack('second', weapons({ ...dagger, damage: '3d6' }))
    const same = pack('same', weapons({ ...dagger }))
    await savePackages(0, [first, other, same])
    const { registry } = await boot()
    const { catalogChoices, selectChoice } = await import('../../src/lib/catalogChoices.js')
    const choices = catalogChoices('weapon').filter(row => row.name === dagger.name)
    expect(choices).toHaveLength(3)
    const matching = choices.find(row => row.damage === dagger.damage)
    expect(matching.sources.map(s => s.id)).toEqual(['#srd', 'same'])
    expect(selectChoice(matching, '#srd').id).toBe('dagger@#srd')
    const selected = selectChoice(choices.find(row => row.damage === '2d8'))
    expect(selected.id).toBe('dagger@first')
    expect(registry.provider('weapons', selected.id).packageId).toBe('first')
    const { buildReferenceEntries, filterReference } = await import('../../src/lib/reference.js')
    const found = filterReference(buildReferenceEntries(), { source: 'first', type: 'weapon' })
    expect(found).toHaveLength(1)
    expect(found[0].sources[0].label).toBe('A')
    await savePackages(1, [other, same, first])
    const reloaded = await boot()
    expect(reloaded.registry.get('weapons', selected.id).damage).toBe('2d8')
    expect(reloaded.registry.visibleId('weapons', selected.id)).toBe('dagger')
    expect(reloaded.registry.get('weapons', 'dagger@#srd').damage).toBe(dagger.damage)
    expect((await readPackages()).packages).toEqual([other, same, first])
  })

  it('uses the rule from the same source when opening a weapon variant', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const source = pack('test', {
      ...weapons({ ...dagger, damage: '2d6' }),
      masteryRules: [{ id: dagger.mastery, name: 'Padronanza alternativa' }],
    }, { supplement: true })
    await savePackages(0, [source])
    await boot()
    const { buildReferenceEntries } = await import('../../src/lib/reference.js')
    const entries = buildReferenceEntries()
    const weapon = entries.find(entry => entry.id === 'weapon:dagger@test')
    expect(weapon.fields).toContainEqual(expect.objectContaining({
      value: 'Padronanza alternativa', link: 'rule:' + dagger.mastery + '@test',
    }))
    expect(entries.find(entry => entry.id === 'weapon:dagger').fields)
      .not.toContainEqual(expect.objectContaining({ value: 'Padronanza alternativa' }))
  })

  it('can disable and re-enable a supplement without deleting data or substituting another spell', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const spell = base.spells[0]
    const supplement = pack('book', { spells: [{ ...spell, description: 'Versione alternativa' }] },
      { supplement: true, ruleset: '2014' })
    await savePackages(0, [supplement])
    const { registry, manager } = await boot()
    const key = spell.id + '@book'
    expect(registry.get('spells', spell.id)).toEqual(spell)
    expect(registry.get('spells', key).description).toBe('Versione alternativa')
    const { normalizeCharacter } = await import('../../src/lib/characterModel.js')
    const c = normalizeCharacter({ spellcasting: { spells: [{ name: spell.name, catalogId: key }] } })
    await manager.prepareToggle(0).save()
    const disabled = await boot()
    expect(disabled.registry.get('spells', key)).toBeNull()
    expect((await readPackages()).packages).toEqual([supplement])
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    expect(inspectCharacterCatalog(c).missing).toMatchObject([{ id: key, packageId: 'book' }])
    await disabled.manager.prepareToggle(0).save()
    const restored = await boot()
    expect(restored.registry.get('spells', key).description).toBe('Versione alternativa')
    expect(() => restored.manager.prepareImport(pack('bad', { rules: base.rules }, { supplement: true }))).toThrow()
  })
})
