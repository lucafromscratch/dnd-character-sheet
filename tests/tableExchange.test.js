import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { fetchCharacter, recordFor, saveRecords } from '../src/lib/characterArchive.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { combatEquipment } from '../src/lib/combatEquipment.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { encounterChange, initiativeMode, newEncounter } from '../src/lib/encounter.js'
import { playerChange, publicProfile, seatView, tableView } from '../src/lib/liveTable.js'
import { addEffect, defense, pawn, savingThrow, speedOf } from '../src/lib/tableEffects.js'
import { payments } from '../src/lib/tableMagic.js'
import { ammoLimit, correctAmmo, weaponReady } from '../src/lib/tableGear.js'
import { prepareLink, rememberLink, syncLinkedSheet } from '../src/lib/tableSheet.js'

const gear = (ref, qty = 1, equipped = true) => ({ id: 'secret-' + ref, ref, qty, equipped, name: ref, notes: 'private' })
const hero = (name, equipment, extra) => ({ ...defaultCharacter(), name,
  equipment, classes: [{ classId: 'fighter', level: 5 }], ...extra })
const grip = (s, id, operation, data) => playerChange(s, { id, kind: 'grip', operation, ...data })
const give = (s, id = 'a', target = 'b', slot = 0, side = 'right', amount = 1) =>
  grip(s, id, 'give', { target, slot, side: side ?? undefined, amount })
const reply = (s, id, index) => playerChange(s, { kind: 'react', id, index })
const attack = (s, id, attack) => playerChange(s, { kind: 'attack', id, target: 'm', attack }, () => 0)
const pass = s => encounterChange(s, 'next', { id: s.activeId })
const drop = (s, id = 'a') => grip(s, id, 'drop', { side: 'right', slot: 0 })
const pickup = (s, id, side = 'right') => grip(s, id, 'pickup', { object: s.ground[0].id, side })
const read = async c => (await fetchCharacter(c.meta.id)).sheet
async function sync(s) {
  for (const id of ['a','b']) await syncLinkedSheet(id, seatView(pawn(s, id), s))
}

async function setup(a, b) {
  const s = newEncounter('Scambi', newGrid(8))
  for (const [id, c, cell] of [['a', a, 9], ['b', b, 10]]) {
    const [row] = await saveRecords([{ record: recordFor(c), expected: null }])
    const sources = {}
    const profile = fromSheet(c, undefined, sources)
    const link = prepareLink(id, row, c, profile, sources)
    await rememberLink(link)
    const p = publicProfile({ ...profile, binding: link.binding })
    expect(p).toBeTruthy()
    s.participants.push({ ...blankCreature('hero'), ...p, id, cell, initiative: 30 - cell })
  }
  s.participants.push({ ...blankCreature(), name: 'Goblin', id: 'm', cell: 18, initiative: 1 })
  return encounterChange(s, 'start')
}

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
afterEach(() => vi.unstubAllGlobals())

