// Logica pura della creazione guidata: dalla bozza (draft) con le scelte dell'utente alla scheda completa.
// Nessun accesso a DOM o storage, così si può testare con vitest per ogni classe e livello.
import { v4 as uuidv4 } from 'uuid'
import {
  RULES as rules,
  SKILLS, WEAPONS, TOOLS, FIGHTING_STYLES, EPIC_BOONS, MANEUVERS, ORIGIN_FEATS, FEATS, getClass, getSpecies, getBackground, getSubclass,
  getSubclassesForClass, getTrait, getFeat, findFeature, findSubclassFeature, findItem, getSubclassSpellEntry, getWeapon,
} from './dataAccess.js'
import { acquireFeat, draftFeat, isLibraryFeat, libraryOptions } from './libraryFeats.js'
import { hpMethod, hpIssue, startingHp } from './creationHp.js'
import { createCustomFeat } from './customFeat.js'
import { fromCustomModel } from './sheetEntries.js'
import { speciesBenefits, lineageSpellChoice } from './speciesGrants.js'
import { buildClassProgression } from './characterProgression.js'
import { fixedProficiencies, featureTraining } from './proficiencyOverlaps.js'
import { abilityMod } from './dndCalc.js'
import { calculateArmorClass } from './armorClass.js'
import { getMaxSpellLevel } from './spellcasting.js'
import { distanceTextToFeet } from './distance.js'
import { toCharacterSpell } from './spellCatalog.js'
import { applySpellGrantEffects, fixedSpellGrantEffects } from './spellGrants.js'
import { FeatChoiceError, featChoiceCount, normalizeEffectsInput, resolveFeatBenefits } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import {
  applyEffectPatch,
  applyArmorProficiencyPatch,
  applyLanguagePatch,
  applySavingThrowPatch,
  applySkillPatch,
  applyToolProficiencyPatch,
  applyWeaponProficiencyPatch,
} from './effectPatch.js'
import { get } from 'svelte/store'
import { skillName, toolName, t } from '../i18n/index.js'

export const ABILITY_IDS = ['str', 'dex', 'con', 'int', 'wis', 'cha']
export const STANDARD_ARRAY = rules.standardArray
export const POINT_BUY = rules.pointBuy
export const STEPS = ['species', 'class', 'background', 'abilities', 'spells', 'review']
export const LANGUAGE_COUNT = 2

const emptyScores = (value) => Object.fromEntries(ABILITY_IDS.map((id) => [id, value]))

export const createDraft = (libraryFeats = []) => ({
  libraryFeats, backgroundFeatId: '',
  name: '', alignment: '', languages: [],
  speciesId: '', speciesChoices: {}, speciesSpellChoices: {}, speciesSpellcastingAbility: '',
  classId: '', level: 1, subclassId: '',
  classSkills: [], expertise: [], masteries: [], toolChoices: [], styles: {}, maneuvers: [], profChoices: {},
  featChoices: {}, proficiencyReplacements: {},
  asi: {}, boon: '', equipment: 'a', hpRolls: null, hpTotal: null,
  backgroundId: '', bgAbility: { mode: 'plus2plus1', plus2: '', plus1: '' }, bgTool: '', bgEquipment: 'a',
  bgSpells: { cantrips: [], spell: '', ability: '' },
  customFeat: null, useCustomFeat: false,
  abilityMethod: 'standard', standard: {}, pointBuy: emptyScores(POINT_BUY.min), manual: emptyScores(10),
  spells: { cantrips: [], prepared: [] },
})

/** Distribuzione consigliata del Manuale per la classe (serie standard). */
export const suggestedScores = (classId) => ({ ...(getClass(classId)?.standardArray ?? {}) })

// ---------------------------------------------------------------- punteggi di caratteristica
export const pointBuyCost = (scores) => ABILITY_IDS.reduce((sum, id) => sum + (POINT_BUY.costs[scores[id]] ?? 0), 0)

export const baseScores = (draft) => {
  if (draft.abilityMethod === 'pointbuy') return { ...draft.pointBuy }
  if (draft.abilityMethod === 'manual') return { ...draft.manual }
  return Object.fromEntries(ABILITY_IDS.map((id) => [id, draft.standard[id] ?? 8]))
}

const backgroundAbilityEffects = (draft, onDiagnostic) => {
  const background = getBackground(draft.backgroundId)
  if (!background) return []

  const { mode, plus2, plus1 } = draft.bgAbility
  const selectedChoice = mode === 'plus1x3'
    ? { mode, abilities: background.abilityScoreOptions }
    : mode === 'plus2plus1'
      ? plus2 && plus1
        ? { mode, a: plus2, b: plus1 }
        : null
    : plus2 && plus1 && plus2 !== plus1
      ? { mode: 'plus2plus1', a: plus2, b: plus1 }
      : plus2
        ? { mode: 'plus2', a: plus2 }
        : plus1
          ? { mode: 'split', a: plus1 }
          : null
  if (!selectedChoice) return []

  return normalizeEffectsInput({
    choice: { type: 'abilityScoreImprovement' },
    selectedChoice,
    source: `background:${background.id}`,
    level: 1,
    choiceId: 'backgroundAbility',
  }, { onDiagnostic })
}

export const backgroundBonuses = (draft, { onDiagnostic } = {}) => {
  const abilityPatch = applyEffects(
    backgroundAbilityEffects(draft, onDiagnostic),
    { onDiagnostic },
  ).patch.abilities
  return applyAbilityEffects(emptyScores(0), abilityPatch, onDiagnostic)
}

const asiEffectPatch = (draft, levels, onDiagnostic) => {
  const source = draft.classId ? `class:${draft.classId}` : null
  // Durante la creazione si possono consultare i talenti prima di scegliere un aumento.
  // Le scelte mancanti sono gestite da validateClassSelections.
  const selectedLevels = levels.filter(level => {
    const pick = draft.asi[level]
    return pick && (pick.a || pick.choice === 'feat' || pick.mode === 'plus1x3')
  })
  const effects = selectedLevels.flatMap((level) => normalizeEffectsInput({
    choice: { type: 'abilityScoreImprovement' },
    selectedChoice: draft.asi[level],
    source,
    level,
    choiceId: 'asi',
  }, { onDiagnostic }))
  return applyEffects(effects, { onDiagnostic }).patch.abilities
}

const applyAbilityEffects = (scores, patch, onDiagnostic) => {
  const abilities = applyEffectPatch(
    { abilities: scores },
    { abilities: patch },
    { onDiagnostic },
  ).abilities
  return Object.fromEntries(ABILITY_IDS.map((id) => [id, abilities[id]]))
}

export const asiBonuses = (draft, levels, { onDiagnostic } = {}) => {
  const abilities = applyEffectPatch(
    { abilities: emptyScores(0) },
    { abilities: asiEffectPatch(draft, levels, onDiagnostic) },
    { onDiagnostic },
  ).abilities
  return abilities
}

export const finalScores = (draft, { onDiagnostic } = {}) => {
  const base = baseScores(draft)
  const progression = getProgression(draft)
  const backgroundPatch = applyEffects(
    backgroundAbilityEffects(draft, onDiagnostic),
    { onDiagnostic },
  ).patch.abilities
  const scores = applyAbilityEffects(base, backgroundPatch, onDiagnostic)
  return applyAbilityEffects(
    scores,
    asiEffectPatch(draft, progression?.asiLevels ?? [], onDiagnostic),
    onDiagnostic,
  )
}

