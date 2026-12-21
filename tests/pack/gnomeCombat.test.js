import { describe, expect, it } from 'vitest'
import { gnome } from './forestGnome.js'
import { normalizeCharacter } from '../../src/lib/characterModel.js'
import { combatArmorClass, movement } from '../../src/lib/combatState.js'
import { combatPatch } from '../../src/lib/combat.js'
import { combatOptions, superiority } from '../../src/lib/combatOptions.js'
import { restPatch } from '../../src/lib/health.js'
import { calculateCharacterArmorClass } from '../../src/lib/armorClass.js'

const play = (c, id, input) => {
  const change = combatPatch(c, id, input)
  expect(change, id).toBeTruthy()
  return { ...c, ...change }
}
const start = () => play(gnome(), 'start')
const weapon = (c, id) => ({ weapon: c.attacks.find(a => a.weaponId === id).id })
const option = (c, id) => combatOptions(c).options.find(o => o.id === id)
const next = c => play(play(c, 'end'), 'next')

describe('Maestro di Battaglia in combattimento', () => {
  it('mostra le opzioni pertinenti e blocca Protezione finché manca lo scudo', () => {
    const c = start()
    const rows = combatOptions(c).options
    expect(rows.filter(o => o.group === 'bonus').map(o => o.id)).toEqual(['second_wind'])
    expect(rows.filter(o => o.spell).map(o => o.spell.catalogId)).toEqual(['minor_illusion'])
    expect(rows.some(o => o.name === 'Persona di mondo')).toBe(false)
    expect(option(c, 'guardian').sentinel).toBe(true)
    expect(option(c, 'opportunity').sentinel).toBe(true)
    expect(option(c, 'protection').reason).toBe('noShield')
    expect(combatPatch(c, 'protection')).toBeNull()
    c.equipment.push({ ref: 'shield', equipped: true })
    expect(calculateCharacterArmorClass(c)).toBe(17)
    const protectedAlly = play(c, 'protection')
    expect(protectedAlly.combat).toMatchObject({ reaction: true, protecting: true })
    expect(combatPatch(protectedAlly, 'guardian', { hit: true })).toBeNull()
    expect(next(protectedAlly).combat.protecting).toBe(false)
  })

  it('spada corta, scimitarra, cura, azione aggiuntiva e Replica', () => {
    let c = start()
    c.hp.current = 34
    c = play(c, 'attack', weapon(c, 'shortsword'))
    expect(option(c, 'nick').weapons[0]).toMatchObject({ hit: 5, damage: 3, extraDamage: 0 })
    expect(combatPatch(c, 'nick', weapon(c, 'shortsword'))).toBeNull()
    c = play(c, 'nick', weapon(c, 'scimitar'))
    expect(c.combat.bonus).toBe(false)
    expect(option(c, 'light')).toBeUndefined()
    c = play(c, 'second_wind', { roll: 9 })
    expect(c.hp.current).toBe(40)
    expect(c.resources.second_wind.used).toBe(1)
    c = play(c, 'action_surge')
    expect(combatPatch(c, 'spell/' + c.spellcasting.spells[0].id, { payment: 'cantrip' })).toBeNull()
    c = play(c, 'attack', weapon(c, 'shortsword'))
    expect(option(c, 'nick')).toBeUndefined()
    c = play(play(c, 'end'), 'riposte', { roll: 5 })
    expect(c.resources[superiority].used).toBe(1)
    expect(combatPatch(c, 'guardian', { hit: true })).toBeNull()
    c = play(c, 'next')
    expect(c.combat.reaction).toBe(false)
    expect(c.resources.action_surge.used).toBe(1)
    expect(option(c, 'action_surge').reason).toBe('depleted')
  })

  it('senza Graffio il secondo attacco usa il bonus e impedisce la cura', () => {
    let c = start()
    c.weaponMasteries = ['shortsword']
    c.hp.current = 20
    c = play(c, 'attack', weapon(c, 'shortsword'))
    expect(option(c, 'nick')).toBeUndefined()
    c = play(c, 'light', weapon(c, 'scimitar'))
    expect(combatPatch(c, 'second_wind', { roll: 8 })).toBeNull()
    expect(option(c, 'light')).toBeUndefined()
  })

  it('Scambio, spazzata e Replica condividono la riserva incluso dopo la riapertura', () => {
    let c = play(start(), 'move', { feet: 10 })
    expect(combatPatch(c, 'swap', { roll: 9 })).toBeNull()
    c = play(c, 'swap', { roll: 6 })
    expect(movement(c).remaining).toBe(15)
    expect(combatArmorClass(c)).toBe(21)
    expect(c.ac).toBe(15)
    expect(combatPatch(c, 'sweep', { roll: 4 })).toBeNull()
    c = play(c, 'attack', weapon(c, 'scimitar'))
    c = play(c, 'sweep', { roll: 4 })
    expect(combatPatch(c, 'sweep', { roll: 4 })).toBeNull()
    c = play(c, 'action_surge')
    c = play(play(c, 'move', { feet: 5 }), 'dash')
    expect(movement(c).remaining).toBe(40)
    c = normalizeCharacter(JSON.parse(JSON.stringify(play(c, 'end'))))
    expect(combatArmorClass(c)).toBe(21)
    c = play(play(c, 'riposte', { roll: 3 }), 'next')
    expect(combatArmorClass(c)).toBe(15)
    c = play(c, 'swap', { roll: 8, ally: true })
    expect(c.combat.allyDefense).toBe(8)
    expect(combatArmorClass(c)).toBe(15)
    expect(combatPatch(c, 'riposte', { roll: 5 })).toBeNull()
    expect(restPatch(c, 'short').resources[superiority].used).toBe(0)
  })

  it('se si reagisce con Sentinella si perde la risposta preparata, Fermo richiede un colpo', () => {
    const c = play(play(start(), 'ready', { trigger: 'Si avvicina', response: 'Attacco' }), 'end')
    for (const id of ['guardian', 'opportunity']) {
      const hit = play(c, id, { hit: true })
      const miss = play(c, id, { hit: false })
      expect(hit.combat.log.at(-1).detail).toBe('→ 0')
      expect(miss.combat.log.at(-1).detail).toBe('')
      expect(normalizeCharacter(hit).combat.stoppedTarget).toBe(true)
      expect(miss.combat.stoppedTarget).toBe(false)
      expect(play(hit, 'next').combat.stoppedTarget).toBe(false)
      for (const outcome of [hit, miss]) {
        expect(outcome.combat.ready).toBeNull()
        expect(combatPatch(outcome, 'release')).toBeNull()
        expect(combatPatch(outcome, 'riposte', { roll: 4 })).toBeNull()
      }
    }
  })

  it('Mente tattica scala un uso di Recuperare energie solo in caso di successo', () => {
    let c = play(start(), 'tactical_mind', { roll: 8, success: false })
    expect(c.resources.second_wind).toBeUndefined()
    c = play(c, 'tactical_mind', { roll: 8, success: true })
    expect(c.resources.second_wind.used).toBe(1)
    expect(c.combat.bonus).toBe(false)
    c = next(c)
    c.hp.current = 5
    c = play(c, 'second_wind', { roll: 8 })
    expect(c.hp.current).toBe(17)
    expect(c.resources.second_wind.used).toBe(2)
  })
})

