import { SKILLS, WEAPONS, TOOLS, getClass, getBackground, getWeapon } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { fixedProficiencies } from './proficiencyOverlaps.js'
import {
  getProgression, speciesTraits, featChoiceSelections, selectedFeatChoiceEntries,
} from './creationChoices.js'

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
    || c.classes.some(cl => {
      const secondary = c.classGrants?.some(row => row.multiclass && baseId(row.classId) === baseId(cl.classId))
      return secondary ? getClass(cl.classId)?.multiclass?.weapons?.includes(weapon.category)
        : isWeaponProficient(cl.classId, weapon)
    })
}

export function refreshAttackTraining(c) {
  return c.attacks.map(attack => {
    const weapon = attack.automaticProficiency && getWeapon(attack.weaponId)
    if (!weapon) return attack
    const proficient = trainedWithWeapon(c, weapon)
    return proficient === attack.proficient ? attack : { ...attack, proficient }
  })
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