// ---------------------------------------------------------------- progressione e requisiti
// `fromLevel` > 1 indica un avanzamento di livello (solo le scelte nuove); `multiclass` un primo livello in una classe aggiuntiva.
export const getProgression = (draft) =>
  draft.classId ? buildClassProgression({ classId: draft.classId, level: draft.level, subclassId: draft.subclassId }, draft.fromLevel ?? 1) : null

const speciesTraits = (draft) => {
  const species = getSpecies(draft.speciesId)
  return (species?.traits ?? []).map(getTrait).filter((t) => !t.level || t.level <= draft.level)
}

function chosenSkills(draft, exceptClass = false) {
  const taken = new Set()
  for (const trait of speciesTraits(draft)) {
    if (trait.choice?.type === 'skill' && draft.speciesChoices[trait.id]) taken.add(draft.speciesChoices[trait.id])
  }
  for (const pick of Object.values(draft.profChoices)) {
    if (pick?.skill) taken.add(pick.skill)
    for (const id of pick?.skills ?? []) taken.add(id)
  }
  if (!exceptClass) draft.classSkills.forEach((s) => taken.add(s))
  return taken
}

export const takenSkills = (draft, { exceptClass = false } = {}) =>
  new Set([...draftProficiencies(draft).skills, ...chosenSkills(draft, exceptClass)])

export function featChoiceState(draft, key) {
  const { skills, savingThrowsFor } = draftProficiencies(draft)
  return {
    skillProficiencies: [...new Set([...skills, ...chosenSkills(draft)])],
    skillExpertise: [...new Set([...(draft.knownExpertise ?? []), ...(draft.expertise ?? [])])],
    savingThrowProficiencies: savingThrowsFor(key),
  }
}

export const featChoiceSelections = (draft, feat, key) => {
  const saved = draft.featChoices?.[key] ?? draft.featChoices?.[feat.id] ?? {}
  if (feat.id !== 'magic_initiate' || key !== `background:${draft.backgroundId}` || draft.backgroundFeatId || draft.useCustomFeat) {
    return saved
  }
  return {
    ...saved,
    spellList: getBackground(draft.backgroundId)?.featChoice,
    cantrips: draft.bgSpells?.cantrips ?? [],
    spell: draft.bgSpells?.spell,
    ability: draft.bgSpells?.ability,
  }
}

// Keep the choices themselves separate from their mechanical effects. Scores
// alone cannot tell us which increase or feat option was picked at a level.
export function selectedFeat(feat, source, selections, level) {
  const picks = (feat.choices ?? []).flatMap(({ id, type }) => {
    const values = [selections?.[id]].flat().filter(value => typeof value === 'string' && value)
    return values.length ? [{ type, values }] : []
  })
  return {
    id: feat.id, name: feat.name, source, description: feat.description ?? '',
    ...(level && { level }), ...(picks.length && { picks }),
  }
}

export function abilityChoices(draft, levels) {
  return levels.flatMap(level => {
    const pick = draft.asi[level]
    if (!pick?.a || pick.choice === 'feat') return []
    const bonuses = pick.mode === 'plus2' ? { [pick.a]: 2 } : { [pick.a]: 1, [pick.b]: 1 }
    return [{ classId: draft.classId, level, bonuses }]
  })
}

export const hasValidFeatChoices = (draft, feat, key) => {
  if (key.startsWith('background:') && !feat.model &&
      (feat.category !== 'origin' || (!feat.repeatable && Object.values(draft.speciesChoices).includes(feat.id)))) return false
  if (feat?.model) {
    const chosen = selectedFeatChoiceEntries(draft).filter(e => e.feat.id === feat.id)
    if (chosen.length > 1 || draft.knownBenefits?.feats?.includes(feat.id)) return false
    if (feat.category === 'general' && !key.startsWith('asi:')) return false
  }
  if (!Array.isArray(feat?.choices) || !feat.choices.length) return true
  try {
    resolveFeatBenefits(feat, {
      ...(featChoiceSelections(draft, feat, key) ?? {}),
      ...featChoiceState(draft, key),
    }, { context: { level: draft.knownCharacterLevel ?? draft.level } })
    return true
  } catch (error) {
    if (error instanceof FeatChoiceError) return false
    throw error
  }
}

const selectedFeatChoiceEntries = (draft) => {
  const entries = []
  for (const trait of speciesTraits(draft)) {
    if (trait.choice?.type !== 'feat') continue
    const featId = draft.speciesChoices[trait.id]
    if (featId) entries.push({ feat: draftFeat(draft, featId), key: `species:${trait.id}`, phase: 'species' })
  }

  const background = getBackground(draft.backgroundId)
  if (background && (draft.backgroundFeatId || !draft.useCustomFeat)) {
    const feat = draftFeat(draft, draft.backgroundFeatId || background.feat)
    entries.push({ feat, key: `background:${background.id}`, phase: 'background' })
  }

  for (const [level, pick] of Object.entries(draft.asi ?? {})) {
    if (pick?.choice !== 'feat' || !pick.feat) continue
    const feat = draftFeat(draft, pick.feat)
    entries.push({ feat, key: `asi:${level}:${feat.id}`, phase: 'class' })
  }
  if (draft.boon) {
    const feat = getFeat(draft.boon)
    entries.push({ feat, key: `boon:${feat.id}`, phase: 'class' })
  }
  return entries
}

export function applyLibraryFeats(character, draft, strict = true) {
  if (!draft.libraryFeats?.length) return character
  let result = character
  for (const { feat, key, phase } of selectedFeatChoiceEntries(draft)) {
    if (!feat.model) continue
    const source = phase === 'species' ? 'species:' + draft.speciesId
      : phase === 'background' ? 'background:' + draft.backgroundId : 'class:' + draft.classId
    const level = phase === 'class' ? draft.knownCharacterLevel ?? Number(key.split(':')[1]) : 1
    try {
      if (!hasValidFeatChoices(draft, feat, key)) throw new FeatChoiceError('Scelte non valide per ' + feat.name)
      result = acquireFeat(result, feat.model, featChoiceSelections(draft, feat, key), source, level)
    } catch (error) {
      if (strict || !(error instanceof FeatChoiceError)) throw error
    }
  }
  return result
}

const missingFeatChoiceErrors = (draft, phases) => selectedFeatChoiceEntries(draft)
  .filter(({ phase, feat, key }) =>
    phases.includes(phase) && !hasValidFeatChoices(draft, feat, key)
  )
  .map(({ feat }) => `featChoices:${feat.id}`)

export const classSkillOptions = (draft) => {
  const cls = getClass(draft.classId)
  const taken = takenSkills(draft, { exceptClass: true })
  const base = draft.multiclass && cls?.multiclass.skills?.options === 'any' ? SKILLS.map((s) => s.id) : cls?.skillChoices.options ?? []
  return base.filter((s) => !taken.has(s) || draft.classSkills.includes(s))
}

export const toolChoiceOptions = (groups = []) => {
  const options = []
  for (const tool of TOOLS) {
    if (!groups.includes(tool.group === 'artisan' ? 'artisan' : tool.id)) continue
    if (tool.variants) tool.variants.forEach((v) => options.push({ value: `${tool.id}:${v.id}`, label: `${tool.name} (${v.name})` }))
    else options.push({ value: tool.id, label: tool.name })
  }
  return options
}

