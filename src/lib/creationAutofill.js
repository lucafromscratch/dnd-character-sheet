// Completamento automatico delle scelte di creazione e avanzamento.
import {
  SKILLS, TOOLS, FIGHTING_STYLES, EPIC_BOONS, MANEUVERS, ORIGIN_FEATS, getClass, getSpecies,
  getBackground, getSubclassesForClass, findFeature, findSubclassFeature,
} from './dataAccess.js'
import { draftFeat } from './libraryFeats.js'
import { lineageSpellChoice } from './speciesGrants.js'
import { featChoiceCount } from './effectAdapter.js'
import {
  ABILITY_IDS, LANGUAGE_COUNT, suggestedScores, takenSkills, featChoiceState, featChoiceSelections,
  classSkillOptions, toolChoiceOptions, choiceToolId, draftProficiencies, draftTools, masteryOptions,
  getRequirements, getSpellRequirements, spellOptions, startingLanguages, getBackgroundSpellRequirements,
  speciesTraits, selectedFeatChoiceEntries,
} from './creationDraft.js'

const firstFree = (options, taken) => options.find((o) => !taken.includes(o))

function fillTools(draft, source, groups, current, count) {
  const taken = draftTools(draft).takenExcept(source)
  const options = toolChoiceOptions(groups).map(option => option.value).filter(id => !taken.has(id))
  const keep = current.filter(id => options.includes(id))
  return [...new Set([...keep, ...options])].slice(0, count)
}

const autofillFeatChoices = (draft, feat, key, spells) => {
  const selections = { ...(featChoiceSelections(draft, feat, key) ?? {}) }
  const state = featChoiceState(draft, key)
  const benefits = Array.isArray(feat.benefits)
    ? feat.benefits
    : feat.benefits && typeof feat.benefits === 'object'
      ? [feat.benefits]
      : []
  const grantedSkills = new Set(state.skillProficiencies)
  const taken = draftTools(draft).takenExcept(key)
  const expertiseCapableChoices = new Set(benefits
    .filter((benefit) => benefit.type === 'skillProficiencyOrExpertise')
    .map((benefit) => benefit.choice))
  for (const benefit of benefits) {
    if (benefit.type !== 'skillProficiency') continue
    const values = Array.isArray(benefit.values) ? benefit.values : [benefit.skill ?? benefit.target]
    values.filter((value) => typeof value === 'string').forEach((value) => grantedSkills.add(value))
  }
  const allToolIds = TOOLS.flatMap((tool) => [
    tool.id,
    ...(tool.variants ?? []).map((variant) => `${tool.id}:${variant.id}`),
  ])
  for (const choice of feat.choices ?? []) {
    const count = featChoiceCount(choice, draft.knownCharacterLevel ?? draft.level)
    const current = Array.isArray(selections[choice.id])
      ? selections[choice.id]
      : selections[choice.id] == null
        ? []
        : [selections[choice.id]]
    const options = Array.isArray(choice.options)
      ? choice.options
      : choice.type === 'ability' || choice.type === 'savingThrow'
        ? ABILITY_IDS
        : choice.type === 'skill' || choice.type === 'expertise'
          ? SKILLS.map(({ id }) => id)
          : choice.type === 'tool'
            ? allToolIds
            : choice.type === 'skillOrTool'
              ? [
                  ...SKILLS.filter(({ id }) => !state.skillProficiencies.includes(id)).map(({ id }) => `skill:${id}`),
                  ...allToolIds.map((id) => `tool:${id}`),
                ]
              : choice.type === 'spell'
                ? spells
                    .filter((spell) => choice.level == null || spell.level === Number(choice.level))
                    .filter((spell) => !Array.isArray(choice.schoolIds) || choice.schoolIds.includes(spell.schoolId))
                    .filter((spell) => choice.ritual !== true || spell.ritual === true)
                    .filter((spell) => {
                      const listId = choice.spellListChoice
                      const selectedList = listId ? selections[listId] : null
                      return !selectedList || spell.classes.includes(selectedList)
                    })
                    .map(({ id }) => id)
                : choice.type === 'spellList'
                  ? ['cleric', 'druid', 'wizard']
                  : []
    const grantsSave = choice.type === 'savingThrow' || benefits.some(b =>
      b.type === 'grantSavingThrowProficiency' && b.choice === choice.id)
    const possible = options.filter(value => !taken.has(choiceToolId(choice.type, value)) &&
      !(grantsSave && state.savingThrowProficiencies.includes(value)))
    const seenCurrent = new Set()
    const validCurrent = current.filter((value) => possible.includes(value))
      .filter((value) => {
        if (choice.allowDuplicates === true || !seenCurrent.has(value)) {
          seenCurrent.add(value)
          return true
        }
        return false
      })
      .filter((value) => {
        if (choice.type === 'skillOrTool' && value.startsWith('skill:')) {
          return !state.skillProficiencies.includes(value.slice('skill:'.length))
        }
        return choice.type !== 'skill' || expertiseCapableChoices.has(choice.id) ||
          !state.skillProficiencies.includes(value)
      })
    const next = [...validCurrent]
    for (const value of possible) {
      if (next.length >= count) break
      if (choice.allowDuplicates !== true && next.includes(value)) continue
      if (choice.type === 'expertise' &&
          (!grantedSkills.has(value) || state.skillExpertise.includes(value))) continue
      if (choice.type === 'skill' && !expertiseCapableChoices.has(choice.id) &&
          state.skillProficiencies.includes(value)) continue
      next.push(value)
    }
    selections[choice.id] = count === 1 ? next[0] : next
    for (const value of next) {
      const tool = choiceToolId(choice.type, value)
      if (tool) taken.add(tool)
    }
    if (choice.type === 'skill') for (const skill of next) grantedSkills.add(skill)
    for (const benefit of benefits) {
      if (benefit.type !== 'skillProficiencyOrExpertise' || benefit.choice !== choice.id) continue
      for (const skill of next) grantedSkills.add(skill)
    }
  }
  return selections
}

