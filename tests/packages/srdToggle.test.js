import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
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