// Nelle scelte miste si toglie solo il prefisso "tool:", mantenendo la variante.
export function choiceToolId(type, value) {
  if (type === 'tool') return value
  if (type === 'skillOrTool' && typeof value === 'string' && value.startsWith('tool:')) return value.slice(5)
}

export function draftProficiencies(draft, progression = getProgression(draft)) {
  const background = getBackground(draft.backgroundId)?.toolProficiency
  const skills = chosenSkills(draft)
  const choices = new Map([['class-tools', draft.toolChoices]])
  for (const [id, pick] of Object.entries(draft.profChoices)) {
    if (pick?.tool) choices.set(`prof-tool:${id}`, [pick.tool])
  }
  if (background?.variant || background?.choice) choices.set('bgTool', [draft.bgTool])
  if (draft.useCustomFeat && !draft.backgroundFeatId) {
    choices.set('customFeat', draft.customFeat?.benefits?.tools ?? [])
    for (const id of draft.customFeat?.benefits?.skills ?? []) skills.add(id)
  }
  const feats = selectedFeatChoiceEntries(draft).map(({ feat, key }) => ({
    feat, key, selections: featChoiceSelections(draft, feat, key),
  }))
  for (const { feat, key, selections } of feats) {
    const tools = []
    for (const choice of feat.choices ?? []) {
      for (const value of [selections[choice.id]].flat().filter(Boolean)) {
        const tool = choiceToolId(choice.type, value)
        if (tool) tools.push(tool)
        if (choice.type === 'skill') skills.add(value)
        if (choice.type === 'skillOrTool' && value.startsWith('skill:')) skills.add(value.slice(6))
      }
    }
    if (tools.length) choices.set(key, tools)
  }
  const fixed = fixedProficiencies(draft, progression, feats, { skills, tools: [...choices.values()].flat() })
  return { ...fixed, tools: toolChoiceState(fixed.tools, choices) }
}

export const draftTools = (draft, progression) => draftProficiencies(draft, progression).tools

// Le concessioni fisse possono sovrapporsi. Ogni scelta deve invece aggiungere
// uno strumento nuovo. Escludi il campo in modifica per lasciarlo selezionabile.
function toolChoiceState(taken, choices) {
  const conflicts = new Set()
  for (const ids of choices.values()) {
    for (const id of ids) {
      if (!id) continue
      if (taken.has(id)) conflicts.add(id)
      taken.add(id)
    }
  }
  return {
    conflicts: [...conflicts],
    hasConflict: source => choices.get(source)?.some(id => conflicts.has(id)) ?? false,
    takenExcept(source) {
      const others = new Set(taken)
      for (const id of choices.get(source) ?? []) if (!conflicts.has(id)) others.delete(id)
      return others
    },
  }
}

/** Armi tra cui scegliere le padronanze, secondo la classe. */
export const masteryOptions = (classId, known = []) => {
  const cls = getClass(classId)
  if (!cls) return []
  return WEAPONS.filter((w) => !known.includes(w.id)).filter((w) => {
    if (classId === 'barbarian') return w.kind === 'melee'
    if (classId === 'rogue') return w.properties.some((p) => p.id === 'finesse' || p.id === 'light')
    return cls.weaponProficiencies.includes(w.category) || cls.weaponProficiencies.length === 0
  })
}

export const isWeaponProficient = (classId, weapon) => {
  const cls = getClass(classId)
  if (!cls) return false
  if (cls.weaponProficiencies.includes(weapon.category)) return true
  if (weapon.category === 'martial' && cls.weaponProficiencyNote) {
    const finesse = weapon.properties.some((p) => p.id === 'finesse')
    const light = weapon.properties.some((p) => p.id === 'light')
    return classId === 'rogue' ? finesse || light : light
  }
  return false
}

/** Quanto serve scegliere per ogni parte della classe. */
export const getRequirements = (draft) => {
  const progression = getProgression(draft)
  if (!progression) return null
  const { cls } = progression
  const levelUp = (draft.fromLevel ?? 1) > 1
  return {
    progression, levelUp,
    skills: levelUp ? 0 : draft.multiclass ? cls.multiclass.skills?.count ?? 0 : cls.skillChoices.count,
    expertise: progression.expertiseCount,
    masteries: levelUp ? progression.weaponMasteryNew : progression.weaponMasteryCount,
    toolChoice: levelUp ? null : draft.multiclass ? cls.multiclass.toolChoice ?? null : cls.toolChoice ?? null,
    maneuvers: progression.maneuverCount,
    styleFeatures: progression.styleChoiceFeatures,
    profFeatures: progression.proficiencyChoiceFeatures,
    asiLevels: progression.asiLevels,
    epicBoon: progression.epicBoon,
    needsSubclass: progression.needsSubclass,
    // Da scegliere adesso: la classe ha una sottoclasse e il personaggio non l'ha ancora.
    chooseSubclass: progression.needsSubclass && !draft.knownSubclass,
  }
}

/** Talenti generali selezionabili per un aumento, filtrati sui prerequisiti noti. */
export const eligibleGeneralFeats = (draft, scores = draft.knownAbilities ?? finalScores(draft)) => FEATS.filter((feat) => {
  if (feat.category !== 'general') return false
  const prereq = feat.prerequisite
  if (!prereq) return true
  const characterLevel = draft.knownCharacterLevel ?? draft.level
  if (prereq.level && characterLevel < prereq.level) return false
  if (prereq.ability) {
    const ids = prereq.ability.anyOf ?? []
    if (!ids.some((id) => (scores[id] ?? 0) >= prereq.ability.min)) return false
  }
  // Match rule identifiers, independently of the Italian prerequisite text.
  const requirement = prereq.requirement
  if (requirement === 'spellcasting') return Boolean(draft.knownSpellcasting || getSpellRequirements(draft))
  if (requirement === 'fighting_style') return Boolean(draft.knownStyles?.length || Object.keys(draft.styles ?? {}).length)
  if (requirement) {
    const armor = new Set([...(draft.knownArmorProficiencies ?? []), ...(getClass(draft.classId)?.armorProficiencies ?? [])])
    return armor.has(requirement)
  }
  return true
}).concat(libraryOptions(draft))

// ---------------------------------------------------------------- incantesimi
/** Quanti trucchetti e incantesimi scegliere, da quale lista e fino a che livello. */
export const getSpellRequirements = (draft) => {
  const cls = getClass(draft.classId)
  if (!cls) return null
  const entry = { classId: draft.classId, level: draft.level, subclassId: draft.subclassId }
  if (cls.spellcasting) {
    const row = cls.levels.find((l) => l.level === draft.level)
    return {
      ability: cls.spellcasting.ability, list: cls.spellcasting.spellList,
      cantrips: row.cantripsKnown ?? 0, prepared: row.preparedSpells ?? 0, maxLevel: getMaxSpellLevel([entry]),
    }
  }
  const sub = draft.subclassId ? getSubclass(draft.subclassId) : null
  const row = sub?.spellcasting ? getSubclassSpellEntry(sub.id, draft.level) : null
  if (!row) return null
  return {
    ability: sub.spellcasting.ability, list: sub.spellcasting.cantripList,
    cantrips: row.cantrips ?? 0, prepared: row.prepared ?? 0, maxLevel: getMaxSpellLevel([entry]),
  }
}

export const spellOptions = (draft, spells) => {
  const req = getSpellRequirements(draft)
  if (!req) return { cantrips: [], leveled: [] }
  const list = spells.filter((s) => s.classes.includes(req.list))
  return { cantrips: list.filter((s) => s.level === 0), leveled: list.filter((s) => s.level >= 1 && s.level <= req.maxLevel) }
}

