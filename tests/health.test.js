import { describe, expect, it } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { damageOf } from '../src/lib/tableDamage.js'
import { lifeState, resolveDeathSave, restPatch, setHitPoints, setMaxHitPoints, spendHitDie, stabilize, takeDamage } from '../src/lib/health.js'

const down = () => ({ ...defaultCharacter(), hp: { current: 0, temp: 0, max: 10 } })
const roll = (c, n) => ({ ...c, ...resolveDeathSave(c, n) })
const damage = (c, n, critical) => ({ ...c, ...takeDamage(c, n, critical) })

describe('Punti ferita e tiri contro morte', () => {
  it('arrotonda i PF frazionari delle vecchie schede senza modificare il file originale', () => {
    const original = { current: 8.5, max: 9.9, temp: 3.1 }
    const c = normalizeCharacter({ hp: original })
    expect(c.hp).toEqual({ current: 8, max: 9, temp: 3 })
    expect(original).toEqual({ current: 8.5, max: 9.9, temp: 3.1 })
    expect(setHitPoints(c, 4.9).hp.current).toBe(4)
    expect(setMaxHitPoints(c, 11.9).hp).toEqual({ current: 10, max: 11, temp: 3 })
  })

  it('arrotonda il danno prima di sottrarlo e prima di consumare i PF temporanei', () => {
    const c = { ...defaultCharacter(), hp: { current: 10, max: 10, temp: 1 } }
    expect(takeDamage(c, 2.9).hp).toEqual({ current: 9, max: 10, temp: 0 })
    expect(takeDamage(down(), 0.9)).toEqual({})
    expect(damageOf({}, 2.9, 'fire').damage).toBe(2)
    expect(damageOf({ resistances: ['fire'] }, 5, 'fire').damage).toBe(2)
    expect(damageOf({ vulnerabilities: ['fire'] }, 2.9, 'fire').damage).toBe(4)
  })

  it('corregge il massimo mantenendo i danni e i PF temporanei', () => {
    const c = { ...defaultCharacter(), hp: { current: 30, max: 36, temp: 4 } }
    expect(setMaxHitPoints(c, 40).hp).toEqual({ current: 34, max: 40, temp: 4 })
    expect(setMaxHitPoints(c, 3).hp.current).toBe(1)
    expect(setMaxHitPoints(down(), 40).hp.current).toBe(0)
    expect(setMaxHitPoints(c, 0)).toEqual({})
  })

  it('assorbe prima i danni temporanei e non conta un fallimento quando si scende a zero', () => {
    const c = { ...defaultCharacter(), hp: { current: 4, temp: 6, max: 10 } }
    const hurt = damage(c, 9)
    expect(hurt.hp).toEqual({ current: 1, temp: 0, max: 10 })
    expect(lifeState(hurt)).toBe('alive')
    expect(damage(hurt, 1, true)).toMatchObject({ hp: { current: 0 }, deathSaves: { successes: 0, failures: 0 } })
    expect(lifeState(damage(c, 19))).toBe('dying')
    expect(damage(c, 20).deathSaves).toMatchObject({ failures: 3, massive: true })
    expect(c.hp.temp).toBe(6)
  })

  it('mantiene i due contatori indipendenti fino alla stabilizzazione e la salva nella scheda', () => {
    const stable = [10, 9, 19, 2, 10].reduce(roll, down())
    expect(stable.hp.current).toBe(0)
    expect(stable.deathSaves).toEqual({ successes: 0, failures: 0, stable: true })
    expect(lifeState(normalizeCharacter(JSON.parse(JSON.stringify(stable))))).toBe('stable')
    expect(resolveDeathSave(stable, 1)).toEqual({})
    const hurt = damage(stable, 1)
    expect(lifeState(hurt)).toBe('dying')
    expect(hurt.deathSaves).toEqual({ successes: 0, failures: 1 })
  })

  it('gestisce 1, 20 naturale e cure esterne', () => {
    const injured = roll(roll(down(), 15), 1)
    expect(injured.deathSaves).toEqual({ successes: 1, failures: 2 })
    expect(roll(injured, 20)).toMatchObject({ hp: { current: 1 }, deathSaves: { successes: 0, failures: 0 } })
    expect(setHitPoints(injured, 15)).toMatchObject({ hp: { current: 10 }, deathSaves: { successes: 0, failures: 0 } })
    expect(lifeState({ ...injured, ...stabilize() })).toBe('stable')
    expect(resolveDeathSave(injured, 21)).toEqual({})
  })

  it('i PF temporanei non annullano un fallimento quando si subiscono danni a zero PF', () => {
    const c = { ...down(), hp: { current: 0, max: 10, temp: 6 }, ...stabilize() }
    const hit = damage(c, 3, true)
    expect(hit.hp.temp).toBe(3)
    expect(hit.deathSaves).toEqual({ successes: 0, failures: 2 })
  })

  it('conserva lo stato di morte, anche superando la soglia con un critico', () => {
    const injured = roll(down(), 1)
    const dead = damage(injured, 1, true)
    expect(dead.deathSaves.failures).toBe(3)
    expect(lifeState(dead)).toBe('dead')
    expect(lifeState(roll(injured, 9))).toBe('dead')
    expect(lifeState(normalizeCharacter(dead))).toBe('dead')
    expect(resolveDeathSave(dead, 20)).toEqual({})
    expect(restPatch(dead, 'long')).toEqual({})
    expect(lifeState({ ...dead, ...setHitPoints(dead, 1) })).toBe('alive')
  })

  it('riconosce schede precedenti con tre successi e ignora i contatori a PF positivi', () => {
    const c = { ...down(), deathSaves: { successes: 3, failures: 1 } }
    expect(lifeState(c)).toBe('stable')
    expect(damage(c, 1, true).deathSaves).toEqual({ successes: 0, failures: 2 })
    const active = { ...defaultCharacter(), deathSaves: { successes: 0, failures: 3 } }
    expect(lifeState(active)).toBe('alive')
    expect(lifeState(damage(active, 10))).toBe('dying')
  })
})

