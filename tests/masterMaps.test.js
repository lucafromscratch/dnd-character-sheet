import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { cellAt, cellName, expandGrid, gridPaths, markerCell, newGrid, normalizeGrid, rows } from '../src/lib/battleGrid.js'
import { drawTerrain, pointerCell, resizeMap, strokeCells, suggestedSize } from '../src/lib/mapEditor.js'
import { fitBackground, importMapImage, validBackground } from '../src/lib/mapImage.js'
import {
  addMasterCopies, deleteMap, encounters, listMapCards, listMaps, mapForCard, MapConflict,
  masterOverview, previewGrid, saveMap,
} from '../src/lib/mapLibrary.js'
import { newEncounter } from '../src/lib/encounter.js'
import { read, transaction } from '../src/lib/data/browserStorage.js'
import { targetLine } from '../src/lib/gridAttacks.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { canUndoCombat, combatChange, combatPatch } from '../src/lib/combat.js'

const image = { src: 'data:image/webp;base64,UklGRg==', ratio: 2 }
const map = () => ({ ...newGrid(10, 7), name: 'Il ponte', background: fitBackground(image, 10, 7) })

describe('Editor del Master', () => {
  it('conserva griglie quadrate precedenti e controlla i bordi rettangolari', () => {
    const grid = newGrid(5, 55)
    expect(normalizeGrid(newGrid())).toEqual(newGrid())
    expect(rows(grid)).toBe(55)
    expect(cellName(grid, grid.actor)).toBe('C28')
    expect(cellAt(grid, 4, 54)).toBe(274)
    expect(cellAt(grid, 5, 0)).toBeNull()
    expect(newGrid(4, 10)).toBeNull()
    expect(newGrid(10, 56)).toBeNull()
    expect(normalizeGrid({ ...grid, height: 6.1 })).toBeNull()
    expect(normalizeGrid({ ...grid, actor: 275 })).toBeNull()
    expect(expandGrid(grid)).toBeNull()
    const frame = { left: 100, top: 50, width: 50, height: 550 }
    expect(pointerCell(grid, frame, 149, 599)).toBe(274)
    expect(pointerCell(grid, frame, 150, 599)).toBeNull()
    expect(pointerCell(grid, frame, 149, 600)).toBeNull()
  })

  it('interpola i tratti rapidi e disegna anche da destra verso sinistra', () => {
    const grid = map()
    expect(strokeCells(grid, 0, 5, 'pen')).toEqual([0, 1, 2, 3, 4, 5])
    expect(strokeCells(grid, 33, 0, 'line')).toEqual([33, 22, 11, 0])
    expect(strokeCells(grid, 22, 0, 'rectangle')).toEqual([0, 1, 2, 10, 12, 20, 21, 22])
    expect(strokeCells(grid, 22, 0, 'fill')).toEqual([0, 1, 2, 10, 11, 12, 20, 21, 22])
    expect(strokeCells(grid, 0, 70, 'line')).toEqual([])
  })

  it('protegge la partenza e cancella solo il terreno', () => {
    const grid = map()
    const painted = drawTerrain(grid, [0, 1, grid.actor, 70], 'door')
    expect(grid.tiles).toEqual({})
    expect(painted.tiles).toEqual({ 0: 'door', 1: 'door' })
    expect(drawTerrain(painted, [0], 'spawn')).toBe(painted)
    const erased = drawTerrain(painted, [0], 'floor')
    expect(erased.background).toBe(grid.background)
    expect(erased.tiles).toEqual({ 1: 'door' })
    expect(drawTerrain(erased, [0], 'spawn').actor).toBe(0)
    expect(drawTerrain(grid, [0], 'unknown')).toBe(grid)
  })

  it('ridimensiona dall’angolo superiore sinistro, evita una partenza occupata e non ritaglia tutto su muri', () => {
    const grid = drawTerrain(map(), [0, 22, 44, 69], 'wall')
    const small = resizeMap(grid, 5, 5)
    expect(small.tiles).toEqual({ 0: 'wall', 12: 'wall', 24: 'wall' })
    expect(small.actor).toBe(1)
    expect(small.background).toEqual(fitBackground(image, 5, 5))
    expect(resizeMap(drawTerrain(grid, strokeCells(grid, 0, 44, 'fill'), 'wall'), 5, 5)).toBeNull()
    const wide = resizeMap(grid, 14, 8)
    expect(cellName(wide, wide.actor)).toBe(cellName(grid, grid.actor))
    expect(wide.tiles[cellAt(wide, 9, 6)]).toBe('wall')
  })

  it('allinea lo sfondo alla griglia e preserva l’inquadratura quando si estende lo scontro', () => {
    expect(suggestedSize(2)).toEqual({ width: 25, height: 13 })
    expect(suggestedSize(.1)).toEqual({ width: 5, height: 25 })
    expect(map().background).toMatchObject({ width: 10, height: 5, x: 0, y: 1 })
    expect(fitBackground(image, 10, 7, true)).toMatchObject({ width: 10, height: 7, x: 0, y: 0 })
    const expanded = expandGrid(map())
    expect(expanded).toMatchObject({ size: 20, height: 17, background: { x: 5, y: 6, height: 5, width: 10 } })
    expect(normalizeGrid(expanded)).toEqual(expanded)
  })

  it('scarta immagini remote, vettoriali, troppo grandi o con dimensioni non valide', async () => {
    for (const change of [{ src: 'https://example.org/bg.jpg' }, { src: 'data:image/svg+xml;base64,AAAA' },
      { src: 'data:image/png;base64,AAAA' }, { opacity: 1.1 }, { x: Infinity }, { height: 0 }]) {
      const background = { ...map().background, ...change }
      expect(validBackground(background)).toBeNull()
      expect(normalizeGrid({ ...map(), background }).background).toBeUndefined()
    }
    await expect(importMapImage({ type: 'image/svg+xml', size: 2048 })).rejects.toThrow()
    await expect(importMapImage({ type: 'image/png', size: 13 * 1024 * 1024 })).rejects.toThrow()
  })
})

