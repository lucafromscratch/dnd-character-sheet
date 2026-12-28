import { expect, it } from 'vitest'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { importSheet, invalidSheetField } from '../src/lib/characterTransfer.js'
import { emptyCustom } from '../src/lib/customContent.js'
import { autofillDraft } from '../src/lib/characterBuilder.js'
import { SPELLS } from '../src/lib/dataAccess.js'
import { getAttackBonus } from '../src/lib/dndCalc.js'
import { restPatch, spendHitDie } from '../src/lib/health.js'
import {
  applyLevelUp, firstClassDraft, hpGain, levelUpDraft, multiclassDraft, removeClassPatch, validateLevelUp,
} from '../src/lib/levelUp.js'

function advance(c, draft) {
  expect(validateLevelUp(draft)).toEqual([])
  return { ...c, ...applyLevelUp(c, draft, hpGain(c, draft.classId)) }
}

it('rimuovendo il Guerriero, il Ladro perde il +2 conferito solo da Tiro', () => {
  const rogue = normalizeCharacter({
    name: 'Lia', classes: [{ classId: 'rogue', level: 1 }], abilities: { dex: 16, str: 14 },
    hitDice: [{ classId: 'rogue', die: 'd8', current: 1, total: 1 }],
  })
  const draft = autofillDraft(multiclassDraft(rogue, 'fighter'), SPELLS)
  draft.styles.fighting_style = 'archery'
  const both = advance(rogue, draft)
  const after = { ...both, ...removeClassPatch(both, 'fighter') }
  const bow = { weaponId: 'shortbow', ability: 'dex', proficient: true }
  expect(getAttackBonus(bow, rogue)).toBe(5)
  expect(getAttackBonus(bow, both)).toBe(7)
  expect(getAttackBonus(bow, after)).toBe(5)
})

it('rimuove solo lo stile della classe scelta anche se il Paladino ottiene lo stile per secondo', () => {
  const paladin = normalizeCharacter({
    name: 'Lia', classes: [{ classId: 'paladin', level: 1 }], abilities: { str: 16, cha: 14 },
  })
  const fighterDraft = autofillDraft(multiclassDraft(paladin, 'fighter'), SPELLS)
  fighterDraft.styles.fighting_style = 'archery'
  const both = advance(paladin, fighterDraft)
  const paladinDraft = autofillDraft(levelUpDraft(both, 'paladin'), SPELLS)
  paladinDraft.styles.fighting_style = 'defense'
  const c = advance(both, paladinDraft)
  expect(c.classes.map(e => e.classId)).toEqual(['paladin', 'fighter'])
  expect(removeClassPatch(c, 'fighter').featureChoices.fighting_style).toEqual(['defense'])
  expect(removeClassPatch(c, 'paladin').featureChoices.fighting_style).toEqual(['archery'])
  expect(c.featureChoices.fighting_style).toEqual(['archery', 'defense'])
})

it('ricostruisce le fonti di uno stile se la scheda contiene solo le classi e le scelte', () => {
  const c = normalizeCharacter({
    classes: [{ classId: 'fighter', level: 1 }, { classId: 'rogue', level: 1 }],
    featureChoices: { fighting_style: ['archery'], other: ['personal'] },
  })
  expect(removeClassPatch(c, 'fighter').featureChoices).toEqual({ other: ['personal'] })
})

it('rifiuta le bozze precedenti alla rimozione di una classe, anche per la classe rimasta', () => {
  const c = normalizeCharacter({ classes: [{ classId: 'fighter', level: 1 }, { classId: 'rogue', level: 1 }] })
  const fighter = levelUpDraft(c, 'fighter')
  const rogue = levelUpDraft(c, 'rogue')
  const after = { ...c, ...removeClassPatch(c, 'fighter') }
  expect(applyLevelUp(after, fighter, 6)).toEqual({})
  expect(applyLevelUp(after, rogue, 5)).toEqual({})
})

it.each([
  { successes: 0, failures: 0 },
  { successes: 0, failures: 0, stable: true },
  { successes: 0, failures: 3 },
  { successes: 0, failures: 3, massive: true },
])('a 0 PF rifiuta la bozza già pronta, il riposo e i Dadi Vita anche con PF temporanei e %j', deathSaves => {
  const c = normalizeCharacter({
    classes: [{ classId: 'wizard', level: 1 }],
    hitDice: [{ classId: 'wizard', die: 6, current: 1, total: 1 }],
  })
  const draft = autofillDraft(levelUpDraft(c, 'wizard'), SPELLS)
  expect(applyLevelUp(c, draft, 4).classes[0].level).toBe(2)
  const zero = { ...c, hp: { current: 0, max: 10, temp: 4 }, deathSaves }
  const before = structuredClone(zero)
  expect(applyLevelUp(zero, draft, 4)).toEqual({})
  expect(restPatch(zero, 'long')).toEqual({})
  expect(restPatch(zero, 'short')).toEqual({})
  expect(spendHitDie(zero, 0, 5)).toBeNull()
  expect(zero).toEqual(before)
  const blank = defaultCharacter()
  const first = autofillDraft(firstClassDraft(blank, 'wizard'), SPELLS)
  expect(applyLevelUp({ ...blank, hp: zero.hp, deathSaves }, first, 6)).toEqual({})
})

