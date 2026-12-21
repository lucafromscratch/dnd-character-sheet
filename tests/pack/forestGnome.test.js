import example from '../../docs/examples/homebrew.json'
import { customSchema } from '../../src/lib/customContent.js'
import { changeFeat, previousFeat } from '../../src/lib/libraryFeats.js'
import { describe, it, expect } from 'vitest'
import { gnome, gnomeDraft, mastery, sentinel } from './forestGnome.js'
import { autofillDraft, draftTools, isDraftComplete, STEPS, validateStep } from '../../src/lib/characterBuilder.js'
import { updateProgression, wizardState, wizardToolOptions } from '../../src/components/wizard/wizardState.js'
import { levelUpDraft, applyLevelUp, validateLevelUp, hpGain } from '../../src/lib/levelUp.js'
import { normalizeCharacter } from '../../src/lib/characterModel.js'
import { getCharacterResourcePools } from '../../src/lib/resources.js'
import { getAttackBonus, getInitiative, getSpellSaveDC } from '../../src/lib/dndCalc.js'
import { attackMastery } from '../../src/lib/attackDetails.js'
import { restPatch } from '../../src/lib/health.js'
import { inspectCharacterCatalog } from '../../src/lib/characterCatalog.js'

describe('Gnomo delle foreste, guerriero 4', () => {
  it('disabilita lo strumento già scelto e lo libera se si rinuncia alla sottoclasse', () => {
    const draft = { ...gnomeDraft(), bgTool: '' }
    const smithsTools = d => wizardToolOptions(draftTools(d), 'bgTool', ['artisan'], key => key)
      .find(option => option.value === 'smiths_tools')
    expect(smithsTools(draft)).toMatchObject({ disabled: true, hint: 'wizard.toolTaken' })
    expect(smithsTools(updateProgression(draft, { level: 2 }, [])).disabled).toBeFalsy()
  })

  it('non permette di riprendere con il background lo strumento del Maestro di Battaglia', () => {
    const draft = { ...gnomeDraft(), bgTool: 'smiths_tools' }
    const state = wizardState(draft, 'background', STEPS)
    expect(state.issues).toEqual([{ step: 'background', code: 'toolConflict' }])
    expect(state.canPreview).toBe(false)
    expect(state.reachable).not.toContain('review')
    expect(wizardState(draft, 'class', STEPS).reachable).toContain('background')
    expect(isDraftComplete(draft)).toBe(false)

    const fixed = autofillDraft(draft)
    expect(fixed.profChoices).toEqual(mastery.profChoices)
    expect(fixed.bgTool).not.toBe('smiths_tools')
    expect(isDraftComplete(fixed)).toBe(true)
    expect(gnome(fixed).toolProficiencies).toHaveLength(2)
  })

  it('tiene distinti gli strumenti della sottoclasse, del background e del talento di origine', () => {
    const draft = { ...gnomeDraft(), useCustomFeat: false, bgTool: '' }
    const ready = autofillDraft(draft)
    expect(isDraftComplete(ready)).toBe(true)
    expect(gnome(ready).toolProficiencies).toHaveLength(5)

    for (const duplicate of ['smiths_tools', ready.bgTool]) {
      const changed = structuredClone(ready)
      changed.featChoices['background:artisan'].tools[0] = duplicate
      expect(validateStep(changed, 'background')).toContain('toolConflict')
    }
  })

  it('riconosce lo strumento del background anche quando si sceglie la sottoclasse al passaggio di livello', () => {
    const fighter = gnome({ ...gnomeDraft(2), bgTool: 'smiths_tools' })
    const next = { ...levelUpDraft(fighter, 'fighter'), ...mastery }
    expect(validateLevelUp(next)).toEqual(['toolConflict'])
    expect(validateLevelUp(autofillDraft(next))).toEqual([])
  })

  it('conserva le scelte, anche nel JSON', () => {
    const draft = gnomeDraft()
    expect(isDraftComplete(draft)).toBe(true)
    const c = normalizeCharacter(JSON.parse(JSON.stringify(gnome(draft))))
    expect(inspectCharacterCatalog(c).missing).toEqual([])
    expect(c).toMatchObject({
      abilities: { str: 17, dex: 16, con: 14, int: 10, wis: 13, cha: 11 },
      hp: { current: 40, max: 40 }, ac: 15, speed: 30,
      weaponMasteries: draft.masteries, languages: 'Comune, Gnomesco, Nanico, Elfico',
      featureChoices: { fighting_style: ['protection'], battle_master__combat_superiority: mastery.maneuvers },
    })
    expect(c.toolProficiencies.sort()).toEqual(['smiths_tools', 'tinkers_tools'])
    expect(Object.keys(c.skillProfSources).sort()).toEqual([
      'acrobatics', 'animal_handling', 'athletics', 'investigation', 'nature', 'perception', 'persuasion', 'survival',
    ])
    expect(c.attacks.map(a => [a.weaponId, getAttackBonus(a, c), attackMastery(a, c)?.active]))
      .toEqual([['scimitar', 5, true], ['shortsword', 5, true], ['longbow', 5, true]])
    expect(c.spellcasting.spells.map(s => [s.catalogId, s.ability])).toEqual([
      ['minor_illusion', 'wis'], ['speak_with_animals', 'wis'],
    ])
    expect(getSpellSaveDC(c)).toBe(11)
    expect(getInitiative(c)).toBe(3)
  })

  it.each(['str', 'dex'])('confronta il livello 4 diretto con 1 → 4, Sentinella su %s', ability => {
    let c = gnome(gnomeDraft(1))
    for (const [level, roll] of [[2, 7], [3, 8], [4, 7]]) {
      const draft = {
        ...levelUpDraft(c, 'fighter'), ...(level === 3 && mastery),
        ...(level === 4 && { ...sentinel(ability), masteries: ['shortsword'] }),
      }
      expect(validateLevelUp(draft)).toEqual([])
      c = normalizeCharacter({ ...c, ...applyLevelUp(c, draft, hpGain(c, 'fighter', { method: 'roll', roll })) })
      if (level === 3) expect(c.hp.max).toBe(31)
    }
    const direct = gnome({ ...gnomeDraft(), ...sentinel(ability) })
    expect(c.hp.max).toBe(40)
    expect(c.abilities[ability]).toBe(17)
    for (const key of ['hp', 'abilities', 'ac', 'initiativeBonus', 'featureChoices', 'weaponMasteries', 'hitDice', 'skillProfSources'])
      expect(c[key], key).toEqual(direct[key])
  })

  it('ricarica solo gli usi previsti, anche per talento personalizzato e lignaggio', () => {
    const c = gnome()
    const custom = c.features.find(f => f.customFeat).id
    const pools = getCharacterResourcePools(c)
    const total = Object.fromEntries(pools.map(p => [p.id, p.total]))
    expect(total).toMatchObject({
      second_wind: 3, action_surge: 1, battle_master__combat_superiority: 4,
      [custom]: 1, 'gnome__gnomish_lineage': 2,
    })
    c.resources = Object.fromEntries(pools.map(p => [p.id, { used: p.total }]))
    expect(restPatch(c, 'short').resources).toMatchObject({
      second_wind: { used: 2 }, action_surge: { used: 0 }, battle_master__combat_superiority: { used: 0 },
      [custom]: { used: 1 }, gnome__gnomish_lineage: { used: 2 },
    })
    expect(Object.values(restPatch(c, 'long').resources).every(p => p.used === 0)).toBe(true)
  })
})

