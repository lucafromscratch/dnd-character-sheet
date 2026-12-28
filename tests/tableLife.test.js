import { describe, expect, it, vi } from 'vitest'
import { newGrid } from '../src/lib/battleGrid.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { activeOf, eligible, encounterChange, encounterPaths, newEncounter } from '../src/lib/encounter.js'
import { attacksLeft, playerChange, publicProfile, seatView, tableView } from '../src/lib/liveTable.js'
import { has, incapacitated, pawn, savingThrow, speedOf } from '../src/lib/tableEffects.js'
import { canReact } from '../src/lib/tableReactions.js'
import { beginLifeTurn, lifeOf } from '../src/lib/tableLife.js'

const natural = n => () => (n - .5) / 20
function encounter(a = {}, b = {}) {
  const s = newEncounter('Corridoio', newGrid(10))
  s.participants = [
    { ...blankCreature('hero'), name: 'Lia', id: 'a', cell: 21, initiative: 16, ...a },
    { ...blankCreature('hero'), name: 'Orin', id: 'b', cell: 22, initiative: 12, ...b },
  ]
  return s
}
const start = (a, b, random = natural(10)) => encounterChange(encounter(a, b), 'start', {}, random)
const next = (s, n = 10) => encounterChange(s, 'next', { id: s.activeId }, natural(n))
const health = (s, amount, options = {}) => encounterChange(s, 'health', { id: 'b', amount, ...options })
const down = (a, b) => health(start(a, b), -10)
const aid = (s, index = -1, amount = 1, n = 10) =>
  playerChange(s, { kind: 'aid', id: 'a', target: 'b', index, amount }, natural(n))
const item = (effect, cost, type = 'item', remaining = 1) => ({
  type, effect, name: effect, cost, total: remaining, remaining,
})

