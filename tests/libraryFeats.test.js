import { describe, it, expect } from 'vitest'
import example from '../docs/examples/homebrew.json'
import { customSchema, emptyCustom, mergeCustom, makeModel, syncCustomCharacter } from '../src/lib/customContent.js'
import { acquireFeat, changeFeat, libraryFeat, libraryOptions, revokeFeat } from '../src/lib/libraryFeats.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { getCharacterResourcePools } from '../src/lib/resources.js'
import { newTurn } from '../src/lib/combatState.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { restPatch } from '../src/lib/health.js'
import { SPELLS } from '../src/lib/dataAccess.js'
import { autofillDraft, buildCharacter, createDraft, validateStep, eligibleGeneralFeats } from '../src/lib/characterBuilder.js'
import { applyLevelUp, hpGain, levelUpDraft, validateLevelUp } from '../src/lib/levelUp.js'
import { inspectCharacterCatalog } from '../src/lib/characterCatalog.js'

const picks = { skill: ['nature', 'survival', 'animal_handling'], language: 'Elfico' }
const library = customSchema.parse({
  manifest: example.manifest,
  data: { feats: [{
    id: 'viaggiatore', name: 'Viaggiatore', benefits: { uses: 1, recharge: 'long' },
    choices: [{ type: 'skill', count: 3, suggested: picks.skill }, { type: 'language', suggested: ['Elfico'] }],
  }] },
})
const [model] = library.data.feats
const id = 'homebrew/viaggiatore'
const alternate = { skill: ['stealth', 'medicine', 'deception'], language: 'Nanico' }
const blank = () => ({ ...defaultCharacter(), languages: 'Comune, Gnomesco', skillProfSources: { arcana: [{ source: 'other', level: 1 }] } })
const wizard = (level = 1) => autofillDraft({ ...createDraft(library.data.feats), classId: 'fighter', level, speciesId: 'dwarf', backgroundId: 'soldier', classSkills: ['perception', 'acrobatics'], languages: ['Gnomesco', 'Gigante'] }, SPELLS)

describe('Persona di mondo', () => {
  const homebrew = customSchema.parse(example)
  const [persona] = homebrew.data.feats
  const key = 'homebrew/persona_di_mondo'

  it('concede tre abilità fisse e permette di cambiare solo la lingua', () => {
    expect(persona.choices).toEqual([{ type: 'language', count: 1, options: 'any' }])
    expect(() => acquireFeat(blank(), persona, {})).toThrow()
    const c = acquireFeat(blank(), persona, { ...alternate, language: 'Elfico' })
    const feat = c.features[0]
    expect(feat.acquired.selections).toEqual({ language: 'Elfico' })
    expect(feat.benefits.skills).toEqual(picks.skill)
    expect(c.skillProfSources.stealth).toBeUndefined()
    c.resources[key] = { used: 1 }
    const changed = changeFeat(c, persona, { language: 'Nanico' }, feat)
    expect(changed.languages).toBe('Comune, Gnomesco, Nanico')
    expect(changed.skillProfSources).toEqual(c.skillProfSources)
    for (const skill of picks.skill) expect(c.skillProfSources[skill]).toEqual([{ source: key, level: 1 }])
    expect(restPatch(changed, 'short').resources[key].used).toBe(1)
    expect(restPatch(changed, 'long').resources[key].used).toBe(0)
  })

  it('aggiorna gli ID delle schede collegate senza perdere fonti, scelte o usi', () => {
    const legacy = 'custom/persona_di_mondo'
    const old = acquireFeat(blank(), { ...model, id: persona.id }, picks)
    const saved = JSON.parse(JSON.stringify(old).replaceAll(key, legacy))
    saved.resources[legacy] = { used: 1 }
    saved.speciesChoices.human__versatile = legacy
    saved.spellcasting.spells.push({ source: 'class:wizard|' + legacy })
    saved.notes = legacy
    const restored = syncCustomCharacter(normalizeCharacter(saved), homebrew)
    expect(restored.features[0].id).toBe(key)
    expect(restored.features[0].acquired.selections).toEqual({ language: 'Elfico' })
    expect(restored.features[0].acquired.template.skills).toEqual(picks.skill)
    expect(restored.features[0].choices).toEqual(persona.choices)
    expect(restored.skillProfSources).toEqual(old.skillProfSources)
    expect(restored.resources).toEqual({ [key]: { used: 1 } })
    expect(restored.speciesChoices.human__versatile).toBe(key)
    expect(restored.spellcasting.spells[0].source).toBe('class:wizard|' + key)
    expect(restored.notes).toBe(legacy)
    expect(syncCustomCharacter(normalizeCharacter(restored), homebrew)).toEqual(restored)
    const different = acquireFeat(blank(), { ...model, id: persona.id }, alternate)
    expect(syncCustomCharacter(different, homebrew).features[0].acquired.selections).toEqual(alternate)
  })
})