describe('Libreria locale', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('mantiene leggeri gli elenchi anche dopo un ripristino e controlla la revisione all’apertura', async () => {
    const grid = { ...map(), tiles: { 3: 'wall' } }
    const encounter = newEncounter('Partenza', grid)
    encounter.participants.push({ id: 'a', name: 'Lia', notes: 'Privato' })
    encounter.activeId = 'a'
    await addMasterCopies({ maps: [{ grid, updatedAt: 12 }], encounters: [{ encounter, updatedAt: 14 }], monsters: [] })
    const [library, sessions] = await masterOverview()
    expect(library).toEqual(await listMapCards())
    const [card] = library
    expect(card.grid).toEqual({ name: grid.name, size: grid.size, height: grid.height, actor: grid.actor })
    expect(sessions[0]).toMatchObject({ name: 'Partenza', count: 1, active: 'Lia' })
    expect(JSON.stringify(sessions)).not.toMatch(/Privato|participants|background/)
    expect(await previewGrid(card)).toEqual(grid)
    expect(await previewGrid(sessions[0])).toEqual(grid)
    const latest = await saveMap({ ...grid, name: 'Nuova' }, card)
    await expect(mapForCard(card)).rejects.toBeInstanceOf(MapConflict)
    expect((await listMapCards())[0].grid.name).toBe('Nuova')
    await deleteMap(latest)
    await encounters.remove(sessions[0])
    expect(await masterOverview()).toEqual([[], [], []])
  })

  it('salva, modifica, duplica ed elimina senza toccare la scheda attiva', async () => {
    await transaction(['archive'], 'readwrite', ({ archive }) => archive.put('eroe', 'active'))
    const saved = await saveMap(map())
    const copy = await saveMap(saved.grid)
    expect(copy.id).not.toBe(saved.id)
    const edited = await saveMap(drawTerrain(saved.grid, [1], 'wall'), saved)
    expect(edited.id).toBe(saved.id)
    expect(edited.grid.tiles[1]).toBe('wall')
    await deleteMap(edited)
    expect(await listMaps()).toEqual([copy])
    expect(await transaction(['archive'], 'readonly', ({ archive }) => read(archive.get('active')))).toBe('eroe')
  })

  it('rileva una revisione concorrente anche dopo l’eliminazione', async () => {
    const saved = await saveMap(map())
    const latest = await saveMap({ ...map(), name: 'Torre' }, saved)
    await expect(saveMap(map(), saved)).rejects.toThrow(MapConflict)
    await expect(deleteMap(saved)).rejects.toThrow(MapConflict)
    expect(await listMaps()).toEqual([latest])
    await deleteMap(latest)
    await expect(saveMap(map(), latest)).rejects.toThrow(MapConflict)
    expect(await listMaps()).toEqual([])
  })
})