describe('Personaggi a zero PF sulla mappa', () => {
  it('un bonus di salvezza non valido in una vecchia pedina non blocca il turno e non assegna esiti', () => {
    const saves = { successes: 1, failures: 2 }
    const actor = encounter({ hp: 0, deathSaves: saves, deathRoll: { bonus: 1.5 } }).participants[0]
    const modifier = vi.fn()
    const { current, result } = beginLifeTurn(actor, 1, natural(20), modifier, false)
    expect(result).toBeUndefined()
    expect(modifier).not.toHaveBeenCalled()
    expect(current).toMatchObject({ hp: 0, deathSaves: saves })
    expect(lifeOf(current)).toBe('dying')
  })

  it('blocca movimento, azioni e reazioni, termina ira e concentrazione e fallisce i TS fisici', () => {
    const s = start({ effects: [{ source: 'b', focus: true, key: 'swift' }] },
      { focus: { name: 'Magia' }, effects: [{ key: 'rage', source: 'b' }] })
    s.zones = [{ source: 'b', focus: true, cells: [22] }]
    const fallen = health(s, -10)
    const b = pawn(fallen, 'b')
    expect(lifeOf(b)).toBe('dying')
    expect(b.focus).toBeNull()
    expect(fallen.zones).toEqual([])
    expect(has(activeOf(fallen), 'swift')).toBe(false)
    expect(has(b, 'rage')).toBe(false)
    expect(has(b, 'unconscious')).toBe(true)
    expect(has(b, 'prone')).toBe(true)
    expect(speedOf(b)).toBe(0)
    expect(incapacitated(b)).toBe(true)
    expect(canReact(fallen, b)).toBe(false)
    for (const ability of ['dex', 'str']) expect(savingThrow(b, ability, 3, natural(20)).success).toBe(false)
    const turn = next(fallen)
    expect(encounterPaths(turn).size).toBe(0)
    for (const kind of ['move', 'cast', 'attack', 'stand', 'aid', 'stabilize', 'revive']) {
      expect(playerChange(turn, { kind, id: 'b', target: 'a', attack: 0, cell: 23 })).toBeNull()
    }
    expect(playerChange(turn, { kind: 'next', id: 'b' }).activeId).toBe('a')
  })

  it('tira una volta al primo turno, conserva successi e fallimenti e stabilizza al terzo successo', () => {
    const random = vi.fn(natural(10))
    const s = start({ hp: 0 }, {}, random)
    expect(s.deathResult).toMatchObject({ natural: 10, outcome: 'success' })
    expect(tableView(s).deathResult).toEqual(s.deathResult)
    expect(seatView(activeOf(s)).deathSaves.successes).toBe(1)
    expect(random).toHaveBeenCalledTimes(1)
    const one = next(next(s), 1)
    expect(activeOf(one).deathSaves).toEqual({ successes: 1, failures: 2 })
    expect(one.deathResult.outcome).toBe('double')
    const stable = next(next(next(next(one))))
    expect(activeOf(stable)).toMatchObject({ hp: 0, deathSaves: { successes: 0, failures: 0, stable: true } })
    expect(activeOf(stable).recoverAt).toBe(stable.round + 1200)
    expect(stable.deathResult.outcome).toBe('stable')
    const again = next(next(stable), 1)
    expect(again.deathResult).toBeNull()
    expect(activeOf(again)).toEqual(activeOf(stable))
    const recovered = next({ ...next(again), round: activeOf(again).recoverAt - 1 })
    expect(activeOf(recovered).hp).toBe(1)
    expect(activeOf(recovered).recoverAt).toBeUndefined()
    expect(recovered.deathResult.outcome).toBe('recovery')
  })

  it('il 20 naturale riapre il turno subito, restando prono senza azzerare i PF temporanei', () => {
    const s = start({ hp: 0, temp: 4, deathSaves: { successes: 1, failures: 2 } }, {}, natural(20))
    expect(activeOf(s)).toMatchObject({ hp: 1, temp: 4, deathSaves: { successes: 0, failures: 0 } })
    expect(s.deathResult.outcome).toBe('alive')
    expect(has(activeOf(s), 'prone')).toBe(true)
    const stood = playerChange(s, { id: 'a', kind: 'stand' })
    expect(stood.spent).toBe(15)
    expect(canReact(stood, activeOf(stood))).toBe(true)
    expect(encounterPaths(stood).size).toBeGreaterThan(0)
  })

  it('applica bonus, vantaggio del Campione e modificatori degli effetti attivi senza pubblicare il profilo', () => {
    const c = { ...defaultCharacter(), name: 'Campione', exhaustion: 1,
      features: [{ id: 'champion__survivor' }], hp: { current: 0, max: 20, temp: 0 } }
    const p = publicProfile(fromSheet(c))
    expect(p.deathRoll).toEqual({ mode: 'advantage', bonus: -2, survivor: true })
    const dice = [0, .86]
    const champion = start(p, {}, () => dice.shift())
    expect(champion.deathResult).toMatchObject({ natural: 18, total: 16, outcome: 'alive' })
    const blessed = start({ hp: 0, effects: [{ key: 'bless' }] }, {}, natural(9))
    expect(blessed.deathResult).toMatchObject({ natural: 9, total: 11, outcome: 'success' })
    const publicPawn = tableView(blessed).participants[0]
    expect(publicPawn.deathSaves.successes).toBe(1)
    for (const key of ['maxHp', 'medicine', 'deathRoll', 'temp', 'counters']) expect(publicPawn).not.toHaveProperty(key)
    expect(publicProfile({ ...p, deathSaves: { successes: -1, failures: 3 } })).toBeNull()
  })

  it('al terzo fallimento salta i turni seguenti e consente solo al Master di riportare in vita', () => {
    const dead = next(next(next(down(), 1)), 9)
    expect(dead.deathResult.outcome).toBe('dead')
    expect(eligible(activeOf(dead))).toBe(false)
    expect(next(next(dead)).activeId).toBe('a')
    expect(health(dead, 10)).toBeNull()
    expect(encounterChange(dead, 'stabilize', { id: 'b' })).toBeNull()
    expect(encounterChange(dead, 'edit', { id: 'b', creature: { ...activeOf(dead), hp: 1 } })).toBeNull()
    expect(playerChange(dead, { kind: 'revive', id: 'b', amount: 1 })).toBeNull()
    expect(encounterChange(dead, 'revive', { id: 'b', amount: 11 })).toBeNull()
    const revived = encounterChange(dead, 'revive', { id: 'b', amount: 3 })
    expect(activeOf(revived)).toMatchObject({ hp: 3, deathSaves: { successes: 0, failures: 0 } })
    expect(next(next(revived)).activeId).toBe('b')
  })

  it('risolve i danni massicci solo dopo difese e PF temporanei, anche con attacco critico', () => {
    const s = start({}, { temp: 3, resistances: ['fire'] })
    const notLethal = health(s, -45, { damageType: 'fire', critical: true })
    expect(pawn(notLethal, 'b').deathSaves).toEqual({ successes: 0, failures: 0 })
    const lethal = health(s, -46, { damageType: 'fire' })
    expect(pawn(lethal, 'b').deathSaves).toMatchObject({ massive: true, failures: 3 })
    expect(next(lethal).activeId).toBe('a')
    expect(lifeOf(pawn(health(notLethal, -10), 'b'))).toBe('dead')
  })

  it('la stabilità termina solo con danni effettivi. Un colpo entro 1,5 m è critico e vale due fallimenti', () => {
    const s = down({}, { immunities: ['cold'] })
    const stable = encounterChange(s, 'stabilize', { id: 'b' })
    const immune = health(stable, -20, { damageType: 'cold' })
    expect(lifeOf(pawn(immune, 'b'))).toBe('stable')
    const hit = playerChange(immune, { id: 'a', kind: 'attack', attack: 0, target: 'b' }, natural(11))
    expect(hit.lastStrike).toMatchObject({ mode: 'advantage', critical: true })
    expect(pawn(hit, 'b').deathSaves).toEqual({ successes: 0, failures: 2 })
    expect(pawn(hit, 'b').recoverAt).toBeUndefined()
    const manual = health(immune, -2, { damageType: 'fire', critical: true })
    expect(pawn(manual, 'b').deathSaves.failures).toBe(2)
    const buffer = start({}, { hp: 0, temp: 6, deathSaves: { successes: 0, failures: 0, stable: true } })
    expect(pawn(health(buffer, -1), 'b')).toMatchObject({ hp: 0, temp: 5, deathSaves: { failures: 1 } })
  })

  it('il Master può includere gli alleati e i mostri nei tiri contro morte', () => {
    for (const team of ['ally', 'monster']) {
      expect(next(down({}, { team })).activeId).toBe('a')
      expect(next(down({}, { team, deathChecks: true })).deathResult.outcome).toBe('success')
    }
  })

  it('conserva i successi e i fallimenti di una scheda proposta a zero PF e riconosce le vecchie schede stabili', () => {
    const c = { ...defaultCharacter(), name: 'Lia', hp: { current: 0, temp: 0, max: 11 },
      deathSaves: { successes: 2, failures: 1, notes: 'private' } }
    const hero = publicProfile(fromSheet(c))
    expect(hero.deathSaves).toEqual({ successes: 2, failures: 1 })
    expect(start(hero).deathResult.outcome).toBe('stable')
    const old = start({ ...hero, deathSaves: { successes: 3, failures: 1 } }, {}, natural(1))
    expect(old.deathResult).toBeNull()
    expect(activeOf(old).deathSaves).toEqual({ successes: 0, failures: 0, stable: true })
  })
})