export function backgroundAlternatives(draft) {
  const original = getBackground(draft.backgroundId)?.feat
  const taken = Object.values(draft.speciesChoices)
  return [
    ...ORIGIN_FEATS.filter(f => f.id !== original && (f.repeatable || !taken.includes(f.id))),
    ...libraryOptions(draft, true).filter(f => !f.assigned || f.id === draft.backgroundFeatId),
  ]
}

// A language already chosen for a feat belongs to that feat. Filling the
// two starting languages must not silently move it and replace the choice.
export function startingLanguages(draft) {
  const taken = new Set([rules.languages.common])
  for (const { feat, key } of selectedFeatChoiceEntries(draft)) {
    for (const language of feat.model?.benefits.languages ?? []) taken.add(language)
    for (const choice of feat.choices ?? []) {
      if (choice.type !== 'language') continue
      const selected = featChoiceSelections(draft, feat, key)[choice.id]
      for (const language of [selected].flat()) taken.add(language)
    }
  }
  if (draft.useCustomFeat && !draft.backgroundFeatId) {
    for (const language of draft.customFeat?.benefits?.languages ?? []) taken.add(language)
  }
  return rules.languages.standard.filter(language => !taken.has(language))
}

export function chooseBackgroundFeat(draft, value) {
  const inline = value === 'custom'
  return {
    ...draft,
    useCustomFeat: inline || isLibraryFeat(value),
    backgroundFeatId: inline || value === 'background' ? '' : value,
    customFeat: inline ? draft.customFeat ?? createCustomFeat() : draft.customFeat,
    featChoices: { ...draft.featChoices, ['background:' + draft.backgroundId]: {} },
  }
}

export const getBackgroundSpellRequirements = (draft) => {
  if (draft.useCustomFeat || draft.backgroundFeatId) return null
  const bg = getBackground(draft.backgroundId)
  const feat = bg ? getFeat(bg.feat) : null
  const variant = feat?.variants?.find((item) => item.id === bg?.featChoice)
  return feat?.id === 'magic_initiate' && variant
    ? { list: variant.id, cantrips: 2, spell: 1 }
    : null
}

// ---------------------------------------------------------------- coerenza della bozza
/** Le fonti fisse contano una volta sola. Solo le scelte modificabili possono bloccare il passo. */
export const skillConflicts = (draft) => {
  const count = {}
  const add = (skill) => { if (skill) count[skill] = (count[skill] ?? 0) + 1 }
  draftProficiencies(draft).skills.forEach(add)
  for (const trait of speciesTraits(draft)) if (trait.choice?.type === 'skill') add(draft.speciesChoices[trait.id])
  draft.classSkills.forEach(add)
  for (const pick of Object.values(draft.profChoices)) {
    add(pick?.skill)
    pick?.skills?.forEach(add)
  }
  return Object.keys(count).filter((skill) => count[skill] > 1)
}

/** Cambia classe azzerando le scelte che dipendevano dalla classe precedente. */
export const resetClassChoices = (draft, classId) => ({
  ...draft, classId, hpMethod: 'average', hpRolls: null, hpTotal: null, subclassId: '', classSkills: [], expertise: [], masteries: [], toolChoices: [], styles: {}, maneuvers: [],
  profChoices: {}, asi: {}, boon: '', equipment: 'a', standard: suggestedScores(classId), spells: { cantrips: [], prepared: [] },
})

/** Dopo un cambio di livello o sottoclasse toglie le scelte che non servono più e ritaglia quelle in eccesso. */
export const pruneDraft = (draft) => {
  const d = { ...draft }
  const req = getRequirements(d)
  if (!req) return d
  if (d.hpRolls) d.hpRolls = Array.from({ length: d.level - 1 }, (_, i) => d.hpRolls[i] ?? null)
  if (d.level === 1 && hpMethod(d) === 'roll') d.hpMethod = 'average'
  if (!req.needsSubclass) d.subclassId = ''
  const next = getRequirements(d)
  d.classSkills = d.classSkills.slice(0, next.skills)
  d.expertise = d.expertise.slice(0, next.expertise)
  d.masteries = d.masteries.slice(0, next.masteries)
  d.maneuvers = d.maneuvers.slice(0, next.maneuvers)
  d.toolChoices = d.toolChoices.slice(0, next.toolChoice?.count ?? 0)
  d.styles = Object.fromEntries(Object.entries(d.styles).filter(([id]) => next.styleFeatures.some((f) => f.id === id)))
  d.profChoices = Object.fromEntries(Object.entries(d.profChoices).filter(([id]) => next.profFeatures.some((f) => f.id === id)))
  d.asi = Object.fromEntries(Object.entries(d.asi).filter(([lv]) => next.asiLevels.includes(Number(lv))))
  if (!next.epicBoon) d.boon = ''
  const spellReq = getSpellRequirements(d)
  d.spells = {
    cantrips: d.spells.cantrips.slice(0, spellReq?.cantrips ?? 0),
    prepared: d.spells.prepared.slice(0, spellReq?.prepared ?? 0),
  }
  return d
}

// Validazione condivisa delle scelte di classe: stesso core per il passo 'class' della
// creazione e per il level-up. Con { levelUp: true } si omettono i controlli solo-creazione
// (equipment e skillConflict). Il check 'level' (1-20) resta in validateStep, è creation-only.
export const validateClassSelections = (draft, req, { levelUp = false } = {}) => {
  const errors = []
  if (req.needsSubclass && !draft.subclassId) errors.push('subclass')
  if (draft.classSkills.length !== req.skills) errors.push('skills')
  if (draft.expertise.length !== req.expertise) errors.push('expertise')
  if (draft.masteries.length !== req.masteries) errors.push('masteries')
  if (req.toolChoice && draft.toolChoices.length !== req.toolChoice.count) errors.push('tools')
  if (draftTools(draft, req.progression).conflicts.length) errors.push('toolConflict')
  if (draft.maneuvers.length !== req.maneuvers) errors.push('maneuvers')
  for (const f of req.styleFeatures) if (!draft.styles[f.id]) errors.push(`style:${f.id}`)
  for (const f of req.profFeatures) {
    const pick = draft.profChoices[f.id] || {}
    const need = findSubclassFeature(f.id)?.choice ?? findFeature(f.id)?.choice
    if (need?.type === 'skill') {
      const selections = Array.isArray(pick.skills) ? pick.skills : pick.skill ? [pick.skill] : []
      if (selections.length !== (need.count ?? 1)) errors.push(`prof:${f.id}`)
    } else if ((need?.skills && !pick.skill) || (need?.tools && !pick.tool)) errors.push(`prof:${f.id}`)
  }
  for (const level of req.asiLevels) {
    const pick = draft.asi[level]
    if (pick?.choice === 'feat') {
      const feat = eligibleGeneralFeats(draft).find((candidate) => candidate.id === pick.feat)
      if (!feat) errors.push(`asi:${level}`)
      else if (!hasValidFeatChoices(draft, feat, `asi:${level}:${feat.id}`)) errors.push(`featChoices:${feat.id}`)
    } else if (!pick?.a || (pick.mode !== 'plus2' && (!pick.b || pick.b === pick.a))) errors.push(`asi:${level}`)
  }
  if (req.epicBoon && !draft.boon) errors.push('boon')
  else if (req.epicBoon && !hasValidFeatChoices(draft, getFeat(draft.boon), `boon:${draft.boon}`)) {
    errors.push(`featChoices:${draft.boon}`)
  }
  if (!levelUp) {
    if (!req.levelUp && !draft.multiclass && !getClass(draft.classId).startingEquipment.some((o) => o.id === draft.equipment)) errors.push('equipment')
    if (skillConflicts(draft).length) errors.push('skillConflict')
  }
  return errors
}