it('rifiuta tiri non validi sia nel calcolo dei PF sia alla conferma', () => {
  const c = normalizeCharacter({ classes: [{ classId: 'wizard', level: 1 }] })
  const draft = autofillDraft(levelUpDraft(c, 'wizard'), SPELLS)
  for (const roll of [undefined, null, 0, 7, 2.5, NaN]) {
    expect(hpGain(c, 'wizard', { method: 'roll', roll })).toBeNull()
  }
  for (const gain of [undefined, null, 0, 2.5, NaN]) expect(applyLevelUp(c, draft, gain)).toEqual({})
  expect(applyLevelUp(c, draft, Number.MAX_SAFE_INTEGER)).toEqual({})
  const fractional = { ...c, classes: [{ classId: 'wizard', level: 1.5 }] }
  expect(applyLevelUp(fractional, { ...draft, level: 2.5 }, 4)).toEqual({})
  expect(hpGain(c, 'wizard', { method: 'roll', roll: 1 })).toBe(1)
  expect(hpGain(c, 'wizard', { method: 'roll', roll: 6 })).toBe(6)
})

it('non consuma un dado incoerente e non applica un riposo di tipo sconosciuto', () => {
  const c = normalizeCharacter({ hp: { current: 2, max: 6 } })
  expect(restPatch(c, 'unknown')).toEqual({})
  for (const current of [1.5, 2, Infinity]) {
    expect(spendHitDie({ ...c, hitDice: [{ die: 6, current, total: 1 }] }, 0, 3)).toBeNull()
  }
})

it.each([6, '6', '1d6', 'D6', 'd6'])('converte %j in un Dado Vita utilizzabile', die => {
  const imported = importSheet({
    name: 'Lia', hp: { current: 4, max: 6, temp: 0 }, classes: [{ classId: 'wizard', level: 1 }],
    hitDice: [{ classId: 'wizard', die, current: 1, total: 1 }],
  }, emptyCustom())
  expect(imported.sheet.hitDice[0].die).toBe('d6')
  expect(spendHitDie(imported.sheet, 0, 2)?.hp.current).toBe(6)
})

it('indica il campo del Dado Vita non valido prima del salvataggio', () => {
  for (const die of [0, -6, 6.5, '2d6', 'd0', 'errato']) {
    expect(invalidSheetField({ hitDice: [{ die }] })).toBe('hitDice.0.die')
  }
})

it('una scheda vuota con Costituzione 10 prende i 6 PF iniziali del Mago una sola volta', () => {
  const c = defaultCharacter()
  const mage = advance(c, autofillDraft(firstClassDraft(c, 'wizard'), SPELLS))
  expect(mage.hp).toMatchObject({ max: 6, current: 6 })
})

it('la prima classe conserva danni e PF temporanei e permette di mantenere il massimo manuale', () => {
  const c = { ...defaultCharacter(), hp: { current: 16, max: 18, temp: 3 } }
  const draft = autofillDraft(firstClassDraft(c, 'fighter'), SPELLS)
  expect(advance(c, draft).hp).toEqual({ current: 8, max: 10, temp: 3 })
  expect(applyLevelUp(c, draft, 10, { keepHp: true }).hp).toEqual(c.hp)
})

it('una scheda parziale senza hitDice riceve il nuovo dado e recupera gli altri al riposo lungo', () => {
  const { sheet } = importSheet({ name: 'Lia', classes: [{ classId: 'wizard', level: 1 }] }, emptyCustom())
  const mage = advance(sheet, autofillDraft(levelUpDraft(sheet, 'wizard'), SPELLS))
  expect(mage.classes[0].level).toBe(2)
  expect(mage.hitDice).toEqual([{ classId: 'wizard', die: 'd6', current: 1, total: 2 }])
  expect(restPatch(mage, 'long').hitDice[0].current).toBe(2)
})

it('il riposo lungo azzera i PF temporanei, quello breve li conserva', () => {
  const c = { ...defaultCharacter(), hp: { current: 4, max: 6, temp: 7 } }
  expect({ ...c, ...restPatch(c, 'short') }).toMatchObject({ hp: { temp: 7 } })
  expect(restPatch(c, 'long').hp).toEqual({ current: 6, max: 6, temp: 0 })
})

it('Robustezza nanica conferisce +1 PF anche con la fonte SRD esplicita', () => {
  const gain = id => hpGain(normalizeCharacter({
    name: 'Dora', speciesId: 'dwarf', abilities: { con: 13 },
    classes: [{ classId: 'fighter', level: 1 }], features: [{ id, source: 'species:dwarf' }],
  }), 'fighter')
  expect(gain('dwarf__dwarven_toughness')).toBe(8)
  expect(gain('dwarf__dwarven_toughness@#srd')).toBe(8)
})
