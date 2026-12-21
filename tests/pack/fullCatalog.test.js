import { isDeepStrictEqual } from 'node:util'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { privatePath, readJson } from '../../scripts/pack-files.mjs'
import { base, legacyIds } from '../../src/lib/data/bundledCatalog.js'
import { composeCatalog } from '../../src/lib/data/composeCatalog.js'
import { getDataRegistry } from '../../src/lib/data/dataRegistry.js'
import { canonicalSpellId } from '../../src/lib/data/spellIds.js'
import { boot } from '../packages/boot.js'

const pack = readJson(privatePath)
const expected = {
  ...pack.data,
  spells: pack.data.spells.map(spell => ({ ...spell, id: canonicalSpellId(spell.id) })),
}

const expectedAliases = structuredClone(pack.compatibility.legacyIds)
for (const [key, id] of Object.entries(expectedAliases.spells)) {
  expectedAliases.spells[key] = canonicalSpellId(id)
}

// Keep the contents of the private catalog out of assertion diffs.
function expectCatalog(actual, expected) {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort())
  for (const [collection, rows] of Object.entries(expected)) {
    expect(isDeepStrictEqual(actual[collection], rows), collection).toBe(true)
  }
}

describe('Pacchetto completo v2', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ricostruisce tutte le collezioni e il loro ordine su base vuota e su SRD', () => {
    const registry = getDataRegistry()
    expect(pack.manifest.id).toBe('phb-2024-it')
    expect(pack.data.subclasses.length).toBeGreaterThan(base.subclasses.length)
    expectCatalog(composeCatalog({}, [pack]), expected)
    expectCatalog(registry.catalog, expected)
    expectCatalog(registry.legacyIds, expectedAliases)
  })

  it('usa solo il manuale completo dopo aver disattivato l’SRD', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const initial = await boot()
    await initial.manager.prepareImport(pack).save()
    const installed = await boot()
    await (await installed.manager.prepareSrdToggle()).save()
    const standalone = await boot()
    expect(standalone.registry.books.map(book => book.id)).toEqual([pack.manifest.id])
    expectCatalog(standalone.registry.catalog, expected)
    expectCatalog(standalone.registry.legacyIds, expectedAliases)
    const { getRecord } = await import('../../src/lib/dataAccess.js')
    for (const [group, rows] of Object.entries({ ...base, ...base.equipment })) {
      if (!Array.isArray(rows)) continue
      for (const { id } of rows) {
        expect(getRecord(group, id + '@#srd')?.id, group + '/' + id).toBe(id + '@' + pack.manifest.id)
      }
    }
  })

  it('con il manuale disattivato collega all’SRD solo le voci condivise', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const initial = await boot()
    await initial.manager.prepareImport(pack).save()
    const installed = await boot()
    await installed.manager.prepareToggle(0).save()
    const { registry } = await boot()
    expect(registry.books.map(book => book.id)).toEqual(['#srd'])
    const { getRecord } = await import('../../src/lib/dataAccess.js')
    for (const [group, rows] of Object.entries({ ...expected, ...expected.equipment })) {
      if (!Array.isArray(rows)) continue
      for (const { id } of rows) {
        const linked = getRecord(group, id + '@' + pack.manifest.id)
        expect(linked === registry.get(group, id + '@#srd'), group).toBe(true)
      }
    }
  })

  it('riconosce i vecchi ID italiani e inglesi con e senza pacchetto', async () => {
    const changed = Object.entries(pack.compatibility.legacyIds.spells)
      .filter(([, id]) => canonicalSpellId(id) !== id)
    expect(changed).toHaveLength(17)
    const installed = getDataRegistry()
    vi.stubGlobal('indexedDB', new IDBFactory())
    const { registry } = await boot()
    const { migrateLegacyCharacter } = await import('../../src/lib/legacyMigration.js')
    for (const [italian, english] of changed) {
      const id = canonicalSpellId(english)
      expect(registry.get('spells', id)).toBeTruthy()
      expect(installed.provider('spells', id)?.packageId).toBe(pack.manifest.id)
      for (const old of [italian, english]) {
        const spell = { id: old, name: old, catalogId: old }
        const migrated = migrateLegacyCharacter({ spellcasting: { spells: [spell] } })
        expect(migrated.spellcasting.spells).toEqual([{ ...spell, catalogId: id }])
      }
      const original = pack.data.spells.find(spell => spell.id === english)
      const duplicate = { manifest: pack.manifest, data: { spells: [original, { ...original, id }] } }
      expect(() => composeCatalog(base, [duplicate])).toThrow('ID duplicato')
    }
  })

  it('ripristina la scheda dopo la rimozione e la reinstallazione tramite IndexedDB', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const initial = await boot()
    const extra = pack.data.subclasses.find(row => !initial.registry.get('subclasses', row.id))
    expect(extra).toBeDefined()
    await initial.manager.prepareImport(pack).save()

    const installed = await boot()
    expectCatalog(installed.registry.catalog, expected)
    const { normalizeCharacter } = await import('../../src/lib/characterModel.js')
    const sheet = normalizeCharacter({
      name: 'Aria',
      classes: [{ classId: extra.classId, level: 3, subclassId: extra.id }],
    })
    await installed.manager.prepareRemoval(0).save()

    const removed = await boot()
    expectCatalog(removed.registry.catalog, base)
    expectCatalog(removed.registry.legacyIds, legacyIds)
    const { inspectCharacterCatalog } = await import('../../src/lib/characterCatalog.js')
    const status = inspectCharacterCatalog(sheet)
    expect(status.blockLevelUp).toBe(true)
    expect(status.missing).toMatchObject([{ id: extra.id, packageId: pack.manifest.id }])
    const saved = JSON.stringify(sheet)
    await removed.manager.prepareImport(pack).save()

    const restored = await boot()
    expectCatalog(restored.registry.legacyIds, expectedAliases)
    const model = await import('../../src/lib/characterModel.js')
    const catalog = await import('../../src/lib/characterCatalog.js')
    const ready = model.normalizeCharacter(JSON.parse(saved))
    expect(ready.classes).toEqual(sheet.classes)
    expect(catalog.inspectCharacterCatalog(ready)).toMatchObject({ missing: [], blockLevelUp: false })
  })
})
