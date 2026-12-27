import { describe, expect, it } from 'vitest'
import { newGrid } from '../src/lib/battleGrid.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { getRecord } from '../src/lib/dataAccess.js'
import { toCharacterSpell } from '../src/lib/spellCatalog.js'
import { activeOf, encounterChange, newEncounter } from '../src/lib/encounter.js'
import { playerChange, publicProfile, respond, seatView, tableView } from '../src/lib/liveTable.js'
import { pawn, has, endFocus, savingThrow } from '../src/lib/tableEffects.js'
import { componentsFor, eligibleBody } from '../src/lib/tableRevival.js'
import { lifeOf } from '../src/lib/tableLife.js'
import { restPatch } from '../src/lib/health.js'
import { combatOptions } from '../src/lib/combatOptions.js'

const gem = (qty = 1, value = 300, material = 'diamond') => ({
  id: 'secret', name: 'Gemma', qty, revivalMaterial: material, revivalValue: value,
})
function setup(key = 'revivify', items = [gem()], victim = {}, pass = {}) {
  const c = { ...defaultCharacter(), classes: [{ classId: 'cleric', level: 20 }], equipment: items,
    spellcasting: { slots: {}, ability: 'wis', spells: [toCharacterSpell(getRecord('spells', key))] } }
  const actor = publicProfile(fromSheet(c))
  expect(actor.spells[0].key).toBe(key)
  const s = newEncounter('Tempio', newGrid(10))
  s.participants = [
    { ...blankCreature('hero'), ...actor, id: 'a', cell: 21, initiative: 20, ...pass },
    { ...blankCreature('hero'), id: 'b', name: 'Lia', cell: 22, initiative: 12, ...victim },
  ]
  return encounterChange(s, 'start')
}
const die = s => encounterChange(s, 'health', { id: 'b', amount: -20 })
const cast = (s, cells = [pawn(s, 'b').cell]) => playerChange(s, { id: 'a', kind: 'cast', cells, index: 0,
  payment: pawn(s, 'a').counters.findIndex(c => c.level === pawn(s, 'a').spells[0].level) })
const answer = (s, index = 0, id = 'b') => playerChange(s, { id, kind: 'react', index })
const next = s => encounterChange(s, 'next', { id: s.activeId })
const component = s => activeOf(s).counters.find(c => c.effect === 'component')

