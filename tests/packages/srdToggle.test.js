import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import spells from '../../src/data/spells.json'
import { base } from '../../src/lib/data/bundledCatalog.js'
import { readPackages, savePackages, readCustom, saveCustom } from '../../src/lib/data/packageStorage.js'
import { emptyCustom } from '../../src/lib/customContent.js'
import { boot } from './boot.js'

const pack = (id, data) => ({
  manifest: { id, name: id, version: '1.0.0', language: 'it', ruleset: '2024', schemaVersion: 2 },
  data,
})
const complete = pack('manual', { ...base, conditions: [{ id: 'alternative', name: 'Alternativa' }] })
const partial = pack('extra', { traits: [{ id: 'light', name: 'Luce' }] })

describe('Built-in SRD switch', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
  afterEach(() => vi.unstubAllGlobals())

  it('deferisce i testi delle regole SRD senza perdere ID, alias o record già consultati', async () => {
    const { manager, registry } = await boot({ deferSpellText: true })
    const groups = ['features', 'subclassFeatures', 'subclasses', 'traits', 'feats', 'conditions', 'masteryRules']
    const samples = groups.map(group => {
      const { id, description } = base[group].find(row => row.description)
      const row = registry.get(group, id)
      const alias = registry.get(group, id + '@#srd')
      expect(row.description).toBeUndefined()
      expect(alias.description).toBeUndefined()
      return { group, id, description, row, alias }
    })
    const { FEATURES } = await import('../../src/lib/dataAccess.js')
    await manager.loadDetails()
    expect(FEATURES).toEqual(base.features)
    for (const { group, id, description, row, alias } of samples) {
      expect(registry.get(group, id)).toBe(row)
      expect(registry.get(group, id + '@#srd')).toBe(alias)
      expect(alias.description).toBe(description)
      expect(registry.catalog[group]).toEqual(base[group])
    }
  })

  it('loads all spell descriptions on demand without replacing Home records or their qualified aliases', async () => {
    const { manager, registry } = await boot({ deferSpellText: true })
    const first = registry.get('spells', spells[0].id)
    const alias = registry.get('spells', spells[0].id + '@#srd')
    expect(first.name).toBe(spells[0].name)
    expect(first.description).toBeUndefined()
    expect(alias.description).toBeUndefined()
    await Promise.all([manager.loadDetails(), manager.loadDetails()])
    expect(registry.catalog.spells).toEqual(spells)
    expect(registry.variants('spells')[0]).toBe(first)
    expect(registry.get('spells', spells[0].id + '@#srd')).toBe(alias)
    expect(alias.description).toBe(spells[0].description)
  })

  it('compares the complete descriptions when multiple books use the same spell ID', async () => {
    const alternate = { ...spells[0], description: 'Una variante' }
    await savePackages(0, [pack('extra', { spells: [alternate] })])
    const { manager, registry } = await boot({ deferSpellText: true })
    expect(registry.get('spells', alternate.id + '@#srd').description).toBe(spells[0].description)
    await manager.loadDetails()
    expect(registry.get('spells', alternate.id).description).toBe(alternate.description)
    expect(registry.origins('spells', alternate.id).map(source => source.id)).toEqual(['extra'])
  })

  it('defaults to the SRD and rejects incomplete or inactive alternatives before saving', async () => {
    const first = await boot()
    expect(first.manager.srdEnabled).toBe(true)
    await expect(first.manager.prepareSrdToggle()).rejects.toThrow()
    await savePackages(0, [partial, complete], ['manual'])
    const current = await boot()
    const before = await readPackages()
    await expect(current.manager.prepareSrdToggle()).rejects.toThrow(/Missing catalog/)
    expect(await readPackages()).toEqual(before)
    expect(current.registry.books.map(book => book.id)).toEqual(['#srd', 'extra'])
  })

  it('loads the legacy ID map without fetching the disabled SRD', async () => {
    await savePackages(0, [complete], ['#srd'])
    const load = vi.fn(() => ({ base }))
    vi.doMock('../../src/lib/data/bundledCatalog.js', load)
    try {
      const { registry, manager } = await boot()
      expect(registry.legacyIds.species.nano).toBe('dwarf')
      expect(load).not.toHaveBeenCalled()
      await manager.prepareSrdToggle()
      expect(load).toHaveBeenCalledOnce()
    } finally {
      vi.doUnmock('../../src/lib/data/bundledCatalog.js')
    }
  })

  it('removes SRD entries and source badges while preserving installed and custom data', async () => {
    const library = emptyCustom()
    library.data.traits.push({ id: 'note', name: 'Nota' })
    await saveCustom(0, library)
    await savePackages(0, [complete, partial], ['extra'])
    const original = await boot()
    const change = await original.manager.prepareSrdToggle()
    expect((await readPackages()).disabled).toEqual(['extra'])
    await change.save()
    const { registry, manager } = await boot()
    expect(manager.srdEnabled).toBe(false)
    expect(registry.books.map(book => book.id)).toEqual(['manual'])
    expect(registry.catalog.conditions).toEqual(complete.data.conditions)
    expect(registry.get('weapons', 'dagger@#srd')).toBeNull()
    expect(registry.origins('weapons', 'dagger').map(book => book.id)).toEqual(['manual'])
    expect(registry.pinnedId('weapons', 'dagger')).toBe('dagger@manual')
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    const c = { attacks: [{ weaponId: 'dagger@#srd', name: 'Pugnale' }] }
    expect(inspectCharacterCatalog(c).missing).toMatchObject([{ packageName: 'SRD 5.2.1', id: 'dagger@#srd' }])
    await (await manager.prepareSrdToggle()).save()
    const restored = await boot()
    expect(restored.manager.srdEnabled).toBe(true)
    expect(restored.registry.get('weapons', 'dagger@#srd')).toBeTruthy()
    expect((await import('../../src/lib/characterCatalog.js')).inspectCharacterCatalog(c).missing).toEqual([])
    expect(await readPackages()).toMatchObject({ packages: [complete, partial], disabled: ['extra'] })
    expect((await readCustom()).library).toEqual(library)
  })

  it('checks the combined active books on each change, including replacements', async () => {
    const { spells, ...other } = complete.data
    await savePackages(0, [pack('core', other), pack('magic', { spells })])
    const combined = await boot()
    await (await combined.manager.prepareSrdToggle()).save()
    const { manager } = await boot()
    expect(manager.srdEnabled).toBe(false)
    expect(() => manager.prepareRemoval(0)).toThrow()
    expect(() => manager.prepareToggle(1)).toThrow()
    expect(() => manager.prepareImport(pack('magic', partial.data))).toThrow()
    await manager.prepareImport(partial).save()
    const updated = await boot()
    expect(updated.registry.books.map(book => book.id)).toEqual(['core', 'magic', 'extra'])
    expect(updated.registry.get('traits', 'light')).toBeTruthy()
  })

  it('links SRD weapons to the active PHB across the sheet and restores the original links', async () => {
    const phb = pack('phb-2024-it', base)
    const dagger = base.equipment.weapons.find(row => row.id === 'dagger')
    const other = pack('other', { equipment: { weapons: [{ ...dagger, damage: '3d8' }] } })
    const original = 'dagger@#srd'
    const target = 'dagger@phb-2024-it'
    await savePackages(0, [phb, other])
    const installed = await boot()
    const { normalizeCharacter } = await import('../../src/lib/characterModel.js')
    const sheet = normalizeCharacter({
      attacks: [{ id: 'hit', weaponId: original, name: dagger.name, notes: 'Inciso', proficient: true, extraBonus: 2 }],
      equipment: [{ id: 'gear', ref: original, name: dagger.name, qty: 2, equipped: true }],
      weaponMasteries: [original],
    })
    expect(sheet.meta.catalogRefs['weapons/' + original].packageId).toBe('#srd')
    await (await installed.manager.prepareSrdToggle()).save()

    const { manager, registry } = await boot()
    const { getWeapon, findItem } = await import('../../src/lib/dataAccess.js')
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    const { exportSheet } = await import('../../src/lib/characterTransfer.js')
    const { combatEquipment } = await import('../../src/lib/combatEquipment.js')
    const { selectedSources, referenceKey } = await import('../../src/lib/catalogChoices.js')
    const { buildReferenceEntries } = await import('../../src/lib/reference.js')

    expect(registry.get('weapons', original)).toBeNull()
    expect(getWeapon(original)).toBe(registry.get('weapons', target))
    expect(findItem(original)).toMatchObject({ id: target, damage: dagger.damage })
    expect(getWeapon('dagger').damage).toBe('3d8')
    expect(selectedSources('weapon', original).map(book => book.id)).toEqual([phb.manifest.id])
    const entry = buildReferenceEntries().find(row => row.id === referenceKey('weapon', original))
    expect(entry.sources.map(book => book.id)).toEqual([phb.manifest.id])
    expect(inspectCharacterCatalog(sheet)).toMatchObject({ missing: [], holdArmorClass: false })
    const saved = exportSheet(sheet, emptyCustom(), 'SRD')
    expect(saved.attacks).toEqual(sheet.attacks)
    expect(saved.equipment).toEqual(sheet.equipment)
    expect(saved.weaponMasteries).toEqual([original])
    expect(saved.meta.catalogRefs['weapons/' + original].packageId).toBe(phb.manifest.id)
    expect(saved.meta.catalogRefs['equipment/' + original]).toMatchObject({ collection: 'weapons', packageId: phb.manifest.id })
    // A freshly added PHB item and the old SRD attack must use one profile.
    const mixed = { ...saved, equipment: [{ ...saved.equipment[0], ref: target }] }
    expect(combatEquipment(mixed).ready).toMatchObject([{ attack: { id: 'hit' }, weapon: { id: target }, qty: 2 }])

    await (await manager.prepareSrdToggle()).save()
    await boot()
    const restored = (await import('../../src/lib/characterModel.js')).normalizeCharacter(JSON.parse(JSON.stringify(saved)))
    expect(restored.meta.catalogRefs['equipment/' + original].packageId).toBe('#srd')
    expect(restored.attacks).toEqual(sheet.attacks)
    expect((await import('../../src/lib/dataAccess.js')).getWeapon(original).id).toBe(original)
  })

  it('resolves all sheet collections, including options, without changing choices or spent uses', async () => {
    const phb = pack('phb-2024-it', base)
    await savePackages(0, [phb])
    const { manager } = await boot()
    const { normalizeCharacter } = await import('../../src/lib/characterModel.js')
    const original = normalizeCharacter({
      classes: [{ classId: 'fighter@#srd', level: 3, subclassId: 'champion@#srd' }],
      speciesId: 'elf@#srd', speciesChoices: { elf__elven_lineage: 'high_elf' },
      backgroundId: 'sage@#srd', conditions: ['prone@#srd'],
      skillProfSources: { 'history@#srd': [{ level: 1, source: 'background:sage@#srd' }] },
      toolProficiencies: ['musical_instrument@#srd:lute'],
      features: [
        { id: 'alert@#srd', source: 'feat:alert@#srd' },
        { id: 'elf__elven_lineage@#srd', source: 'species:elf@#srd' },
        { id: 'second_wind@#srd', source: 'class:fighter@#srd', level: 1 },
        { id: 'champion__improved_critical@#srd', source: 'subclass:champion@#srd', level: 3 },
      ],
      featureChoices: { 'fighting_style@#srd': ['archery@#srd'] },
      resources: { 'second_wind@#srd': { used: 1 } },
      equipment: [
        { id: 'shield', ref: 'shield@#srd', equipped: true, qty: 1, notes: 'Inciso' },
        { id: 'gear', ref: 'acid@#srd', qty: 2 },
        { id: 'tool', ref: 'alchemists_supplies@#srd' },
      ],
      spellcasting: { spells: [{ id: 'magic', catalogId: 'shield@#srd', prepared: true, name: 'Scudo' }] },
    })
    await (await manager.prepareSrdToggle()).save()
    const { manager: disabled } = await boot()
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    const { calculateCharacterArmorClass } = await import('../../src/lib/armorClass.js')
    const { exportSheet } = await import('../../src/lib/characterTransfer.js')
    const { getCharacterResourcePools } = await import('../../src/lib/resources.js')
    const status = inspectCharacterCatalog(original)
    expect(status).toMatchObject({ missing: [], holdArmorClass: false, blockLevelUp: false })
    expect(Object.keys(status.refs)).toEqual(Object.keys(original.meta.catalogRefs))
    for (const [key, ref] of Object.entries(status.refs)) {
      expect(ref.packageId, key).toBe(phb.manifest.id)
    }
    expect(status.refs['equipment/shield@#srd'].collection).toBe('armor')
    expect(status.refs['feature/alert@#srd'].collection).toBe('feats')
    expect(status.refs['tools/musical_instrument@#srd:lute'].name).toContain('Liuto')
    expect(calculateCharacterArmorClass(original)).toBe(12)
    expect(getCharacterResourcePools(original)).toContainEqual(expect.objectContaining({ id: 'second_wind@#srd', total: 2 }))
    const json = exportSheet(original, emptyCustom(), 'SRD')
    for (const key of ['equipment', 'spellcasting', 'features', 'speciesChoices', 'featureChoices', 'resources']) {
      expect(json[key]).toEqual(original[key])
    }
    await (await disabled.prepareSrdToggle()).save()
    await boot()
    const restored = (await import('../../src/lib/characterModel.js')).normalizeCharacter(JSON.parse(JSON.stringify(json)))
    expect(restored.meta.catalogRefs).toEqual(original.meta.catalogRefs)
  })

  it.each([
    ['#srd', 'phb-2024-it'],
    ['phb-2024-it', '#srd'],
  ])('links %s to %s even with another version of the same ID', async (inactive, active) => {
    const savedId = id => id + '@' + inactive
    const spell = base.spells.find(row => row.id === 'shield')
    const fighter = base.classes.find(row => row.id === 'fighter')
    const wind = base.features.find(row => row.id === 'second_wind')
    const other = pack('other', {
      spells: [{ ...spell, name: 'Variante' }],
      classes: [{ ...fighter, name: 'Classe alternativa' }],
      features: [{ ...wind, name: 'Privilegio alternativo' }],
    })
    await savePackages(0, [pack('phb-2024-it', base), other], [inactive])
    await boot()
    const { findSpell, visibleId, SPELLS } = await import('../../src/lib/dataAccess.js')
    const { referenceSources } = await import('../../src/lib/catalogChoices.js')
    const { buildReferenceEntries } = await import('../../src/lib/reference.js')
    const { manualPage } = await import('../../src/components/ui/manual.js')
    const { featureGroups } = await import('../../src/lib/sheetFeatures.js')
    const index = new Map(buildReferenceEntries(SPELLS).map(entry => [entry.id, entry]))
    expect(findSpell('shield').name).toBe('Variante')
    expect(findSpell(savedId('shield')).name).toBe(spell.name)
    expect(visibleId('spells', 'shield@#srd')).toBe(visibleId('spells', 'shield@phb-2024-it'))
    for (const owner of [savedId('fighter'), 'fighter@other']) {
      const [chapter] = featureGroups({
        classes: [{ classId: owner, level: 1 }], featureChoices: {},
        features: [{ id: savedId('second_wind'), source: 'class:' + owner, level: 1 }],
      }, index, key => key)
      const ref = chapter.items[0].reference
      expect(ref.type).toBe(owner === savedId('fighter') ? 'class' : 'classFeature')
      expect(referenceSources(ref).map(book => book.id)).toEqual([active])
    }
    for (const [type, id] of [
      ['spell', 'shield'], ['armor', 'shield'], ['weapon', 'dagger'], ['feat', 'alert'], ['trait', 'darkvision'],
      ['background', 'sage'], ['class', 'fighter'], ['subclass', 'champion'],
      ['classFeature', 'second_wind'], ['subclassFeature', 'champion__improved_critical'],
      ['species', 'elf'], ['condition', 'prone'], ['tool', 'musical_instrument'],
      ['rule', 'property-finesse'], ['rule', 'nick'], ['gear', 'acid'],
    ]) {
      const ref = { type, id: savedId(id) }
      const page = manualPage(index, ref)
      expect(page, type).toBeTruthy()
      expect(manualPage(index, type + ':' + ref.id)).toEqual(page)
      expect(index.get(page.key).type).toBe(type)
      expect(referenceSources(ref).map(book => book.id), type).toEqual([active])
    }
  })

  it('preserves PHB links on export and only reports exclusive entries while the PHB is off', async () => {
    const spell = base.spells.find(row => row.id === 'shield')
    const phb = pack('phb-2024-it', { spells: [
      { ...spell, name: 'Edizione del manuale' }, { ...spell, id: 'exclusive' },
    ], equipment: { armor: base.equipment.armor } })
    await savePackages(0, [phb])
    const installed = await boot()
    const { normalizeCharacter } = await import('../../src/lib/characterModel.js')
    const original = normalizeCharacter({
      equipment: [{ id: 'gear', ref: 'shield@phb-2024-it', equipped: true, qty: 1, notes: 'Inciso' }],
      spellcasting: { spells: [
        { id: 'first', catalogId: 'shield@phb-2024-it', prepared: true },
        { id: 'second', catalogId: 'exclusive@phb-2024-it', prepared: false },
      ] },
    })
    expect(original.meta.catalogRefs['spells/shield@phb-2024-it'].packageId).toBe(phb.manifest.id)
    await installed.manager.prepareToggle(0).save()
    const disabled = await boot()
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    const { exportSheet } = await import('../../src/lib/characterTransfer.js')
    const { findSpell } = await import('../../src/lib/dataAccess.js')
    const status = inspectCharacterCatalog(original)
    expect(status.missing).toMatchObject([{ id: 'exclusive@phb-2024-it', packageId: phb.manifest.id }])
    expect(status.holdArmorClass).toBe(false)
    expect(status.blockLevelUp).toBe(false)
    expect(findSpell('shield@phb-2024-it').name).toBe(spell.name)
    expect(findSpell('shield@other')).toBeNull()
    const exported = exportSheet(original, emptyCustom(), 'SRD')
    expect(exported.meta.catalogRefs['spells/shield@phb-2024-it'].packageId).toBe('#srd')
    expect(exported.meta.catalogRefs['equipment/shield@phb-2024-it'].packageId).toBe('#srd')
    expect(exported.equipment).toEqual(original.equipment)
    expect(exported.spellcasting).toEqual(original.spellcasting)
    await disabled.manager.prepareToggle(0).save()
    await boot()
    const restored = (await import('../../src/lib/characterModel.js')).normalizeCharacter(JSON.parse(JSON.stringify(exported)))
    expect(restored.meta.catalogRefs).toEqual(original.meta.catalogRefs)
    expect((await import('../../src/lib/characterCatalog.js')).inspectCharacterCatalog(restored).missing).toEqual([])
  })

  it('does not redirect namesakes, other editions, different collections or personal copies', async () => {
    const dagger = base.equipment.weapons.find(row => row.id === 'dagger')
    const extra = pack('extra', { equipment: { weapons: [{ ...dagger, id: 'other_dagger' }] } })
    // The PHB still has the armor, while only a different book supplies the spell.
    const spell = base.spells.find(row => row.id === 'shield')
    extra.data.spells = [spell]
    const phb = pack('phb-2024-it', { ...base, spells: base.spells.filter(row => row !== spell) })
    await savePackages(0, [phb, extra], ['#srd'])
    await boot()
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    const { attackWeapon } = await import('../../src/lib/attackDetails.js')
    const copy = { custom: true, baseWeaponId: 'dagger@#srd', name: dagger.name }
    expect(attackWeapon(copy)).toBeNull()
    const { missing } = inspectCharacterCatalog({
      attacks: [copy, { weaponId: 'other_dagger@#srd', name: dagger.name }, { weaponId: 'dagger@absent' }],
      equipment: [{ ref: 'shield@#srd' }],
      spellcasting: { spells: [{ catalogId: 'shield@#srd' }] },
    })
    expect(missing.map(row => row.id)).toEqual([
      'shield@#srd', 'other_dagger@#srd', 'dagger@absent',
    ])
    expect(missing[0]).toMatchObject({ group: 'spells', packageId: '#srd' })
  })

  it.each(['prepareToggle', 'prepareRemoval', 'prepareReset'])('restores the SRD on the last book change via %s', async method => {
    await savePackages(0, [complete], ['#srd'])
    const { manager } = await boot()
    const change = manager[method](0)
    expect(change.restoreSrd).toBe(true)
    await change.save()
    const next = await boot()
    expect(next.manager.srdEnabled).toBe(true)
    expect(next.registry.books.map(book => book.id)).toEqual(['#srd'])
    expect(next.registry.catalog.conditions).toEqual(base.conditions)
    expect(next.manager.disabled.has('#srd')).toBe(false)
  })

  it('recovers on the bundled catalog without deleting an incompatible installed book', async () => {
    await savePackages(0, [partial], ['#srd'])
    const fallback = await boot()
    expect(fallback.manager.problem).toBe('inactive')
    expect(fallback.manager.srdEnabled).toBe(true)
    expect(fallback.registry.books.map(book => book.id)).toEqual(['#srd'])
    expect((await readPackages()).packages).toEqual([partial])
    await fallback.manager.prepareImport(complete).save()
    expect((await boot()).manager.problem).toBeUndefined()
  })
})