const [model] = customSchema.parse(example).data.feats

describe('Modello di Persona di mondo', () => {
  it('sostituisce il talento del background conservando Sentinella e tutte le altre scelte', () => {
    const d = { ...gnomeDraft(), customFeat: null, backgroundFeatId: 'homebrew/persona_di_mondo', libraryFeats: [model] }
    expect(isDraftComplete(d)).toBe(false)
    d.featChoices['background:artisan'] = { language: 'Elfico' }
    expect(isDraftComplete(d)).toBe(true)
    const c = gnome(d)
    const original = gnome()
    expect(c.abilities.str).toBe(17)
    expect(c.hp.max).toBe(40)
    expect(c.languages).toBe(original.languages)
    const feat = c.features.find(f => f.id === d.backgroundFeatId)
    expect(feat.customRef).toEqual({ group: 'feats', id: model.id })
    expect(feat.acquired.template.skills).toEqual(['nature', 'survival', 'animal_handling'])
    expect(feat.acquired.selections).toEqual({ language: 'Elfico' })
    expect(Object.keys(c.skillProfSources).sort()).toEqual(Object.keys(original.skillProfSources).sort())
    expect(c.features.filter(f => f.customFeat)).toHaveLength(1)
    expect(inspectCharacterCatalog(c).missing).toEqual([])
    d.featChoices['background:artisan'].language = 'Nanico'
    expect(isDraftComplete(d)).toBe(false)
  })

  it('aggiorna il vecchio talento senza duplicarlo e mantiene gli usi giornalieri', () => {
    const c = gnome()
    const old = previousFeat(c, model)
    expect(old.acquired.selections).toEqual({ language: 'Elfico' })
    c.resources[old.id] = { used: 1 }
    const updated = changeFeat(c, model, { ...old.acquired.selections, language: 'Gigante' }, old)
    expect(updated.features.filter(f => f.customFeat)).toHaveLength(1)
    expect(updated.languages).toBe('Comune, Gnomesco, Nanico, Gigante')
    expect(updated.resources['homebrew/persona_di_mondo'].used).toBe(1)
    expect(updated.resources[old.id]).toBeUndefined()
    expect(updated.skillProfSources.nature).toHaveLength(1)
    expect(updated.hp).toEqual(c.hp)
  })
})
