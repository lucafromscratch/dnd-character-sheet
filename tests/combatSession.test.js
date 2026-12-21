import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, writable } from 'svelte/store'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { newTurn } from '../src/lib/combatState.js'
import { combatPatch } from '../src/lib/combat.js'
import { concentrationDC, resolveConcentration } from '../src/lib/concentration.js'
import { restPatch, takeDamage, setHitPoints } from '../src/lib/health.js'
import { createCombatSession } from '../src/stores/combatSession.js'

const actor = () => ({
  ...defaultCharacter(), classes: [{ classId: 'wizard', level: 5 }],
  hp: { current: 60, max: 60, temp: 4 }, combat: newTurn(),
  spellcasting: {
    slots: {}, spells: [
      { id: 'mist', name: 'Nebbia', castingTime: '1 azione', level: 1, prepared: true, concentration: true },
      { id: 'web', name: 'Ragnatela', castingTime: '1 azione', level: 2, prepared: true, duration: 'Concentrazione, fino a 1 ora' },
      { id: 'spark', name: 'Scintilla', castingTime: '1 azione', level: 0 },
    ],
  },
})
const spell = (c, id = 'mist', payment = '1') => ({ ...c, ...combatPatch(c, 'spell/' + id, { payment }) })
const next = c => ({ ...c, combat: newTurn(c.combat.turn + 1, c.combat) })
const damage = (c, amount) => ({ ...c, ...takeDamage(c, amount) })

describe('Vista del turno', () => {
  let data, character, update, session
  beforeEach(() => {
    data = new Map()
    vi.stubGlobal('sessionStorage', {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key),
    })
    character = writable(actor())
    update = vi.fn(fields => character.update(c => ({ ...c, ...fields })))
    session = createCombatSession(character, update)
  })
  afterEach(() => {
    session.destroy()
    vi.unstubAllGlobals()
  })

  it('mantiene la cronologia passando per Magia senza salvare i cambi di pannello nella scheda', () => {
    session.apply('move', { feet: 10 })
    session.selectPanel('bonus')
    session.selectTab('spells')
    session.selectTab('combat')
    expect(get(session)).toMatchObject({ canUndo: true, panel: 'bonus' })
    expect(update).toHaveBeenCalledTimes(1)
    expect(session.undo()).toBe(true)
    expect(get(character).combat.spent).toBe(0)
    expect(session.undo()).toBe(false)
  })

  it('salva la navigazione per personaggio ma non trasferisce la cronologia tra schede o ricaricamenti', () => {
    session.apply('move', { feet: 5 })
    session.selectPanel('action', true)
    session.selectTab('inventory')
    const first = get(character)
    character.set(null)
    character.set(actor())
    expect(get(session)).toMatchObject({ tab: 'combat', panel: 'action', spells: false, canUndo: false })
    session.selectPanel('conditions')
    character.set(first)
    expect(get(session)).toMatchObject({ tab: 'inventory', panel: 'action', spells: true, canUndo: false })
    expect(session.undo()).toBe(false)
    expect(get(character).combat.spent).toBe(5)
    expect([...data.values()].join('')).not.toContain('Nebbia')
  })

  it('ricorda la vista completa e riparte da Azione solo in un nuovo combattimento', () => {
    session.selectPanel('hands')
    session.toggleCompact()
    session.destroy()
    session = createCombatSession(character, update)
    expect(get(session)).toMatchObject({ panel: 'hands', compact: false })
    session.apply('finish')
    expect(data.size).toBe(0)
    session.apply('start')
    expect(get(session)).toMatchObject({ compact: true, panel: 'action', canUndo: false })
    update(restPatch(get(character), 'short'))
    expect(data.size).toBe(0)
    expect(session.undo()).toBe(false)
  })

  it('mostra le reazioni fuori turno e ripristina il pannello corretto dopo annulla', () => {
    session.selectPanel('bonus')
    session.apply('end')
    session.selectPanel('action')
    expect(get(session).panel).toBe('reaction')
    expect(session.apply('dash')).toBe(false)
    session.apply('opportunity')
    expect(get(character).combat.reaction).toBe(true)
    session.apply('next')
    expect(get(session).panel).toBe('action')
    expect(session.undo()).toBe(true)
    expect(get(session).panel).toBe('reaction')
    expect(get(character).combat.waiting).toBe(true)
    session.undo()
    session.undo()
    expect(get(session)).toMatchObject({ panel: 'bonus', canUndo: false })
  })

  it('non sovrascrive una modifica esterna agli slot nemmeno dopo aver annullato uno spostamento', () => {
    session.apply('spell/mist', { payment: '1' })
    session.apply('move', { feet: 5 })
    session.selectTab('spells')
    update({ spellcasting: { ...get(character).spellcasting, slots: { 1: { used: 3 } } } })
    session.selectTab('combat')
    expect(session.undo()).toBe(true)
    expect(session.undo()).toBe(false)
    expect(get(character).spellcasting.slots[1].used).toBe(3)
  })

  it('annulla insieme incantesimo, slot e concentrazione, ma protegge le verifiche successive', () => {
    const original = get(character)
    session.apply('spell/mist', { payment: '1' })
    expect(get(character).concentration.name).toBe('Nebbia')
    expect(session.undo()).toBe(true)
    expect(get(character)).toEqual(original)
    session.apply('spell/mist', { payment: '1' })
    update(takeDamage(get(character), 8))
    expect(session.undo()).toBe(false)
    expect(get(character).concentration.checks).toEqual([8])
  })

  it('resta utilizzabile anche senza sessionStorage o con preferenze non leggibili', () => {
    session.destroy()
    vi.spyOn(sessionStorage, 'getItem').mockReturnValue('{')
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => { throw new Error('Denied') })
    session = createCombatSession(character, update)
    expect(get(session).tab).toBe('combat')
    session.selectPanel('reaction')
    expect(session.apply('otherReaction')).toBe(true)
    expect(session.undo()).toBe(true)
  })
})