/**
 * Riempie tutte le scelte mancanti con valori sensati (le scelte già fatte restano).
 * Serve al pulsante "Compila in automatico" e ai test; `spells` è il catalogo degli incantesimi.
 */
export function autofillDraft(input, spells = []) {
  const d = structuredClone(input)
  d.speciesSpellChoices ??= {}
  if (d.bgTool && draftTools(d).hasConflict('bgTool')) d.bgTool = ''
  // se origine e classe sono state scelte in momenti diversi, toglie le abilità scelte che ora si ripetono
  const fixedSkills = draftProficiencies(d).skills
  d.classSkills = d.classSkills.filter((s) => !fixedSkills.has(s))
  for (const pick of Object.values(d.profChoices)) {
    if (fixedSkills.has(pick.skill) || d.classSkills.includes(pick.skill)) delete pick.skill
    if (pick.skills) pick.skills = pick.skills.filter(id => !fixedSkills.has(id) && !d.classSkills.includes(id))
  }
  for (const trait of speciesTraits(d)) {
    if (trait.choice?.type === 'skill' && (fixedSkills.has(d.speciesChoices[trait.id]) || d.classSkills.includes(d.speciesChoices[trait.id]))) delete d.speciesChoices[trait.id]
  }
  const species = getSpecies(d.speciesId)
  for (const trait of species ? speciesTraits(d) : []) {
    if (!trait.choice || d.speciesChoices[trait.id]) continue
    const { type } = trait.choice
    if (type === 'option') d.speciesChoices[trait.id] = trait.choice.options[0].id
    if (type === 'skill') {
      const pool = trait.choice.options === 'any' ? SKILLS.map((s) => s.id) : trait.choice.options
      d.speciesChoices[trait.id] = firstFree(pool, [...takenSkills(d)]) ?? pool[0]
    }
    if (type === 'feat') d.speciesChoices[trait.id] = ORIGIN_FEATS.find((f) => f.id === 'skilled')?.id ?? ORIGIN_FEATS[0].id
  }
  if (speciesTraits(d).some((trait) => ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id))) {
    d.speciesSpellcastingAbility ||= 'int'
    const trait = speciesTraits(d).find((item) => ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(item.id))
    const option = trait?.choice?.options.find((item) => item.id === d.speciesChoices[trait.id])
    const choice = lineageSpellChoice(option)
    if (choice && !d.speciesSpellChoices[trait.id]) {
      d.speciesSpellChoices[trait.id] = spells.find((spell) => spell.level === 0 && spell.classes.includes(choice.class))?.id ?? ''
    }
  }
  const cls = getClass(d.classId)
  if (cls) {
    const req0 = getRequirements(d)
    if (req0.needsSubclass && !d.subclassId) d.subclassId = getSubclassesForClass(cls.id)[0].id
    let req = getRequirements(d)
    for (const f of req.profFeatures) {
      const need = findSubclassFeature(f.id)?.choice ?? findFeature(f.id)?.choice
      d.profChoices[f.id] ??= {}
      if (need?.type === 'skill') {
        const options = need.options === 'any' ? SKILLS.map((item) => item.id) : need.options ?? cls.skillChoices.options
        const count = need.count ?? 1
        if (count > 1) {
          d.profChoices[f.id].skills = d.profChoices[f.id].skills?.filter((skill) => options.includes(skill)) ?? []
          while (d.profChoices[f.id].skills.length < count) {
            const pick = firstFree(options, [...takenSkills(d), ...d.profChoices[f.id].skills])
            if (!pick) break
            d.profChoices[f.id].skills.push(pick)
          }
        } else if (!d.profChoices[f.id].skill) {
          d.profChoices[f.id].skill = firstFree(options, [...takenSkills(d)]) ?? options[0]
        }
      }
      if (need?.skills && !d.profChoices[f.id].skill) d.profChoices[f.id].skill = firstFree(cls.skillChoices.options, [...takenSkills(d)]) ?? cls.skillChoices.options[0]
      if (need?.tools) {
        const pick = d.profChoices[f.id]
        pick.tool = fillTools(d, `prof-tool:${f.id}`, [need.tools.group], [pick.tool], 1)[0] ?? ''
      }
    }
    while (d.classSkills.length < req.skills) {
      const pick = firstFree(classSkillOptions(d), d.classSkills)
      if (!pick) break
      d.classSkills.push(pick)
    }
    if (req.toolChoice) d.toolChoices = fillTools(d, 'class-tools', req.toolChoice.groups, d.toolChoices, req.toolChoice.count)
    const proficient = [...takenSkills(d)]
    const expertiseFeature = req.progression.features.find((feature) =>
      (findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice)?.type === 'expertise'
    )
    const expertiseChoice = expertiseFeature
      ? (findFeature(expertiseFeature.id)?.choice ?? findSubclassFeature(expertiseFeature.id)?.choice)
      : null
    const expertisePool = Array.isArray(expertiseChoice?.options)
      ? expertiseChoice.options
      : proficient
    while (d.expertise.length < req.expertise) {
      const pick = firstFree(expertisePool, [...d.expertise, ...(d.knownExpertise ?? [])])
      if (!pick) break
      d.expertise.push(pick)
    }
    while (d.masteries.length < req.masteries) d.masteries.push(firstFree(masteryOptions(cls.id, d.knownMasteries ?? []).map((w) => w.id), d.masteries))
    for (const f of req.styleFeatures) {
      if (!d.styles[f.id]) d.styles[f.id] = firstFree(FIGHTING_STYLES.map((x) => x.id), [...Object.values(d.styles), ...(d.knownStyles ?? [])])
    }
    while (d.maneuvers.length < req.maneuvers) d.maneuvers.push(firstFree(MANEUVERS.map((m) => m.id), [...d.maneuvers, ...(d.knownManeuvers ?? [])]))
    const main = cls.primaryAbility[0]
    for (const level of req.asiLevels) d.asi[level] ??= { mode: 'plus2', a: main }
    if (req.epicBoon && !d.boon) d.boon = EPIC_BOONS[0].id
    if (!req.levelUp && !d.multiclass && (!d.equipment || !cls.startingEquipment.some((o) => o.id === d.equipment))) d.equipment = 'a'
    d.standard = Object.keys(d.standard).length ? d.standard : suggestedScores(cls.id)
  }
  const bg = getBackground(d.backgroundId)
  if (bg) {
    if (d.bgAbility.mode !== 'plus1x3' && (!d.bgAbility.plus2 || !d.bgAbility.plus1)) {
      const prefer = cls?.primaryAbility.find((a) => bg.abilityScoreOptions.includes(a)) ?? bg.abilityScoreOptions[0]
      d.bgAbility = { mode: 'plus2plus1', plus2: prefer, plus1: bg.abilityScoreOptions.find((a) => a !== prefer) }
    }
    const tp = bg.toolProficiency
    if ((tp.variant || tp.choice) && !d.bgTool) {
      d.bgTool = fillTools(d, 'bgTool', [tp.choice || tp.id], [], 1)[0] ?? ''
    }
    for (const language of startingLanguages(d)) {
      if (d.languages.length >= LANGUAGE_COUNT) break
      if (!d.languages.includes(language)) d.languages.push(language)
    }
  }
  const bgSpellReq = getBackgroundSpellRequirements(d)
  d.bgSpells ??= { cantrips: [], spell: '', ability: '' }
  d.bgSpells.ability ??= ''
  if (bgSpellReq) {
    if (!['int', 'wis', 'cha'].includes(d.bgSpells.ability)) d.bgSpells.ability = 'int'
    const options = spells.filter((spell) => spell.level === 0 && spell.classes.includes(bgSpellReq.list))
    const optionIds = options.map((spell) => spell.id)
    d.bgSpells.cantrips = (d.bgSpells.cantrips ?? []).filter((id) => optionIds.includes(id)).slice(0, bgSpellReq.cantrips)
    for (const spell of options) {
      if (d.bgSpells.cantrips.length >= bgSpellReq.cantrips) break
      if (!d.bgSpells.cantrips.includes(spell.id)) d.bgSpells.cantrips.push(spell.id)
    }
    const leveledSpells = spells.filter((spell) => spell.level === 1 && spell.classes.includes(bgSpellReq.list))
    if (!leveledSpells.some((spell) => spell.id === d.bgSpells.spell)) {
      d.bgSpells.spell = leveledSpells[0]?.id ?? ''
    }
  } else if (!d.useCustomFeat) {
    d.bgSpells.cantrips = []
    d.bgSpells.spell = ''
    d.bgSpells.ability = ''
  }
  if (cls && getSpellRequirements(d)) {
    const req = getSpellRequirements(d)
    const { cantrips, leveled } = spellOptions(d, spells)
    d.spells.cantrips = d.spells.cantrips.slice(0, req.cantrips)
    d.spells.prepared = d.spells.prepared.slice(0, req.prepared)
    for (const s of cantrips) if (d.spells.cantrips.length < req.cantrips && !d.spells.cantrips.includes(s.id)) d.spells.cantrips.push(s.id)
    for (const s of leveled) if (d.spells.prepared.length < req.prepared && !d.spells.prepared.includes(s.id)) d.spells.prepared.push(s.id)
  }
  d.featChoices ??= {}
  for (const { feat, key } of selectedFeatChoiceEntries(d)) {
    if (!Array.isArray(feat.choices) || !feat.choices.length) continue
    const current = feat.model ? draftFeat(d, feat.id) : feat
    d.featChoices[key] = autofillFeatChoices(d, current, key, spells)
  }
  if (!d.name.trim()) d.name = 'Eroe senza nome'
  return d
}