describe('Primo soccorso', () => {
  const medic = { medicine: 3, attacksPerTurn: 2, counters: [
    item('kit', 'action'), item('potion', 'bonus'), item('hands', 'bonus', 'resource', 12),
    item('wind', 'bonus', 'resource'),
  ] }

  it('Medicina usa Saggezza con CD 10 e consuma una intera azione anche in caso di fallimento', () => {
    const s = down(medic)
    const failed = aid(s, -1, 1, 6)
    expect(failed.lastPower.rows[0].skill).toEqual({ dc: 10, total: 9, success: false })
    expect(attacksLeft(failed, activeOf(failed))).toBe(0)
    expect(aid(failed)).toBeNull()
    expect(aid({ ...s, attacksUsed: 1 })).toBeNull()
    const stable = aid(s, -1, 1, 7)
    expect(lifeOf(pawn(stable, 'b'))).toBe('stable')
    expect(next(stable).deathResult).toBeNull()
    expect(aid({ ...stable, surged: true })).toBeNull()
  })

  it('ricontrolla portata, proprietario, disponibilità e bersaglio prima di spendere', () => {
    const s = down(medic)
    for (const invalid of [{ target: 'x' }, { target: 'a' }, { id: 'b' }, { amount: -1 }, { amount: 1.5 },
      { amount: 2 }, { index: '0' }, { index: 3 }, { index: 9 }]) {
      expect(playerChange(s, { id: 'a', kind: 'aid', index: 0, amount: 1, target: 'b', ...invalid })).toBeNull()
    }
    expect(aid(encounterChange(s, 'place', { id: 'b', cell: 23 }), 0)).toBeNull()
    expect(aid(encounterChange(s, 'out', { id: 'b' }), 0)).toBeNull()
    expect(aid({ ...s, interrupt: { id: 'b' } }, 0)).toBeNull()
    expect(aid(health(s, -10), 0)).toBeNull()
    expect(aid(start(medic), 0)).toBeNull()
    expect(aid(s, 2, 13)).toBeNull()
    expect(activeOf(s).counters[0].remaining).toBe(1)
  })

  it('il kit stabilizza, la pozione e Imposizione delle mani curano il bersaglio e scalano le scorte di chi agisce', () => {
    const s = down(medic)
    const kit = aid(s, 0)
    expect(kit).toMatchObject({ actionsSpent: 1, bonusUsed: false })
    expect(activeOf(kit).counters[0].remaining).toBe(0)
    expect(lifeOf(pawn(kit, 'b'))).toBe('stable')
    const potion = aid(kit, 1, 1, 1)
    expect(potion.bonusUsed).toBe(true)
    expect(pawn(potion, 'b').hp).toBe(4)
    expect(activeOf(potion).counters[1].remaining).toBe(0)
    expect(activeOf(potion).hp).toBe(10)
    expect(aid(potion, 2)).toBeNull()
    const hands = aid(s, 2, 8)
    expect(pawn(hands, 'b').hp).toBe(8)
    expect(activeOf(hands).counters[2].remaining).toBe(4)
    const blocked = down(medic, { effects: [{ key: 'chill' }] })
    expect(aid(blocked, 2, 5)).toBeNull()
    expect(aid(blocked, 0)).toBeTruthy()
    expect(health(blocked, 1)).toBeNull()
  })
})
