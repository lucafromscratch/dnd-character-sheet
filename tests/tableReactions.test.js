import { describe, expect, it } from 'vitest'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { bestiary, blankCreature, fromSheet } from '../src/lib/creatures.js'
import { getRecord } from '../src/lib/dataAccess.js'
import { toCharacterSpell } from '../src/lib/spellCatalog.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { activeOf, encounterChange, newEncounter } from '../src/lib/encounter.js'
import { attacksLeft, playerChange, publicProfile, respond, seatView, tableView } from '../src/lib/liveTable.js'
import { conditionImmune, damageOf, damageParts } from '../src/lib/tableDamage.js'
import { defense, has, pawn, speedOf } from '../src/lib/tableEffects.js'

const low = () => 0
const mid = () => .5
const high = () => .999
const weapon = { name: 'Ascia', melee: true, range: 5, long: 5, damage: '7', damageType: 'slashing', hit: 2 }
function caster(...keys) {
  const c = { ...defaultCharacter(), classes: [{ classId: 'wizard', level: 10 }], abilities: { ...defaultCharacter().abilities, int: 18 },
    spellcasting: { slots: {}, ability: 'int', spells: keys.map(key => toCharacterSpell(getRecord('spells', key))) } }
  return publicProfile(fromSheet(c))
}
function game(a = {}, b = {}, others = []) {
  const s = newEncounter('A', newGrid(10))
  s.participants = [
    { ...blankCreature('hero'), name: 'A', id: 'a', cell: 44, initiative: 18, hp: 80, maxHp: 80, attacks: [weapon], ...a },
    { ...blankCreature(), name: 'B', id: 'b', cell: 45, initiative: 12, hp: 80, maxHp: 80, attacks: [weapon], ...b },
    ...others,
  ]
  return encounterChange(s, 'start')
}
const play = (s, fields, random = mid) => playerChange(s, { id: 'a', ...fields }, random)
const step = (s, cell = 42) => play(s, { kind: 'move', cell })
const attack = (s, random) => play(s, { kind: 'attack', target: 'b', attack: 0 }, random)
const cast = (s, cells = [45], random = low, index = 0) => {
  const actor = activeOf(s)
  const payment = actor.counters.findIndex(c => c.level === actor.spells[index].level)
  return play(s, { kind: 'cast', cells, payment, index }, random)
}
const choose = (s, index = 0, random = mid) => respond(s, { id: s.interrupt.id, index }, random)
const next = s => encounterChange(s, 'next', { id: s.activeId })

