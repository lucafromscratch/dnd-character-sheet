import { RULES as rules, ORIGIN_FEATS, getSpecies, getBackground, getTrait, getFeat } from './dataAccess.js'
import { draftFeat, isLibraryFeat, libraryOptions } from './libraryFeats.js'
import { createCustomFeat } from './customFeat.js'
import { buildClassProgression } from './characterProgression.js'

// `fromLevel` > 1 indica un avanzamento di livello (solo le scelte nuove); `multiclass` un primo livello in una classe aggiuntiva.
export const getProgression = (draft) =>
  draft.classId ? buildClassProgression({ classId: draft.classId, level: draft.level, subclassId: draft.subclassId }, draft.fromLevel ?? 1) : null

export const speciesTraits = (draft) => {
  const species = getSpecies(draft.speciesId)
  return (species?.traits ?? []).map(getTrait).filter((t) => !t.level || t.level <= draft.level)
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