describe('Oggetti di un altro partecipante', () => {
  it('ricalcola Tiro e competenza per chi riceve un arco senza salvarli come bonus dell’arma', async () => {
    const a = hero('A', [gear('shortbow', 1, false)], {
      attacks: [{ id: 'my-bow', weaponId: 'shortbow', name: 'Arco', ability: 'int',
        proficient: false, extraBonus: 1, damageDice: '1d6', damageType: 'perforante' }],
    })
    const b = hero('B', [gear('arrows', 4, false)], {
      abilities: { ...defaultCharacter().abilities, dex: 16 },
      classes: [{ classId: 'fighter', level: 5, subclassId: 'champion' }],
      featureChoices: { fighting_style: ['archery'] },
    })
    const s = await setup(a, b)
    const done = reply(give(s, 'a', 'b', 0, null), 'b', 1)
    const bow = p => p.attacks.find(a => a.stock === 'arrows')
    expect(bow(pawn(done, 'b'))).toMatchObject({ hit: 9, damage: '1d6+3' })
    await sync(done)
    const saved = await read(b)
    expect(saved.attacks[0]).toMatchObject({ extraBonus: 1, ability: 'dex', proficient: true })
    expect(bow(fromSheet(saved)).hit).toBe(9)
  })

  it('raccoglie lontano dal proprietario, usa la propria competenza e maestria, rilancia e restituisce alla pila originale', async () => {
    const a = hero('A', [gear('dagger')], { abilities: { ...defaultCharacter().abilities, str: 16, dex: 8 } })
    const b = hero('B', [], { abilities: { ...defaultCharacter().abilities, str: 10, dex: 18 }, weaponMasteries: ['dagger'] })
    const s = await setup(a, b)
    const thrown = attack(s, 'a', 1)
    expect(thrown.ground[0].cell).toBe(18)
    const remote = encounterChange(thrown, 'place', { id: 'a', cell: 45 })
    const turn = pass(remote)
    expect(grip(turn, 'b', 'return', { object: turn.ground[0].id })).toBeNull()
    const took = pickup(turn, 'b')
    expect(took.ground).toEqual([])
    expect(pawn(took, 'b').attacks[1]).toMatchObject({ hit: 7, damage: '1d4+4', mastery: 'nick', remaining: 1 })
    expect(attack(took, 'b', 1)).toBeTruthy()
    expect(grip(took, 'b', 'pickup', { object: turn.ground[0].id, side: 'left' })).toBeNull()
    await sync(took)
    const saved = await read(b)
    expect((await read(a)).equipment[0].qty).toBe(0)
    expect(saved.equipment).toHaveLength(1)
    expect(saved.hands.right).toBe('equipment/' + saved.equipment[0].id)
    expect(saved.attacks[0]).toMatchObject({ equipmentId: saved.equipment[0].id, ability: 'dex', proficient: true })
    expect(combatEquipment(saved).ready[0].held).toEqual(['right'])
    expect(JSON.stringify(saved)).not.toContain('secret-dagger')
    await sync(structuredClone(took))
    expect(await read(b)).toEqual(saved)
    const again = attack(took, 'b', 2)
    expect(again.ground[0]).toMatchObject({ owner: 'b', cell: 18 })
    await sync(again)
    expect((await read(b)).equipment).toEqual([])
    const home = pickup(encounterChange(pass(pass(again)), 'place', { id: 'a', cell: 9 }), 'a')
    await sync(home)
    expect((await read(a)).equipment).toEqual(a.equipment)
    expect((await read(b)).hands).toEqual(b.hands)
    await sync(s)
    expect((await read(a)).equipment).toEqual(a.equipment)
    expect((await read(b)).attacks).toEqual([])
  })

  it('richiede il destinatario corretto, la portata e il consenso. Il rifiuto non costa nulla', async () => {
    const s = await setup(hero('A', [gear('longsword')]), hero('B', []))
    expect(give(s, 'b', 'a')).toBeNull()
    expect(give(s, 'a', 'a')).toBeNull()
    expect(give(s, 'a', 'b', 0, 'left')).toBeNull()
    expect(give(s, 'a', 'b', 0, 'right', 2)).toBeNull()
    expect(give(encounterChange(s, 'place', { id: 'b', cell: 12 }))).toBeNull()
    expect(give(encounterChange(s, 'health', { id: 'b', amount: -10 }))).toBeNull()
    const pending = give(s)
    expect(tableView(pending).interrupt).not.toHaveProperty('gift')
    expect(tableView(pending).interrupt).not.toHaveProperty('resume')
    expect(seatView(pawn(pending, 'm'), pending).giftOffer).toBeUndefined()
    expect(seatView(pawn(pending, 'b'), pending).giftOffer.gift.name).toBe('longsword')
    expect(pass(pending)).toBeNull()
    expect(reply(pending, 'a', 0)).toBeNull()
    expect(reply(pending, 'b', 10)).toBeNull()
    const declined = reply(pending, 'b', -1)
    expect(declined).toMatchObject({ ...s, interrupt: null, tradeResult: { accepted: false } })
    expect(seatView(pawn(declined, 'm'), declined).tradeResult).toBeUndefined()
    const accepted = reply(structuredClone(pending), 'b', 2)
    expect(accepted.interactionUsed).toBe(true)
    expect(pawn(accepted, 'b').grip.left).toBe(0)
    expect(pawn(accepted, 'b').reacted).toBeFalsy()
    expect(attack(accepted, 'a', 0)).toBeNull()
    expect(reply(accepted, 'b', 2)).toBeNull()
  })

  it('scambia le armi solo dopo la controconferma e annulla entrambe le scritture', async () => {
    const a = hero('A', [gear('dagger'), gear('shield')])
    const b = hero('B', [gear('longsword'), gear('shield')], { classes: [{ classId: 'wizard', level: 1 }] })
    const s = await setup(a, b)
    const pending = give(s)
    expect(pending.interrupt.options.map(o => o.key)).toEqual(['pack', 'swap'])
    const back = reply(pending, 'b', 1)
    expect(back.interrupt.id).toBe('a')
    expect(reply(back, 'a', -1).participants).toEqual(s.participants)
    const done = reply(back, 'a', 0)
    expect(done).toMatchObject({ interactionUsed: true, actionsSpent: 1 })
    await sync(done)
    for (const [c, weapon] of [[a, 'longsword'], [b, 'dagger']]) {
      const current = await read(c)
      expect(current.equipment.map(o => o.qty)).toEqual([0, 1, 1])
      expect(current.equipment[2].ref).toBe(weapon)
      expect(current.hands.right).toBe('equipment/' + current.equipment[2].id)
      expect(current.hands.left).toBe('equipment/secret-shield')
    }
    await sync(back)
    expect((await read(a)).equipment).toEqual(a.equipment)
    expect((await read(b)).equipment).toEqual(b.equipment)
  })

  it('consuma la pozione ricevuta e conserva quantità e cariche dei kit anche dopo un annullamento', async () => {
    const a = hero('A', [gear('potion_of_healing', 4, false), { ...gear('healers_kit', 2), kitUsesSpent: 7 }])
    const b = hero('B', [], { hp: { current: 1, max: 10, temp: 0 } })
    const s = await setup(a, b)
    const kit = reply(give(s, 'a', 'b', 0, null), 'b', 0)
    const both = reply(give(kit, 'a', 'b', 1, null, 2), 'b', 0)
    expect(both.actionsSpent).toBe(1)
    expect(give(both, 'a', 'b', 1, null)).toBeNull()
    await sync(both)
    expect((await read(b)).equipment[0]).toMatchObject({ ref: 'healers_kit', qty: 1, kitUsesSpent: 7 })
    expect((await read(a)).equipment.map(item => item.qty)).toEqual([2, 1])
    const index = pawn(both, 'b').counters.findIndex(c => c.effect === 'potion')
    const use = playerChange(pass(both), { id: 'b', kind: 'use', index, amount: 1 }, () => 0)
    await sync(use)
    expect((await read(b)).equipment[1].qty).toBe(1)
    expect((await read(b)).hp.current).toBe(5)
    await sync(s)
    expect((await read(b)).equipment).toEqual([])
    expect((await read(a)).equipment).toEqual(a.equipment)
  })

  it('separa arco e munizioni, usa le frecce di chi spara e non eredita la maestria del donatore', async () => {
    const a = hero('A', [gear('longbow'), gear('arrows', 6, false)], { weaponMasteries: ['longbow'] })
    const b = hero('B', [gear('arrows', 1)], { classes: [{ classId: 'wizard', level: 1 }] })
    const s = await setup(a, b)
    const got = reply(give(s), 'b', 1)
    const bow = pawn(got, 'b').attacks[1]
    expect(bow).toMatchObject({ remaining: 1, hit: 0, consume: true })
    expect(bow.mastery).toBeUndefined()
    const both = reply(give(got, 'a', 'b', 1, null, 3), 'b', 0)
    const shot = attack(pass(both), 'b', 1)
    expect(pawn(shot, 'b').attacks[1].remaining).toBe(3)
    expect(ammoLimit(pawn(shot, 'a'), 'arrows')).toBe(3)
    expect(ammoLimit(pawn(shot, 'b'), 'arrows')).toBe(4)
    expect(correctAmmo(pawn(shot, 'a'), 'arrows', 6)).toBe(pawn(shot, 'a'))
    expect(correctAmmo(pawn(shot, 'b'), 'arrows', 4).load[0].qty).toBe(1)
    await sync(shot)
    expect((await read(a)).equipment.map(o => o.qty)).toEqual([0, 3])
    expect((await read(b)).equipment.map(o => o.qty)).toEqual([0, 1, 3])
    await sync(s)
    expect((await read(b)).equipment).toEqual(b.equipment)
  })

  it('un’arma riposta può tornare alla mano di partenza e restare utilizzabile anche sulla scheda', async () => {
    const a = hero('A', [gear('longsword', 1, false)])
    const b = hero('B', [gear('longsword')])
    const s = await setup(a, b)
    const got = reply(give(s, 'a', 'b', 0, null), 'b', 1)
    await sync(got)
    expect((await read(b)).equipment.map(item => item.qty)).toEqual([1, 1])
    const returned = reply(give(pass(got), 'b', 'a', 1, 'left'), 'a', 1)
    await sync(returned)
    const weapon = pawn(returned, 'a').attacks.at(-1)
    expect(weaponReady(pawn(returned, 'a'), weapon)).toBe(true)
    expect(weapon.damage).toMatch(/1d8/)
    expect((await read(b)).equipment).toEqual(b.equipment)
    expect(combatEquipment(await read(a)).ready[0].held).toEqual(['right'])
    await sync(s)
    expect((await read(a)).equipment).toEqual(a.equipment)
  })

  it('un oggetto personale resta separato dagli omonimi e non trasferisce note o identificativi locali', async () => {
    const item = { id: 'secret-01', name: 'Rubino', qty: 2, weight: 0.1, custom: true, notes: 'segreto' }
    const a = hero('A', [item])
    const b = hero('B', [{ ...item, id: 'other', notes: 'local' }])
    const s = await setup(a, b)
    const done = reply(give(s, 'a', 'b', 0, null), 'b', 0)
    await sync(done)
    const saved = await read(b)
    expect(saved.equipment[0]).toEqual(b.equipment[0])
    expect(saved.equipment[1]).toMatchObject({ name: 'Rubino', qty: 1, weight: .1, equipped: false, notes: '' })
    expect(saved.equipment[1].id).not.toBe(item.id)
    const held = grip(pass(done), 'b', 'draw', { side: 'left', slot: 1 })
    await sync(held)
    expect((await read(b)).hands.left).toBe('equipment/' + saved.equipment[1].id)
    const fallen = encounterChange(held, 'health', { id: 'b', amount: -10 })
    expect(fallen.ground[0]).toMatchObject({ owner: 'b', name: 'Rubino' })
    await sync(fallen)
    expect((await read(b)).equipment).toEqual(b.equipment)
    const finish = encounterChange(fallen, 'finish', { recover: [fallen.ground[0].id] })
    await sync(finish)
    expect((await read(b)).equipment).toEqual(saved.equipment)
    expect((await read(a)).equipment[0].qty).toBe(1)
  })

  it('recupera un oggetto nello zaino personale, non può prendere a distanza o a mani piene', async () => {
    const a = hero('A', [gear('longsword')])
    const b = hero('B', [gear('dagger'), gear('shield')])
    const s = await setup(a, b)
    const down = pass(drop(s))
    expect(pickup(down, 'b')).toBeNull()
    const free = grip(down, 'b', 'stow', { side: 'right', slot: 0 })
    expect(pickup(encounterChange(free, 'place', { id: 'b', cell: 12 }), 'b')).toBeNull()
    const kept = grip(free, 'b', 'keep', { object: free.ground[0].id })
    const actor = pawn(kept, 'b')
    expect(actor.grip.right).toBe(null)
    expect(weaponReady(actor, actor.attacks.at(-1))).toBe(false)
    expect(kept.actionsSpent).toBe(1)
    await sync(kept)
    expect((await read(b)).equipment.at(-1).ref).toBe('longsword')
  })
})