describe('Finestre di reazione e opportunità', () => {
  it('interrompe il percorso prima del passo, conserva i costi parziali e riprende senza ricalcolare la traiettoria', () => {
    const s = game({ cell: 36 })
    s.grid.tiles[35] = 'rough'
    s.grid.tiles[25] = 'wall'
    const paused = step(s, 32)
    expect(paused.interrupt).toMatchObject({ trigger: 'opportunity', id: 'b', source: 'a', to: 33 })
    expect(paused.spent).toBe(15)
    expect(activeOf(paused).cell).toBe(34)
    expect(step(paused)).toBeNull()
    expect(next(paused)).toBeNull()
    expect(attack(paused)).toBeNull()
    expect(choose(paused, 1)).toBeNull()
    const done = choose(structuredClone(paused))
    expect(activeOf(done)).toMatchObject({ hp: 73, cell: 32 })
    expect(done).toMatchObject({ spent: 25, attacksUsed: 0, activeId: 'a', lastStrike: { reaction: 'opportunity' } })
    expect(pawn(done, 'b').reacted).toBe(true)
    expect(activeOf(next(done)).reacted).toBe(false)
    expect(activeOf(paused).hp).toBe(80)
    expect(choose(paused, -1).spent).toBe(25)
  })

  it('accoda chi ha diritto alla reazione, senza consumarla se passa', () => {
    const other = { ...blankCreature(), id: 'c', cell: 55, initiative: 8, name: 'C', attacks: [weapon] }
    const first = step(game({}, {}, [other]))
    const second = choose(first, -1)
    expect(second.interrupt.id).toBe('c')
    const after = choose(second)
    expect(pawn(after, 'b').reacted).toBeFalsy()
    expect(pawn(after, 'c').reacted).toBe(true)
    expect(activeOf(after).hp).toBe(73)
  })

  it('rifiuta reazioni senza vista, fuori portata, da incapacitati e con armi a distanza', () => {
    for (const other of [{ out: true }, { reacted: true }, { hp: 0 }, { team: 'ally' }, { effects: [{ key: 'noOpportunity' }] },
      { effects: [{ key: 'paralyzed' }] }, { attacks: [{ ...weapon, melee: false }] }, { attacks: [{ ...weapon, remaining: 0 }] }]) {
      expect(step(game({}, other)).interrupt).toBeFalsy()
    }
    const fog = game()
    fog.zones = [{ key: 'fog', cells: [45] }]
    expect(step(fog).interrupt).toBeFalsy()
    const reach = game({}, { attacks: [{ ...weapon, range: 10, long: 10 }] })
    expect(step(reach, 43).interrupt).toBeFalsy()
    expect(activeOf(step(reach)).cell).toBe(43)
  })

  it('trasferisce le condizioni iniziali della scheda e permette al Master di rimuoverle', () => {
    const b = publicProfile(fromSheet({ ...defaultCharacter(), conditions: ['stunned'] }))
    const s = game({}, b)
    expect(step(s).interrupt).toBeFalsy()
    const cleared = encounterChange(s, 'clearEffect', { id: 'b', index: 0 })
    expect(step(cleared).interrupt.id).toBe('b')
    const unseen = game(publicProfile(fromSheet({ ...defaultCharacter(), conditions: ['invisible'] })))
    expect(step(unseen).interrupt).toBeFalsy()
    const lit = game({ effects: [{ key: 'invisible' }, { key: 'lit' }] })
    expect(step(lit).interrupt.id).toBe('b')
  })

  it('non provoca opportunità per teletrasporto, spinta e correzione di posizione', () => {
    const s = game(caster('misty_step'))
    const blink = cast(s, [42])
    expect(activeOf(blink).cell).toBe(42)
    expect(blink.interrupt).toBeFalsy()
    expect(encounterChange(s, 'place', { id: 'a', cell: 42 }).interrupt).toBeFalsy()
    const pushed = play(attack(game({ attacks: [{ ...weapon, mastery: 'push' }] })),
      { kind: 'technique', move: 'push', attack: 0 })
    expect(pawn(pushed, 'b').cell).toBe(47)
    expect(pushed.interrupt).toBeFalsy()
  })

  it('il Disimpegno spende l’azione e non si può fingere un’azione bonus', () => {
    const s = game()
    expect(play(s, { kind: 'disengage', bonus: true })).toBeNull()
    const safe = play(s, { kind: 'disengage' })
    expect(attacksLeft(safe, activeOf(safe))).toBe(0)
    expect(step(safe).spent).toBe(10)
    expect(attack(safe)).toBeNull()
    expect(play(attack(s), { kind: 'disengage' })).toBeNull()
    const quick = play(game({ reactions: { quick: true } }), { kind: 'disengage', bonus: true })
    expect(quick.bonusUsed).toBe(true)
    expect(attacksLeft(quick, activeOf(quick))).toBe(1)
  })

  it('Sentinella e il KO interrompono il cammino, anche quando si usa Disimpegno', () => {
    const s = game({}, { reactions: { sentinel: true } })
    const halted = choose(step(s))
    expect(speedOf(activeOf(halted))).toBe(0)
    expect(halted.spent).toBe(0)
    expect(activeOf(halted).cell).toBe(44)
    expect(speedOf(activeOf(next(next(halted))))).toBe(30)
    expect(play(s, { kind: 'disengage' }).interrupt.trigger).toBe('guardian')
    const dead = choose(step(game({ hp: 1 })))
    expect(activeOf(dead)).toMatchObject({ hp: 0, cell: 44 })
    expect(dead.spent).toBe(0)
  })

  it('riserva la scelta al giocatore autorizzato e la ricarica al suo turno, anche a cavallo dei round', () => {
    const s = game({}, { team: 'hero' })
    const wait = encounterChange(s, 'promptReaction', { id: 'b' })
    expect(tableView(wait).interrupt).not.toHaveProperty('options')
    expect(tableView(wait).interrupt).not.toHaveProperty('resume')
    expect(seatView(pawn(wait, 'b'), wait).responseOptions).toHaveLength(1)
    expect(seatView(activeOf(wait), wait).responseOptions).toBeUndefined()
    expect(play(wait, { kind: 'react', index: 0 })).toBeNull()
    expect(play(wait, { kind: 'react', id: 'b', index: -2 })).toBeNull()
    const done = play(wait, { kind: 'react', id: 'b', index: 0 })
    expect(done.activeId).toBe('a')
    expect(encounterChange(done, 'promptReaction', { id: 'b' })).toBeNull()
    const second = next(done)
    const used = choose(encounterChange(second, 'promptReaction', { id: 'b' }))
    expect(activeOf(used).reacted).toBe(true)
    expect(pawn(next(used), 'b').reacted).toBe(true)
    expect(activeOf(next(next(used))).reacted).toBe(false)
  })
})

