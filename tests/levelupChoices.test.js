import { describe, it, expect } from 'vitest'
import { SPELLS as spells, CLASSES, SUBCLASSES, getClass, getSubclassesForClass } from '../src/lib/dataAccess.js'
import { createDraft, autofillDraft, buildCharacter, getRequirements } from '../src/lib/characterBuilder.js'
import { inspectCharacterCatalog } from '../src/lib/characterCatalog.js'
import { normalizeCharacter } from '../src/lib/characterModel.js'
import { levelUpDraft, applyLevelUp, hpGain, validateLevelUp } from '../src/lib/levelUp.js'

const start = (classId, level = 1) =>
  normalizeCharacter(buildCharacter(autofillDraft({ ...createDraft(), classId, level, speciesId: 'human', backgroundId: 'soldier' }, spells), spells))

describe('avanzamento di livello: la sottoclasse si sceglie una volta sola', () => {
  for (const cls of CLASSES) {
    it(`${cls.id}: compare solo al livello della sottoclasse e non dopo`, () => {
      let c = start(cls.id, 1)
      for (let level = 2; level <= 20; level++) {
        const draft = autofillDraft(levelUpDraft(c, cls.id), spells)
        const req = getRequirements(draft)
        // si chiede solo quando la classe la prevede e il personaggio non l'ha ancora
        expect(req.chooseSubclass, `${cls.id} livello ${level}`).toBe(level === cls.subclassLevel)
        c = { ...c, ...applyLevelUp(c, draft, hpGain(c, cls.id)) }
      }
      expect(c.classes[0].subclassId).toBeTruthy()
    })
  }

  it('al livello successivo la scelta non c\'è e la sottoclasse resta quella scelta', () => {
    let c = start('fighter', 3)
    const chosen = c.classes[0].subclassId
    expect(chosen).toBeTruthy()
    const draft = autofillDraft(levelUpDraft(c, 'fighter'), spells)
    expect(getRequirements(draft).chooseSubclass).toBe(false)
    expect(validateLevelUp(draft)).not.toContain('subclass')
    // anche se la bozza venisse alterata, la sottoclasse del personaggio non cambia
    const other = getSubclassesForClass('wizard')[0].id
    const patch = applyLevelUp(c, { ...draft, subclassId: other }, hpGain(c, 'fighter'))
    expect(patch).toEqual({})
    expect(c.classes[0].subclassId).toBe(chosen)
  })

  it('un personaggio oltre il livello 3 ma senza sottoclasse (scheda vuota o importata) la sceglie al prossimo livello', () => {
    let c = start('fighter', 3)
    c = { ...c, classes: c.classes.map((e) => ({ ...e, subclassId: '' })) }
    const draft = autofillDraft(levelUpDraft(c, 'fighter'), spells)
    expect(getRequirements(draft).chooseSubclass).toBe(true)
  })

  it('nella creazione guidata la sottoclasse si sceglie dal livello previsto', () => {
    const d = { ...createDraft(), classId: 'fighter', level: 3 }
    expect(getRequirements(d).chooseSubclass).toBe(true)
    expect(getRequirements({ ...d, level: 2 }).chooseSubclass).toBe(false)
  })
})

describe('progressione delle sottoclassi del catalogo attivo', () => {
  it.each(SUBCLASSES)('mantiene $id dopo il salvataggio e fino al livello 20', ({ id, classId }) => {
    const firstLevel = getClass(classId).subclassLevel
    let sheet = start(classId, firstLevel - 1)
    for (let level = firstLevel; level <= 20; level++) {
      const draft = levelUpDraft(sheet, classId)
      if (level === firstLevel) draft.subclassId = id
      const choices = autofillDraft(draft, spells)
      expect(validateLevelUp(choices), 'livello ' + level).toEqual([])
      const patch = applyLevelUp(sheet, choices, hpGain(sheet, classId))
      sheet = normalizeCharacter(JSON.parse(JSON.stringify({ ...sheet, ...patch })))
      expect(sheet.classes[0]).toMatchObject({ classId, level, subclassId: id })
      expect(inspectCharacterCatalog(sheet).missing, 'livello ' + level).toEqual([])
    }
  })
})