describe('Concentrazione durante il combattimento', () => {
  it('registra soltanto lanci completati e sostituisce l’effetto precedente solo con una nuova concentrazione', () => {
    const original = actor()
    expect(combatPatch(original, 'spell/mist', { payment: 'pact' })).toBeNull()
    const c = spell(original)
    expect(c.concentration).toEqual({ id: 'mist', name: 'Nebbia', checks: [] })
    const other = spell(next(c), 'spark', 'cantrip')
    expect(other.concentration).toEqual(c.concentration)
    expect(spell(next(other), 'web', '2').concentration.name).toBe('Ragnatela')
    expect({ ...c, ...combatPatch(c, 'finish') }).toMatchObject({ combat: null, concentration: c.concentration })
    expect(restPatch(c, 'long').concentration).toBeNull()
  })

  it('mantiene le verifiche separate dopo il riavvio, anche con PF temporanei', () => {
    const c = damage(damage(spell(actor()), 3), 25)
    const saved = normalizeCharacter(JSON.parse(JSON.stringify(c)))
    expect(saved.concentration.checks).toEqual([3, 25])
    const first = resolveConcentration(saved.concentration, true)
    expect(first.concentration.checks).toEqual([25])
    expect(resolveConcentration(first.concentration, false)).toEqual({ concentration: null })
    expect(resolveConcentration(first.concentration, true).concentration.checks).toEqual([])
    expect(resolveConcentration(null, true)).toBeNull()
    expect([1, 20, 21, 25, 60, 90].map(concentrationDC)).toEqual([10, 10, 10, 12, 30, 30])
  })

  it('non crea verifiche per una cura e chiude l’effetto a zero PF', () => {
    const c = spell(actor())
    expect(takeDamage(c, 0)).toEqual({})
    expect(setHitPoints(c, 58)).not.toHaveProperty('concentration')
    expect(setHitPoints(c, 0).concentration).toBeNull()
    expect(normalizeCharacter({ ...c, conditions: ['stunned'] }).concentration).toBeNull()
    expect(takeDamage(c, 64).concentration).toBeNull()
    expect(takeDamage(c, 200).concentration).toBeNull()
    expect(normalizeCharacter({ concentration: true }).concentration).toBeNull()
    expect(normalizeCharacter({ concentration: { name: 'Velo', checks: [0, -1, null, {}, 7] } }).concentration.checks).toEqual([7])
  })
})
