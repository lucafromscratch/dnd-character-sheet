import { describe, expect, it } from 'vitest'
import { SPELLS } from '../../src/lib/dataAccess.js'
import { autofillDraft, buildCharacter, createDraft, draftProficiencies, isDraftComplete } from '../../src/lib/characterBuilder.js'
import { applyLevelUp, levelUpDraft, validateLevelUp } from '../../src/lib/levelUp.js'
import { normalizeCharacter } from '../../src/lib/characterModel.js'
import { updateProgression } from '../../src/components/wizard/wizardState.js'

const make = fields => autofillDraft({ ...createDraft(), speciesId: 'dwarf', backgroundId: 'soldier', ...fields }, SPELLS)
const build = d => normalizeCharacter(buildCharacter(d, SPELLS, { strictFeatChoices: true }))
const ranger = level => make({
  classId: 'ranger', subclassId: 'gloom_stalker', level,
  asi: { 4: { choice: 'feat', feat: 'resilient' } },
  featChoices: { 'asi:4:resilient': { ability: 'wis' } },
})

describe('Sovrapposizioni delle competenze obbligatorie', () => {
  it('mostra sia la competenza in Medicina sia lo strumento del monaco eremita', () => {
    const d = make({ classId: 'monk', subclassId: 'warrior_of_mercy', level: 3, backgroundId: 'hermit' })
    expect(isDraftComplete(d)).toBe(true)
    const { warnings } = draftProficiencies(d)
    expect(warnings.map(w => w.id).sort()).toEqual(['herbalism_kit', 'medicine'])
    expect(warnings.every(w => !w.options && w.first && w.source)).toBe(true)
  })

  it('concede Saggezza normalmente e propone solo le alternative di Mente di Ferro se già acquisita', () => {
    const ordinary = make({ classId: 'ranger', subclassId: 'gloom_stalker', level: 7 })
    expect(draftProficiencies(ordinary).warnings).toEqual([])
    expect(build(ordinary).savingThrowProfs.wis).toBe(true)
    const d = ranger(7)
    const [warning] = draftProficiencies(d).warnings
    expect(warning).toMatchObject({ type: 'savingThrow', id: 'wis', options: ['int', 'cha'] })
    expect(isDraftComplete(d)).toBe(true)
    expect(build(d).savingThrowProfs).toMatchObject({ wis: true, int: false, cha: false })
    d.proficiencyReplacements[warning.key] = 'int'
    expect(build(d).savingThrowProfs).toMatchObject({ wis: true, int: true, cha: false })
    const before = updateProgression(d, { level: 6 }, SPELLS)
    expect(draftProficiencies(before).warnings).toEqual([])
    expect(build(before).savingThrowProfs).toMatchObject({ wis: true, int: false })
  })

  it('offre la scelta anche passando al 7° livello e non la ripete all’8°', () => {
    const c = build(ranger(6))
    const d = autofillDraft(levelUpDraft(c, 'ranger'), SPELLS)
    const [warning] = draftProficiencies(d).warnings
    expect(warning.options).toEqual(['int', 'cha'])
    d.proficiencyReplacements[warning.key] = 'cha'
    expect(validateLevelUp(d)).toEqual([])
    const next = { ...c, ...applyLevelUp(c, d, 6) }
    expect(next.savingThrowProfs).toMatchObject({ wis: true, int: false, cha: true })
    expect(draftProficiencies(levelUpDraft(next, 'ranger')).warnings).toEqual([])
  })

  it('non concede una sostituzione retroattiva se Resiliente viene scelto dopo Mente di ferro', () => {
    const d = make({ classId: 'ranger', subclassId: 'gloom_stalker', level: 8 })
    d.asi[8] = { choice: 'feat', feat: 'resilient' }
    d.featChoices['asi:8:resilient'] = { ability: 'wis' }
    expect(draftProficiencies(d).warnings).toEqual([])
    expect(isDraftComplete(d)).toBe(false)
    const corrected = autofillDraft(d, SPELLS)
    expect(corrected.featChoices['asi:8:resilient'].ability).not.toBe('wis')
    expect(isDraftComplete(corrected)).toBe(true)
    expect(build(corrected).savingThrowProfs.wis).toBe(true)
  })
})