describe('Mappe del Master in combattimento', () => {
  const play = (c, id, input) => {
    const patch = combatPatch(c, id, input)
    expect(patch, id).toBeTruthy()
    return { ...c, ...patch }
  }

  it('usa una copia indipendente, con porte che bloccano movimento e attacchi finché chiuse', () => {
    const grid = drawTerrain(map(), [36], 'door')
    const c = play(defaultCharacter(), 'start', { grid })
    expect(c.combat.grid.tiles).not.toBe(grid.tiles)
    expect(targetLine(c.combat.grid, 37).blocked).toBe(true)
    expect(combatPatch(c, 'move', { direction: 'e', feet: 5 })).toBeNull()
    const open = play(c, 'paint', { cell: 36, tile: 'openDoor' })
    expect(targetLine(open.combat.grid, 37).blocked).toBe(false)
    const moved = play(open, 'move', { direction: 'e', feet: 5 })
    expect(moved.combat.spent).toBe(5)
    expect(grid.tiles[36]).toBe('door')
    expect(normalizeCharacter(JSON.parse(JSON.stringify(moved))).combat.grid).toEqual(moved.combat.grid)
  })

  it('addebita l’acqua una sola volta e considera i pericoli segnali visivi', () => {
    const grid = drawTerrain(drawTerrain(map(), [36], 'water'), [34], 'hazard')
    expect(gridPaths(grid, { rate: 1 }).get(36).cost).toBe(10)
    expect(gridPaths(grid, { rate: 1 }).get(34).cost).toBe(5)
    expect(gridPaths(grid, { rate: 3, difficult: true }).get(36).cost).toBe(15)
    const c = play(defaultCharacter(), 'start', { grid })
    expect(play(c, 'move', { direction: 'e', feet: 5 }).combat.spent).toBe(10)
    expect(combatPatch(c, 'dodge', { map: { from: grid.actor, size: 10, height: 8 } })).toBeNull()
  })

  it('sostituisce la mappa senza ripristinare il turno né coprire un’arma con un muro', () => {
    const c = play({ ...defaultCharacter(), equipment: [
      { id: 'p', name: 'Pugnale', ref: 'dagger', qty: 1, equipped: true },
    ] }, 'start')
    const moved = play(c, 'move', { direction: 'e', feet: 5 })
    const thrown = play(moved, 'attack', { weapon: 'gear/p', mode: 'throw', landingFeet: 5, direction: 'e' })
    expect(combatPatch(thrown, 'loadGrid', { grid: drawTerrain(map(), [36], 'wall') })).toBeNull()
    const change = combatChange(thrown, 'loadGrid', { grid: map() })
    const after = { ...thrown, ...change.patch }
    expect(after.combat).toMatchObject({ spent: 5, action: true })
    expect(markerCell(after.combat.grid, after.combat.thrownWeapons[0].position)).toBe(36)
    expect(canUndoCombat(after, change)).toBe(true)
    expect({ ...after, ...change.before }).toEqual(thrown)
    expect(combatPatch(play(after, 'end'), 'loadGrid', { grid: map() })).toBeNull()
  })
})
