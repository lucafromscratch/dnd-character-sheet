import { describe, it, expect } from 'vitest'
import { CLASSES, SPELLS } from '../src/lib/dataAccess.js'
import { createDraft, buildCharacter, autofillDraft, validateStep } from '../src/lib/characterBuilder.js'
import { normalizeCharacter, defaultCharacter } from '../src/lib/characterModel.js'
import { newTurn, movement } from '../src/lib/combatState.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { combatChange, combatPatch, canUndoCombat } from '../src/lib/combat.js'
import { restPatch } from '../src/lib/health.js'
import { makeModel } from '../src/lib/customContent.js'

const actor = (classId = 'fighter', level = 4) => {
  const draft = autofillDraft({ ...createDraft(), speciesId: 'human', classId, backgroundId: 'soldier', level }, SPELLS)
  return normalizeCharacter({ ...buildCharacter(draft, SPELLS), combat: newTurn() })
}
function play(c, id, data) {
  const patch = combatPatch(c, id, data)
  expect(patch, id).toBeTruthy()
  return { ...c, ...patch }
}
const menu = c => combatOptions(c).options
const option = (c, id) => menu(c).find(o => o.id === id)

describe('Turno e salvataggio', () => {
  it.each(CLASSES.map(c => c.id))('%s gestisce attacco, cambio turno e reazione', id => {
    let c = actor(id)
    expect(option(c, 'second_wind') != null).toBe(id === 'fighter')
    expect(new Set(menu(c).map(o => o.id)).size).toBe(menu(c).length)
    c = play(c, 'attack', { weapon: 'unarmed' })
    expect(combatPatch(c, 'dash')).toBeNull()
    c = play(c, 'end')
    expect(combatPatch(c, 'move', { feet: 5 })).toBeNull()
    c = play(c, 'opportunity')
    expect(combatPatch(c, 'otherReaction')).toBeNull()
    c = normalizeCharacter(JSON.parse(JSON.stringify(c)))
    expect(c.combat).toMatchObject({ waiting: true, reaction: true, action: true })
    expect(play(c, 'next').combat).toEqual(newTurn(2))
    expect(play(c, 'finish').combat).toBeNull()
    expect(restPatch(c, 'long').combat).toBeNull()
    expect(restPatch(c, 'short').combat).toBeNull()
  })
  it('ignora input malformati e riavvii doppi', () => {
    expect(normalizeCharacter({ combat: { turn: -1 } }).combat).toBeNull()
    expect(normalizeCharacter({ combat: { turn: 1, light: {}, log: [null], ready: true } }).combat).toEqual(newTurn())
    const c = play(defaultCharacter(), 'start')
    for (const id of ['start', 'next', 'arbitrary', 'ready', 'attack', 'stand', 'swap', 'second_wind']) {
      expect(combatPatch(c, id), id).toBeNull()
    }
  })
  it('prepara, ignora, esegue o lascia scadere la risposta', () => {
    const ready = { trigger: 'Scatta la trappola', response: 'Mi sposto' }
    const c = play(actor(), 'ready', ready)
    expect(c.combat).toMatchObject({ action: true, reaction: false, ready })
    const waiting = play(c, 'end')
    expect(play(waiting, 'release').combat).toMatchObject({ reaction: true, ready: null })
    expect(play(waiting, 'cancelReady').combat).toMatchObject({ reaction: false, action: true })
    expect(play(waiting, 'next').combat.ready).toBeNull()
    expect(combatPatch(play(waiting, 'opportunity'), 'release')).toBeNull()
    expect(combatPatch(play(c, 'action_surge'), 'ready', ready)).toBeNull()
    expect(combatPatch(play(actor(), 'otherReaction'), 'ready', ready)).toBeNull()
  })
  it('un nuovo turno non ripristina le risorse e una correzione esterna invalida annulla', () => {
    const c = actor()
    c.hp.current = 1
    const change = combatChange(c, 'second_wind', { roll: 5 })
    const healed = { ...c, ...change.patch }
    expect(healed.hp.current).toBe(10)
    expect(canUndoCombat(healed, change)).toBe(true)
    expect({ ...healed, ...change.before }).toEqual(c)
    expect(canUndoCombat({ ...healed, hp: { ...healed.hp, current: 8 } }, change)).toBe(false)
    expect(play(play(healed, 'end'), 'next').resources.second_wind.used).toBe(1)
    expect(combatPatch(healed, 'second_wind', { roll: 10 })).toBeNull()
  })
  it('esclude valori di dadi mancanti o fuori scala e usa la media di default', () => {
    const draft = autofillDraft({ ...createDraft(), name: 'Test', level: 4, speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' }, SPELLS)
    for (const hpRolls of [[7, , 7], [7, 0, 7], [11, 6, 6], [1, 2], [4, 5.2, 6]]) {
      expect(validateStep({ ...draft, hpRolls }, 'review')).toContain('hpRolls')
    }
    expect(buildCharacter({ ...draft, hpRolls: [7, 8, 7] }, SPELLS).hp.max).toBe(buildCharacter(draft, SPELLS).hp.max + 4)
  })
})

describe('Movimento in piedi, prima della conversione per il display', () => {
  it('terreno difficile, strisciare, rialzarsi, scatto e correzione', () => {
    let c = play({ ...actor(), conditions: ['prone', 'poisoned'] }, 'terrain')
    c = play(c, 'move', { feet: 5 })
    expect(movement(c)).toMatchObject({ remaining: 15, rate: 3 })
    c = play(c, 'stand')
    expect(c.conditions).toEqual(['poisoned'])
    expect(combatPatch(c, 'move', { feet: 1 })).toBeNull()
    c = play(c, 'dash')
    expect(movement(c).remaining).toBe(30)
    c = play(c, 'correct', { feet: 22 })
    expect(movement(c).remaining).toBe(22)
    expect(combatPatch(c, 'correct', { feet: 61 })).toBeNull()
    expect(combatPatch(c, 'move', { feet: -1 })).toBeNull()
  })
  it('reagisce alle condizioni e all’esaurimento senza dimenticare le distanze', () => {
    const c = play({ ...actor(), exhaustion: 2 }, 'move', { feet: 10 })
    expect(movement(c).remaining).toBe(10)
    expect(movement({ ...c, conditions: ['grappled'] }).remaining).toBe(0)
    expect(combatPatch({ ...c, conditions: ['incapacitated'] }, 'opportunity')).toBeNull()
    expect(combatPatch({ ...c, hp: { current: 0 } }, 'action_surge')).toBeNull()
  })
})

describe('Opzioni derivate dalle capacità', () => {
  it.each([
    ['barbarian', 'rage', 'rage'],
    ['bard', 'bardic_inspiration', 'bardic_inspiration'],
    ['cleric', 'channel_divinity_cleric', 'channel_divinity_cleric'],
    ['druid', 'wild_shape', 'wild_shape'],
    ['monk', 'flurry', 'monks_focus'],
    ['sorcerer', 'innate_sorcery', 'innate_sorcery'],
  ])('%s scala la risorsa del privilegio e rispetta il costo del turno', (classId, id, pool) => {
    const c = actor(classId)
    const spent = play(c, id)
    expect(spent.resources[pool].used).toBe(1)
    expect(spent.combat).toMatchObject({ bonus: classId !== 'cleric', action: classId === 'cleric' })
    expect(combatPatch(spent, id)).toBeNull()
  })

  it('il paladino distingue la cura personale da quella di un alleato, anche a quota 100', () => {
    const c = actor('paladin', 20)
    c.hp.current -= 10
    const healed = play(c, 'lay_on_hands', { amount: 5 })
    expect(healed.hp.current).toBe(c.hp.max - 5)
    const next = play(play(healed, 'end'), 'next')
    expect(combatPatch(next, 'lay_on_hands', { amount: 96 })).toBeNull()
    const ally = play(next, 'lay_on_hands', { amount: 95, ally: true })
    expect(ally.hp).toEqual(healed.hp)
    expect(combatOptions(ally).pools.lay_on_hands.remaining).toBe(0)
  })

  it('il warlock spende uno slot del patto e lo recupera con il riposo breve', () => {
    const c = actor('warlock')
    const spell = menu(c).find(o => o.ways?.some(w => w.key === 'pact'))
    const cast = play(c, spell.id, { payment: 'pact' })
    expect(cast.spellcasting.slots.pact.used).toBe(1)
    expect(restPatch(cast, 'short').spellcasting.slots.pact.used).toBe(0)
  })

  it('il ranger può lanciare Marchio del Cacciatore spendendo un uso o uno slot', () => {
    const c = actor('ranger')
    c.spellcasting.spells = [{ id: 'mark', catalogId: 'hunters_mark', castingTime: '1 azione bonus', prepared: true, level: 1 }]
    const free = play(c, 'spell/mark', { payment: 'free' })
    expect(free.resources.favored_enemy.used).toBe(1)
    expect(free.combat).toMatchObject({ bonus: true, slotUsed: false })
    expect(play(c, 'spell/mark', { payment: '1' }).spellcasting.slots[1].used).toBe(1)
  })

  it('affianca privilegi di più classi senza duplicare le azioni', () => {
    let c = actor('rogue')
    const fighter = actor()
    c.classes.push(...fighter.classes)
    c.features.push(...fighter.features)
    c = play(c, 'quickDash')
    expect(c.combat).toMatchObject({ dashes: 1, action: false, bonus: true })
    expect(option(c, 'second_wind').reason).toBe('spent')
    c = play(play(c, 'dash'), 'action_surge')
    expect(play(c, 'dash').combat.dashes).toBe(3)
    expect(combatPatch(c, 'action_surge')).toBeNull()
  })
  it('il guerriero al 5° effettua due attacchi per azione', () => {
    let c = actor('fighter', 5)
    for (let i = 0; i < 2; i++) {
      if (i) c = play(c, 'action_surge')
      c = play(c, 'attack', { weapon: 'unarmed' })
      expect(c.combat.attacks).toBe(1)
      c = play(c, 'attack', { weapon: 'unarmed' })
      expect(combatPatch(c, 'attack', { weapon: 'unarmed' })).toBeNull()
    }
  })
  it('abilita solo i talenti personali esplicitamente marcati e rispetta la ricarica breve', () => {
    const model = makeModel('feats', { name: 'Scudo', benefits: { uses: 1, recharge: 'short', combat: 'reaction' } }, 'test')
    const c = actor()
    c.features.push({ ...model, customFeat: true })
    const spent = play(c, 'custom/test')
    expect(spent.combat.reaction).toBe(true)
    expect(restPatch(spent, 'short').resources.test.used).toBe(0)
    expect(option(play(play(spent, 'end'), 'next'), 'custom/test').reason).toBe('depleted')
  })
  it('rispetta tempi di lancio, slot condivisi e limite per turno', () => {
    const c = actor('wizard')
    const spell = { level: 1, prepared: true, name: 'Prova' }
    c.spellcasting.spells = ['azione', 'azione bonus', 'reazione', '1 minuto'].map((castingTime, id) =>
      ({ ...spell, id: String(id), castingTime }))
    expect(option(c, 'spell/3')).toBeUndefined()
    const paid = play(c, 'spell/1', { payment: '1' })
    expect(paid.spellcasting.slots[1].used).toBe(1)
    expect(combatPatch(paid, 'spell/0', { payment: '2' })).toBeNull()
    expect(play(play(paid, 'end'), 'spell/2', { payment: '2' }).combat.reaction).toBe(true)
  })
})
