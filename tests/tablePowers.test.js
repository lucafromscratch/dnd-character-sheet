import { describe, expect, it } from 'vitest'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { getRecord } from '../src/lib/dataAccess.js'
import { toCharacterSpell } from '../src/lib/spellCatalog.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { activeOf, encounterChange, encounterPaths, newEncounter } from '../src/lib/encounter.js'
import { attacksLeft, playerChange, publicProfile, respond, seatView, tableView } from '../src/lib/liveTable.js'
import { has, pawn, speedOf } from '../src/lib/tableEffects.js'
import { planSpell } from '../src/lib/tableMagic.js'
import { spellRule, spellRules } from '../src/lib/spellProfiles.js'
import { techniques } from '../src/lib/tableTechniques.js'

const low = () => 0
const high = () => .999
function mage(...keys) {
  return fromSheet({ ...defaultCharacter(), classes: [{ classId: 'wizard', level: 7 }],
    abilities: { ...defaultCharacter().abilities, int: 18 }, savingThrowProfs: { int: true },
    spellcasting: { slots: {}, ability: 'int', spells: keys.map(key => toCharacterSpell(getRecord('spells', key))) } })
}
function game(profile, tiles = {}) {
  const s = newEncounter('A', { ...newGrid(14, 9), tiles })
  s.participants = [
    { ...blankCreature('hero'), ...profile, hp: 100, maxHp: 100, name: 'Caster', cell: 57, id: 'a', initiative: 20 },
    { ...blankCreature('hero'), hp: 100, maxHp: 100, cell: 58, id: 'b', name: 'B', initiative: 15 },
    { ...blankCreature(), hp: 100, maxHp: 100, cell: 72, id: 'c', name: 'C', initiative: 10 },
  ]
  return encounterChange(s, 'start')
}
const play = (s, fields, random = low) => playerChange(s, { ...fields, id: 'a' }, random)
const cast = (s, cells, random = low, index = 0, level = s.participants[0].spells[index].level) =>
  play(s, { kind: 'cast', cells, index, payment: activeOf(s).counters.findIndex(c => c.level === level) }, random)
const next = (s, random = low) => encounterChange(s, 'next', { id: s.activeId }, random)
const strike = (s, random = () => .65) => play(s, { kind: 'attack', target: 'b', attack: 0 }, random)
const technique = (s, move, args = {}, random = low) => play(s, { kind: 'technique', move, ...args }, random)

