import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { draftWriter, listDrafts, removeDraft } from '../src/lib/editorDrafts.js'
import { wizardDraft, wizardState } from '../src/components/wizard/wizardState.js'
import { createDraft, autofillDraft, STEPS } from '../src/lib/characterBuilder.js'
import { SPELLS } from '../src/lib/dataAccess.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { fitBackground } from '../src/lib/mapImage.js'
import { listMaps, MapConflict, saveMap } from '../src/lib/mapLibrary.js'

const storage = new Map()
const quota = () => { throw new DOMException('Full', 'QuotaExceededError') }
beforeEach(() => {
  storage.clear()
  vi.stubGlobal('localStorage', {
    get length() { return storage.size },
    key: i => [...storage.keys()][i],
    removeItem: key => storage.delete(key),
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  })
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Bozze locali', () => {
  it('riprende livello, incantesimi e passaggi visitati con la libreria corrente', async () => {
    const draft = autofillDraft({ ...createDraft(), speciesId: 'dwarf', classId: 'wizard', level: 8, backgroundId: 'soldier' }, SPELLS)
    const writer = draftWriter('wizard', null, vi.fn())
    writer.update({ draft, step: 'class', visited: STEPS })
    writer.update({ draft, step: 'abilities', visited: STEPS })
    await writer.update({ draft, step: 'spells', visited: STEPS })
    const { rows } = await listDrafts('wizard')
    expect(rows).toHaveLength(1)
    const library = [{ id: 'new', name: 'Nuovo talento' }]
    const resumed = wizardDraft(rows[0], library)
    expect(resumed).toEqual({ draft: { ...draft, libraryFeats: library }, step: 'spells', visited: STEPS })
    expect(wizardState(resumed.draft, resumed.step, resumed.visited).reachable).toContain('review')
    expect(() => wizardDraft({ ...rows[0], version: 3 }, library)).toThrow()
    expect(() => wizardDraft({ ...rows[0], value: { ...rows[0].value, step: 'unknown' } }, library)).toThrow()
    await writer.discard()
    expect((await listDrafts('wizard')).rows).toEqual([])
  })

  it('salva l’ultima modifica alla chiusura prima del commit senza raddoppiare la bozza', async () => {
    const writer = draftWriter('wizard', null, vi.fn())
    writer.update({ name: 'N' })
    writer.update({ name: 'Nora' })
    writer.suspend()
    const [key, raw] = [...storage][0]
    await writer.flush()
    storage.set(key, raw)
    expect((await listDrafts('wizard')).rows.map(r => r.value.name)).toEqual(['Nora'])
    expect(storage.size).toBe(0)
  })

  it('conserva le bozze indipendenti e impedisce la cancellazione da una finestra obsoleta', async () => {
    const a = draftWriter('wizard', null, vi.fn())
    await a.update({ name: 'Inizio' })
    const [old] = (await listDrafts('wizard')).rows
    const b = draftWriter('wizard', old, vi.fn())
    await Promise.all([a.update({ name: 'Prima' }), b.update({ name: 'Seconda' })])
    expect(await removeDraft('wizard', old)).toBe(false)
    expect((await listDrafts('wizard')).rows.map(r => r.value.name).sort()).toEqual(['Prima', 'Seconda'])
    await b.discard()
    expect((await listDrafts('wizard')).rows[0].value.name).toBe('Prima')
  })

  it('mantiene l’ultima versione su disco e il recupero di emergenza se manca spazio', async () => {
    const status = vi.fn()
    const writer = draftWriter('map', null, status)
    await writer.update({ name: 'Prima' })
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(quota)
    expect(await writer.update({ name: 'Ultima' })).toBe(false)
    expect(status).toHaveBeenLastCalledWith('quota')
    writer.suspend()
    const result = await listDrafts('map')
    expect(result.failed).toBe(true)
    expect(result.rows[0].value.name).toBe('Prima')
    expect(storage.size).toBe(1)
    spy.mockRestore()
    expect((await listDrafts('map')).rows.map(r => r.value.name)).toEqual(['Ultima'])
    expect(storage.size).toBe(0)
  })

  it('avvisa prima di uscire se fallisce anche la copia di emergenza e permette di riprovare', async () => {
    const writer = draftWriter('wizard', null, vi.fn())
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(quota)
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(quota)
    await writer.update({ name: 'Da salvare' })
    const event = { type: 'beforeunload', preventDefault: vi.fn() }
    writer.suspend(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(await writer.flush()).toBe(true)
    expect((await listDrafts('wizard')).rows[0].value.name).toBe('Da salvare')
  })

  it('riprende la mappa con sfondo e revisione iniziale senza sovrascrivere una modifica concorrente', async () => {
    const original = await saveMap({ ...newGrid(), name: 'Mappa' })
    const writer = draftWriter('map', null, vi.fn())
    const background = fitBackground({ src: 'data:image/webp;base64,UklGRg==', ratio: 2 }, 25, 25)
    const grid = { ...original.grid, background, tiles: { 3: 'wall' } }
    await writer.update({ name: 'Bozza', grid, original: { id: original.id, revision: original.revision } })
    await saveMap({ ...original.grid, name: 'Altra finestra' }, original)
    const [row] = (await listDrafts('map')).rows
    expect(row.value.grid).toEqual(grid)
    await expect(saveMap(row.value.grid, row.value.original)).rejects.toBeInstanceOf(MapConflict)
    expect((await listMaps())[0].grid.name).toBe('Altra finestra')
    expect((await listDrafts('map')).rows).toHaveLength(1)
    await writer.update(null)
    expect((await listDrafts('map')).rows).toEqual([])
  })
})