// ---------------------------------------------------------------- validazione per passo
export const validateStep = (draft, step) => {
  const errors = []
  if (step === 'species') {
    const species = getSpecies(draft.speciesId)
    if (!species) return ['species']
    for (const trait of speciesTraits(draft)) {
      if (trait.choice && !draft.speciesChoices[trait.id]) errors.push(`trait:${trait.id}`)
      if (trait.choice?.type === 'feat' && draft.speciesChoices[trait.id]) {
        const feat = draftFeat(draft, draft.speciesChoices[trait.id])
        if (!hasValidFeatChoices(draft, feat, `species:${trait.id}`)) errors.push(`featChoices:${feat.id}`)
      }
    }
    const lineage = speciesTraits(draft).find((trait) => ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id))
    if (lineage && !draft.speciesSpellcastingAbility) errors.push('speciesSpellcastingAbility')
    const selectedLineage = lineage?.choice?.options.find((option) => option.id === draft.speciesChoices[lineage.id])
    if (lineageSpellChoice(selectedLineage) && !draft.speciesSpellChoices?.[lineage.id]) errors.push(`speciesSpell:${lineage.id}`)
  }
  if (step === 'class') {
    const req = getRequirements(draft)
    if (!req) return ['class']
    if (!Number.isInteger(draft.level) || draft.level < 1 || draft.level > 20) errors.push('level')
    errors.push(...validateClassSelections(draft, req))
  }
  if (step === 'background') {
    const bg = getBackground(draft.backgroundId)
    if (!bg) return ['background']
    const { mode, plus2, plus1 } = draft.bgAbility
    if (mode !== 'plus1x3') {
      if (!plus2 || !plus1 || plus2 === plus1) errors.push('bgAbility')
      if ([plus2, plus1].some((id) => id && !bg.abilityScoreOptions.includes(id))) errors.push('bgAbility')
    }
    if ((bg.toolProficiency.variant || bg.toolProficiency.choice) && !draft.bgTool) errors.push('bgTool')
    if (draftTools(draft).conflicts.length) errors.push('toolConflict')
    if (draft.languages.length !== LANGUAGE_COUNT) errors.push('languages')
    const spellReq = getBackgroundSpellRequirements(draft)
    if (spellReq && (draft.bgSpells?.cantrips?.length ?? 0) !== spellReq.cantrips) errors.push('originCantrips')
    if (spellReq && !draft.bgSpells?.spell) errors.push('originSpell')
    if (skillConflicts(draft).length) errors.push('skillConflict')
    errors.push(...missingFeatChoiceErrors(draft, ['background']))
  }
  if (step === 'abilities') {
    if (draft.abilityMethod === 'standard' && new Set(ABILITY_IDS.map((id) => draft.standard[id])).size !== 6) errors.push('standard')
    if (draft.abilityMethod === 'standard' && !ABILITY_IDS.every((id) => STANDARD_ARRAY.includes(draft.standard[id]))) errors.push('standard')
    if (draft.abilityMethod === 'pointbuy' && pointBuyCost(draft.pointBuy) > POINT_BUY.budget) errors.push('pointbuy')
    if (draft.abilityMethod === 'manual' && !ABILITY_IDS.every((id) => draft.manual[id] >= 3 && draft.manual[id] <= 18)) errors.push('manual')
  }
  if (step === 'spells') {
    const req = getSpellRequirements(draft)
    if (req) {
      if (draft.spells.cantrips.length !== req.cantrips) errors.push('cantrips')
      if (draft.spells.prepared.length !== req.prepared) errors.push('prepared')
    }
  }
  if (step === 'class' || step === 'review') {
    const issue = hpIssue(draft)
    if (issue) errors.push(issue)
  }
  if (step === 'review') {
    if (!draft.name.trim()) errors.push('name')
    errors.push(...missingFeatChoiceErrors(draft, ['species', 'background', 'class']))
  }
  return errors
}

export const isDraftComplete = (draft) => STEPS.every((step) => validateStep(draft, step).length === 0)

// ---------------------------------------------------------------- equipaggiamento, CA, attacchi

export const startingEquipment = (draft) => {
  const cls = getClass(draft.classId)
  const bg = getBackground(draft.backgroundId)
  const classOption = cls?.startingEquipment.find((o) => o.id === draft.equipment) ?? { items: [], gold: 0 }
  const bgOption = draft.bgEquipment === 'b' ? bg?.equipment.b : bg?.equipment.a
  const items = [...(classOption.items ?? []), ...(bgOption?.items ?? [])].map((item) => {
    return item.toolChoice && draft.bgTool ? { ...item, name: toolName(draft.bgTool), ref: undefined } : item
  })
  return { items, gold: (classOption.gold ?? 0) + (bgOption?.gold ?? 0) }
}

const inventoryItem = (item) => {
  const found = item.ref ? findItem(item.ref) : null
  const note = found?.pack ? `${get(t)('inventory.contains')}: ${found.pack.map((p) => `${p.quantity > 1 ? p.quantity + ' ' : ''}${p.name}`).join(', ')}` : ''
  return {
    id: uuidv4(), name: item.name, qty: item.quantity ?? 1, weight: found?.weight ?? 0,
    equipped: false, notes: note, ref: item.ref,
  }
}

export const attackFromWeapon = (weapon, scores, proficient, id = uuidv4()) => {
  const finesse = weapon.properties.some((p) => p.id === 'finesse')
  const ranged = weapon.kind === 'ranged'
  const ability = ranged || (finesse && abilityMod(scores.dex) > abilityMod(scores.str)) ? 'dex' : 'str'
  const reach = weapon.properties.some((p) => p.id === 'reach')
  const thrown = weapon.properties.find((p) => p.id === 'thrown')
  const range = thrown?.detail ?? (ranged ? weapon.properties.find((p) => p.id === 'ammunition')?.detail : undefined)
  const normal = range?.match(/gittata\s*(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)/i)
  return {
    id, weaponId: weapon.id, name: weapon.name, ability, proficient, extraBonus: 0,
    damageDice: weapon.damage, extraDamageBonus: 0, damageType: weapon.damageType,
    range: distanceTextToFeet(normal ? `${normal[1]} m` : reach ? '3 m' : '1,5 m'),
    properties: weapon.properties.map((p) => (p.detail ? `${p.name} (${p.detail})` : p.name)).join(', '),
    mastery: weapon.mastery, notes: '',
  }
}

// Training is personal even when the weapon definition is shared.
export function customWeaponFor(character, model) {
  const base = getWeapon(model.baseWeaponId)
  if (!base) return fromCustomModel('weapons', model)
  const proficient = character.weaponProficiencies.includes(base.category)
    || character.classes.some(cl => isWeaponProficient(cl.classId, base))
  return fromCustomModel('weapons', model, attackFromWeapon(base, character.abilities, proficient))
}