describe('Reazioni, trucchi e slot', () => {
  it('Scudo può trasformare un colpo in un mancato senza rilanciare il dado e scade al turno del difensore', () => {
    const s = game({}, caster('shield'))
    const wait = attack(s)
    expect(wait.interrupt.trigger).toBe('hit')
    const done = choose(wait, 0, high)
    expect(done.lastStrike).toMatchObject({ total: 13, hit: false, damage: 0 })
    expect(done.attacksUsed).toBe(1)
    expect(done.slotUsed).toBe(false)
    expect(done.reactionUsed).toBe(false)
    expect(defense(pawn(done, 'b'))).toBe(15)
    expect(pawn(done, 'b').counters[0].remaining).toBe(pawn(wait, 'b').counters[0].remaining - 1)
    expect(defense(activeOf(next(done)))).toBe(10)
    expect(choose(wait, -1).lastStrike.damage).toBe(7)
    expect(choose(attack(s, high)).lastStrike.hit).toBe(true)
  })

  it('Scudo protegge anche da un attacco di opportunità e una magia con tiro per colpire', () => {
    const window = choose(step(game(caster('shield'))))
    expect(window.interrupt.id).toBe('a')
    const done = choose(window)
    expect(activeOf(done).cell).toBe(42)
    expect(done.slotUsed).toBe(true)
    expect(done.reactionUsed).toBe(true)
    expect(done.lastStrike.hit).toBe(false)
    const ray = game(caster('ray_of_frost'), { ...caster('shield'), ac: 16 })
    const blocked = choose(cast(ray, [45], mid))
    expect(blocked.lastPower.rows[0].hit).toBe(false)
    expect(has(pawn(blocked, 'b'), 'frost')).toBe(false)
  })

  it('blocca i dardi o li lascia passare senza chiedere tre volte la stessa reazione', () => {
    const s = game(caster('magic_missile'), caster('shield'))
    const wait = cast(s)
    expect(wait.interrupt.trigger).toBe('missile')
    expect(choose(wait).lastPower.rows.map(row => row.damage)).toEqual([0, 0, 0])
    expect(choose(wait, -1).lastPower.rows.map(row => row.damage)).toEqual([2, 2, 2])
  })

  it('Controincantesimo risparmia lo slot della magia interrotta ma ne consuma l’azione', () => {
    const s = game(caster('fireball'), caster('counterspell'))
    const paused = cast(s)
    expect(paused.interrupt.trigger).toBe('casting')
    const blocked = choose(paused, 0, low)
    expect(blocked.lastPower.countered).toBe(true)
    expect(blocked.actionsSpent).toBe(1)
    expect(blocked.slotUsed).toBe(false)
    expect(activeOf(blocked).counters).toEqual(activeOf(s).counters)
    expect(pawn(blocked, 'b').counters[2].remaining).toBe(pawn(s, 'b').counters[2].remaining - 1)
    expect(choose(paused, 0, high).slotUsed).toBe(true)
    expect(choose(paused, -1).slotUsed).toBe(true)
  })

  it('può interrompere Scudo senza ricalcolare il colpo e senza consumare lo slot interrotto', () => {
    const s = game({ ...caster('counterspell'), attacks: [weapon] }, caster('shield'))
    const first = attack(s)
    const counter = choose(first)
    expect(counter.interrupt).toMatchObject({ trigger: 'casting', id: 'a', source: 'b' })
    const done = choose(structuredClone(counter), 0, low)
    expect(done.lastStrike).toMatchObject({ total: 13, hit: true, damage: 7 })
    expect(pawn(done, 'b').reacted).toBe(true)
    expect(pawn(done, 'b').counters).toEqual(pawn(s, 'b').counters)
    expect(done.slotUsed).toBe(true)
    expect(choose(counter, -1).lastStrike.hit).toBe(false)
  })

  it('accoda controincantesimi evitando di impegnare due volte lo stesso slot o la stessa reazione', () => {
    const s = game(caster('fire_bolt', 'counterspell'), caster('counterspell'))
    const first = cast(s, [45], mid)
    const counter = choose(first, 0, low)
    expect(counter.interrupt.id).toBe('a')
    const done = choose(counter, 0, low)
    expect(done.interrupt).toBeFalsy()
    expect(done.reactionLog).toHaveLength(2)
    expect(done.lastPower.countered).toBeFalsy()
    expect(done.slotUsed).toBe(true)
    const slot = game(caster('fireball', 'counterspell'), caster('counterspell'))
    expect(choose(cast(slot), 0, low).lastPower.countered).toBe(true)
  })

  it('applica Schivata prodigiosa e Parata prima della resistenza, e Risposta dopo un mancato', () => {
    const t = { moves: ['parry', 'riposte'].map(id => ({ id, group: 'reaction', name: id })), die: 8, index: 0 }
    const s = game({}, { resistances: ['slashing'], reactions: { dex: 2, dodge: true }, training: t,
      counters: [{ type: 'resource', remaining: 1 }] })
    const hit = attack(s)
    expect(choose(hit, 0).lastStrike.damage).toBe(1)
    const parry = choose(hit, 1, low)
    expect(parry.lastStrike.damage).toBe(2)
    expect(pawn(parry, 'b').counters[0].remaining).toBe(0)
    const missed = attack(s, low)
    expect(missed.interrupt.trigger).toBe('missed')
    const riposte = choose(missed)
    expect(activeOf(riposte).hp).toBe(68)
    expect(riposte.attacksUsed).toBe(1)
    expect(riposte.follow.hit).toBe(false)
  })

  it('Intimorire infernale scatta solo sui danni effettivi e applica il TS e la resistenza al fuoco', () => {
    const s = game({ resistances: ['fire'] }, caster('hellish_rebuke'))
    const hit = attack(s)
    expect(hit.interrupt.trigger).toBe('damaged')
    const done = choose(hit, 0, high)
    expect(activeOf(done).hp).toBe(75)
    expect(done.reactionLog.at(-1).save.success).toBe(true)
    s.participants[1].immunities = ['slashing']
    expect(attack(s).interrupt).toBeFalsy()
  })
})

