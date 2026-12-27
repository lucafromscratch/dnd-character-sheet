import { describe, expect, it } from 'vitest'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { getRecord } from '../src/lib/dataAccess.js'
import { getAttackBonus } from '../src/lib/dndCalc.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { attackInTurn, rollRules, spellAttack, weaponRequest } from '../src/lib/rollRules.js'
import { toCharacterSpell } from '../src/lib/spellCatalog.js'
import { newGrid } from '../src/lib/battleGrid.js'
import { blankCreature, fromSheet } from '../src/lib/creatures.js'
import { activeOf, encounterChange, newEncounter, rollAttack } from '../src/lib/encounter.js'
import { attackStatus, playerChange, publicProfile, respond, seatView } from '../src/lib/liveTable.js'

const gear = ref => ({ id: 'my-' + ref, ref, name: ref, qty: 1, equipped: true })
function archer(level = 5) {
  const c = defaultCharacter()
  c.abilities.dex = 16
  c.classes = [{ classId: 'fighter', subclassId: 'champion', level }]
  c.featureChoices = { fighting_style: ['archery'] }
  c.equipment = [gear('shortbow'), { ...gear('arrows'), qty: 4 }]
  return c
}

function scene(profile, target = {}) {
  const s = newEncounter('A', newGrid(24, 6))
  s.participants = [
    { ...blankCreature('hero'), ...profile, id: 'a', cell: 25, initiative: 18 },
    { ...blankCreature(), name: 'B', hp: 100, maxHp: 100, id: 'b', cell: 27, initiative: 3, ...target },
  ]
  return encounterChange(s, 'start')
}

function table(c, packed = false, target) {
  const equipment = c.equipment.map((item, i) => i === 0 && packed ? { ...item, equipped: false } : item)
  const profile = publicProfile(fromSheet({ ...c, equipment }))
  expect(profile).toBeTruthy()
  const s = scene(profile, target)
  if (!packed) return s
  const slot = profile.load.findIndex(item => item.kind === 'weapon')
  return playerChange(s, { id: 'a', kind: 'grip', operation: 'draw', side: 'right', slot })
}

const natural = n => () => (n - 0.5) / 20
const shoot = (s, n) => playerChange(s, { kind: 'attack', id: 'a', target: 'b',
  attack: activeOf(s).attacks.findIndex(a => a.stock === 'arrows') }, natural(n))

