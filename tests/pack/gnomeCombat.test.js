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
