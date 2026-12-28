import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { CharacterConflict, editRecord, fetchCharacter, listCards, recordFor, saveRecords } from '../src/lib/characterArchive.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { encounters, MapConflict } from '../src/lib/mapLibrary.js'
import { activeOf, encounterChange, newEncounter } from '../src/lib/encounter.js'
import { attacksLeft, playerChange, publicProfile, recordStrike, seatView, tableView } from '../src/lib/liveTable.js'
import { addEffect, has } from '../src/lib/tableEffects.js'
import { forgetLink, prepareLink, rememberLink, syncLinkedSheet } from '../src/lib/tableSheet.js'

const owner = 'https://table.example/player'
const gear = (ref, qty = 1, equipped = true) => ({ id: 'secret-' + ref, ref, qty, equipped, name: ref })
const fighter = () => ({ ...defaultCharacter(), name: 'Lia', hp: { current: 6, max: 22, temp: 3 },
  classes: [{ classId: 'fighter', level: 5 }],
  features: ['extra_attack', 'second_wind', 'action_surge'].map(id => ({ id, name: id })),
  equipment: [gear('shortbow'), { ...gear('arrows', 4, false), id: 'reserve' }, gear('arrows', 1),
    gear('potion_of_healing', 2, false), { ...gear('healers_kit', 2), kitUsesSpent: 9 }],
  notes: 'private notes' })

async function link(c = fighter()) {
  const [row] = await saveRecords([{ record: recordFor(c), expected: null }])
  const sources = {}
  const profile = fromSheet(c, undefined, sources)
  const data = prepareLink(owner, row, c, profile, sources)
  await rememberLink(data)
  const p = publicProfile({ ...profile, binding: data.binding })
  expect(p).toBeTruthy()
  const s = newEncounter('A', newGrid(8))
  s.participants = [
    { ...blankCreature('hero'), ...p, cell: 2, id: 'player', initiative: 18 },
    { ...blankCreature(), name: 'Goblin', cell: 3, id: 'enemy', initiative: 2 },
  ]
  const start = encounterChange(s, 'start')
  return { c, row, start, p, data, read: async () => (await fetchCharacter(c.meta.id)).sheet }
}
const attack = (state, index = 0) => playerChange(state,
  { id: 'player', kind: 'attack', target: 'enemy', attack: index }, () => 0)