describe('Riposo e dadi vita', () => {
  const adventurer = () => ({
    ...defaultCharacter(), abilities: { con: 14 }, hp: { current: 1, max: 20, temp: 0 },
    hitDice: [{ die: 'd8', current: 2, total: 3 }], exhaustion: 2,
    spellcasting: { slots: { 1: { used: 2 }, pact: { used: 1, level: 2 } } },
  })

  it('consente di spendere più dadi senza cambiare la scheda iniziale', () => {
    const c = adventurer()
    const first = { ...c, ...spendHitDie(c, 0, 8) }
    const second = { ...first, ...spendHitDie(first, 0, 8) }
    expect(c.hitDice[0].current).toBe(2)
    expect(first.hp.current).toBe(11)
    expect(second.hp.current).toBe(20)
    expect(second.hitDice[0].current).toBe(0)
    expect(spendHitDie(second, 0, 4)).toBeNull()
    for (const invalid of [0, 9, undefined, 1.5]) expect(spendHitDie(c, 0, invalid)).toBeNull()
  })

  it('recupera gli slot del patto nel riposo breve e tutti gli slot, i PF e i dadi nel lungo', () => {
    const c = adventurer()
    expect(restPatch(c, 'short').spellcasting.slots).toEqual({ 1: { used: 2 }, pact: { used: 0, level: 2 } })
    expect(restPatch(c, 'long')).toMatchObject({
      hp: { current: 20 }, exhaustion: 1, hitDice: [{ current: 3 }],
      spellcasting: { slots: { 1: { used: 0 }, pact: { used: 0 } } },
    })
    expect(c.spellcasting.slots.pact.used).toBe(1)
  })
})
