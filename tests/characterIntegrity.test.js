import { describe, expect, it } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { importSheet, invalidSheetField, prepareSheet, exportSheet } from '../src/lib/characterTransfer.js'
import { emptyCustom } from '../src/lib/customContent.js'
import { autofillDraft, buildCharacter, createDraft } from '../src/lib/characterBuilder.js'
import { CLASSES, SPELLS } from '../src/lib/dataAccess.js'
import { newTurn } from '../src/lib/combatState.js'
import { lifeState, takeDamage } from '../src/lib/health.js'

const wizard = { classId: 'wizard', level: 1 }
const library = emptyCustom()

describe('integrità semantica dei file di scheda', () => {
  it.each([
    [{ classes: [{ ...wizard, level: 2.5 }] }, 'classes.0.level'],
    [{ classes: [{ ...wizard, level: 0 }] }, 'classes.0.level'],
    [{ classes: [{ classId: 'fighter', level: 20 }, wizard] }, 'classes.1.level'],
    [{ classes: [wizard, { ...wizard, classId: 'wizard@#srd' }] }, 'classes.1.classId'],
    [{ classes: [{ ...wizard, subclassId: 'champion' }] }, 'classes.0.subclassId'],
    [{ hp: { current: 60, max: 10 } }, 'hp.current'],
    [{ hp: { max: 0 } }, 'hp.max'],
    [{ hp: { temp: -2 } }, 'hp.temp'],
    [{ abilities: { str: 10.5 } }, 'abilities.str'],
    [{ exhaustion: 7 }, 'exhaustion'],
    [{ xp: -1 }, 'xp'],
    [{ initiativeBonus: -1.5 }, 'initiativeBonus'],
    [{ speed: -1 }, 'speed'],
    [{ hitDice: [{ die: 6, current: 9, total: 1 }] }, 'hitDice.0.current'],
    [{ classes: [wizard], hitDice: [{ classId: 'fighter', die: 10 }] }, 'hitDice.0.classId'],
    [{ classes: [wizard], hitDice: [{ classId: 'wizard', die: 6, total: 5 }] }, 'hitDice.0.total'],
    [{ classes: [wizard], hitDice: [{ die: 6, total: 1 }, { die: 8, total: 1 }] }, 'hitDice.1.total'],
    [{ currency: { cp: -1 } }, 'currency.cp'],
    [{ currency: { pp: Number.MAX_SAFE_INTEGER } }, 'currency'],
    [{ equipment: [{ qty: 1.5 }] }, 'equipment.0.qty'],
    [{ equipment: [{ weight: -1 }] }, 'equipment.0.weight'],
    [{ equipment: [{ qty: 0, kitUsesSpent: 4 }] }, 'equipment.0.kitUsesSpent'],
    [{ equipment: [{ id: 'a' }, { id: 'a' }] }, 'equipment.1.id'],
    [{ attacks: [{ id: 'x' }, { id: 'x' }] }, 'attacks.1.id'],
    [{ attacks: [{ id: 'x', equipmentId: 'lost' }] }, 'attacks.0.equipmentId'],
    [{ hands: { left: 'equipment/lost' } }, 'hands.left'],
    [{ spellcasting: { spells: [{ id: 'k' }, { id: 'k' }] } }, 'spellcasting.spells.1.id'],
    [{ spellcasting: { spells: [{ level: 10 }] } }, 'spellcasting.spells.0.level'],
    [{ spellcasting: { slots: { 10: { used: 1 } } } }, 'spellcasting.slots.10'],
    [{ spellcasting: { slots: { 1: { total: 2, used: 3 } } } }, 'spellcasting.slots.1.used'],
    [{ classes: [wizard], spellcasting: { slots: { 1: { used: 3 } } } }, 'spellcasting.slots.1.used'],
    [{ classes: [{ classId: 'warlock', level: 1 }], spellcasting: { slots: { pact: { used: 2 } } } }, 'spellcasting.slots.pact.used'],
    [{ resources: { extra: { used: -1 } } }, 'resources.extra.used'],
    [{ resources: { extra: { used: 3, total: 2 } } }, 'resources.extra.used'],
    [{ resources: { extra: { used: Number.MAX_SAFE_INTEGER + 1 } } }, 'resources.extra.used'],
    [{ resources: { extra: { used: 2, total: '4' } } }, 'resources.extra.total'],
    [{ resources: { recuperare_energie: { used: 1 }, second_wind: { used: 2 } } }, 'resources'],
    [{ classes: [{ classId: 'fighter', level: 1 }], features: [{ id: 'second_wind' }],
      resources: { second_wind: { used: 90 } } }, 'resources.second_wind.used'],
    [{ deathSaves: { failures: 4 } }, 'deathSaves.failures'],
    [{ deathSaves: { stable: true, failures: 3 } }, 'deathSaves.stable'],
    [{ hp: { current: 0 }, concentration: { name: 'Luce' } }, 'concentration'],
    [{ conditions: ['stunned'], concentration: { name: 'Luce' } }, 'concentration'],
    [{ concentration: { name: 'Luce', checks: [4, -1] } }, 'concentration.checks.1'],
    [{ combat: { turn: 0 } }, 'combat.turn'],
    [{ combat: { turn: 1, attacks: -1 } }, 'combat.attacks'],
    [{ combat: { turn: 1, bonus: 1 } }, 'combat.bonus'],
    [{ combat: { turn: 1, reaction: true, ready: { trigger: 'Ora', response: 'Corri' } } }, 'combat.ready'],
    [{ combat: { turn: 1, light: [null] } }, 'combat.light'],
    [{ combat: { turn: 1, ammoSpent: [{ id: 'a', ref: 'arrows', used: 0.5 }] } }, 'combat.ammoSpent'],
    [{ combat: { turn: 1, thrownWeapons: ['a', 'b'].map(id => ({
      id, ref: null, used: 1, groundId: 'stesso',
    })) } }, 'combat.thrownWeapons.1.groundId'],
    [{ combat: { turn: 1, grid: { size: 0 } } }, 'combat.grid'],
    [{ combat: { turn: 1, strike: { weapon: 'unarmed', targetCell: 9 } } }, 'combat.strike.targetCell'],
  ])('segnala il primo campo incoerente in %j', (fields, path) => {
    const input = { name: 'Lia', ...fields }
    expect(invalidSheetField(input)).toBe(path)
    expect(importSheet(input, library)).toBeNull()
  })

  it('conserva distanze metriche, pesi frazionari e bonus negativi e assegna ID distinti alle righe anonime', () => {
    const input = {
      name: 'Lia', speed: 10 / 0.3, initiativeBonus: -1,
      equipment: [{ name: 'A', weight: 0.125 }, { name: 'B' }],
      attacks: [{ name: 'A' }], spellcasting: { spells: [{ name: 'B' }] },
    }
    const { sheet } = importSheet(input, library)
    expect(sheet).toMatchObject(input)
    const ids = [...sheet.equipment, ...sheet.attacks, ...sheet.spellcasting.spells].map(row => row.id)
    expect(new Set(ids).size).toBe(4)
    expect(ids.every(Boolean)).toBe(true)
    expect(input.equipment[0].id).toBeUndefined()
    expect(importSheet(sheet, library).sheet).toEqual(sheet)
  })

  it('propone tutte le correzioni insieme e preserva i dati originali e i campi aggiuntivi', () => {
    const input = {
      name: 'Lia', classes: [{ classId: 'mago', level: 2.5 }],
      hp: { current: 60, max: 10 }, hitDice: [{ classId: 'mago', die: 6, current: 9, total: 1 }],
      spellcasting: { slots: { 1: { used: 11 } } }, equipment: [{ qty: -3, weight: 1.5 }],
      extension: { value: 'extra' },
    }
    const before = structuredClone(input)
    const result = prepareSheet(input, library)
    expect(result.repairs).toEqual([
      { field: 'classes.0.level', before: 2.5, after: 2 },
      { field: 'hp.current', before: 60, after: 10 },
      { field: 'hitDice.0.current', before: 9, after: 1 },
      { field: 'equipment.0.qty', before: -3, after: 0 },
      { field: 'spellcasting.slots.1.used', before: 11, after: 3 },
    ])
    expect(result.sheet).toMatchObject({
      classes: [{ classId: 'wizard', level: 2 }], hp: { current: 10, max: 10 },
      hitDice: [{ classId: 'wizard', die: 'd6', current: 1, total: 1 }],
      equipment: [{ qty: 0, weight: 1.5 }], extension: input.extension,
    })
    expect(invalidSheetField(result.sheet)).toBeNull()
    expect(input).toEqual(before)
  })

  it('non inventa limiti di utilizzo per cataloghi mancanti e conserva le chiavi indipendenti', () => {
    const input = {
      name: 'Libro esterno', classes: [{ classId: 'missing@pack', level: 5 }],
      resources: { ability: { used: 3 } }, spellcasting: { slots: { 1: { used: 4 } } },
      equipment: [{ id: 'a', ref: 'unknown@pack', qty: 0 }],
      attacks: [{ id: 'a', equipmentId: 'a' }], hands: { left: 'attacks/a' },
    }
    expect(importSheet(input, library).sheet).toMatchObject(input)
  })

  it('normalizza anche i vecchi valori locali senza alterare la copia precedente', () => {
    const input = { hp: { current: 55, max: 8 }, hitDice: [{ current: 7, total: 2, die: 8 }] }
    const c = normalizeCharacter(input)
    expect(c.hp.current).toBe(8)
    expect(c.hitDice[0].current).toBe(2)
    expect(input.hp.current).toBe(55)
    expect(input.hitDice[0].current).toBe(7)
    expect(normalizeCharacter({ hp: { max: 6 } }).hp.current).toBe(6)
    expect(normalizeCharacter({ hp: { current: 15 } }).hp.max).toBe(15)
  })

  it('mantiene lo stato di vita dopo esportazione e importazione anche a 0 PF', () => {
    const c = defaultCharacter()
    for (const damage of [c.hp.max, 2 * c.hp.max]) {
      const down = { ...c, ...takeDamage(c, damage) }
      const file = JSON.parse(JSON.stringify(exportSheet(down, library, 'SRD')))
      const { sheet } = importSheet(file, library)
      expect(sheet.deathSaves).toEqual(down.deathSaves)
      expect(lifeState(sheet)).toBe(damage === c.hp.max ? 'dying' : 'dead')
    }
  })

  it('riapre senza correzioni una scheda in combattimento e tutte le progressioni del catalogo', () => {
    const c = { ...defaultCharacter(), combat: newTurn() }
    expect(importSheet(c, library).sheet.combat).toEqual(c.combat)
    for (const { id } of CLASSES) {
      for (let level = 1; level <= 20; level++) {
        const draft = autofillDraft({ ...createDraft(), classId: id, level, speciesId: 'human', backgroundId: 'soldier' }, SPELLS)
        const sheet = normalizeCharacter(buildCharacter(draft, SPELLS))
        const file = JSON.parse(JSON.stringify(exportSheet(sheet, library, 'SRD')))
        expect(invalidSheetField(file), id + ' ' + level).toBeNull()
      }
    }
  })
})