describe('Magia sulla griglia condivisa', () => {
  it('trasmette i dati necessari solo al proprietario e calcola CD, competenze e livello', () => {
    const m = mage('fire_bolt', 'fireball')
    const p = publicProfile(m)
    expect(p.saves.int).toBe(7)
    expect(p.spells[0]).toMatchObject({ hit: 7, dc: 15, range: 120 })
    expect(spellRule(p.spells[0]).dice).toBe('2d10')
    expect(spellRule(p.spells[1], 4).dice).toBe('9d6')
    expect(p.spells[1]).not.toHaveProperty('description')
    expect(tableView(game(m)).participants[0]).not.toHaveProperty('spells')
    expect(seatView(p).spells).toEqual(p.spells)
    expect(publicProfile({ ...m, spells: [{ ...m.spells[0], hit: 10000 }] })).toBeNull()
  })

  it('risolve ogni profilo predefinito da identificatori presenti nel catalogo', () => {
    for (const id of Object.keys(spellRules)) {
      const spell = mage(id).spells[0]
      expect(spell?.key, id).toBe(id)
      expect(spellRule(spell)).toBeTruthy()
    }
  })

  it('Salvare i morenti usa la gittata del livello, richiede un morente e non consuma slot', () => {
    const s = game(mage('spare_the_dying'))
    const spell = activeOf(s).spells[0]
    expect([1, 2, 3, 4].map(tier => spellRule({ ...spell, tier }).range)).toEqual([15, 30, 60, 120])
    expect(cast(s, [58])).toBeNull()
    const down = encounterChange(s, 'health', { id: 'b', amount: -100 })
    const near = encounterChange(down, 'place', { id: 'b', cell: 63 })
    const far = encounterChange(down, 'place', { id: 'b', cell: 64 })
    expect(cast(far, [64])).toBeNull()
    const stable = cast(near, [63])
    expect(pawn(stable, 'b')).toMatchObject({ hp: 0, deathSaves: { stable: true } })
    expect(stable).toMatchObject({ actionsSpent: 1, slotUsed: false })
    expect(cast({ ...stable, actionsSpent: 0 }, [63])).toBeNull()
    expect(cast(encounterChange(down, 'health', { id: 'b', amount: -100 }), [58])).toBeNull()
  })

  it('cura a contatto, a distanza e in area solo i bersagli selezionati ancora vivi', () => {
    const s = game(mage('cure_wounds', 'healing_word', 'mass_cure_wounds'))
    const down = encounterChange(s, 'health', { id: 'b', amount: -100 })
    const hit = encounterChange(down, 'health', { id: 'b', amount: -1 })
    const cured = cast(hit, [58])
    expect(pawn(cured, 'b')).toMatchObject({ hp: 6, deathSaves: { failures: 0 } })
    expect(cured.slotUsed).toBe(true)
    expect(has(pawn(cured, 'b'), 'prone')).toBe(true)
    expect(has(pawn(cured, 'b'), 'unconscious')).toBe(false)
    const remote = encounterChange(hit, 'place', { id: 'b', cell: 64 })
    expect(cast(remote, [64])).toBeNull()
    expect(cast(remote, [64], low, 1)).toMatchObject({ bonusUsed: true, slotUsed: true })
    const dead = encounterChange(remote, 'health', { id: 'b', amount: -100 })
    expect(cast(dead, [64], low, 1)).toBeNull()
    activeOf(remote).counters.push({ type: 'slot', level: 5, remaining: 1 })
    expect(cast(remote, [57], low, 2)).toBeNull()
    expect(cast(remote, [57, 64], low, 2)).toBeNull()
    expect(cast(remote, [58, 64, 64], low, 2)).toBeNull()
    const mass = cast(remote, [58, 64], low, 2)
    expect(mass.lastPower.rows).toEqual([{ name: 'B', healed: 9 }])
    expect(pawn(mass, 'b').hp).toBe(9)
  })

  it('Guarigione e Parola del potere guarisci rimuovono soltanto le condizioni previste', () => {
    const s = game(mage('heal', 'power_word_heal'))
    activeOf(s).counters.push({ type: 'slot', level: 6, remaining: 1 }, { type: 'slot', level: 9, remaining: 1 })
    pawn(s, 'b').effects = ['blinded', 'deafened', 'poisoned', 'charmed', 'stunned'].map(key => ({ key }))
    const fallen = encounterChange(s, 'health', { id: 'b', amount: -100 })
    const heal = pawn(cast(fallen, [58]), 'b')
    expect(heal.hp).toBe(70)
    expect(heal.effects.map(e => e.key)).toEqual(['charmed', 'stunned', 'prone'])
    const word = pawn(cast(fallen, [58], low, 1), 'b')
    expect(word.hp).toBe(100)
    expect(word.effects.map(e => e.key)).toEqual(['blinded', 'deafened', 'prone'])
  })

  it('un incantesimo con tiro per colpire a contatto provoca due fallimenti. Un TS ad area ne provoca uno', () => {
    const s = game(mage('chill_touch', 'fireball'))
    const down = encounterChange(s, 'health', { id: 'b', amount: -100 })
    const touch = cast(down, [58], () => .5)
    expect(touch.lastPower.rows[0].critical).toBe(true)
    expect(pawn(touch, 'b').deathSaves.failures).toBe(2)
    const blast = cast(down, [58], low, 1)
    expect(pawn(blast, 'b').deathSaves.failures).toBe(1)
  })

  it('usa un tiro di danno comune, TS indipendenti e metà danni, include alleati e conta una sola volta le creature grandi', () => {
    const s = game(mage('fireball'))
    s.participants[2].size = 'large'
    s.participants[1].saves.dex = 20
    const hit = cast(s, [58])
    expect(hit.lastPower.rows.map(r => r.damage)).toEqual([8, 4, 8])
    expect(hit.participants.map(p => p.hp)).toEqual([92, 96, 92])
    expect(hit.slotUsed).toBe(true)
    expect(attacksLeft(hit, activeOf(hit))).toBe(0)
    expect(cast(hit, [58])).toBeNull()
    expect(activeOf(hit).counters.find(c => c.level === 3).remaining).toBe(2)
    expect(activeOf(s).counters.find(c => c.level === 3).remaining).toBe(3)
  })

  it('blocca celle oltre i muri, comandi fuori turno, slot insufficienti e bersagli contraffatti', () => {
    const s = game(mage('fireball'), { 59: 'wall' })
    for (const cells of [[60], [-1], [59], [1, 2], []]) expect(cast(s, cells)).toBeNull()
    expect(cast(s, [58], low, 0, 1)).toBeNull()
    expect(playerChange(s, { kind: 'cast', id: 'b', index: 0, payment: 2, cells: [58] })).toBeNull()
    expect(planSpell(s, { shape: 'burst', radius: 20, range: 150 }, [58]).cells).not.toContain(60)
  })

  it('distingue cono, linea e teletrasporto e non attraversa porte chiuse', () => {
    const s = game(mage('burning_hands', 'lightning_bolt', 'misty_step'), { 60: 'door' })
    const cone = cast(s, [59])
    expect(cone.lastPower.cells).toContain(73)
    expect(cone.lastPower.cells).not.toContain(57)
    const line = cast(s, [59], low, 1)
    expect(line.lastPower.cells).toEqual([58, 59])
    expect(cast(s, [58], low, 2)).toBeNull()
    expect(cast(s, [61], low, 2)).toBeNull()
    const blink = cast(s, [59], low, 2)
    expect(blink).toMatchObject({ bonusUsed: true, spent: 0 })
    expect(activeOf(blink).cell).toBe(59)
  })

  it('limita i bersagli scelti, consente più proiettili sulla stessa pedina e scala gli slot', () => {
    const s = game(mage('magic_missile', 'bless'))
    expect(cast(s, [58]).participants.map(p => p.hp)).toEqual([100, 94, 100])
    expect(cast(s, [58, 72]).participants.map(p => p.hp)).toEqual([100, 98, 96])
    expect(cast(s, [58, 58, 72]).participants.map(p => p.hp)).toEqual([100, 96, 98])
    expect(cast(s, [58, 58, 72, 72])).toBeNull()
    expect(cast(s, [58, 58, 72, 72], low, 0, 2)).toBeTruthy()
    expect(cast(s, [58, 58], low, 1)).toBeNull()
  })

  it('termina lo svantaggio di Beffa crudele al turno del bersaglio', () => {
    const mocked = cast(game(mage('vicious_mockery')), [58])
    const turn = next(mocked)
    expect(has(activeOf(turn), 'sap')).toBe(true)
    expect(has(pawn(next(turn), 'b'), 'sap')).toBe(false)
  })

  it('effettua i controlli di concentrazione anche sui PF temporanei e ripete i TS a fine turno', () => {
    const s = game(mage('hold_person'))
    activeOf(s).temp = 5
    const held = cast(s, [58])
    expect(has(pawn(held, 'b'), 'paralyzed')).toBe(true)
    expect(cast(s, [72])).toBeNull()
    const lost = encounterChange(held, 'health', { id: 'a', amount: -1 }, low)
    expect(lost.checks[0].save.success).toBe(false)
    expect(activeOf(lost).focus).toBeNull()
    expect(has(pawn(lost, 'b'), 'paralyzed')).toBe(false)
    const turn = next(held)
    expect(encounterPaths(turn).size).toBe(0)
    expect(has(pawn(next(turn, high), 'b'), 'paralyzed')).toBe(false)
  })

  it('applica terreno difficile, danni da attraversamento e rimozione dell’area', () => {
    const s = game(mage('spike_growth'))
    const zone = cast(s, [59])
    expect(zone.zones).toHaveLength(1)
    const pause = play(zone, { kind: 'move', cell: 43 })
    expect(pause.interrupt).toMatchObject({ trigger: 'opportunity', id: 'c' })
    const step = respond(pause, { id: 'c', index: -1 }, low)
    expect(step.spent).toBe(10)
    expect(activeOf(step).hp).toBe(98)
    expect(step.zones).toHaveLength(0)
    expect(play(zone, { kind: 'releaseFocus' }).zones).toHaveLength(0)
  })

  it('richiede un’azione e una prova di Atletica per liberarsi da Intralciare', () => {
    const s = game(mage('entangle'))
    s.participants[1].athletics = 14
    const turn = next(cast(s, [58]))
    expect(speedOf(activeOf(turn))).toBe(0)
    const command = { kind: 'escape', id: 'b', index: 0 }
    const free = playerChange(turn, command, low)
    expect(free.lastPower.rows[0].skill).toMatchObject({ success: true, dc: 15, total: 15 })
    expect(attacksLeft(free, activeOf(free))).toBe(0)
    expect(speedOf(activeOf(free))).toBe(30)
    expect(has(pawn(free, 'c'), 'restrained')).toBe(true)
    expect(free.zones).toHaveLength(1)
    expect(playerChange(free, command)).toBeNull()
    activeOf(turn).athletics = 0
    expect(has(activeOf(playerChange(turn, command, low)), 'restrained')).toBe(true)
  })

  it('conserva tutti i TS di concentrazione provocati da una singola area', () => {
    const s = game(mage('fireball'))
    for (const p of s.participants) p.focus = { name: 'Luce', until: 10 }
    const result = cast(s, [58])
    expect(tableView(result).checks.map(check => check.name)).toEqual(['Caster', 'B', 'C'])
    expect(result.participants.every(p => !p.focus)).toBe(true)
  })

  it('applica cure, critici magici, rallentamento e scadenza a inizio turno', () => {
    const s = game(mage('cure_wounds', 'ray_of_frost'))
    s.participants[1].hp = 45
    expect(pawn(cast(s, [58]), 'b').hp).toBe(51)
    const frozen = cast(s, [58], high, 1)
    expect(pawn(frozen, 'b').hp).toBe(13)
    expect(speedOf(activeOf(next(frozen)))).toBe(20)
    expect(speedOf(pawn(next(next(next(frozen))), 'b'))).toBe(30)
  })

  it('fa scadere gli effetti anche se il turno della sorgente viene saltato', () => {
    const frozen = cast(game(mage('ray_of_frost')), [58], high)
    activeOf(frozen).team = 'monster'
    activeOf(frozen).hp = 0
    const turn = next(next(next(frozen)))
    expect(turn.round).toBe(2)
    expect(speedOf(activeOf(turn))).toBe(30)
  })
})

