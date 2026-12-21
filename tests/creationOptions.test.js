import { describe, expect, it } from 'vitest'
import { CLASSES, ORIGIN_FEATS, SPELLS, getBackground } from '../src/lib/dataAccess.js'
import { createDraft, autofillDraft, buildCharacter, draftTools, validateStep, STEPS, resetClassChoices, backgroundAlternatives, chooseBackgroundFeat } from '../src/lib/characterBuilder.js'
import { hpMethod, rollHitDice, startingHp } from '../src/lib/creationHp.js'
import { updateProgression, wizardState, wizardToolOptions } from '../src/components/wizard/wizardState.js'
import { customSchema } from '../src/lib/customContent.js'
import example from '../docs/examples/homebrew.json'

const [persona] = customSchema.parse(example).data.feats
const draft = (backgroundId = 'soldier') => autofillDraft({
  ...createDraft([persona]), classId: 'fighter', level: 4, speciesId: 'dwarf', backgroundId,
  languages: ['Gnomesco', 'Gigante'],
}, SPELLS)
const build = d => buildCharacter(d, SPELLS, { strictFeatChoices: true })

describe('Competenze negli strumenti', () => {
  it('segnala lo strumento fisso del background e lascia modificabile la scelta di classe', () => {
    const d = autofillDraft({ ...createDraft(), speciesId: 'dwarf', classId: 'monk', backgroundId: 'sage' }, SPELLS)
    const fixed = getBackground('sage').toolProficiency.id
    const options = wizardToolOptions(draftTools(d), 'class-tools', ['artisan'], key => key)
    expect(options.find(o => o.value === fixed)).toMatchObject({ disabled: true, hint: 'wizard.toolTaken' })
    expect(options.find(o => o.value === d.toolChoices[0]).disabled).toBeFalsy()
    d.toolChoices = [fixed]
    expect(validateStep(d, 'class')).toContain('toolConflict')
    expect(validateStep(d, 'background')).toContain('toolConflict')
    expect(autofillDraft(d, SPELLS).toolChoices).not.toContain(fixed)
  })

  it('avvisa il ladro criminale senza bloccare né regalare una sostituzione', () => {
    const d = autofillDraft({ ...createDraft(), speciesId: 'dwarf', classId: 'rogue', backgroundId: 'criminal' }, SPELLS)
    for (const step of ['class', 'background', 'review']) {
      const state = wizardState(d, step, STEPS)
      expect(state.issues).toEqual([])
      expect(state.canPreview).toBe(true)
      expect(state.warnings).toMatchObject([{
        type: 'tool', id: 'thieves_tools', first: 'Ladro', source: 'Criminale', options: undefined,
      }])
    }
    const [warning] = wizardState(d, 'background', STEPS).warnings
    d.proficiencyReplacements[warning.key] = 'smiths_tools'
    expect(build(d).toolProficiencies).toEqual(['thieves_tools'])
    expect(wizardState({ ...d, backgroundId: 'sage' }, 'background', STEPS).warnings).toEqual([])
  })

  it('distingue le varianti dello strumento anche nelle scelte fra abilità e strumenti', () => {
    const d = chooseBackgroundFeat(draft(), 'skilled')
    d.bgTool = 'gaming_set:dice'
    d.featChoices['background:soldier'] = { proficiencies: ['tool:gaming_set:dice', 'skill:arcana', 'skill:history'] }
    expect(validateStep(d, 'background')).toContain('toolConflict')
    const fixed = autofillDraft(d, SPELLS)
    expect(validateStep(fixed, 'background')).toEqual([])
    expect(build(fixed).toolProficiencies).toContain('gaming_set:dice')

    d.featChoices['background:soldier'].proficiencies[0] = 'tool:gaming_set:playing_cards'
    expect(validateStep(d, 'background')).toEqual([])
    expect(build(d).toolProficiencies.sort()).toEqual(['gaming_set:dice', 'gaming_set:playing_cards'])
  })
})

