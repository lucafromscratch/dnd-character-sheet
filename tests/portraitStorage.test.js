import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { get } from 'svelte/store'
import { exportSheet } from '../src/lib/characterTransfer.js'
import { emptyCustom } from '../src/lib/customContent.js'
import { archiveRows, changeArchive } from '../src/stores/archive.js'
import { readOriginal } from '../src/lib/portraitStorage.js'
import { isPortrait, isPortraitOriginal } from '../src/lib/portrait.js'

const crop = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
// Simulate a JPEG larger than the localStorage budget for a single avatar.
const original = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(120000)
const frame = { x: 0.51, y: 0.26, zoom: 2.45 }
let store

describe('Originale e ritaglio del personaggio', () => {
  beforeEach(async () => {
    const data = new Map()
    vi.stubGlobal('localStorage', {
      getItem: key => data.get(key),
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key),
    })
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('window', new EventTarget())
    store = await import('../src/stores/character.js')
    store.createBlankCharacter()
  })

  afterEach(async () => {
    await store.closeCharacter()
    vi.unstubAllGlobals()
  })

  it('riapre la foto dai recenti, conserva lo zoom in JSON e rimuove i file inutilizzati', async () => {
    expect(isPortrait(original)).toBe(false)
    expect(isPortraitOriginal(original)).toBe(true)
    expect(await store.savePortrait(crop, original, frame)).toBe(true)
    const [recent] = get(store.recentCharacters)
    expect(recent.portrait).toBe(crop)
    expect(recent).not.toHaveProperty('portraitOriginal')
    expect(localStorage.getItem('dnd-character-sheet.character.v1')).toBeUndefined()
    expect(await readOriginal(recent.portraitKey)).toBe(original)
    await store.closeCharacter()
    await store.openRecentCharacter(recent)
    expect(get(store.character)).toMatchObject({ portrait: crop, portraitOriginal: original, portraitFrame: frame })
    const zoomed = { ...frame, zoom: 3 }
    await store.savePortrait(crop, original, zoomed)
    expect(get(store.character).portraitKey).toBe(recent.portraitKey)
    const backup = exportSheet(get(store.character), emptyCustom(), 'SRD')
    expect(backup).not.toHaveProperty('portraitKey')
    await store.importCharacterJson(JSON.stringify(backup), () => 'replace')
    const saved = get(store.character)
    expect(saved).toMatchObject({ portrait: crop, portraitOriginal: original, portraitFrame: zoomed })
    const previous = get(archiveRows).find(row => row.trashedAt)
    expect(previous.sheet.portraitKey).toBe(recent.portraitKey)
    expect(await readOriginal(recent.portraitKey)).toBe(original)
    await changeArchive(previous, 'delete')
    expect(await readOriginal(recent.portraitKey)).toBeUndefined()
    expect(await readOriginal(saved.portraitKey)).toBe(original)
    await store.savePortrait('')
    expect(await readOriginal(saved.portraitKey)).toBeUndefined()
    expect(get(store.character)).toMatchObject({ portrait: '', portraitOriginal: '', portraitFrame: null })
  })

  it('non risolve chiavi locali né indirizzi esterni da una scheda importata', async () => {
    await store.importCharacterJson(JSON.stringify({
      portrait: crop, portraitOriginal: 'https://example.org/a.jpg', portraitKey: 'foreign', portraitFrame: frame,
    }))
    const c = get(store.character)
    expect(c).not.toHaveProperty('portraitKey')
    expect(c).toMatchObject({ portrait: crop, portraitOriginal: '', portraitFrame: null })
  })
})
