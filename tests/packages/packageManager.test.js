import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { normalizeCharacter } from '../../src/lib/characterModel.js'
import { legacyIds } from '../../src/lib/data/bundledCatalog.js'
import { readPackages, savePackages, PackageConflictError } from '../../src/lib/data/packageStorage.js'
import { boot } from './boot.js'

const pack = (id, name, data = { conditions: [{ id: 'testing', name }] }) => ({
  manifest: { id, name, version: '1.0.0', language: 'it', ruleset: '2024', schemaVersion: 2 },
  data,
})

describe('Local package installation', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
  afterEach(() => vi.unstubAllGlobals())

  it('keeps package contents out of character imports and exports', () => {
    expect(normalizeCharacter(pack('test', 'Prova'))).toBeNull()
    expect(normalizeCharacter({ name: 'Aria' }).name).toBe('Aria')
  })

  it('only writes after confirmation and only changes the catalog on reload', async () => {
    const { manager, registry } = await boot()
    expect(manager.problem).toBeUndefined()
    expect(manager.manifests).toEqual([])
    const first = pack('first', 'Prima voce')
    first.compatibility = { legacyIds: { ...legacyIds, species: { nano: 'elf' } } }
    const change = manager.prepareImport(first)
    expect(change.previous).toBeNull()
    expect((await readPackages()).packages).toEqual([])
    await change.save()
    expect(registry.get('conditions', 'testing')).toBeNull()
    const loaded = await boot()
    expect(loaded.registry.get('conditions', 'testing').name).toBe('Prima voce')
    expect(loaded.registry.legacyIds.species.nano).toBe('dwarf')
    expect(loaded.manager.manifests).toEqual([{ id: 'first', name: 'Prima voce', version: '1.0.0' }])
  })

  it('preserves priority on replacement, then restores the previous overlay on removal', async () => {
    await savePackages(0, [pack('z', 'Primo'), pack('a', 'Ultimo')])
    const { manager } = await boot()
    const change = manager.prepareImport(pack('z', 'Aggiornato'))
    expect(change.previous.name).toBe('Primo')
    await change.save()
    const updated = await boot()
    expect(updated.manager.manifests.map(m => m.id)).toEqual(['z', 'a'])
    expect(updated.registry.get('conditions', 'testing').name).toBe('Ultimo')
    await updated.manager.prepareRemoval(1).save()
    const remaining = await boot()
    expect(remaining.registry.get('conditions', 'testing').name).toBe('Aggiornato')
    await remaining.manager.prepareRemoval(0).save()
    expect((await boot()).registry.get('conditions', 'testing')).toBeNull()
  })

  it('refuses invalid imports or changes that would break a dependent package', async () => {
    const provider = pack('provider', 'Fonte', { traits: [{ id: 'extra', name: 'Tratto' }] })
    const extra = pack('dependent', 'Specie', { species: [{
      id: 'example', name: 'Esempio', size: 'Media', speed: 30, creatureType: 'Umanoide', traits: ['extra'],
    }] })
    await savePackages(0, [provider])
    const first = await boot()
    await first.manager.prepareImport(extra).save()
    const { manager } = await boot()
    const original = await readPackages()
    expect(() => manager.prepareImport({ data: {} })).toThrow(/manifest/)
    expect(() => manager.prepareImport(pack('provider', 'Versione incompleta'))).toThrow(/traits\/extra/)
    expect(() => manager.prepareRemoval(0)).toThrow(/traits\/extra/)
    expect(await readPackages()).toEqual(original)
    await manager.prepareRemoval(1).save()
    expect((await readPackages()).packages).toEqual([provider])
  })

  it('starts on the base without losing incompatible files and allows repair', async () => {
    const old = pack('old', 'Vecchio')
    old.manifest.schemaVersion = 1
    await savePackages(0, [pack('valid', 'Valido'), old])
    const { manager, registry } = await boot()
    expect(manager.problem).toBe('inactive')
    expect(manager.details).toContain('schemaVersion')
    expect(registry.get('conditions', 'testing')).toBeNull()
    expect((await readPackages()).packages[1]).toEqual(old)
    await manager.prepareRemoval(1).save()
    const repaired = await boot()
    expect(repaired.manager.problem).toBeUndefined()
    expect(repaired.registry.get('conditions', 'testing').name).toBe('Valido')
  })

  it('can recover when multiple saved manifests cannot be parsed', async () => {
    await savePackages(0, [null, { manifest: { name: {} } }])
    const { manager } = await boot()
    expect(manager.problem).toBe('inactive')
    expect(manager.manifests[1].name).toBe('')
    await manager.prepareReset().save()
    expect((await readPackages()).packages).toEqual([])
  })

  it('keeps the built-in catalog available if IndexedDB is disabled', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const { manager, registry } = await boot()
    expect(manager.problem).toBe('storageUnavailable')
    expect(registry.get('classes', 'fighter')).toBeTruthy()
    expect(() => manager.prepareImport(pack('test', 'Prova'))).toThrow(/storage unavailable/)
  })

  it('commits only one of two concurrent changes based on the same revision', async () => {
    const writes = await Promise.allSettled([
      savePackages(0, [pack('one', 'Uno')]),
      savePackages(0, [pack('two', 'Due')]),
    ])
    expect(writes.filter(w => w.status === 'fulfilled')).toHaveLength(1)
    expect(writes.find(w => w.status === 'rejected').reason).toBeInstanceOf(PackageConflictError)
    const snapshot = await readPackages()
    expect(snapshot.revision).toBe(1)
    expect(snapshot.packages).toHaveLength(1)
    expect(snapshot.packages[0].manifest.id).toBe(writes[0].status === 'fulfilled' ? 'one' : 'two')
  })

  it('rolls back a failed write and keeps the previous revision', async () => {
    const saved = [pack('saved', 'Salvato')]
    await savePackages(0, saved)
    await expect(savePackages(1, [() => {}])).rejects.toMatchObject({ name: 'DataCloneError' })
    expect(await readPackages()).toEqual({ revision: 1, packages: saved })
  })
})