describe('Talento di origine', () => {
  it('conserva la lingua del talento quando si completano le lingue di partenza', () => {
    const d = chooseBackgroundFeat(draft(), 'homebrew/persona_di_mondo')
    d.languages = []
    d.featChoices['background:soldier'] = { language: 'Elfico' }
    const ready = autofillDraft(d, SPELLS)
    expect(ready.languages).toHaveLength(2)
    expect(ready.languages).not.toContain('Elfico')
    expect(ready.featChoices['background:soldier']).toEqual({ language: 'Elfico' })
    expect(build(ready).languages.split(', ')).toEqual(['Comune', ...ready.languages, 'Elfico'])
  })

  it('propone le altre origini ufficiali e homebrew e applica le scelte del talento sostitutivo', () => {
    const d = draft()
    const original = getBackground(d.backgroundId).feat
    const alternatives = backgroundAlternatives(d)
    expect(alternatives.map(f => f.id)).toEqual([
      ...ORIGIN_FEATS.map(f => f.id).filter(id => id !== original), 'homebrew/persona_di_mondo',
    ])
    for (const feat of alternatives) {
      const updated = autofillDraft(chooseBackgroundFeat(d, feat.id), SPELLS)
      expect(validateStep(updated, 'background'), feat.id).toEqual([])
      const c = build(updated)
      expect(c.features.filter(f => f.source === 'background:soldier').map(f => f.id)).toEqual([feat.id])
      expect(c.features.some(f => f.id === original)).toBe(false)
      if (feat.id === 'magic_initiate') {
        expect(c.spellcasting.spells.filter(s => s.source.includes('feat:magic_initiate'))).toHaveLength(3)
      }
      if (feat.id === 'homebrew/persona_di_mondo') {
        expect(c.languages.split(', ')).toEqual(['Comune', ...d.languages, updated.featChoices['background:soldier'].language])
        expect(c.skillProfSources.nature).toContainEqual({ level: 1, source: feat.id })
      }
    }
  })

  it('rimuove le magie del background quando si cambia talento e le ripristina tornando all’originale', () => {
    const original = draft('sage')
    const replacement = chooseBackgroundFeat(original, 'skilled')
    expect(validateStep(replacement, 'background')).toContain('featChoices:skilled')
    const changed = build(autofillDraft(replacement, SPELLS))
    expect(changed.spellcasting.spells).toHaveLength(0)
    expect(changed.features.some(f => f.id === 'magic_initiate')).toBe(false)
    const back = build(chooseBackgroundFeat(replacement, 'background'))
    expect(back.spellcasting.spells).toHaveLength(3)
    expect(back.features.filter(f => f.id === 'magic_initiate')).toHaveLength(1)
  })

  it('esclude i talenti non ripetibili già scelti dalla specie e quelli generali', () => {
    const d = { ...draft(), speciesId: 'human', speciesChoices: { human__versatile: 'alert' } }
    const ids = backgroundAlternatives(d).map(f => f.id)
    expect(ids).not.toContain('alert')
    expect(ids).not.toContain('sentinel')
    expect(ids).toContain('skilled')
    expect(validateStep(chooseBackgroundFeat(d, 'sentinel'), 'background')).toContain('featChoices:sentinel')
  })
})

describe('Punti ferita nella creazione guidata', () => {
  it('tira il dado di ogni classe una volta per livello dopo il primo e rispetta gli estremi', () => {
    for (const cls of CLASSES) {
      const die = Number(cls.hitDie.slice(1))
      const d = { ...createDraft(), classId: cls.id, level: 20, hpMethod: 'roll' }
      expect(rollHitDice({ ...d, level: 1 })).toEqual([])
      expect(rollHitDice(d, () => 0)).toEqual(Array(19).fill(1))
      expect(rollHitDice(d, () => 0.99999)).toEqual(Array(19).fill(die))
      d.hpRolls = rollHitDice(d, () => 0)
      expect(startingHp(d, -2)).toBe(die - 2 + 19)
      expect(startingHp(d, 2)).toBe(die + 2 + 19 * 3)
    }
  })

  it('mantiene il totale manuale senza sommare di nuovo i modificatori e conserva i Dadi Vita', () => {
    const d = draft()
    const average = build(d)
    const rolled = { ...d, hpMethod: 'roll', hpRolls: [7, 8, 7] }
    expect(build(rolled).hp.max).toBe(average.hp.max + 4)
    const manual = { ...rolled, hpMethod: 'manual', hpTotal: 40 }
    expect(build(manual).hp).toEqual({ current: 40, max: 40, temp: 0 })
    expect(build(manual).hitDice).toEqual(average.hitDice)
    expect(build({ ...manual, hpMethod: 'average' }).hp).toEqual(average.hp)
    expect(build({ ...manual, hpMethod: 'roll' }).hp).toEqual(build(rolled).hp)
  })

  it('blocca totali e tiri non validi mantenendo visibile il riepilogo', () => {
    for (const hpTotal of [undefined, null, 0, -1, 1.5, Infinity, '40']) {
      const d = { ...draft(), hpMethod: 'manual', hpTotal }
      const state = wizardState(d, 'review', STEPS)
      expect(state.canPreview).toBe(true)
      expect(state.issues).toEqual([{ step: 'review', code: 'hpTotal' }])
      expect(validateStep(d, 'class')).toContain('hpTotal')
    }
    const bad = { ...draft(), hpMethod: 'roll', hpRolls: [10, 11, 1] }
    expect(validateStep(bad, 'review')).toContain('hpRolls')
    expect(validateStep(bad, 'class')).toContain('hpRolls')
  })

  it('ritaglia i tiri se cambia il livello e resetta il metodo al cambio di classe', () => {
    const d = { ...draft(), hpMethod: 'roll', hpRolls: [7, 8, 7], hpTotal: 40 }
    const third = updateProgression(d, { level: 3 }, SPELLS)
    expect(third.hpRolls).toEqual([7, 8])
    expect(third.hpTotal).toBeNull()
    const fourth = updateProgression(third, { level: 4 }, SPELLS)
    expect(fourth.hpRolls).toEqual([7, 8, null])
    expect(validateStep(fourth, 'class')).toContain('hpRolls')
    expect(hpMethod(updateProgression(d, { level: 1 }, SPELLS))).toBe('average')
    expect(resetClassChoices(d, 'wizard')).toMatchObject({ hpMethod: 'average', hpRolls: null, hpTotal: null })
  })
})