function use(s, effect, amount = 1) {
  const index = activeOf(s).counters.findIndex(row => row.effect === effect || row.name === effect || row.type === effect)
  expect(index).toBeGreaterThanOrEqual(0)
  return playerChange(s, { id: 'player', kind: 'use', index, amount }, () => 0)
}
const sync = s => syncLinkedSheet(owner, seatView(s.participants[0]))

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('Schede collegate al tavolo', () => {
  it('blocca istantanee del Master superate o eliminate e accetta un annullamento appena salvato', async () => {
    const c = defaultCharacter()
    const [row] = await saveRecords([{ record: recordFor(c), expected: null }])
    const session = await encounters.save(newEncounter('A', newGrid(8)))
    const master = 'master/' + session.id
    const sources = {}
    const profile = fromSheet(c, undefined, sources)
    const data = prepareLink(master, row, c, profile, sources)
    await rememberLink(data)
    const hero = { ...profile, id: 'hero', binding: data.binding }
    const first = await encounters.save({ ...session.encounter, participants: [hero] }, session)
    const hit = await encounters.save({ ...first.encounter, participants: [{ ...hero, hp: 6 }] }, first)
    const apply = record => syncLinkedSheet(master, record.encounter.participants[0], undefined, record.revision)
    await apply(hit)
    const saved = await fetchCharacter(c.meta.id)
    expect(saved.sheet.hp.current).toBe(6)
    await expect(apply(first)).rejects.toThrow(MapConflict)
    await expect(syncLinkedSheet(master, hero)).rejects.toThrow(MapConflict)
    expect(await fetchCharacter(c.meta.id)).toEqual(saved)
    const undo = await encounters.save(first.encounter, hit)
    await apply(undo)
    expect((await fetchCharacter(c.meta.id)).sheet.hp.current).toBe(10)
    await encounters.remove(undo)
    await expect(apply(undo)).rejects.toThrow(MapConflict)
  })

  it('ignora gli spazi esterni nei nomi condivisi senza rinominare gli oggetti locali', async () => {
    const c = fighter()
    c.equipment[0].name = ' Arco corto '
    const { start, read } = await link(c)
    await sync(encounterChange(start, 'health', { id: 'player', amount: -4 }))
    const saved = await read()
    expect(saved.hp.current).toBe(5)
    expect(saved.equipment[0].name).toBe(' Arco corto ')
  })

  it('trasmette contatori anonimi solo al proprietario e non accetta dati di un altro tavolo', async () => {
    const { p, c, start, read } = await link()
    const serialized = JSON.stringify(p)
    for (const secret of [c.meta.id, 'secret-', c.notes, 'reserve']) expect(serialized).not.toContain(secret)
    expect(tableView(start).participants[0]).not.toHaveProperty('counters')
    expect(tableView(start).participants[0]).not.toHaveProperty('binding')
    expect(seatView({ ...p, sheetId: c.meta.id }).binding).toBeUndefined()
    expect(await syncLinkedSheet('another', { ...p, hp: 0 })).toBeNull()
    expect((await read()).hp.current).toBe(6)
    expect(publicProfile({ ...p, counters: [{ ...p.counters[0], remaining: 10000 }] })).toBeNull()
    await expect(syncLinkedSheet(owner, { ...p, hp: 5000 })).rejects.toThrow(CharacterConflict)
  })

  it('salva anche danni fuori turno, PF temporanei e cure senza cambiare note e oggetti estranei', async () => {
    const { start, c, read } = await link()
    const next = playerChange(start, { kind: 'next', id: 'player' })
    const hit = encounterChange(next, 'health', { id: 'player', amount: -7 })
    await sync(hit)
    expect(await read()).toMatchObject({ hp: { current: 2, temp: 0, max: 22 }, notes: c.notes, equipment: c.equipment })
    await sync(encounterChange(hit, 'health', { id: 'player', amount: 200 }))
    expect((await read()).hp.current).toBe(22)
    await sync(start)
    expect((await read()).hp).toEqual(c.hp)
  })

  it('riconcilia colpi persi, ricaricamento e annullamento su più pile, anche dopo due messaggi identici', async () => {
    const { start, read, c } = await link()
    const first = attack(start)
    const second = attack(first)
    const [a, b] = await Promise.all([sync(second), sync(second)])
    expect([a, b].filter(r => r.row)).toHaveLength(1)
    expect((await read()).equipment.map(i => i.qty)).toEqual([1, 3, 0, 2, 2])
    expect((await read()).equipment[2].equipped).toBe(false)
    await sync(first)
    expect((await read()).equipment[1].qty).toBe(4)
    await sync(start)
    expect((await read()).equipment).toEqual(c.equipment)
  })

  it('sincronizza i tiri anche a PF invariati, la morte, le cure e gli annullamenti del Master', async () => {
    const { start, read } = await link()
    const down = encounterChange(start, 'health', { id: 'player', amount: -9 })
    const enemy = playerChange(down, { kind: 'next', id: 'player' })
    const rolled = encounterChange(enemy, 'next', { id: 'enemy' }, () => 0)
    await sync(down)
    await sync(rolled)
    expect(await read()).toMatchObject({ hp: { current: 0 }, deathSaves: { successes: 0, failures: 2 } })
    expect((await sync(rolled)).row).toBeUndefined()
    const dead = encounterChange(rolled, 'health', { id: 'player', amount: -1 })
    await sync(dead)
    expect((await read()).deathSaves.failures).toBe(3)
    await sync(rolled)
    const stable = encounterChange(rolled, 'stabilize', { id: 'player' })
    await sync(stable)
    expect((await read()).deathSaves).toEqual({ successes: 0, failures: 0, stable: true })
    await sync(encounterChange(stable, 'health', { id: 'player', amount: 5 }))
    expect((await read()).deathSaves).toEqual({ successes: 0, failures: 0 })
    await sync(rolled)
    expect((await read()).deathSaves.failures).toBe(2)
    const invalid = { ...seatView(activeOf(rolled)), deathSaves: { successes: 0, failures: 4 } }
    await expect(syncLinkedSheet(owner, invalid)).rejects.toThrow(CharacterConflict)
    expect((await read()).deathSaves.failures).toBe(2)
  })

  it('consuma pozione, energia e cariche del kit, con limiti di turno, senza perdere i contatori parziali', async () => {
    const { start, read } = await link()
    const potion = use(start, 'potion')
    expect(use(potion, 'potion')).toBeNull()
    expect(use(potion, 'wind')).toBeNull()
    await sync(potion)
    expect((await read()).hp.current).toBe(10)
    expect((await read()).equipment[3].qty).toBe(1)
    const wind = use(start, 'wind')
    await sync(wind)
    expect((await read()).resources.second_wind.used).toBe(1)
    expect((await read()).hp.current).toBe(12)
    expect((await read()).equipment[3].qty).toBe(2)
    expect(use(start, 'healers_kit')).toBeNull()
    const down = encounterChange(start, 'edit', { id: 'enemy', creature: { ...start.participants[1], hp: 0, deathChecks: true } })
    const kit = playerChange(down, { id: 'player', kind: 'aid', index: activeOf(start).counters.findIndex(c => c.effect === 'kit'),
      target: 'enemy', amount: 1 })
    expect(kit.participants[1].deathSaves.stable).toBe(true)
    await sync(kit)
    expect(attack(kit)).toBeNull()
    expect((await read()).equipment[4]).toMatchObject({ qty: 1, kitUsesSpent: 0 })
    await sync(start)
    expect((await read()).equipment[4]).toMatchObject({ qty: 2, kitUsesSpent: 9 })
  })

  it('Azione impetuosa concede una sola azione Attacco aggiuntiva e consuma una risorsa', async () => {
    const { start, read } = await link()
    const s = attack(attack(start))
    expect(attack(s)).toBeNull()
    const extra = use(s, 'surge')
    expect(attacksLeft(extra, activeOf(extra))).toBe(2)
    expect(use(extra, 'surge')).toBeNull()
    const done = attack(attack(extra))
    expect(attack(done)).toBeNull()
    await sync(done)
    expect((await read()).resources.action_surge.used).toBe(1)
    await sync(s)
    expect((await read()).resources.action_surge.used).toBe(0)
  })

  it('tiene separati slot incantesimo, usi iniziali e altri dati di magia', async () => {
    const c = { ...defaultCharacter(), classes: [{ classId: 'wizard', level: 3 }],
      spellcasting: { slots: { 1: { used: 1 } }, spells: [], ability: 'int' } }
    const { start, read } = await link(c)
    const cast = use(start, 'slot')
    expect(use(cast, 'slot')).toBeNull()
    await sync(cast)
    expect((await read()).spellcasting).toEqual({ ...c.spellcasting, slots: { 1: { used: 2 } } })
    await sync(start)
    expect((await read()).spellcasting).toEqual(c.spellcasting)
  })

  it('sincronizza lancio, perdita di concentrazione e annullamento senza duplicare i tiri sulla scheda', async () => {
    const c = { ...defaultCharacter(), classes: [{ classId: 'wizard', level: 3 }],
      hp: { current: 18, max: 18, temp: 0 }, spellcasting: { slots: {}, ability: 'int', spells: [
        { id: 'local', name: 'Intralciare', level: 1, catalogId: 'entangle', castingTime: 'azione', prepared: true },
      ] } }
    const { start, read } = await link(c)
    const cast = playerChange(start, { kind: 'cast', id: 'player', index: 0, payment: 0, cells: [3] }, () => 0)
    await sync(cast)
    const focus = { id: 'local', name: 'Intralciare', checks: [] }
    expect((await read()).concentration).toEqual(focus)
    expect((await read()).spellcasting.slots[1].used).toBe(1)
    await sync(encounterChange(cast, 'health', { id: 'player', amount: -2 }, () => .999))
    expect((await read()).concentration).toEqual(focus)
    await sync(encounterChange(cast, 'health', { id: 'player', amount: -2 }, () => 0))
    expect((await read()).concentration).toBeNull()
    await sync(cast)
    expect((await read()).concentration).toEqual(focus)
    await sync(start)
    expect((await read()).concentration).toBeNull()
    expect((await read()).spellcasting.slots[1].used).toBe(0)
  })

  it('sincronizza Scudo fuori turno dopo la risposta, anche se il client si riconnette o il Master annulla', async () => {
    const c = { ...defaultCharacter(), classes: [{ classId: 'wizard', level: 2 }],
      spellcasting: { slots: {}, ability: 'int', spells: [
        { id: 'local', name: 'Scudo', level: 1, catalogId: 'shield', castingTime: 'reazione', prepared: true },
      ] } }
    const { start, read } = await link(c)
    const turn = playerChange(start, { kind: 'next', id: 'player' })
    const window = recordStrike(turn, { target: 'player', attack: 0, damage: 4, result: {
      hit: true, critical: false, roll: { total: 14, natural: 12, mode: 'normal' },
    } })
    await sync(window)
    expect((await read()).spellcasting.slots).toEqual({})
    const reply = { kind: 'react', id: 'player', index: 0 }
    const shield = playerChange(structuredClone(window), reply)
    expect(shield.lastStrike.hit).toBe(false)
    expect(playerChange(shield, reply)).toBeNull()
    await sync(shield)
    await sync(shield)
    expect((await read()).spellcasting.slots[1].used).toBe(1)
    expect((await read()).hp.current).toBe(c.hp.current)
    await sync(window)
    expect((await read()).spellcasting.slots[1].used).toBe(0)
    await sync(playerChange(window, { ...reply, index: -1 }))
    expect((await read()).hp.current).toBe(c.hp.current - 4)
    expect((await read()).spellcasting.slots[1].used).toBe(0)
  })

  it('libera la mano solo al lancio dell’ultimo pugnale e ripristina la presa con Annulla', async () => {
    const c = { ...fighter(), equipment: [gear('dagger')], hands: { right: 'equipment/secret-dagger', left: null } }
    const { start, read } = await link(c)
    const melee = attack(start)
    await sync(melee)
    expect((await read()).equipment[0].qty).toBe(1)
    await sync(attack(melee, 1))
    expect((await read()).equipment[0].qty).toBe(0)
    expect((await read()).hands.right).toBeNull()
    await sync(melee)
    expect((await read()).hands).toEqual(c.hands)
  })

  it('lascia a terra la spada e la torcia impugnate, ma non il resto dello zaino. Il recupero richiede portata e mani libere', async () => {
    const c = { ...fighter(), hands: { right: 'equipment/secret-longsword', left: 'equipment/secret-torch' },
      equipment: [gear('longsword'), gear('torch', 3), gear('rations', 4, false)] }
    const { start, read } = await link(c)
    const down = encounterChange(start, 'health', { id: 'player', amount: -9 })
    expect(down.ground.map(o => o.name)).toEqual(['longsword', 'torch'])
    expect(down.ground.every(o => o.cell === 2)).toBe(true)
    expect(activeOf(down).grip).toEqual({ right: null, left: null })
    expect(tableView(down).participants[0]).not.toHaveProperty('load')
    expect(tableView(down).ground[0]).not.toHaveProperty('slot')
    expect(JSON.stringify(tableView(down))).not.toContain('secret-')
    await sync(down)
    expect((await read()).equipment.map(i => i.qty)).toEqual([0, 2, 4])
    expect((await read()).hands).toEqual({ right: null, left: null })
    const hit = encounterChange(down, 'health', { id: 'player', amount: -1 })
    expect(hit.ground).toEqual(down.ground)
    const awake = encounterChange(hit, 'health', { id: 'player', amount: 3 })
    expect(attack(awake)).toBeNull()
    const pick = (s, i, side = 'right') => playerChange(s, { id: 'player', kind: 'grip', operation: 'pickup', object: down.ground[i].id, side })
    expect(pick(down, 0)).toBeNull()
    expect(pick(encounterChange(awake, 'place', { id: 'player', cell: 4 }), 0)).toBeNull()
    const sword = pick(awake, 0)
    expect(sword.interactionUsed).toBe(true)
    expect(pick(sword, 0)).toBeNull()
    expect(pick(sword, 1)).toBeNull()
    expect(attack(sword)).toBeTruthy()
    await sync(sword)
    expect((await read()).equipment.map(i => i.qty)).toEqual([1, 2, 4])
    const both = pick(sword, 1, 'left')
    expect(both.actionsSpent).toBe(1)
    await sync(both)
    expect((await read()).hands).toEqual(c.hands)
    expect((await read()).equipment).toEqual(c.equipment)
    await sync(hit)
    await sync(start)
    expect((await read()).equipment).toEqual(c.equipment)
  })

  it('un alleato può restituire un kit parziale al proprietario vicino senza duplicare le cariche', async () => {
    const c = { ...fighter(), hands: { right: 'equipment/secret-healers_kit', left: null },
      equipment: [{ ...gear('healers_kit', 2), kitUsesSpent: 4 }] }
    const { start, read } = await link(c)
    start.participants[1].team = 'hero'
    const down = encounterChange(start, 'health', { id: 'player', amount: -9 })
    const [item] = down.ground
    expect(item.units).toBe(6)
    await sync(down)
    expect((await read()).equipment[0]).toMatchObject({ qty: 1, kitUsesSpent: 0 })
    const duplicate = structuredClone(activeOf(down))
    duplicate.counters.find(o => o.effect === 'kit').remaining++
    expect(encounterChange(down, 'edit', { id: 'player', creature: duplicate })).toBeNull()
    const give = s => playerChange(s, { id: 'enemy', kind: 'grip', operation: 'return', object: item.id })
    expect(give(down)).toBeNull()
    const ally = encounterChange(down, 'next', { id: 'player' })
    expect(give(encounterChange(ally, 'place', { id: 'player', cell: 0 }))).toBeNull()
    const returned = give(ally)
    expect(returned.ground).toEqual([])
    expect(give(returned)).toBeNull()
    await sync(returned)
    expect((await read()).equipment).toEqual(c.equipment)
    expect((await read()).hands.right).toBeNull()
  })

  it('estrarre l’arma prima del colpo impegna l’azione Attacco e rispetta Attacco Extra e Azione impetuosa', async () => {
    const { start } = await link({ ...fighter(), equipment: [gear('longsword')] })
    const grip = (s, operation) => playerChange(s, { id: 'player', kind: 'grip', side: 'right', slot: 0, operation })
    const ready = grip(grip(start, 'stow'), 'draw')
    expect(ready.weaponBefore).toBe(true)
    expect(encounterChange(ready, 'disengage', { id: 'player' })).toBeNull()
    const surge = encounterChange(use(ready, 'surge'), 'disengage', { id: 'player' })
    expect(attacksLeft(surge, activeOf(surge))).toBe(2)
    const first = attack(surge)
    expect(first).toMatchObject({ weaponBefore: false, weaponChange: false, attacksUsed: 1 })
    const second = attack(first)
    expect(grip(second, 'stow').weaponChange).toBe(false)
    expect(attack(second)).toBeNull()
  })

  it('la perdita dei sensi con PF positivi lascia cadere solo l’arma e conserva scudo indossato e frecce', async () => {
    const c = { ...fighter(), equipment: [gear('longsword'), gear('shield'), gear('arrows', 6)] }
    const { start, read } = await link(c)
    const asleep = addEffect(start, 'player', { key: 'unconscious', source: 'enemy', until: 2 })
    expect(asleep.ground.map(o => o.name)).toEqual(['longsword'])
    expect(activeOf(asleep).hp).toBe(6)
    expect(activeOf(asleep).grip.left).not.toBeNull()
    expect(has(activeOf(asleep), 'prone')).toBe(true)
    await sync(asleep)
    expect((await read()).equipment.map(i => i.qty)).toEqual([0, 1, 6])
    const finish = encounterChange(asleep, 'finish', { recover: [asleep.ground[0].id] })
    expect(finish.ground).toEqual([])
    await sync(finish)
    expect((await read()).equipment.map(i => i.qty)).toEqual([1, 1, 6])
    expect((await read()).hands.right).toBeNull()
  })

  it('due pugnali dalla stessa pila hanno posizioni distinte, il lancio libera una sola mano', async () => {
    const c = { ...fighter(), equipment: [gear('dagger', 3)] }
    const { start, read } = await link(c)
    const thrown = attack(start, 1)
    expect(thrown.ground[0].cell).toBe(3)
    expect(activeOf(thrown).grip).toEqual({ right: null, left: 0 })
    const down = encounterChange(thrown, 'health', { id: 'player', amount: -9 })
    expect(down.ground.map(o => o.cell)).toEqual([3, 2])
    expect(new Set(down.ground.map(o => o.id)).size).toBe(2)
    expect(activeOf(down).attacks[0].remaining).toBe(1)
    await sync(down)
    expect((await read()).equipment[0].qty).toBe(1)
    const finish = encounterChange(down, 'finish', { recover: [down.ground[0].id] })
    await sync(finish)
    expect((await read()).equipment[0].qty).toBe(2)
    await sync(start)
    expect((await read()).equipment[0].qty).toBe(3)
  })

  it('il componente di Rinascita e lo slot si sincronizzano insieme con annullamento e ricarica', async () => {
    const c = { ...defaultCharacter(), classes: [{ classId: 'cleric', level: 5 }],
      equipment: [{ ...gear('stone', 1, false), revivalMaterial: 'diamond', revivalValue: 300 }],
      spellcasting: { slots: {}, ability: 'wis', spells: [
        { id: 'mine', catalogId: 'revivify', name: 'Rinascita', prepared: true, level: 3, castingTime: 'azione' },
      ] } }
    const { start, read } = await link(c)
    const down = encounterChange(start, 'health', { id: 'enemy', amount: -20 })
    const pending = playerChange(down, { kind: 'cast', id: 'player', cells: [3], index: 0,
      payment: activeOf(start).counters.findIndex(o => o.level === 3) })
    await sync(pending)
    expect((await sync(pending)).row).toBeUndefined()
    expect((await read()).spellcasting.slots[3].used).toBe(1)
    expect((await read()).equipment[0].qty).toBe(0)
    await sync(down)
    expect((await read()).spellcasting.slots[3].used).toBe(0)
    expect((await read()).equipment[0].qty).toBe(1)
  })

  it('rifiuta uso fuori turno, indici falsi e quantità non valide', async () => {
    const { start } = await link()
    for (const override of [{ index: 999 }, { index: '0' }, { id: 'enemy' }, { amount: -1 }, { amount: 200 }]) {
      expect(playerChange(start, { id: 'player', kind: 'use', index: 0, amount: 1, ...override })).toBeNull()
    }
  })

  it('non sovrascrive una modifica concorrente, una scheda eliminata o un collegamento rimosso', async () => {
    const { row, c, start, read, data } = await link()
    const [next] = await saveRecords([{ record: recordFor({ ...c, name: 'Modificato' }), expected: row.revision }])
    await expect(sync(attack(start))).rejects.toThrow(CharacterConflict)
    expect((await read()).name).toBe('Modificato')
    await editRecord(next, 'trash')
    await expect(sync(attack(start))).rejects.toThrow(CharacterConflict)
    await forgetLink(data.binding)
    expect(await sync(attack(start))).toBeNull()
  })

  it('salva ricevuta e scheda in un’unica transazione anche se esaurisce lo spazio', async () => {
    const { start, c, read } = await link()
    const before = await listCards()
    const put = IDBObjectStore.prototype.put
    const mock = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
      if (this.name === 'archive') throw new DOMException('Full', 'QuotaExceededError')
      return put.apply(this, args)
    })
    await expect(sync(attack(start))).rejects.toThrow()
    mock.mockRestore()
    expect((await read()).equipment).toEqual(c.equipment)
    expect(await listCards()).toEqual(before)
    const { row } = await sync(attack(start))
    expect((await listCards())[0].revision).toBe(row.revision)
    expect(row.revision).not.toBe(before[0].revision)
    expect((await read()).equipment[2].qty).toBe(0)
  })
})
