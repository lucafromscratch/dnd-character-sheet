import { describe, expect, it } from 'vitest'
import { CLASSES, SPELLS, findFeature } from '../src/lib/dataAccess.js'
import { autofillDraft, buildCharacter, createDraft } from '../src/lib/characterBuilder.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { exportSheet, importSheet, invalidSheetField } from '../src/lib/characterTransfer.js'
import { emptyCustom, makeModel } from '../src/lib/customContent.js'
import { armorProfile, calculateCharacterArmorClass } from '../src/lib/armorClass.js'
import { getSkillProfLevel } from '../src/lib/dndCalc.js'
import { toCharacterSpell } from '../src/lib/spellCatalog.js'
import {
  applyLevelUp, firstClassDraft, hpGain, levelUpDraft, multiclassDraft, multiclassOptions, removeClassPatch, validateLevelUp,
} from '../src/lib/levelUp.js'

function start(classId, level = 1, extra = {}) {
  const draft = autofillDraft({ ...createDraft(), classId, level, speciesId: 'human', backgroundId: 'soldier', ...extra }, SPELLS)
  return normalizeCharacter(buildCharacter(draft, SPELLS))
}

function add(c, classId, levels = 1) {
  for (let i = 0; i < levels; i++) {
    const draft = c.classes.some(r => r.classId === classId) ? levelUpDraft(c, classId)
      : c.classes.length ? multiclassDraft(c, classId) : firstClassDraft(c, classId)
    const patch = applyLevelUp(c, autofillDraft(draft, SPELLS), hpGain(c, classId))
    expect(patch.classes, classId).toBeDefined()
    c = { ...c, ...patch }
  }
  return c
}

const remove = (c, id) => ({ ...c, ...removeClassPatch(c, id) })
function roundTrip(c) {
  const file = JSON.parse(JSON.stringify(exportSheet(c, emptyCustom(), 'SRD')))
  expect(invalidSheetField(file)).toBeNull()
  return importSheet(file, emptyCustom()).sheet
}