describe('Scudi e armature al tavolo', () => {
  const adventurer = (items, overrides = {}) => hero('A', items, { acMode: 'automatic', ...overrides })
  const wait = s => encounterChange(s, 'waitForArmor', { id: s.activeId })
  const nextRound = s => pass(pass(pass(s)))

  it.each([
    ['leather_armor', 10, 10, 15],
    ['half_plate', 50, 10, 17],
    ['plate_armor', 100, 50, 18],
  ])('%s richiede round interi e aggiorna la CA solo al termine', async (ref, don, doff, ac) => {
    const a = adventurer([gear(ref, 1, false)], { abilities: { ...defaultCharacter().abilities, dex: 18 }, ac: 14 })
    const s = await setup(a, hero('B', []))
    const start = grip(s, 'a', 'don', { slot: 0 })
    expect(start.actionsSpent).toBe(1)
    expect(attack(start, 'a', 0)).toBeNull()
    expect(pawn(start, 'a')).toMatchObject({ ac: 14, worn: null, changing: { remaining: don } })
    expect(give(start, 'a', 'b', 0, null)).toBeNull()
    expect(grip({ ...start, surged: true }, 'a', 'don', { slot: 0 })).toBeNull()
    const turn = nextRound(start)
    expect(turn.actionsSpent).toBe(1)
    expect(pawn(turn, 'a').changing.remaining).toBe(don - 1)
    await sync(turn)
    expect((await read(a)).equipment[0].equipped).toBe(false)
    const dressed = wait(structuredClone(turn))
    expect(dressed).toMatchObject({ round: 1 + don, activeId: 'a', actionsSpent: 0 })
    expect(pawn(dressed, 'a')).toMatchObject({ ac, worn: 0, changing: null })
    expect(speedOf(pawn(dressed, 'a'))).toBe(ref === 'plate_armor' ? 20 : 30)
    await sync(dressed)
    expect(await read(a)).toMatchObject({ ac, equipment: [{ equipped: true }] })
    const removing = grip(dressed, 'a', 'doff', { slot: 0 })
    expect(pawn(removing, 'a')).toMatchObject({ ac, worn: 0, changing: { remaining: doff } })
    expect(give(removing, 'a', 'b', 0, null)).toBeNull()
    const done = wait(removing)
    expect(done.round).toBe(1 + don + doff)
    expect(pawn(done, 'a')).toMatchObject({ ac: 14, worn: null, changing: null })
    await sync(done)
    expect(await read(a)).toMatchObject({ ac: 14, equipment: [{ equipped: false }] })
  })

  it('scambia armatura e scudo nello zaino e annulla anche dopo il cambio', async () => {
    const a = adventurer([gear('shield', 1, false)])
    const b = hero('B', [gear('chain_mail', 1, false)], { acMode: 'automatic', featureChoices: { fighting_style: ['defense'] } })
    const s = await setup(a, b)
    const offer = give(s, 'a', 'b', 0, null)
    expect(offer.interrupt.options.map(o => o.key)).toEqual(['pack', 'swap'])
    expect(JSON.stringify(tableView(offer))).not.toContain('chain_mail')
    const confirmation = reply(offer, 'b', 1)
    expect(reply(confirmation, 'a', -1).participants).toEqual(s.participants)
    const swapped = reply(confirmation, 'a', 0)
    await sync(swapped)
    for (const c of [a, b]) {
      const current = await read(c)
      expect(current.equipment.map(o => o.qty)).toEqual([0, 1])
      expect(current.equipment[1].equipped).toBe(false)
      expect(current.ac).toBe(10)
    }
    const shield = grip(pass(swapped), 'b', 'don', { slot: 1, side: 'right' })
    const armor = wait(grip(pass(pass(shield)), 'a', 'don', { slot: 1 }))
    await sync(armor)
    expect((await read(b)).ac).toBe(12)
    expect((await read(b)).hands.right).toBe('equipment/' + (await read(b)).equipment[1].id)
    expect(pawn(armor, 'a').ac).toBe(16)
    expect((await read(a)).equipment[1]).toMatchObject({ ref: 'chain_mail', equipped: true })
    expect((await read(a)).ac).toBe(16)
    await sync(s)
    for (const c of [a, b]) {
      expect((await read(c)).equipment).toEqual(c.equipment)
      expect((await read(c)).ac).toBe(10)
    }
  })

  it('toglie lo scudo con Utilizzare, lo cede, rispetta la mano scelta e l’addestramento del destinatario', async () => {
    const a = adventurer([gear('shield')], { ac: 12 })
    const b = hero('B', [gear('dagger')], { classes: [{ classId: 'wizard', level: 1 }], acMode: 'automatic' })
    const s = await setup(a, b)
    expect(give(s, 'a', 'b', 0, 'left')).toBeNull()
    expect(give(s, 'a', 'b', 0, null)).toBeNull()
    expect(grip(s, 'a', 'drop', { side: 'left', slot: 0 })).toBeNull()
    expect(grip(s, 'a', 'stow', { side: 'left', slot: 0 })).toBeNull()
    expect(grip({ ...s, attacksUsed: 1 }, 'a', 'doff', { slot: 0 })).toBeNull()
    const free = grip(s, 'a', 'doff', { slot: 0 })
    expect(free).toMatchObject({ actionsSpent: 1, interactionUsed: false })
    expect(pawn(free, 'a')).toMatchObject({ ac: 10, grip: { left: null } })
    await sync(free)
    expect((await read(a)).equipment[0].equipped).toBe(false)
    const accepted = reply(give(free, 'a', 'b', 0, null), 'b', 0)
    expect(grip(accepted, 'b', 'don', { slot: 1, side: 'left' })).toBeNull()
    const turn = pass(accepted)
    expect(grip(turn, 'b', 'draw', { slot: 1, side: 'left' })).toBeNull()
    expect(grip(turn, 'b', 'don', { slot: 1, side: 'right' })).toBeNull()
    const use = grip(turn, 'b', 'don', { slot: 1, side: 'left' })
    expect(pawn(use, 'b')).toMatchObject({ ac: 10, grip: { left: 1, right: 0 } })
    expect(grip({ ...use, surged: true }, 'b', 'don', { slot: 1, side: 'right' })).toBeNull()
    await sync(use)
    expect((await read(b)).ac).toBe(10)
    expect((await read(b)).equipment[1]).toMatchObject({ ref: 'shield', equipped: true })
    const off = grip(nextRound(use), 'b', 'doff', { slot: 1 })
    const home = reply(give(off, 'b', 'a', 1, null), 'a', 0)
    await sync(home)
    expect((await read(a)).equipment[0]).toMatchObject({ qty: 1, equipped: false })
    expect((await read(b)).equipment).toEqual(b.equipment)
    await sync(s)
    expect((await read(a)).ac).toBe(12)
    expect((await read(a)).equipment).toEqual(a.equipment)
  })

  it('corregge alla connessione una CA automatica obsoleta senza toccare la CA manuale', async () => {
    const a = adventurer([gear('shield')], { ac: 12, classes: [{ classId: 'wizard', level: 1 }] })
    const b = hero('B', [gear('shield')], { ac: 17 })
    const s = await setup(a, b)
    await sync(s)
    expect((await read(a)).ac).toBe(10)
    expect((await read(b)).ac).toBe(17)
  })

  it('non usa Attacco Extra o la mano occupata e permette di spendere Azione impetuosa per lo scudo', async () => {
    const a = adventurer([gear('longbow'), gear('shield', 1, false), gear('arrows', 5)], {
      features: [{ id: 'extra_attack' }], classes: [{ classId: 'fighter', level: 5 }],
    })
    const s = await setup(a, hero('B', []))
    const actor = pawn(s, 'a')
    const don = state => grip(state, 'a', 'don', { slot: 2, side: 'left' })
    expect(actor.attacksPerTurn).toBe(2)
    expect(weaponReady(actor, actor.attacks[0])).toBe(true)
    const used = { ...s, attacksUsed: 1, weaponChange: true }
    expect(don(used)).toBeNull()
    const dressed = don({ ...used, surged: true })
    expect(dressed.actionsSpent).toBe(1)
    expect(weaponReady(pawn(dressed, 'a'), actor.attacks[0])).toBe(false)
    expect(grip(dressed, 'a', 'doff', { slot: 2 })).toBeNull()
  })

  it('riserva solo una copia, interrompe il cambio e blocca l’attesa per chi sta morendo', async () => {
    const a = adventurer([gear('chain_shirt', 2, false), gear('half_plate', 1, false)])
    const s = await setup(a, hero('B', []))
    const start = grip(s, 'a', 'don', { slot: 0 })
    expect(give(start, 'a', 'b', 0, null, 2)).toBeNull()
    const accepted = reply(give(start, 'a', 'b', 0, null), 'b', 0)
    const interrupted = grip(accepted, 'a', 'cancelArmor')
    expect(interrupted.actionsSpent).toBe(1)
    expect(pawn(interrupted, 'a')).toMatchObject({ ac: 10, worn: null, changing: null })
    expect(pawn(encounterChange(accepted, 'finish'), 'a').changing).toBeNull()
    expect(pawn(encounterChange(accepted, 'health', { id: 'a', amount: -10 }), 'a').changing).toBeNull()
    expect(wait(encounterChange(accepted, 'health', { id: 'b', amount: -10 }))).toBeNull()
    const done = wait(accepted)
    expect(pawn(done, 'a').load[0].qty).toBe(1)
    expect(grip(done, 'a', 'don', { slot: 1 })).toBeNull()
    expect(give(done, 'a', 'b', 0, null)).toBeNull()
    await sync(done)
    expect((await read(a)).equipment[0]).toMatchObject({ qty: 1, equipped: true })
  })

  it('trasferisce le statistiche personalizzate e somma la correzione manuale e le magie una volta sola', async () => {
    const item = { ...gear('custom', 1, false), ref: undefined, custom: true,
      armor: { category: 'medium', ac: { base: 15, addDex: true, dexMax: 2 }, secret: 'private' } }
    const a = adventurer([item])
    const b = hero('B', [], { ac: 15, abilities: { ...defaultCharacter().abilities, dex: 16 },
      featureChoices: { fighting_style: ['defense'] } })
    const s = await setup(a, b)
    const received = pass(reply(give(s, 'a', 'b', 0, null), 'b', 0))
    const done = wait(grip(received, 'b', 'don', { slot: 0 }))
    const kept = addEffect(done, 'b', { key: 'shielded' })
    expect(pawn(kept, 'b').ac).toBe(20)
    expect(defense(pawn(kept, 'b'))).toBe(22)
    await sync(kept)
    await sync(structuredClone(kept))
    const current = await read(b)
    expect(current).toMatchObject({ ac: 20, acMode: 'manual', equipment: [
      { custom: true, armor: { category: 'medium', ac: { base: 15, dexMax: 2 } }, equipped: true },
    ] })
    expect(JSON.stringify(current)).not.toContain('private')
    await sync(received)
    expect((await read(b)).ac).toBe(15)
  })

  it('senza addestramento penalizza i tiri fisici e impedisce il lancio solo mentre si indossa l’armatura', async () => {
    const a = adventurer([gear('chain_mail', 1, false)], { classes: [{ classId: 'wizard', level: 2 }] })
    const s = await setup(a, hero('B', []))
    const spell = { cost: 'action', level: 0 }
    const start = grip(s, 'a', 'don', { slot: 0 })
    expect(payments(s, pawn(s, 'a'), spell)).toHaveLength(1)
    const armored = wait(start)
    const actor = pawn(armored, 'a')
    expect(actor.ac).toBe(16)
    expect(initiativeMode(actor)).toBe('disadvantage')
    expect(payments(armored, actor, spell)).toEqual([])
    for (const ability of ['str', 'dex', 'wis']) {
      const rolls = vi.fn().mockReturnValueOnce(0.9).mockReturnValue(0)
      savingThrow(actor, ability, 10, rolls)
      expect(rolls).toHaveBeenCalledTimes(ability === 'wis' ? 1 : 2)
    }
    const off = wait(grip(armored, 'a', 'doff', { slot: 0 }))
    expect(payments(off, pawn(off, 'a'), spell)).toHaveLength(1)
  })

  it('durante la preparazione applica subito le difese senza armatura e rifiuta profili incoerenti', async () => {
    for (const [classId, ac] of [['monk', 12], ['barbarian', 17]]) {
      const a = adventurer([gear('shield', 2, false), gear('leather_armor', 1, false)], {
        classes: [{ classId, level: 1 }], abilities: { ...defaultCharacter().abilities, dex: 14, wis: 16, con: 16 },
      })
      const profile = fromSheet(a)
      expect(profile.ac).toBe(15)
      expect(publicProfile({ ...profile, worn: 0 })).toBeNull()
      expect(publicProfile({ ...profile, grip: { right: 0, left: 0 } })).toBeNull()
      expect(publicProfile({ ...profile, grip: { right: 1, left: null } })).toBeNull()
      const s = { ...await setup(a, hero('B', [])), round: 0 }
      const shield = grip(s, 'a', 'don', { slot: 0, side: 'left' })
      expect(pawn(shield, 'a').ac).toBe(ac)
      if (classId === 'monk') {
        expect(pawn(shield, 'a').attacks.at(-1).damage).toBe('1')
        const off = grip(shield, 'a', 'doff', { slot: 0 })
        expect(pawn(off, 'a').attacks.at(-1).damage).toBe(profile.attacks.at(-1).damage)
      }
      expect(grip(shield, 'a', 'don', { slot: 0, side: 'right' })).toBeNull()
      const suit = grip(shield, 'a', 'don', { slot: 1 })
      expect(pawn(suit, 'a')).toMatchObject({ changing: null, worn: 1, ac: classId === 'monk' ? 13 : 15 })
    }
  })
})