describe('Equivalenza degli attacchi tra scheda, Master e tavolo', () => {
  it.each([false, true])('applica Tiro una volta sola con l’arco nello zaino = %s', packed => {
    const c = archer()
    const action = combatOptions(c).options.find(o => o.id === 'attack')
    const bow = action.weapons[0]
    const sheet = rollRules(c, attackInTurn(c, bow, action, false, false))
    expect(sheet).toMatchObject({ bonus: 8, criticalAt: 19 })
    expect(rollRules(c, weaponRequest(bow.profile)).bonus).toBe(sheet.bonus)
    const s = table(c, packed)
    const i = activeOf(s).attacks.findIndex(a => a.stock === 'arrows')
    const master = rollAttack(s, 'b', i, 'normal', natural(19))
    expect(master.roll.total).toBe(19 + sheet.bonus)
    expect(master.damage.dice).toHaveLength(2)
    expect(shoot(s, 19).lastStrike).toMatchObject({ total: 27, critical: true, damage: 15 })
    expect(seatView(activeOf(s)).attacks[i].hit).toBe(sheet.bonus)
    expect(getAttackBonus(bow.profile, c)).toBe(sheet.bonus)
    expect(bow.hit).toBe(sheet.bonus)
  })

  it.each([[2, 20], [3, 19], [14, 19], [15, 18]])('limita il critico del Campione al livello %i', (level, threshold) => {
    const c = archer(level)
    const s = table(c, false, { ac: 50 })
    expect(shoot(s, threshold).lastStrike).toMatchObject({ critical: true, hit: true })
    expect(shoot(s, threshold - 1).lastStrike).toMatchObject({ critical: false, hit: false })
    expect(shoot(s, 1).lastStrike.hit).toBe(false)
  })

  it('applica il critico superiore ai colpi senz’armi e lascia le magie a 20', () => {
    const c = archer(15)
    c.spellcasting = { ability: 'int', slots: {}, spells: [toCharacterSpell(getRecord('spells', 'fire_bolt'))] }
    const s = table(c, false, { cell: 26 })
    const index = activeOf(s).attacks.findIndex(a => a.weapon == null)
    const fist = rollAttack(s, 'b', index, 'normal', natural(18))
    expect(fist.critical).toBe(true)
    expect(fist.roll.total).toBe(18 + 5)
    const spell = rollRules(c, spellAttack(c))
    expect(spell.criticalAt).toBe(20)
    const cast = n => playerChange(s, { id: 'a', kind: 'cast', cells: [26], index: 0, payment: -1 }, natural(n)).lastPower.rows[0]
    expect(cast(19)).toMatchObject({ total: 19 + spell.bonus, hit: true, critical: false })
    expect(cast(20).critical).toBe(true)
  })

  it('Scudo non annulla un critico naturale del Campione', () => {
    const mage = defaultCharacter()
    mage.classes = [{ classId: 'wizard', level: 1 }]
    mage.spellcasting = { ability: 'int', slots: {}, spells: [toCharacterSpell(getRecord('spells', 'shield'))] }
    const s = table(archer(), false, { ...publicProfile(fromSheet(mage)), ac: 26 })
    const wait = shoot(s, 19)
    expect(wait.interrupt.trigger).toBe('hit')
    const done = respond(structuredClone(wait), { id: 'b', index: 0 })
    expect(done.lastStrike).toMatchObject({ hit: true, critical: true, damage: 15 })
    expect(activeOf(done).attacks[0].remaining).toBe(3)
  })

  it('conserva caratteristica, competenza e bonus manuali anche estraendo l’arma', () => {
    const c = archer()
    c.abilities.int = 18
    c.attacks = [{ id: 'my-attack', weaponId: 'shortbow', name: 'Arco', ability: 'int',
      proficient: false, extraBonus: 1, damageDice: '1d6', extraDamageBonus: 2, damageType: 'perforante' }]
    for (const packed of [false, true]) {
      const bow = activeOf(table(c, packed)).attacks.find(a => a.stock === 'arrows')
      expect(bow).toMatchObject({ hit: 7, damage: '1d6+6', physical: false })
    }
  })

  it('considera solo il dado tenuto e manca con un 1 naturale anche contro CA 1', () => {
    const c = archer()
    c.conditions = ['poisoned']
    const s = table(c, false, { ac: 1 })
    const dice = [natural(20)(), natural(17)()]
    const result = rollAttack(s, 'b', 0, 'normal', () => dice.shift() ?? 0)
    expect(result.roll.natural).toBe(17)
    expect(result.critical).toBe(false)
    expect(shoot(s, 1).lastStrike.hit).toBe(false)
  })

  it('rifiuta soglie di critico fuori regola e usa 20 per i vecchi profili', () => {
    const profile = fromSheet(archer())
    for (const criticalAt of [1, 17, 18.5, 21]) {
      expect(publicProfile({ ...profile, handling: { ...profile.handling, criticalAt } })).toBeNull()
    }
    delete profile.handling.criticalAt
    const s = scene(publicProfile(profile))
    expect(shoot(s, 19).lastStrike.critical).toBe(false)
    expect(shoot(s, 20).lastStrike.critical).toBe(true)
  })

  it('riconosce fonti qualificate, ignora i tratti personali omonimi e applica le penalità una volta sola', () => {
    const c = archer()
    delete c.classes[0].subclassId
    c.featureChoices = {}
    c.features = [{ id: 'champion__improved_critical@#srd' }, { id: 'archery@#srd' }]
    c.exhaustion = 1
    c.ordeal = 1
    for (const packed of [false, true]) {
      expect(shoot(table(c, packed), 19).lastStrike).toMatchObject({ total: 24, critical: true })
    }
    c.features = [{ id: 'champion__improved_critical', custom: true }, { id: 'archery', customFeat: true }]
    expect(shoot(table(c), 19).lastStrike).toMatchObject({ total: 22, critical: false })
  })

  it('distingue il lancio di un’arma da mischia da quello di un’arma a distanza', () => {
    for (const [ref, hit] of [['dagger', 6], ['dart', 8]]) {
      const c = archer()
      c.featureChoices.fighting_style.push('thrown_weapon_fighting')
      c.equipment = [gear(ref)]
      const action = combatOptions(c).options.find(o => o.id === 'attack')
      const request = attackInTurn(c, action.weapons[0], action, true, false)
      expect(rollRules(c, request).bonus).toBe(hit)
      expect(request.damageBonus).toBe(5)
      for (const packed of [false, true]) {
        const { attacks } = activeOf(table(c, packed))
        expect(attacks.find(a => a.consume)).toMatchObject({ hit, damage: '1d4+5' })
        if (ref === 'dagger') expect(attacks.find(a => a.melee && a.weapon != null).damage).toBe('1d4+3')
      }
    }
  })

  it('rispetta la competenza in una singola arma e il livello della classe del Campione', () => {
    const c = archer()
    c.classes = [{ classId: 'wizard', level: 5 }]
    c.weaponProficiencies = ['longbow']
    c.equipment[0] = gear('longbow')
    for (const packed of [false, true]) expect(shoot(table(c, packed), 19).lastStrike).toMatchObject({ total: 27, critical: false })
    c.classes = [{ classId: 'fighter', level: 3, subclassId: 'champion' }, { classId: 'wizard', level: 12 }]
    expect(shoot(table(c), 18).lastStrike).toMatchObject({ total: 28, critical: false })
    expect(shoot(table(c), 19).lastStrike.critical).toBe(true)
  })

  it.each([['longbow', 'dex'], ['greatsword', 'str']])('applica lo svantaggio di Pesante per %s solo sotto 13', (ref, ability) => {
    const c = archer()
    c.equipment[0] = gear(ref)
    for (const score of [12, 13]) {
      c.abilities[ability] = score
      const action = combatOptions(c).options.find(o => o.id === 'attack')
      const request = attackInTurn(c, action.weapons[0], action, false, false)
      const expected = score === 12 ? 'disadvantage' : 'normal'
      expect(rollRules(c, request).mode).toBe(expected)
      for (const packed of [false, true]) {
        const s = table(c, packed, { cell: 26 })
        const index = activeOf(s).attacks.findIndex(a => a.weapon != null)
        const roll = mode => rollAttack(s, 'b', index, mode, natural(12)).roll
        expect(roll('normal').mode).toBe(expected)
        expect(roll('advantage').mode).toBe(score === 12 ? 'normal' : 'advantage')
      }
    }
  })

  it.each([false, true])('calcola lo svantaggio a gittata lunga anche dopo l’estrazione con Tiratore scelto = %s', sharpshooter => {
    const c = archer()
    if (sharpshooter) c.features = [{ id: 'sharpshooter' }]
    const action = combatOptions(c).options.find(o => o.id === 'attack')
    const request = attackInTurn(c, action.weapons[0], action, false, false)
    const expected = sharpshooter ? 'normal' : 'disadvantage'
    expect(rollRules(c, { ...request, longRange: true }).mode).toBe(expected)
    for (const packed of [false, true]) {
      const s = table(c, packed, { cell: 43 })
      const bow = activeOf(s).attacks.find(a => a.stock === 'arrows')
      expect(attackStatus(s, 'b', bow)).toBe(sharpshooter ? 'normal' : 'long')
      expect(shoot(s, 12).lastStrike.mode).toBe(expected)
    }
  })
})