describe('Ritorno in vita al tavolo', () => {
  it('Rinascita paga lo slot e il diamante, attende solo lo spirito e non usa la sua reazione', () => {
    const s = die(setup('revivify', [gem(2)], { exhaustion: 2, speed: 20 }))
    const pending = cast(s)
    expect(pending.interrupt).toMatchObject({ trigger: 'spirit', id: 'b', source: 'a' })
    expect(pending).toMatchObject({ actionsSpent: 1, slotUsed: true })
    expect(component(pending).remaining).toBe(1)
    expect(activeOf(pending).counters.find(c => c.level === 3).remaining).toBe(2)
    expect(tableView(pending).interrupt).not.toHaveProperty('resume')
    expect(seatView(pawn(pending, 'b'), pending).responseOptions).toHaveLength(1)
    expect(answer(pending, 0, 'a')).toBeNull()
    expect(answer(pending, 1)).toBeNull()
    expect(next(pending)).toBeNull()
    expect(cast(pending)).toBeNull()
    const revived = answer(structuredClone(pending))
    expect(pawn(revived, 'b')).toMatchObject({ hp: 1, exhaustion: 1, speed: 25, deathSaves: { successes: 0, failures: 0 } })
    expect(savingThrow(pawn(revived, 'b'), 'dex', 10, () => .5).total).toBe(9)
    expect(pawn(revived, 'b').deathRound).toBeUndefined()
    expect(pawn(revived, 'b').reacted).toBeFalsy()
    expect(next(revived).activeId).toBe('b')
    expect(answer(revived)).toBeNull()
    const refused = answer(pending, -1)
    expect(lifeOf(pawn(refused, 'b'))).toBe('dead')
    expect(component(refused).remaining).toBe(1)
    expect(component(s).remaining).toBe(2)
  })

  it('verifica il minuto, i turni, il contatto, le parti vitali, le mani e il valore del singolo diamante', () => {
    expect(cast(setup())).toBeNull()
    const s = die(setup())
    expect(cast({ ...s, round: 11 })).toBeTruthy()
    expect(cast({ ...s, round: 12 })).toBeNull()
    expect(cast({ ...s, activeId: 'b' })).toBeNull()
    expect(cast(encounterChange(s, 'place', { id: 'b', cell: 23 }))).toBeNull()
    for (const victim of [{ oldAge: true }, { missingVital: true }]) expect(cast(die(setup('revivify', [gem()], victim)))).toBeNull()
    expect(cast(die(setup('revivify', [gem(3, 150)])))).toBeNull()
    expect(cast(die(setup('revivify', [gem(1, 1000, 'oil')])))).toBeNull()
    expect(cast(die(setup('revivify', [gem()], {}, { grip: { right: 0, left: 1 } })))).toBeNull()
    const old = setup('revivify', [gem()], { hp: 0, deathSaves: { successes: 0, failures: 3 } })
    expect(cast(old)).toBeNull()
    expect(eligibleBody(s, { ...pawn(s, 'b'), undead: true }, 'raise_dead')).toBe(false)
  })

  it('Rianimare morti richiede 600 azioni consecutive e paga solo al completamento', () => {
    const start = die(setup('raise_dead', [gem(1, 500)], { effects: [{ key: 'poisoned' }] }))
    let s = cast(start)
    expect(activeOf(s).focus.casting).toBe(599)
    expect(component(s).remaining).toBe(1)
    expect(s.slotUsed).toBe(false)
    expect(endFocus(s, 'a')).toMatchObject({ participants: [expect.objectContaining({ rite: null }), expect.anything()] })
    const broken = encounterChange(s, 'health', { id: 'a', amount: -1 }, () => 0)
    expect(activeOf(broken).rite).toBeNull()
    expect(component(broken).remaining).toBe(1)
    for (let i = 1; i < 600; i++) s = next(s)
    expect(s.round).toBe(600)
    expect(component(s).remaining).toBe(0)
    expect(s.interrupt.trigger).toBe('spirit')
    const revived = pawn(answer(s), 'b')
    expect(revived).toMatchObject({ hp: 1, ordeal: 4 })
    expect(has(revived, 'poisoned')).toBe(false)
    expect(savingThrow(revived, 'dex', 10, () => .5).total).toBe(7)
    expect(restPatch({ ...defaultCharacter(), ordeal: 4 }, 'long').ordeal).toBe(3)
  })

  it('solo il Master può far passare il tempo al sicuro, rispettando scadenze, durata e interruzioni', () => {
    const s = cast(die(setup('raise_dead', [gem(1, 500)])))
    s.zones = [{ key: 'fog', source: 'a', until: 3, cells: [22] }]
    expect(playerChange(s, { id: 'a', kind: 'waitForRite' })).toBeNull()
    const other = { ...blankCreature('hero'), id: 'c', cell: 32, hp: 0, initiative: 5 }
    expect(encounterChange({ ...s, participants: [...s.participants, other] }, 'waitForRite', { id: 'a' })).toBeNull()
    const final = encounterChange(s, 'waitForRite', { id: 'a' })
    expect(final.round).toBe(600)
    expect(final.zones).toEqual([])
    expect(answer(final).lastPower.rows[0].revived).toBe(true)
    const stopped = encounterChange(s, 'finish')
    expect(activeOf(stopped).focus).toBeNull()
    expect(component(stopped).remaining).toBe(1)
  })

  it('Resurrezione ripristina i PF e logora il celebrante dopo un anno. Resurrezione pura somma le gemme', () => {
    const s = die(setup('resurrection', [gem(1, 1000)], { missingVital: true }))
    const rite = cast({ ...s, round: 365 * 14400 + 1 })
    activeOf(rite).focus.casting = 1
    const back = answer(next(rite))
    expect(pawn(back, 'b')).toMatchObject({ hp: 10, ordeal: 4, missingVital: false })
    expect(activeOf(back).drained).toBe(true)
    const pure = die(setup('true_resurrection', [gem(5, 5000)], { undead: true }))
    expect(componentsFor(activeOf(pure), 'true_resurrection')[0].amount).toBe(5)
    expect(cast(pure)).toBeTruthy()
    expect(cast(die(setup('reincarnate', [gem(1, 1000, 'oil')], { humanoid: false })))).toBeNull()
    const rebirth = cast(die(setup('reincarnate', [gem(1, 1000, 'oil')])))
    const pending = encounterChange(rebirth, 'waitForRite', { id: 'a' })
    expect(pawn(answer(pending, -1), 'b').reincarnation).toBeUndefined()
    const reincarnated = respond(pending, { id: 'b', index: 0 }, () => .999)
    expect(tableView(reincarnated).participants[1].reincarnation).toEqual({ die: 10, species: 'human' })
  })

  it('il logoramento impedisce il lancio sulla scheda personale fino al riposo lungo', () => {
    const c = { ...defaultCharacter(), classes: [{ classId: 'cleric', level: 9 }], drained: true,
      spellcasting: { slots: {}, ability: 'wis', spells: [toCharacterSpell(getRecord('spells', 'revivify'))] } }
    const spell = sheet => combatOptions(sheet).options.find(row => row.spell)
    expect(spell(c).reason).toBe('drained')
    expect(spell({ ...c, ...restPatch(c, 'short') }).reason).toBe('drained')
    expect(spell({ ...c, ...restPatch(c, 'long') }).reason).toBe('')
  })

  it('Resurrezione pura senza corpo richiede uno spazio libero in portata e muove solo chi accetta', () => {
    const s = die(setup('true_resurrection', [gem(5, 5000)], { noBody: true, cell: 79,
      grip: { right: 0, left: null }, load: [{ kind: 'object', qty: 1, name: 'Lanterna' }] }))
    expect(tableView(s).participants[1].noBody).toBe(true)
    expect(cast(die(setup('revivify', [gem()], { noBody: true })))).toBeNull()
    expect(cast(s)).toBeNull()
    expect(cast(s, [79, 21])).toBeNull()
    expect(cast(s, [79, 24])).toBeNull()
    const rite = cast(s, [79, 23])
    const blocked = { ...rite, participants: [...rite.participants, { ...blankCreature(), id: 'c', cell: 23 }] }
    const interrupted = encounterChange(blocked, 'waitForRite', { id: 'a' })
    expect(interrupted.lastPower.interrupted).toBe(true)
    expect(component(interrupted).remaining).toBe(5)
    const pending = encounterChange(rite, 'waitForRite', { id: 'a' })
    expect(pawn(answer(pending, -1), 'b')).toMatchObject({ noBody: true, hp: 0, cell: 79 })
    expect(pawn(answer(pending), 'b')).toMatchObject({ noBody: false, hp: 10, cell: 23 })
    expect(answer(pending).ground).toMatchObject([{ name: 'Lanterna', cell: 79 }])
  })

  it('Controincantesimo riuscito conserva componenti e slot e non chiede il consenso', () => {
    const s = die(setup())
    s.participants.push({ ...blankCreature('monster'), id: 'm', cell: 31, initiative: 1,
      spells: [{ name: 'Stop', key: 'counterspell', level: 3, cost: 'reaction', dc: 15, atWill: true }] })
    const pending = cast(s)
    expect(pending.interrupt.trigger).toBe('casting')
    const cancelled = respond(pending, { id: 'm', index: 0 }, () => 0)
    expect(cancelled.lastPower.countered).toBe(true)
    expect(cancelled.slotUsed).toBe(false)
    expect(component(cancelled).remaining).toBe(1)
  })
})