/** Indossa la migliore armatura (e lo scudo) per cui la classe ha competenza. */
const autoEquip = (inventory, scores, classId) => {
  const cls = getClass(classId)
  const armors = inventory.map((i) => ({ i, a: findItem(i.ref) })).filter((x) => x.a?.kind === 'armor' && cls.armorProficiencies.includes(x.a.category))
  const body = armors.filter((x) => x.a.category !== 'shields')
  const best = body.sort((x, y) => computeArmorClass(scores, classId, [y.i]) - computeArmorClass(scores, classId, [x.i]))[0]
  const shield = armors.find((x) => x.a.category === 'shields')
  if (best) best.i.equipped = true
  if (shield) shield.i.equipped = true
  inventory.filter((i) => getWeapon(i.ref)).forEach((i) => { i.equipped = true })
}

// ---------------------------------------------------------------- scheda finale
const hpBonusPerLevel = (draft) => {
  let bonus = 0
  if (speciesTraits(draft).some((t) => t.id.endsWith('__dwarven_toughness'))) bonus += 1
  return bonus
}

const resolvedFeatBenefitEffects = (feat, selections, context, selectionState, strict, onDiagnostic) => {
  let resolved
  try {
    resolved = resolveFeatBenefits(feat, {
      ...(selections ?? {}),
      ...selectionState,
    }, { onDiagnostic, context })
  } catch (error) {
    if (strict || !(error instanceof FeatChoiceError)) throw error
    return []
  }
  return normalizeEffectsInput({
    featBenefits: resolved,
    ...context,
  }, { onDiagnostic })
}

const collectFeatureEffects = (feature, level, sourceFallback, spellCatalog, onDiagnostic) => {
  const source = feature.id ?? sourceFallback
  const effects = normalizeEffectsInput({
    benefits: feature.benefits ?? {},
    source,
    level,
  }, { onDiagnostic })
  effects.push(...fixedSpellGrantEffects(feature.grants, { source, level }, spellCatalog, { onDiagnostic }))
  return applyEffects(effects, { onDiagnostic })
}

const applySkillEffects = (skillSources, patch, onDiagnostic) => {
  if (!patch) return skillSources
  return applySkillPatch({ skillProfSources: skillSources }, patch, { onDiagnostic }).skillProfSources
}

const applyLanguageEffects = (languages, patch, onDiagnostic) => {
  if (!patch) return languages
  return applyLanguagePatch({ languages }, patch, { onDiagnostic }).languages
}