function trained(mastery) {
  return game({ attacks: [{ name: 'A', range: 5, long: 5, melee: true, hit: 3, damage: '1d6+3', ability: 3, dc: 14, mastery }],
    counters: [{ type: 'resource', remaining: 3, total: 4 }], training: { level: 5, index: 0, die: 8, dc: 15,
      moves: ['trip_attack', 'precision_attack', 'pushing_attack', 'menacing_attack'].map(id => ({ id, name: id, group: 'followUp' })) } })
}

describe('Tecniche condivise', () => {
  it('rifiuta maestrie e tempi di attivazione impropri tra le manovre proposte', () => {
    const p = activeOf(trained('graze'))
    p.counters[0] = { ...p.counters[0], name: 'Dadi', cost: 'free', effect: 'spend' }
    expect(publicProfile(p)).toBeTruthy()
    p.training.moves[0].group = 'special'
    expect(publicProfile(p)).toBeNull()
    p.training.moves[0].id = 'nick'
    expect(publicProfile(p)).toBeNull()
  })
  it('estrapola la maestria dalla competenza della scheda e permette una sola manovra per colpo', () => {
    const c = { ...defaultCharacter(), weaponMasteries: ['warhammer'],
      equipment: [{ id: 'item', ref: 'warhammer', name: 'Martello', qty: 1, equipped: true }] }
    expect(publicProfile(fromSheet(c)).attacks[0].mastery).toBe('push')
    const s = strike(trained('slow'))
    const trip = technique(s, 'trip_attack')
    expect(activeOf(trip).counters[0].remaining).toBe(2)
    expect(has(pawn(trip, 'b'), 'prone')).toBe(true)
    expect(technique(trip, 'menacing_attack')).toBeNull()
    const slow = technique(trip, 'slow', { attack: 0 })
    expect(speedOf(pawn(slow, 'b'))).toBe(20)
    expect(technique(slow, 'slow', { attack: 0 })).toBeNull()
    const stood = playerChange(next(slow), { id: 'b', kind: 'stand' })
    expect(stood.spent).toBe(10)
    expect(has(activeOf(stood), 'prone')).toBe(false)
  })

  it('ferma la spinta davanti a un muro, rispetta la taglia e non consuma il movimento', () => {
    const s = strike(trained('push'))
    s.grid.tiles[60] = 'wall'
    const pushed = technique(s, 'push', { attack: 0 })
    expect(pawn(pushed, 'b').cell).toBe(59)
    expect(pushed.spent).toBe(0)
    s.participants[1].size = 'huge'
    expect(technique(s, 'push', { attack: 0 })).toBeNull()
  })

  it('il dado di una manovra sul colpo che porta a zero non causa un secondo fallimento', () => {
    const s = trained('slow')
    pawn(s, 'b').hp = 1
    const down = strike(s)
    expect(pawn(down, 'b').hp).toBe(0)
    const trip = technique(down, 'trip_attack')
    expect(pawn(trip, 'b').deathSaves.failures).toBe(0)
    expect(tableView(down)).not.toHaveProperty('hitRemainder')
  })

  it('applica i danni delle spine anche a chi viene spinto nell’area', () => {
    const s = strike(trained('push'))
    s.zones = [{ key: 'spikes', cells: [59, 60], source: 'c' }]
    const pushed = technique(s, 'push', { attack: 0 })
    expect(pawn(pushed, 'b').cell).toBe(60)
    expect(pawn(pushed, 'b').hp).toBe(pawn(s, 'b').hp - 4)
    expect(pushed.spent).toBe(0)
  })

  it('impedisce il movimento verso la fonte della paura senza bloccare la fuga', () => {
    const s = technique(strike(trained('push')), 'menacing_attack')
    const turn = next(technique(s, 'push', { attack: 0 }))
    const paths = encounterPaths(turn)
    expect(activeOf(turn).cell).toBe(60)
    expect(paths.has(59)).toBe(false)
    expect(paths.has(61)).toBe(true)
    expect(playerChange(turn, { kind: 'move', id: 'b', cell: 59 })).toBeNull()
  })

  it('limita il d8 gratuito alle schede abilitate e lo concede una sola volta per turno', () => {
    const s = strike(trained('topple'))
    expect(technique(s, 'trip_attack', { free: true })).toBeNull()
    activeOf(s).training.relentless = true
    activeOf(s).training.die = 12
    activeOf(s).attacksPerTurn = 2
    activeOf(s).counters[0].remaining = 0
    expect(technique(s, 'trip_attack')).toBeNull()
    const free = technique(s, 'trip_attack', { free: true }, high)
    expect(free.lastPower.rows[0].die).toBe(8)
    expect(activeOf(free).counters[0].remaining).toBe(0)
    expect(technique(strike(free), 'trip_attack', { free: true })).toBeNull()
  })

  it('blocca il danno doppio da Colpo di striscio seguito da Attacco preciso', () => {
    const miss = strike(trained('graze'), low)
    const graze = technique(miss, 'graze', { attack: 0 })
    expect(pawn(graze, 'b').hp).toBe(97)
    expect(technique(graze, 'precision_attack')).toBeNull()
  })

  it('verifica il TS di Rovesciamento, la CD dell’arma e il recupero del colpo mancato', () => {
    const s = trained('topple')
    const result = technique(strike(s), 'topple', { attack: 0 }, high)
    expect(result.lastPower.rows[0].save).toMatchObject({ ability: 'con', dc: 14, success: true })
    expect(has(pawn(result, 'b'), 'prone')).toBe(false)
    const miss = strike(s, () => .2)
    expect(techniques(miss).map(m => m.key)).toEqual(['precision_attack'])
    const recovered = technique(miss, 'precision_attack', {}, high)
    expect(recovered.follow.hit).toBe(true)
    expect(pawn(recovered, 'b').hp).toBe(91)
    expect(attacksLeft(recovered, activeOf(recovered))).toBe(0)
  })

  it('concede un solo fendente extra contro una seconda pedina vicina', () => {
    const s = strike(trained('cleave'))
    expect(technique(s, 'cleave', { attack: 0, cell: 58 })).toBeNull()
    const cleave = technique(s, 'cleave', { attack: 0, cell: 72 }, high)
    expect(pawn(cleave, 'c').hp).toBe(88)
    expect(cleave.attacksUsed).toBe(1)
    expect(techniques(cleave).some(m => m.key === 'cleave')).toBe(false)
  })
})