describe('Tipi di danno e immunità', () => {
  it('la scelta di Protezione dall’energia resta legata alla concentrazione e al tipo selezionato', () => {
    const s = game(caster('protection_from_energy'))
    const cmd = { kind: 'cast', cells: [45], index: 0, payment: 2 }
    expect(play(s, { ...cmd, damageType: 'psychic' })).toBeNull()
    const warded = play(s, { ...cmd, damageType: 'fire' })
    expect(damageOf(pawn(warded, 'b'), 9, 'fire').damage).toBe(4)
    expect(damageOf(pawn(warded, 'b'), 9, 'cold').damage).toBe(9)
    const lost = play(warded, { kind: 'releaseFocus' })
    expect(damageOf(pawn(lost, 'b'), 9, 'fire').damage).toBe(9)
  })

  it('Resistenza riduce prima delle difese una sola volta per turno e si ripristina al cambio turno', () => {
    const s = game(caster('resistance'), { resistances: ['fire'] })
    const first = play(s, { kind: 'cast', index: 0, payment: -1, cells: [45], damageType: 'fire' })
    const hit = state => encounterChange(state, 'health', { id: 'b', amount: -9, damageType: 'fire' }, high)
    const a = hit(first)
    expect(a.lastPower.rows[0]).toMatchObject({ reduced: 4, damage: 2 })
    const b = hit(a)
    expect(b.lastPower.rows[0].damage).toBe(4)
    expect(hit(next(b)).lastPower.rows[0].damage).toBe(2)
  })

  it('applica Pelle di pietra e l’immunità al veleno resta distinta dalla protezione magica', () => {
    const rock = cast(game(caster('stoneskin')))
    expect(damageOf(pawn(rock, 'b'), 5, 'slashing').damage).toBe(2)
    const ward = cast(game(caster('protection_from_poison'), { effects: [{ key: 'poisoned' }] }))
    const b = pawn(ward, 'b')
    expect(has(b, 'poisoned')).toBe(false)
    expect(conditionImmune(b, 'poisoned')).toBe(false)
    expect(damageOf(b, 5, 'poison').damage).toBe(2)
  })

  it('l’ira attiva le resistenze fisiche e le perde quando non viene prolungata', () => {
    const p = publicProfile(fromSheet({ ...defaultCharacter(), classes: [{ classId: 'barbarian', level: 2 }],
      features: [{ id: 'rage', name: 'Ira' }] }))
    const s = game({ ...p, focus: { name: 'Fiammella', until: 10 } })
    const rage = play(s, { kind: 'use', index: 0, amount: 1 })
    expect(activeOf(rage).focus).toBeNull()
    expect(damageOf(activeOf(rage), 7, 'piercing').damage).toBe(3)
    expect(damageOf(activeOf(rage), 7, 'cold').damage).toBe(7)
    const turn = next(next(rage))
    expect(has(pawn(next(turn), 'a'), 'rage')).toBe(false)
    expect(has(pawn(next(attack(turn)), 'a'), 'rage')).toBe(true)
    expect(has(pawn(next(play(turn, { kind: 'extendRage' })), 'a'), 'rage')).toBe(true)
  })

  it('applica una sola volta le difese, arrotonda verso il basso e distingue i tipi misti', () => {
    const p = { resistances: ['fire', 'fire'], vulnerabilities: ['fire', 'piercing'], immunities: ['cold'] }
    expect(damageOf(p, 7, 'fire').damage).toBe(6)
    expect(damageOf(p, 7, 'cold').damage).toBe(0)
    expect(damageOf(p, 7).damage).toBe(7)
    expect(damageParts(p, [{ amount: 5, type: 'fire' }, { amount: 3, type: 'piercing' }]).damage).toBe(10)
  })

  it('riconosce stirpi, armi, scheletri e zombi, senza diffondere le difese al tavolo', () => {
    const c = defaultCharacter()
    c.speciesId = 'dragonborn'
    c.speciesChoices.dragonborn__draconic_ancestry = 'red'
    c.equipment = [{ id: 'sword', ref: 'longsword', name: 'Spada', qty: 1, equipped: true }]
    const p = publicProfile(fromSheet(c))
    expect(p.resistances).toEqual(['fire'])
    expect(p.attacks[0].damageType).toBe('slashing')
    expect(publicProfile({ ...p, immunities: ['fake'] })).toBeNull()
    expect(tableView(game(p)).participants[0]).not.toHaveProperty('resistances')
    const skeleton = bestiary(k => k).find(r => r.id === 'skeleton').creature
    expect(damageOf(skeleton, 7, 'bludgeoning').damage).toBe(14)
    expect(conditionImmune(skeleton, 'poisoned')).toBe(true)
    expect(damageOf(skeleton, 10, 'poison').damage).toBe(0)
    expect(fromSheet({ ...c, speciesId: 'dwarf' }).resistances).toEqual(['poison'])
  })

  it('usa i danni effettivi per PF temporanei e concentrazione, distinguendo immunità al danno e alla condizione', () => {
    const s = game({}, { temp: 4, focus: { name: 'A', until: 3 }, immunities: ['slashing'] })
    const zero = attack(s)
    expect(pawn(zero, 'b').temp).toBe(4)
    expect(zero.checks).toEqual([])
    const typed = encounterChange(s, 'health', { id: 'b', amount: -7, damageType: 'slashing' })
    expect(typed.lastPower.rows[0].damage).toBe(0)
    const ray = game(caster('ray_of_sickness'), { conditionImmunities: ['poisoned'] })
    const poisoned = cast(ray, [45], high)
    expect(poisoned.lastPower.rows[0].immune).toBe('poisoned')
    expect(has(pawn(poisoned, 'b'), 'poisoned')).toBe(false)
    expect(pawn(poisoned, 'b').hp).toBeLessThan(80)
  })

  it('separa fuoco e radioso anche dopo il TS e verifica la concentrazione una sola volta', () => {
    const result = cast(game(caster('flame_strike'), { resistances: ['fire'], vulnerabilities: ['radiant'],
      focus: { name: 'Luce', until: 4 } }))
    const row = result.lastPower.rows.find(r => r.name === 'B')
    expect(row.details.map(d => d.amount)).toEqual([2, 10])
    expect(row.damage).toBe(12)
    expect(result.checks).toHaveLength(1)
  })
})