export function buildCharacter(draft, spellCatalog = [], { strictFeatChoices = false, onDiagnostic } = {}) {
  const species = getSpecies(draft.speciesId)
  const bg = getBackground(draft.backgroundId)
  const cls = getClass(draft.classId)
  const progression = getProgression(draft)
  const normalizeInput = (input) => normalizeEffectsInput(input, { onDiagnostic })
  const { resolveEffects } = draftProficiencies(draft, progression)
  const applyEffectsWithDiagnostics = (effects) => applyEffects(resolveEffects(effects), { onDiagnostic })
  let scores = finalScores(draft, { onDiagnostic })
  const level = draft.level
  const features = []
  let skillSources = {}
  const originEffects = []
  const featBenefitEffects = []
  let customFeatEffectResult = null
  const spellGrantEffects = []
  const addSpellGrants = (grants, source) => {
    const effects = fixedSpellGrantEffects(grants, { source, level }, spellCatalog, { onDiagnostic })
    spellGrantEffects.push(...effects)
    return effects
  }
  const featureChoices = {}

  const seenFeatureSpellGrants = new Set()
  for (const feature of progression.features) {
    const key = `${feature.id}|${feature.source}`
    if (seenFeatureSpellGrants.has(key)) continue
    seenFeatureSpellGrants.add(key)
    addSpellGrants(
      (findFeature(feature.id) ?? findSubclassFeature(feature.id))?.grants,
      feature.source,
    )
  }

  // specie
  const speciesSource = `species:${species.id}`
  const { speed, traits } = speciesBenefits(species, draft.speciesChoices, level)
  for (const trait of traits) {
    addSpellGrants(trait.grants, speciesSource)
    const pick = draft.speciesChoices[trait.id]
    const feature = { id: trait.id, name: trait.name, source: speciesSource, description: trait.description }
    if (trait.choice?.type === 'option') {
      const option = trait.choice.options.find((o) => o.id === pick)
      addSpellGrants(option?.grants, speciesSource)
      feature.name = `${trait.name} (${option?.name ?? pick})`
      feature.description = [trait.description, option?.summary].filter(Boolean).join('\n\n')
      if (['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id)) {
        const abilityLabel = { int: 'Intelligenza', wis: 'Saggezza', cha: 'Carisma' }[draft.speciesSpellcastingAbility]
        feature.description += `\n\nCaratteristica da incantatore: ${abilityLabel ?? 'non selezionata'}.`
        if (trait.id === 'elf__elven_lineage') feature.description += ' Gli incantesimi del lignaggio sono sempre preparati; puoi lanciarli una volta senza slot per riposo lungo oppure usando gli slot appropriati.'
      }
    } else if (trait.choice?.type === 'skill') {
      feature.name = `${trait.name} (${skillName(pick)})`
      originEffects.push(...normalizeInput({
        choice: trait.choice,
        selectedChoice: pick,
        source: speciesSource,
        level,
      }))
    } else if (trait.choice?.type === 'feat') {
      const feat = draftFeat(draft, pick)
      if (feat.model) {
        feature.name = trait.name + ' (' + feat.name + ')'
        features.push(feature)
        continue
      }
      addSpellGrants(feat.grants, speciesSource)
      const selections = featChoiceSelections(draft, feat, `species:${trait.id}`)
      featBenefitEffects.push(...resolvedFeatBenefitEffects(feat, selections, {
        source: `feat:${feat.id}`,
        level: 1,
        choiceId: trait.id,
      }, featChoiceState(draft, `species:${trait.id}`), strictFeatChoices, onDiagnostic))
      feature.name = `${trait.name} (${feat.name})`
      features.push(selectedFeat(feat, speciesSource, selections))
    }
    features.push(feature)
  }

  // background
  const bgSource = `background:${bg.id}`
  originEffects.push(...normalizeInput({
    skillProficiencies: bg.skillProficiencies,
    languages: draft.languages,
    source: bgSource,
    level,
  }))
  const backgroundToolEffects = normalizeInput({
    grants: {
      tools: [
        ...(bg.toolProficiency.id && !bg.toolProficiency.variant ? [bg.toolProficiency.id] : []),
        ...(draft.bgTool ? [draft.bgTool] : []),
      ],
    },
    source: bgSource,
    level,
  })
  if (!draft.useCustomFeat && !isLibraryFeat(draft.backgroundFeatId)) {
    const bgFeat = getFeat(draft.backgroundFeatId || bg.feat)
    const variant = !draft.backgroundFeatId && bgFeat.variants?.find((v) => v.id === bg.featChoice)
    const selections = featChoiceSelections(draft, bgFeat, `background:${bg.id}`)
    const chosen = selectedFeat(bgFeat, bgSource, selections)
    if (variant) chosen.name += ` (${variant.name})`
    features.push(chosen)
    addSpellGrants(bgFeat.grants, bgSource)
    featBenefitEffects.push(...resolvedFeatBenefitEffects(bgFeat, selections, {
      source: `feat:${bgFeat.id}`,
      level: 1,
      choiceId: bgFeat.id,
    }, featChoiceState(draft, bgSource), strictFeatChoices, onDiagnostic))
  }
  if (draft.useCustomFeat && !draft.backgroundFeatId && draft.customFeat) {
    const benefits = draft.customFeat.benefits ?? {}
    features.push({
      id: draft.customFeat.id,
      name: String(draft.customFeat.name ?? '').trim() || get(t)('customFeat.defaultName'),
      source: bgSource,
      description: draft.customFeat.description ?? '',
      customFeat: true,
      benefits,
    })
    customFeatEffectResult = collectFeatureEffects(draft.customFeat, level, bgSource, spellCatalog, onDiagnostic)
  }

  const originEffectsResult = applyEffectsWithDiagnostics(originEffects)
  skillSources = applySkillEffects(skillSources, originEffectsResult.patch.skillProfSources, onDiagnostic)

  // classe
  const classSource = `class:${cls.id}`
  const classSavingThrowEffects = normalizeInput({
    savingThrows: cls.savingThrows,
    source: classSource,
    level,
  })
  const classSavingThrowEffectsResult = applyEffectsWithDiagnostics(classSavingThrowEffects)
  let savingThrowProfs = applySavingThrowPatch(
    { savingThrowProfs: Object.fromEntries(ABILITY_IDS.map((id) => [id, false])) },
    classSavingThrowEffectsResult.patch.savingThrowProfs,
  ).savingThrowProfs
  const classSkillEffects = normalizeInput({
    skillProficiencies: draft.classSkills,
    source: classSource,
    level,
  })
  const classSkillEffectsResult = applyEffectsWithDiagnostics(classSkillEffects)
  skillSources = applySkillEffects(skillSources, classSkillEffectsResult.patch.skillProfSources, onDiagnostic)
  const expertiseFeature = progression.features.find((feature) => {
    const choice = findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice
    return choice?.type === 'expertise'
  })
  const expertiseEffects = normalizeInput({
    choice: { type: 'expertise' },
    selectedChoice: draft.expertise,
    source: expertiseFeature?.source ?? classSource,
    level,
    choiceId: expertiseFeature?.id,
  })
  const expertiseEffectsResult = applyEffectsWithDiagnostics(expertiseEffects)
  skillSources = applySkillEffects(skillSources, expertiseEffectsResult.patch.skillProfSources, onDiagnostic)
  const classProficiencyEffects = normalizeInput({
    toolProficiencies: [...cls.toolProficiencies, ...draft.toolChoices],
    weaponProficiencies: cls.weaponProficiencies,
    armorProficiencies: cls.armorProficiencies,
    source: classSource,
    level,
  })
  const proficiencyChoiceEffects = progression.proficiencyChoiceFeatures.flatMap((feature) => {
    const choice = findFeature(feature.id)?.choice ?? findSubclassFeature(feature.id)?.choice
    const pick = draft.profChoices[feature.id]
    if (choice?.type === 'skill' && Array.isArray(pick?.skills)) {
      return normalizeInput({
        choice,
        selectedChoice: pick.skills,
        source: feature.source,
        level: feature.level,
        choiceId: feature.id,
      })
    }
    if (choice?.type === 'skill' && pick?.skill) {
      return normalizeInput({
        choice,
        selectedChoice: pick.skill,
        source: feature.source,
        level: feature.level,
        choiceId: feature.id,
      })
    }
    if (choice?.type === 'proficiencies' && (pick?.skill || pick?.tool)) {
      return normalizeInput({
        choice,
        selectedChoice: pick,
        source: classSource,
        level,
        choiceId: feature.id,
      })
    }
    return []
  })
  const featureGrantEffects = progression.features.flatMap((feature) => {
    const { grants } = featureTraining(feature)
    if (!grants) return []
    return normalizeInput({
      grants,
      choiceId: feature.id,
      source: feature.source,
      level: feature.level,
    })
  })
  const classProficienciesEffectsResult = applyEffectsWithDiagnostics([
    ...backgroundToolEffects,
    ...classProficiencyEffects,
    ...proficiencyChoiceEffects,
    ...featureGrantEffects,
  ])
  skillSources = applySkillEffects(skillSources, classProficienciesEffectsResult.patch.skillProfSources, onDiagnostic)
  savingThrowProfs = applySavingThrowPatch(
    { savingThrowProfs },
    classProficienciesEffectsResult.patch.savingThrowProfs,
  ).savingThrowProfs
  let toolProficiencies = applyToolProficiencyPatch(
    { toolProficiencies: [] },
    classProficienciesEffectsResult.patch.toolProficiencies,
  ).toolProficiencies
  let weaponProficiencies = applyWeaponProficiencyPatch(
    { weaponProficiencies: [] },
    classProficienciesEffectsResult.patch.weaponProficiencies,
  ).weaponProficiencies
  let armorProficiencies = applyArmorProficiencyPatch(
    { armorProficiencies: [] },
    classProficienciesEffectsResult.patch.armorProficiencies,
  ).armorProficiencies
  const seen = new Set(features.map((f) => `${f.id}|${f.source}`))
  for (const f of progression.features) {
    const record = findFeature(f.id, f.classId) ?? findSubclassFeature(f.id)
    if (record?.choice?.type === 'abilityScoreImprovement' || f.id.startsWith('subclass_') || record?.choice?.category === 'epic_boon') continue
    const key = `${f.id}|${f.source}`
    if (seen.has(key)) continue
    seen.add(key)
    features.push({ id: f.id, name: f.name, source: f.source, level: f.level, description: record?.description ?? '' })
  }
  for (const [featureId, styleId] of Object.entries(draft.styles)) {
    featureChoices[featureId] = [...(featureChoices[featureId] ?? []), styleId]
  }
  if (progression.maneuverFeature && draft.maneuvers.length) featureChoices[progression.maneuverFeature.id] = [...draft.maneuvers]
  if (draft.boon) {
    const boon = getFeat(draft.boon)
    addSpellGrants(boon.grants, classSource)
    const selections = featChoiceSelections(draft, boon, `boon:${boon.id}`)
    featBenefitEffects.push(...resolvedFeatBenefitEffects(boon, selections, {
      source: `feat:${boon.id}`,
      level: 19,
      choiceId: boon.id,
    }, featChoiceState(draft, `boon:${boon.id}`), strictFeatChoices, onDiagnostic))
    features.push(selectedFeat(boon, classSource, selections, 19))
  }
  for (const level of progression.asiLevels) {
    const pick = draft.asi[level]
    if (pick?.choice !== 'feat' || !pick.feat) continue
    if (isLibraryFeat(pick.feat)) continue
    const feat = getFeat(pick.feat)
    addSpellGrants(feat.grants, classSource)
    const selections = featChoiceSelections(draft, feat, `asi:${level}:${feat.id}`)
    featBenefitEffects.push(...resolvedFeatBenefitEffects(feat, selections, {
      source: `feat:${feat.id}`,
      level,
      choiceId: feat.id,
    }, featChoiceState(draft, `asi:${level}:${feat.id}`), strictFeatChoices, onDiagnostic))
    features.push(selectedFeat(feat, classSource, selections, level))
  }

  if (customFeatEffectResult) {
    scores = applyAbilityEffects(scores, customFeatEffectResult.patch.abilities, onDiagnostic)
    skillSources = applySkillEffects(skillSources, customFeatEffectResult.patch.skillProfSources, onDiagnostic)
  }
  const featBenefitEffectResult = applyEffectsWithDiagnostics(featBenefitEffects)
  if (Object.keys(featBenefitEffectResult.patch.abilities ?? {}).length) {
    scores = applyAbilityEffects(scores, featBenefitEffectResult.patch.abilities, onDiagnostic)
  }
  skillSources = applySkillEffects(skillSources, featBenefitEffectResult.patch.skillProfSources, onDiagnostic)
  savingThrowProfs = applySavingThrowPatch({ savingThrowProfs }, featBenefitEffectResult.patch.savingThrowProfs).savingThrowProfs
  toolProficiencies = applyToolProficiencyPatch(
    { toolProficiencies },
    featBenefitEffectResult.patch.toolProficiencies,
  ).toolProficiencies
  weaponProficiencies = applyWeaponProficiencyPatch(
    { weaponProficiencies },
    featBenefitEffectResult.patch.weaponProficiencies,
  ).weaponProficiencies
  armorProficiencies = applyArmorProficiencyPatch(
    { armorProficiencies },
    featBenefitEffectResult.patch.armorProficiencies,
  ).armorProficiencies

  // PF e dadi vita
  const baseMaxHp = startingHp(draft, abilityMod(scores.con) + hpBonusPerLevel(draft))

  // equipaggiamento
  const equipment = startingEquipment(draft)
  const inventory = equipment.items.map(inventoryItem)
  autoEquip(inventory, scores, cls.id)
  const statisticPatch = {}
  for (const patch of [customFeatEffectResult?.patch.statistics, featBenefitEffectResult.patch.statistics]) {
    for (const [target, operations] of Object.entries(patch ?? {})) {
      statisticPatch[target] = [
        ...(statisticPatch[target] ?? []),
        ...(Array.isArray(operations) ? operations : [operations]),
      ]
    }
  }
  const statisticCharacter = applyEffectPatch({
    hp: { max: baseMaxHp },
    ac: calculateArmorClass(scores, cls.id, inventory.filter((i) => i.equipped))
      + (Object.values(draft.styles).includes('defense') &&
        inventory.some((item) => item.equipped && findItem(item.ref)?.kind === 'armor' && findItem(item.ref)?.category !== 'shields')
        ? 1
        : 0),
    speed,
    initiativeBonus: 0,
  }, { statistics: statisticPatch }, { level, onDiagnostic })
  const attacks = []
  const attackedWeapons = new Set()
  for (const item of inventory) {
    const weapon = item.ref ? getWeapon(item.ref) : null
    if (weapon && !attackedWeapons.has(weapon.id)) { attackedWeapons.add(weapon.id); attacks.push(attackFromWeapon(weapon, scores, isWeaponProficient(cls.id, weapon))) }
  }

  // incantesimi
  const spellReq = getSpellRequirements(draft)
  const backgroundSpells = getBackgroundSpellRequirements(draft)
    ? [...(draft.bgSpells?.cantrips ?? []), ...(draft.bgSpells?.spell ? [draft.bgSpells.spell] : [])]
    : []
  const chosen = [...draft.spells.cantrips, ...draft.spells.prepared, ...backgroundSpells]
  const backgroundSpellSet = new Set(backgroundSpells)
  const lineageTrait = speciesTraits(draft).find((trait) => ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(trait.id))
  const lineageOption = lineageTrait?.choice?.options.find(option => option.id === draft.speciesChoices[lineageTrait.id])
  const chosenLineageCantrip = lineageSpellChoice(lineageOption) && draft.speciesSpellChoices?.[lineageTrait.id]
  const lineageSpellSet = new Set(chosenLineageCantrip ? [chosenLineageCantrip] : [])
  const spellIds = [...new Set([...chosen, ...(chosenLineageCantrip ? [chosenLineageCantrip] : [])])]
  let spellList = spellIds.map((id) => spellCatalog.find((s) => s.id === id)).filter(Boolean).map((s) => {
    const spell = toCharacterSpell(s)
    if (lineageSpellSet.has(s.id)) return { ...spell, ability: draft.speciesSpellcastingAbility ?? '', source: `species:${species.id}` }
    if (backgroundSpellSet.has(s.id)) return { ...spell, source: `background:${bg.id}` }
    return spell
  })

  let languages = applyLanguageEffects(rules.languages.common, originEffectsResult.patch.languages, onDiagnostic)
  languages = applyLanguageEffects(languages, classProficienciesEffectsResult.patch.languages, onDiagnostic)
  languages = applyLanguageEffects(languages, featBenefitEffectResult.patch.languages, onDiagnostic)
  spellList = applySpellGrantEffects({
    effects: spellGrantEffects,
    spells: spellList,
    spellCatalog,
    onDiagnostic,
    additionalSpellPatch: [
      ...(customFeatEffectResult?.patch.spellcasting?.spells ?? []),
      ...(featBenefitEffectResult.patch.spellcasting?.spells ?? []),
    ],
    options: {
      speciesSource,
      speciesAbility: draft.speciesSpellcastingAbility,
    },
  })
  if (customFeatEffectResult) {
    languages = applyLanguageEffects(languages, customFeatEffectResult.patch.languages, onDiagnostic)
  }

  const character = applyLibraryFeats({
    name: draft.name.trim(),
    alignment: rules.alignments.find((a) => a.id === draft.alignment)?.name ?? '',
    speciesChoices: { ...draft.speciesChoices },
    speciesSpellChoices: { ...draft.speciesSpellChoices },
    speciesSpellcastingAbility: draft.speciesSpellcastingAbility,
    speciesId: species.id, backgroundId: bg.id, xp: rules.xpByLevel[level - 1] ?? 0,
    classes: [{ classId: cls.id, level, subclassId: draft.subclassId || '' }],
    abilities: scores,
    savingThrowProfs,
    skillProfSources: skillSources,
    hp: { current: statisticCharacter.hp.max, max: statisticCharacter.hp.max, temp: 0 },
    ac: statisticCharacter.ac, acMode: 'automatic',
    speed: statisticCharacter.speed,
    initiativeBonus: statisticCharacter.initiativeBonus, initiativeAddDex: true,
    hitDice: [{ classId: cls.id, die: cls.hitDie, total: level, current: level }],
    attacks, equipment: inventory,
    currency: { cp: 0, sp: 0, ep: 0, gp: equipment.gold, pp: 0 },
    spellcasting: { ability: spellReq?.ability ?? draft.speciesSpellcastingAbility ?? '', slots: {}, spells: spellList },
    features, featureChoices, abilityChoices: abilityChoices(draft, progression.asiLevels),
    armorProficiencies, weaponProficiencies,
    toolProficiencies, weaponMasteries: [...draft.masteries], languages,
  }, draft, strictFeatChoices)
  // Manual HP is the final total, including Constitution and all feat bonuses.
  if (hpMethod(draft) === 'manual' && !hpIssue(draft)) {
    character.hp = { current: draft.hpTotal, max: draft.hpTotal, temp: 0 }
  }
  return character
}


// ---------------------------------------------------------------- completamento automatico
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
    const others = ABILITY_IDS.filter((a) => a !== main)
    for (const level of req.asiLevels) d.asi[level] ??= { mode: 'plus2', a: main }
    if (req.epicBoon && !d.boon) d.boon = EPIC_BOONS[0].id
    if (!req.levelUp && !d.multiclass && (!d.equipment || !cls.startingEquipment.some((o) => o.id === d.equipment))) d.equipment = 'a'
    d.standard = Object.keys(d.standard).length ? d.standard : suggestedScores(cls.id)
    void others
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