describe('Manovre apprese dal Maestro di Battaglia', () => {
  const withManeuvers = (...ids) => {
    const c = start()
    c.featureChoices[superiority] = ids
    return c
  }

  it('distribuisce tutte le manovre del pacchetto per momento di utilizzo e ignora le altre scelte', () => {
    const groups = {
      action: ['commanders_strike'],
      bonus: ['lunging_attack', 'feinting_attack', 'rally', 'evasive_footwork'],
      reaction: ['riposte', 'parry'],
      followUp: ['goading_attack', 'maneuvering_attack', 'sweeping_attack', 'pushing_attack', 'disarming_attack',
        'menacing_attack', 'precision_attack', 'trip_attack', 'distracting_strike'],
      special: ['ambush', 'commanding_presence', 'bait_and_switch', 'tactical_assessment'],
    }
    const c = withManeuvers(...Object.values(groups).flat())
    const choices = combatOptions(c).options.filter(o => o.pool === superiority)
    for (const [group, ids] of Object.entries(groups)) {
      expect(choices.filter(o => o.group === group).map(o => o.reference.id).sort()).toEqual([...ids].sort())
    }
    c.featureChoices[superiority] = ['rally']
    c.featureChoices.other = ['riposte']
    expect(option(c, 'riposte')).toBeUndefined()
    expect(option(c, 'rally')).toMatchObject({ die: 8, pool: superiority })
  })

  it('un colpo, una manovra e una maestria anche dopo il salvataggio', () => {
    const c = withManeuvers('trip_attack', 'sweeping_attack', 'precision_attack')
    const hit = play(c, 'attack', { ...weapon(c, 'shortsword'), hit: true })
    expect(combatPatch(hit, 'precision_attack', { roll: 5, hit: true })).toBeNull()
    const tripped = normalizeCharacter(play(hit, 'trip_attack', { roll: 5 }))
    expect(combatPatch(tripped, 'sweep', { roll: 3 })).toBeNull()
    expect(combatPatch(tripped, 'trip_attack', { roll: 3 })).toBeNull()
    const vexed = play(tripped, 'mastery/vex')
    expect(vexed.resources[superiority].used).toBe(1)
    expect(vexed.combat).toMatchObject({ action: true, reaction: false, bonus: false })
    expect(play(play(vexed, 'nick', { ...weapon(c, 'scimitar'), hit: true }), 'sweep', { roll: 1 })
      .resources[superiority].used).toBe(2)
  })

  it('il lancio esclude le manovre di mischia e conserva la manovra per un colpo a distanza', () => {
    let c = withManeuvers('sweeping_attack', 'pushing_attack', 'riposte')
    c.equipment.push({ id: 'spear', ref: 'spear', equipped: true, qty: 1 })
    c = play(c, combatOptions(c).options.find(o => o.operation === 'stow').id)
    const input = { weapon: option(c, 'attack').weapons.find(w => w.reference?.id === 'spear').id, hit: true, mode: 'throw' }
    expect(combatPatch(c, 'riposte', { ...input, roll: 5 })).toBeNull()
    const thrown = play(c, 'attack', input)
    expect(combatPatch(thrown, 'sweep', { roll: 5 })).toBeNull()
    expect(play(thrown, 'pushing_attack', { roll: 5 }).combat.thrownWeapons[0].used).toBe(1)
  })

  it('un attacco a distanza mancato può diventare un colpo con Attacco preciso', () => {
    let c = withManeuvers('precision_attack', 'sweeping_attack', 'pushing_attack')
    const bow = c.equipment.find(i => i.ref === 'longbow')
    c.hands = { right: 'equipment/' + bow.id, left: null }
    const arrows = () => c.equipment.find(i => i.ref === 'arrows').qty
    const initial = arrows()
    c = play(c, 'attack', { ...weapon(c, 'longbow'), hit: false })
    expect(arrows()).toBe(initial - 1)
    expect(combatPatch(c, 'sweep', { roll: 5 })).toBeNull()
    expect(combatPatch(c, 'pushing_attack', { roll: 5 })).toBeNull()
    expect(combatPatch(c, 'precision_attack', { roll: 5 })).toBeNull()
    c = play(c, 'precision_attack', { roll: 5, hit: true })
    expect(combatPatch(c, 'pushing_attack', { roll: 1 })).toBeNull()
    c = play(c, 'mastery/slow')
    expect(c.combat.strike.hit).toBe(true)
    expect(arrows()).toBe(initial - 1)
  })

  it('gestisce le reazioni e impedisce una Replica con l’arco o con un’arma riposta', () => {
    const c = play(withManeuvers('riposte', 'parry', 'trip_attack'), 'end')
    const riposte = { roll: 7, hit: true }
    expect(combatPatch(c, 'riposte', { ...riposte, ...weapon(c, 'longbow') })).toBeNull()
    const attack = { ...riposte, ...weapon(c, 'shortsword') }
    const hit = play(c, 'riposte', attack)
    expect(option(hit, 'trip_attack').reason).toBe('maneuverUsed')
    expect(play(hit, 'mastery/vex').combat.reaction).toBe(true)
    expect(combatPatch(hit, 'parry', { roll: 5 })).toBeNull()
    c.equipment.find(i => i.ref === 'shortsword').equipped = false
    expect(combatPatch(c, 'riposte', attack)).toBeNull()
    expect(play(c, 'parry', { roll: 5 }).combat.reaction).toBe(true)
  })

  it('il Colpo del comandante consuma un singolo attacco, anche come primo del turno', () => {
    const c = withManeuvers('commanders_strike')
    c.features.push({ id: 'extra_attack' })
    let result = play(c, 'commanders_strike', { roll: 3 })
    expect(result.combat).toMatchObject({ action: true, attacks: 1, bonus: false, reaction: false, strike: null })
    result = play(result, 'commanders_strike', { roll: 6 })
    expect(result.resources[superiority].used).toBe(2)
    expect(combatPatch(result, 'attack', { weapon: 'unarmed' })).toBeNull()
  })

  it('Affondo e Scarto elusivo consumano il bonus e applicano movimento o CA temporanea', () => {
    const c = withManeuvers('lunging_attack', 'evasive_footwork', 'bait_and_switch')
    const dash = play(c, 'lunging_attack', { roll: 4 })
    expect(movement(dash).total).toBe(60)
    expect(combatPatch(dash, 'evasive_footwork', { roll: 3 })).toBeNull()
    const evasive = play(play(c, 'evasive_footwork', { roll: 3 }), 'swap', { roll: 5 })
    expect(combatArmorClass(evasive)).toBe(c.ac + 8)
    expect(combatArmorClass(next(evasive))).toBe(c.ac)
  })

  it('al livello 15 può usare il d8 gratuito una volta per turno, anche senza dadi residui', () => {
    const c = withManeuvers('rally', 'ambush')
    c.classes[0].level = 15
    c.features.push({ id: 'battle_master__relentless' })
    c.resources[superiority] = { used: 6 }
    expect(combatPatch(c, 'rally', { roll: 4 })).toBeNull()
    expect(combatPatch(c, 'rally', { roll: 9, relentless: true })).toBeNull()
    const used = normalizeCharacter(play(c, 'rally', { roll: 8, relentless: true }))
    expect(used.resources[superiority].used).toBe(6)
    expect(used.combat.bonus).toBe(true)
    expect(combatPatch(used, 'ambush', { roll: 3, relentless: true })).toBeNull()
    expect(play(next(used), 'ambush', { roll: 1, relentless: true }).combat.relentless).toBe(true)
  })
})
