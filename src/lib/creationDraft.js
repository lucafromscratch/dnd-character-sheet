// Modello della bozza e regole condivise tra creazione e avanzamento.
import {
  RULES as rules, SKILLS, WEAPONS, TOOLS, ORIGIN_FEATS, FEATS, getClass, getSpecies, getBackground,
  getSubclass, getTrait, getFeat, getSubclassSpellEntry,
} from './dataAccess.js'
import { acquireFeat, draftFeat, isLibraryFeat, libraryOptions } from './libraryFeats.js'
import { hpMethod } from './creationHp.js'
import { createCustomFeat } from './customFeat.js'
import { buildClassProgression } from './characterProgression.js'
import { fixedProficiencies } from './proficiencyOverlaps.js'
import { getMaxSpellLevel } from './spellcasting.js'
import { FeatChoiceError, normalizeEffectsInput, resolveFeatBenefits } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyEffectPatch } from './effectPatch.js'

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

export const applyAbilityEffects = (scores, patch, onDiagnostic) => {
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

export const speciesTraits = (draft) => {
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

export const selectedFeatChoiceEntries = (draft) => {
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

export function trainedWithWeapon(c, weapon) {
  return c.weaponProficiencies.includes(weapon.category) || c.weaponProficiencies.includes(weapon.id)
    || c.classes.some(cl => isWeaponProficient(cl.classId, weapon))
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