describe('progressione reversibile', () => {
  it('il Guerriero perde i soli benefici del Ladro anche dopo salvataggio e importazione', () => {
    const c = start('fighter', 3)
    c.abilities.dex = 14
    c.ac = calculateCharacterArmorClass(c)
    const combined = roundTrip(add(c, 'rogue'))
    expect(combined.toolProficiencies).toContain('thieves_tools')
    expect(combined.languages).toContain('Gergo Ladresco')
    expect(combined.weaponMasteries.length).toBeGreaterThan(c.weaponMasteries.length)
    const expertise = Object.keys(combined.skillProfSources).filter(id => getSkillProfLevel(id, combined) === 2)
    expect(expertise).toHaveLength(2)
    const before = structuredClone(combined)
    const after = remove(combined, 'rogue')
    for (const id of expertise) expect(getSkillProfLevel(id, after)).toBe(getSkillProfLevel(id, c))
    for (const key of ['classes', 'hitDice', 'features', 'featureChoices', 'toolProficiencies', 'languages',
      'weaponMasteries', 'skillProfSources', 'armorProficiencies', 'classGrants', 'hp']) {
      expect(after[key], key).toEqual(c[key])
    }
    expect(combined).toEqual(before)
    expect(removeClassPatch(after, 'rogue')).toEqual({})
    expect(add(after, 'rogue').weaponMasteries).toEqual(combined.weaponMasteries)
  })

  it('ripristina la scheda per ogni coppia ordinata di classi fino al livello complessivo 20', () => {
    for (const first of CLASSES) {
      const original = start(first.id, 3)
      for (const id of ['str', 'dex', 'int', 'wis', 'cha']) original.abilities[id] = 16
      original.ac = calculateCharacterArmorClass(original)
      for (const second of CLASSES) {
        if (first.id === second.id) continue
        let c = original
        for (let level = 1; level <= 17; level++) {
          const label = first.id + ' / ' + second.id + ' ' + level
          c = add(c, second.id)
          expect(remove(c, second.id), label).toEqual(original)
          expect(invalidSheetField(remove(c, first.id)), label).toBeNull()
        }
      }
    }
  }, 15000)

  it('non promuove una classe secondaria a classe iniziale quando si rimuove la prima', () => {
    const c = add(start('fighter', 3), 'rogue')
    const after = remove(c, 'fighter')
    expect(after.armorProficiencies).toEqual(['light'])
    expect(after.toolProficiencies).toContain('thieves_tools')
    expect(after.savingThrowProfs).toMatchObject({ str: false, con: false, dex: false, int: false })
    expect(after.features.some(f => f.source.startsWith('subclass:'))).toBe(false)
    expect(after.features.some(f => f.source === 'class:rogue')).toBe(true)
    const last = remove(after, 'rogue')
    expect(last.armorProficiencies).toEqual([])
    expect(last.classGrants).toEqual([])
    expect(last.toolProficiencies).not.toContain('thieves_tools')
    expect(last.features.some(f => f.source.startsWith('background:'))).toBe(true)
  })

  it('non concede le armature pesanti al Guerriero acquisito come seconda classe', () => {
    const c = add(start('wizard'), 'fighter')
    const after = roundTrip(remove(c, 'wizard'))
    expect(armorProfile(after).trained).toEqual(armorProfile(c).trained)
    expect(armorProfile(after).trained).not.toContain('heavy')
    expect(armorProfile(add(after, 'fighter')).trained).not.toContain('heavy')
  })

  it('aggiorna gli attacchi automatici preservando quelli impostati manualmente e lo zaino', () => {
    const c = add(start('fighter', 3), 'wizard')
    const sword = c.attacks.find(a => a.weaponId === 'greatsword')
    expect(sword?.proficient).toBe(true)
    c.attacks.push({ ...sword, id: 'manual', automaticProficiency: false })
    const next = remove(c, 'fighter')
    expect(next.attacks.find(a => a.id === sword.id).proficient).toBe(false)
    expect(next.attacks.find(a => a.id === 'manual').proficient).toBe(true)
    expect(next.equipment).toEqual(c.equipment)
    expect(next.currency).toEqual(c.currency)
    expect(add(next, 'fighter').attacks.find(a => a.id === sword.id).proficient).toBe(true)
  })

  it('preserva valori manuali, scelte indipendenti e benefici già posseduti', () => {
    const blank = {
      ...defaultCharacter(), languages: 'Comune, gergo ladresco', toolProficiencies: ['thieves_tools'],
      armorProficiencies: ['light'], savingThrowProfs: { ...defaultCharacter().savingThrowProfs, dex: true },
      skillOverrides: { stealth: { mode: 'bonus', value: 7 } }, acMode: 'manual', ac: 18,
    }
    const c = add(blank, 'rogue')
    c.languages += ', Linguaggio personale'
    c.weaponMasteries.push('custom')
    c.skillProfSources.stealth = [...(c.skillProfSources.stealth ?? []), { source: 'manual', level: 1 }]
    c.toolProficiencies.push('kit')
    const after = remove(c, 'rogue')
    expect(after.languages).toBe('Comune, gergo ladresco, Linguaggio personale')
    expect(after.toolProficiencies).toEqual(['thieves_tools', 'kit'])
    expect(after.weaponMasteries).toEqual(['custom'])
    expect(after.skillProfSources.stealth).toEqual([{ source: 'manual', level: 1 }])
    expect(after.armorProficiencies).toEqual(['light'])
    expect(after.savingThrowProfs).toEqual(blank.savingThrowProfs)
    expect(after.skillOverrides).toEqual(blank.skillOverrides)
    expect(after.ac).toBe(18)
  })

  it('revoca il bonus di un talento del manuale e le sole fonti di abilità della sottoclasse', () => {
    const c = start('fighter', 3)
    let draft = autofillDraft(levelUpDraft(c, 'fighter'), SPELLS)
    draft.asi[4] = { choice: 'feat', feat: 'grappler' }
    draft = autofillDraft(draft, SPELLS)
    expect(validateLevelUp(draft)).toEqual([])
    const leveled = { ...c, ...applyLevelUp(c, draft, hpGain(c, 'fighter')) }
    expect(leveled.abilities.str).toBe(c.abilities.str + 1)
    const next = add(leveled, 'wizard')
    next.skillProfSources.perception = [
      { source: 'subclass:' + c.classes[0].subclassId, level: 2 },
      { source: 'manual', level: 1 },
    ]
    const after = remove(roundTrip(next), 'fighter')
    expect(after.features.some(f => f.id === 'grappler')).toBe(false)
    expect(after.abilities.str).toBe(c.abilities.str)
    expect(after.skillProfSources.perception).toEqual([{ level: 1, source: 'manual' }])
    expect(after.features.some(f => f.source === 'class:wizard')).toBe(true)
  })

  it('ricalcola Allerta in base al livello complessivo conservando il bonus manuale', () => {
    const c = start('fighter', 4)
    c.features.push({ id: 'alert', source: 'background:example' })
    c.initiativeBonus = 5
    const next = add(c, 'rogue')
    expect(next.initiativeBonus).toBe(6)
    expect(remove(next, 'rogue').initiativeBonus).toBe(5)
  })

  it('ritira solo gli incantesimi di lignaggio che dipendono dal livello perso', () => {
    const c = start('fighter', 2, { speciesId: 'elf' })
    const combined = add(c, 'rogue')
    expect(combined.spellcasting.spells.some(s => s.catalogId === 'faerie_fire')).toBe(true)
    expect(remove(combined, 'rogue').spellcasting.spells).toEqual(c.spellcasting.spells)
  })

  it('non concede due volte un talento mantenuto quando il livello scende sotto quello di acquisizione', () => {
    const c = add(start('wizard', 3), 'fighter', 4)
    c.features.push({ id: 'alert', source: 'class:fighter', level: 7 })
    c.initiativeBonus = 3
    const after = remove(c, 'wizard')
    expect(after.initiativeBonus).toBe(2)
    expect(add(after, 'fighter').initiativeBonus).toBe(3)
  })

  it('rimuove ASI e PF da dadi registrati conservando danni e PF temporanei', () => {
    const c = add(start('wizard', 2), 'fighter', 3)
    const draft = autofillDraft(levelUpDraft(c, 'fighter'), SPELLS)
    draft.asi[4] = { choice: 'asi', mode: 'plus2', a: 'con' }
    expect(validateLevelUp(draft)).toEqual([])
    const next = { ...c, ...applyLevelUp(c, draft, hpGain(c, 'fighter', { method: 'roll', roll: 9 })) }
    expect(next.abilities.con).toBe(c.abilities.con + 2)
    next.hp = { current: next.hp.max - 4, max: next.hp.max, temp: 3 }
    const after = remove(roundTrip(next), 'fighter')
    const hp = start('wizard', 2).hp.max
    expect(after.abilities).toEqual(c.abilities)
    expect(after.hp).toEqual({ max: hp, current: hp - 4, temp: 3 })
    expect(after.abilityChoices).toEqual([])
    expect(remove({ ...next, hp: { ...next.hp, current: 0 } }, 'fighter').hp.current).toBe(0)
    const manual = { ...next, hp: { current: 40, max: 100, temp: 0 } }
    expect(remove(manual, 'fighter').hp).toEqual(manual.hp)
    const extra = add(manual, 'rogue', 2)
    expect(remove(extra, 'rogue').hp).toEqual(manual.hp)
    expect(remove(extra, 'fighter').hp).toEqual(extra.hp)
  })

  it('revoca i PF dei livelli aggiunti anche se mancano i tiri della classe iniziale', () => {
    const c = normalizeCharacter({
      classes: [{ classId: 'fighter', level: 2 }], hp: { current: 12, max: 18, temp: 3 },
      resources: { action_surge: { used: 1 }, other: { used: 1 } },
    })
    const combined = roundTrip(add(add(c, 'rogue', 2), 'wizard'))
    expect(remove(remove(combined, 'rogue'), 'wizard').hp).toEqual(c.hp)
    expect(remove(remove(combined, 'wizard'), 'rogue').hp).toEqual(c.hp)
    const after = remove(combined, 'fighter')
    expect(after.hp).toEqual(combined.hp)
    expect(after.resources).toEqual({ other: { used: 1 } })
    combined.hp.max = 100
    expect(remove(combined, 'rogue').hp).toEqual(combined.hp)
  })

  it('rimuove i soli contatori della classe e ridimensiona slot e usi senza ricaricarli', () => {
    const c = add(add(start('wizard', 3), 'cleric', 3), 'fighter', 2)
    c.resources = { action_surge: { used: 1 }, custom: { used: 2 } }
    c.spellcasting.slots = { 1: { used: 2 }, 2: { used: 3, total: 3 }, 3: { used: 2 } }
    const before = remove(c, 'fighter')
    expect(before.resources).toEqual({ custom: { used: 2 } })
    const after = remove(before, 'cleric')
    expect(after.spellcasting.slots).toEqual({ 1: { used: 2 }, 2: { used: 2, total: 2 } })
    expect(invalidSheetField(after)).toBeNull()
    const pact = add(after, 'warlock')
    pact.spellcasting = { ...pact.spellcasting, slots: { ...after.spellcasting.slots, pact: { used: 1 } } }
    expect(remove(pact, 'warlock').spellcasting.slots).toEqual(after.spellcasting.slots)
  })

  it('distingue gli incantesimi scelti, condivisi e manuali e aggiorna la caratteristica da incantatore', () => {
    const c = add(start('wizard', 3), 'cleric', 2)
    const selected = c.spellcasting.spells[0]
    c.concentration = { name: selected.name, id: selected.id, checks: [7] }
    c.spellcasting.spells.push(
      { id: 'm', name: 'Manuale' },
      { id: 's', name: 'Condiviso', source: 'class:wizard|class:cleric' },
      { id: 'f', name: 'Esclusivo', source: 'class:wizard' },
    )
    const after = remove(roundTrip(c), 'wizard')
    expect(after.spellcasting.spells.map(s => s.id)).toEqual(['m', 's'])
    expect(after.spellcasting.spells[1].source).toBe('class:cleric')
    expect(after.spellcasting.ability).toBe('wis')
    expect(after.concentration).toBeNull()
    expect(remove(after, 'cleric').spellcasting.ability).toBe('')
    c.spellcasting.ability = 'cha'
    expect(remove(c, 'wizard').spellcasting.ability).toBe('cha')
  })

  it('non cancella un incantesimo manuale che ha ricevuto anche un grant automatico', () => {
    const c = add(start('rogue'), 'fighter')
    const spell = toCharacterSpell(SPELLS.find(s => s.id === 'identify'))
    c.spellcasting.spells = [spell]
    const record = findFeature('action_surge')
    const original = record.grants
    try {
      record.grants = [{ spell: 'identify' }]
      const next = add(c, 'fighter')
      expect(next.spellcasting.spells[0].source).toBe('class:fighter')
      expect(remove(next, 'fighter').spellcasting.spells).toEqual([spell])
    } finally {
      if (original === undefined) delete record.grants
      else record.grants = original
    }
  })

  it('revoca il talento Homebrew preso al quarto livello con scelte, risorse, bonus e incantesimi', () => {
    const c = add(start('wizard', 1), 'fighter', 3)
    c.spellcasting.spells.push(toCharacterSpell(SPELLS.find(s => s.id === 'bless')))
    const model = makeModel('feats', { name: 'Custode', category: 'general',
      benefits: { uses: 2, recharge: 'short', skills: ['religion'], armor: ['heavy'], languages: ['Gnomesco'],
        ability: 'con', abilityAmount: 2, spells: ['healing_word', 'bless'] },
    }, 'custode')
    const id = 'homebrew/custode'
    const draft = autofillDraft(levelUpDraft(c, 'fighter', [model]), SPELLS)
    draft.asi[4] = { choice: 'feat', feat: id }
    draft.featChoices['asi:4:' + id] = {}
    expect(validateLevelUp(draft)).toEqual([])
    const gained = { ...c, ...applyLevelUp(c, draft, hpGain(c, 'fighter')) }
    expect(gained.features.find(f => f.id === id)?.source).toBe('class:fighter')
    expect(gained.spellcasting.spells.find(s => s.catalogId === 'bless')?.source).toBe(id)
    expect(gained.spellcasting.spells.some(s => s.catalogId === 'healing_word')).toBe(true)
    expect(gained.abilities.con).toBe(c.abilities.con + 2)
    gained.resources = { [id]: { used: 1 } }
    const after = remove(roundTrip(gained), 'fighter')
    expect(after.abilities).toEqual(c.abilities)
    expect(after.resources).toEqual({})
    expect(after.languages).toBe(c.languages)
    expect(after.skillProfSources).toEqual(c.skillProfSources)
    expect(after.armorProficiencies).toEqual([])
    expect(after.spellcasting.spells).toEqual(c.spellcasting.spells)
  })

  it('riconosce classi e sottoclassi con fonte esplicita e mantiene i bonus di provenienza incerta nelle vecchie schede', () => {
    const c = normalizeCharacter({
      classes: [{ classId: 'wizard', level: 1 }, { classId: 'rogue@#srd', level: 3, subclassId: 'thief@#srd' }],
      features: [{ id: 'fast', source: 'subclass:thief' }, { name: 'Privilegio', source: 'class:rogue' }],
      toolProficiencies: ['thieves_tools', 'extra'], resources: { personal: { used: 1 } },
      skillProfSources: { stealth: [{ source: 'class:rogue', level: 1 }] },
      weaponMasteries: ['dagger'], hp: { max: 35, current: 11 },
    })
    const next = remove(c, 'rogue')
    expect(next.classes).toHaveLength(1)
    expect(next.features).toEqual([])
    expect(next.resources).toEqual(c.resources)
    expect(next.skillProfSources).toEqual({})
    expect(next.hp).toEqual(c.hp)
    expect(next.toolProficiencies).toEqual(['extra'])
    expect(next.weaponMasteries).toEqual(['dagger'])
  })

  it('evita di acquisire due volte la stessa classe con e senza suffisso del manuale', () => {
    const c = normalizeCharacter({
      classes: [{ classId: 'rogue@#srd', level: 3, subclassId: 'thief@#srd' }],
    })
    expect(multiclassOptions(c, CLASSES).some(o => o.cls.id === 'rogue')).toBe(false)
    expect(applyLevelUp(c, multiclassDraft(c, 'rogue'), hpGain(c, 'rogue'))).toEqual({})
    const draft = autofillDraft(levelUpDraft(c, 'rogue'), SPELLS)
    const next = applyLevelUp(c, draft, hpGain(c, 'rogue'))
    expect(next.classes).toEqual([{ ...c.classes[0], level: 4 }])
    expect(invalidSheetField({ ...c, ...next })).toBeNull()
  })

  it('rifiuta fonti duplicate, classi assenti e tracciamenti malformati in un JSON', () => {
    const c = start('wizard')
    const [row] = c.classGrants
    expect(invalidSheetField({ ...c, classGrants: [row, row] })).toBe('classGrants.1.classId')
    expect(invalidSheetField({ ...c, classGrants: [{ classId: 'rogue' }] })).toBe('classGrants.0.classId')
    expect(invalidSheetField({ ...c, classGrants: [{ ...row, abilities: { str: -4 } }] })).toBe('classGrants.0.abilities.str')
  })
})