describe('Talenti della libreria', () => {
  it('unisce per ID preservando i modelli delle altre sezioni', () => {
    const current = emptyCustom()
    current.data.items.push(makeModel('items', { name: 'Corda' }, model.id))
    current.data.feats.push({ ...model, name: 'Precedente' })
    const merged = mergeCustom(current, library)
    expect(merged.data.items).toEqual(current.data.items)
    expect(merged.data.feats).toEqual([model])
    expect(current.data.feats[0].name).toBe('Precedente')
  })

  it('rifiuta scelte ambigue, impossibili o con tipi sconosciuti', () => {
    for (const choices of [
      [{ type: 'skill', count: 0 }], [{ type: 'unknown' }], [{ type: 'language' }, { type: 'language' }],
      [{ type: 'tool', options: ['a'], count: 2 }], [{ type: 'skill', options: ['a'], suggested: ['b'] }],
      [{ type: 'ability', count: 2 }], [{ type: 'skill', count: 2, options: ['a', 'a'] }],
    ]) expect(() => makeModel('feats', { ...model, choices })).toThrow()
  })

  it('conserva scelte e usi di ogni personaggio anche dopo la sincronizzazione', () => {
    const c = acquireFeat(blank(), model, picks)
    const other = acquireFeat(blank(), model, alternate)
    expect(other.languages).toBe('Comune, Gnomesco, Nanico')
    expect(other.skillProfSources.nature).toBeUndefined()
    expect(() => acquireFeat(c, model, alternate)).toThrow()
    c.resources[id] = { used: 1 }
    const restored = syncCustomCharacter(normalizeCharacter(JSON.parse(JSON.stringify(c))), library)
    expect(restored.features[0].benefits).toMatchObject({ skills: picks.skill, languages: ['Elfico'] })
    expect(restored.languages).toBe('Comune, Gnomesco, Elfico')
    expect(getCharacterResourcePools(restored).find(p => p.id === id)).toMatchObject({ total: 1, recharge: 'long' })
    expect(restPatch(restored, 'short').resources[id].used).toBe(1)
    expect(restPatch(restored, 'long').resources[id].used).toBe(0)
    expect(combatOptions({ ...restored, combat: newTurn() }).options.some(o => o.name === model.name)).toBe(false)
    const changed = changeFeat(restored, model, alternate, restored.features[0])
    expect(changed.resources[id].used).toBe(1)
    expect(changed.skillProfSources.nature).toBeUndefined()
    expect(changed.languages).toBe(other.languages)
    expect(revokeFeat(changed, changed.features[0]).skillProfSources).toEqual(blank().skillProfSources)
    expect(model.benefits.skills).toEqual([])
  })

  it('non accetta scelte mancanti, doppie o già acquisite', () => {
    for (const invalid of [{}, { ...picks, language: 'Gnomesco' }, { ...picks, language: 'Inventata' },
      { ...picks, skill: ['nature', 'nature', 'survival'] }, { ...picks, skill: ['arcana', 'nature', 'survival'] }]) {
      expect(() => acquireFeat(blank(), model, invalid)).toThrow()
    }
  })

  it('esclude anche le competenze già scelte con un talento ufficiale', () => {
    const d = { ...wizard(), speciesId: 'human', speciesChoices: { human__versatile: 'skilled', human__skillful: 'insight' },
      useCustomFeat: true, backgroundFeatId: id,
      featChoices: {
        'species:human__versatile': { proficiencies: ['skill:nature', 'skill:performance', 'skill:deception'] },
        'background:soldier': picks,
      },
    }
    expect(validateStep(d, 'background')).toContain('featChoices:' + id)
    const filled = autofillDraft(d, SPELLS)
    expect(filled.featChoices['background:soldier'].skill).not.toContain('nature')
    expect(buildCharacter(filled, SPELLS, { strictFeatChoices: true }).skillProfSources.nature).toHaveLength(1)
  })

  it('cambiare una scelta non cura il personaggio se il talento aumenta Costituzione', () => {
    const feat = makeModel('feats', { name: 'Forte', benefits: { ability: 'con', abilityAmount: 2 },
      choices: [{ type: 'language' }] }, 'forte')
    const c = acquireFeat({ ...blank(), classes: [{ classId: 'fighter', level: 4 }] }, feat, { language: 'Gigante' })
    expect(c.hp.max).toBe(14)
    c.hp.current = 1
    expect(changeFeat(c, feat, { language: 'Elfico' }, c.features[0]).hp).toEqual(c.hp)
  })

  it('gestisce benefici fissi e scelte limitate di altri tipi e li rimuove senza perdere i preesistenti', () => {
    const c = blank()
    const another = makeModel('feats', { name: 'Custode', category: 'general',
      benefits: { uses: 2, recharge: 'short', combat: 'bonus', languages: ['Gnomesco'], weapons: ['martial'], abilityAmount: 2 },
      choices: [{ type: 'skill', options: ['nature', 'religion'] }, { type: 'expertise' }, { type: 'tool' },
        { type: 'ability', options: ['int', 'wis'] }, { type: 'armor' }, { type: 'cantrip' }, { type: 'spell' }],
    }, 'custode')
    const selections = { skill: 'nature', expertise: 'nature', tool: 'smiths_tools', ability: 'wis', armor: 'light',
      cantrip: SPELLS.find(s => !s.level).id, spell: SPELLS.find(s => s.level === 1).id }
    const upgraded = acquireFeat(c, another, selections)
    expect(upgraded.skillProfSources.nature[0].level).toBe(2)
    expect(upgraded.abilities.wis).toBe(12)
    expect(upgraded.armorProficiencies).toContain('light')
    expect(upgraded.weaponProficiencies).toContain('martial')
    expect(upgraded.toolProficiencies).toContain('smiths_tools')
    expect(upgraded.spellcasting.spells).toHaveLength(2)
    expect(() => acquireFeat(c, another, { ...selections, ability: 'dex' })).toThrow()
    expect(libraryOptions(createDraft([another]), true)).toEqual([])
    expect(revokeFeat(upgraded, upgraded.features[0])).toEqual(c)
  })

  it('ignora i suggerimenti dei vecchi file e conserva le selezioni esplicite', () => {
    const d = { ...wizard(), useCustomFeat: true, backgroundFeatId: id }
    expect(validateStep(d, 'background')).toContain('featChoices:' + id)
    expect(model.choices.every(c => !('suggested' in c))).toBe(true)
    const legacy = { ...model, choices: model.choices.map(c => ({ ...c, suggested: [c.type === 'language' ? 'Elfico' : 'nature'] })) }
    expect(libraryFeat(legacy).choices).toEqual(libraryFeat(model).choices)
    d.featChoices['background:soldier'] = picks
    const ready = autofillDraft(d, SPELLS)
    expect(ready.featChoices['background:soldier']).toEqual(picks)
    expect(validateStep(ready, 'background')).toEqual([])
    const c = normalizeCharacter(buildCharacter(ready, SPELLS, { strictFeatChoices: true }))
    expect(c.features.find(f => f.id === id).source).toBe('background:soldier')
    expect(inspectCharacterCatalog(c).missing).toEqual([])
    expect(c.languages).toContain('Elfico')
  })

  it('è selezionabile come talento di specie e ai livelli che concedono un talento', () => {
    const d = { ...wizard(), speciesId: 'human', speciesChoices: { human__versatile: id, human__skillful: 'insight' } }
    const human = autofillDraft(d, SPELLS)
    expect(buildCharacter(human, SPELLS).features.find(f => f.id === id)?.source).toBe('species:human')
    const c = normalizeCharacter(buildCharacter(wizard(3), SPELLS))
    const draft = autofillDraft(levelUpDraft(c, 'fighter', library.data.feats), SPELLS)
    expect(eligibleGeneralFeats(draft).some(f => f.id === id)).toBe(true)
    draft.asi[4] = { choice: 'feat', feat: id }
    expect(validateLevelUp(draft)).toContain('featChoices:' + id)
    draft.featChoices['asi:4:' + id] = picks
    expect(validateLevelUp(draft)).toEqual([])
    const up = applyLevelUp(c, draft, hpGain(c, 'fighter'))
    expect(up.features.find(f => f.id === id)).toMatchObject({ source: 'class:fighter', level: 4 })
    expect(up.languages).toContain('Elfico')
    expect(up.skillProfSources.nature[0].level).toBe(1)
  })
})
