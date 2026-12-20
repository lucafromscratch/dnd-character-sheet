// Adapt reusable templates to the same choice controls and validation as book feats.
// No character selections, IDs of owned resources or spent uses belong to homebrew.json.
import { ABILITIES, SKILLS, RULES, TOOLS, SPELLS, getFeat, getClass, getBackground, findSpell } from './dataAccess.js'
import { abilityMod, totalLevel } from './dndCalc.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { FeatChoiceError, normalizeEffectsInput, resolveFeatBenefits } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyEffectPatch } from './effectPatch.js'
import { applySpellGrantEffects } from './spellGrants.js'
import { customReference } from './catalogChoices.js'
import { linkCustom } from './customContent.js'

const fields = {
  skill: 'skills', expertise: 'expertise', language: 'languages', tool: 'tools',
  ability: 'ability', weapon: 'weapons', armor: 'armor', cantrip: 'cantrips', spell: 'spells',
}
const skills = SKILLS.map(row => row.id)
const catalog = {
  skill: skills, expertise: skills, ability: ABILITIES.map(row => row.id),
  tool: TOOLS.flatMap(tool => tool.variants?.length ? tool.variants.map(v => tool.id + ':' + v.id) : [tool.id]),
  language: [...RULES.languages.standard, ...RULES.languages.rare],
  weapon: ['simple', 'martial', 'improvised'], armor: ['light', 'medium', 'heavy', 'shields'],
  cantrip: SPELLS.filter(s => !s.level).map(s => s.id), spell: SPELLS.filter(s => s.level === 1).map(s => s.id),
}
const values = v => [v].flat().filter(Boolean)
const languages = text => (text ?? '').split(',').map(s => s.trim()).filter(Boolean)
const namespaced = model => 'homebrew/' + model.id
export const isLibraryFeat = id => typeof id === 'string' && id.startsWith('homebrew/')
export const featOption = feat => feat.model
  ? { value: feat.id, label: feat.name, reference: customReference('feats', feat.model), disabled: feat.assigned }
  : { value: feat.id, label: feat.name, reference: { type: 'feat', id: feat.id } }

export function libraryFeat(model, known = {}) {
  const b = model.benefits
  const choices = (model.choices ?? []).map(({ type, count, options }) => {
    const field = fields[type]
    const forbidden = [...values(b[field]), ...values(known[field])]
    if (type === 'language') forbidden.push(RULES.languages.common)
    const excluded = new Set(forbidden.map(s => s.toLowerCase()))
    const permitted = catalog[type].filter(id => !excluded.has(id.toLowerCase()) &&
      (options === 'any' || options.includes(id)) &&
      (!b.spellList || !['spell', 'cantrip'].includes(type) || findSpell(id)?.classes.includes(b.spellList)))
    return {
      id: type, type: type === 'cantrip' ? 'spell' : type, count, options: permitted,
      ...(type === 'cantrip' && { level: 0 }), ...(type === 'spell' && { level: 1 }),
    }
  })
  // Skill grants inform the expertise prerequisite, including grants in this same feat.
  const benefits = [{ type: 'skillProficiency', values: b.skills ?? [] }]
  if (choices.some(c => c.id === 'skill')) benefits.push({ type: 'skillProficiency', choice: 'skill' })
  return { ...model, id: namespaced(model), category: model.category ?? 'origin', model, choices, benefits }
}

export function sheetKnowledge(c) {
  return {
    skills: Object.keys(c.skillProfSources ?? {}).filter(k => c.skillProfSources[k].length),
    expertise: Object.keys(c.skillProfSources ?? {}).filter(k => c.skillProfSources[k].some(s => s.level === 2)),
    languages: languages(c.languages), tools: c.toolProficiencies, weapons: c.weaponProficiencies,
    armor: c.armorProficiencies, feats: c.features.map(f => f.id),
  }
}

function assignedFeats(draft) {
  return [
    [draft.backgroundFeatId || (!draft.useCustomFeat && getBackground(draft.backgroundId)?.feat), 'background:' + draft.backgroundId],
    ...Object.entries(draft.speciesChoices).map(([key, choice]) => [choice, 'species:' + key]),
    ...Object.entries(draft.asi).filter(([, pick]) => pick.choice === 'feat')
      .map(([level, pick]) => [pick.feat, 'asi:' + level + ':' + pick.feat]),
  ].filter(([choice]) => typeof choice === 'string' && choice)
}

export function draftFeat(draft, id) {
  if (!isLibraryFeat(id)) return getFeat(id)
  const model = draft.libraryFeats?.find(row => namespaced(row) === id)
  if (!model) throw new FeatChoiceError('Talento assente dalla libreria Homebrew')
  const known = structuredClone(draft.knownBenefits ?? {})
  const cls = getClass(draft.classId)
  const tool = getBackground(draft.backgroundId)?.toolProficiency
  const include = (key, extra) => { known[key] = [...(known[key] ?? []), ...values(extra)] }
  include('languages', draft.languages)
  include('tools', cls?.toolProficiencies)
  include('weapons', cls?.weaponProficiencies)
  include('armor', cls?.armorProficiencies)
  include('tools', [...draft.toolChoices, draft.bgTool, !tool?.variant && tool?.id, ...Object.values(draft.profChoices).map(p => p.tool)])
  const assigned = assignedFeats(draft)
  for (const [other, key] of assigned) {
    if (other === id) continue
    if (!isLibraryFeat(other)) {
      const official = getFeat(other)
      const picks = draft.featChoices[key] ?? draft.featChoices[other] ?? {}
      for (const choice of official.choices ?? []) {
        for (const value of values(picks[choice.id])) {
          if (choice.type === 'skillOrTool') {
            if (value.startsWith('skill:')) include('skills', value.slice(6))
            if (value.startsWith('tool:')) include('tools', value.slice(5))
          } else if (['skill', 'language', 'tool', 'expertise'].includes(choice.type)) {
            include(fields[choice.type], value)
          }
        }
      }
      continue
    }
    const fixed = draft.libraryFeats.find(row => namespaced(row) === other)?.benefits
    for (const [type, field] of Object.entries(fields)) {
      if (type === 'ability') continue
      include(field, fixed?.[field])
      include(field, draft.featChoices[key]?.[type])
    }
  }
  return { ...libraryFeat(model, known), assigned: assigned.some(([choice]) => choice === id) }
}

export function libraryOptions(draft, originOnly = false) {
  return (draft.libraryFeats ?? [])
    .filter(model => !originOnly || model.category !== 'general')
    .filter(model => !draft.knownBenefits?.feats?.includes(namespaced(model)))
    .map(model => draftFeat(draft, namespaced(model)))
}

export function chosenBenefits(feat, selections, state) {
  resolveFeatBenefits(feat, { ...selections, ...state })
  const benefits = structuredClone(feat.model.benefits)
  for (const { id } of feat.choices) {
    const field = fields[id]
    const picks = values(selections[id])
    benefits[field] = field === 'ability' ? picks[0] : [...(benefits[field] ?? []), ...picks]
  }
  return benefits
}

const training = ['toolProficiencies', 'weaponProficiencies', 'armorProficiencies']

// Shared by the wizard, level-up and the live sheet. Save the actual increments
// so later edits can be undone without subtracting grants already present.
export function acquireFeat(c, model, selections, source = '', level = totalLevel(c)) {
  const known = sheetKnowledge(c)
  const feat = libraryFeat(model, known)
  if (known.feats.includes(feat.id)) throw new FeatChoiceError('Talento già acquisito')
  const benefits = chosenBenefits(feat, selections, { skillProficiencies: known.skills, skillExpertise: known.expertise })
  const effects = normalizeEffectsInput({
    source: feat.id, level, benefits, toolProficiencies: benefits.tools,
    armorProficiencies: benefits.armor, weaponProficiencies: benefits.weapons,
  })
  const { spellcasting, ...patch } = applyEffects(effects).patch
  const next = applyEffectPatch(c, patch)
  if (spellcasting) {
    for (const grant of spellcasting.spells) {
      if (benefits.spellAbility) grant.ability = benefits.spellAbility
      if (benefits.spellList) grant.spellList = benefits.spellList
    }
    next.spellcasting = { ...c.spellcasting, spells: applySpellGrantEffects({
      effects: [], spells: c.spellcasting.spells, spellCatalog: SPELLS, additionalSpellPatch: spellcasting.spells,
    }) }
  }
  const acquired = {
    template: structuredClone(model.benefits),
    selections: Object.fromEntries(feat.choices.map(({ id }) => [id, structuredClone(selections[id])])),
    languages: languages(next.languages).filter(l => !languages(c.languages).includes(l)),
    spells: next.spellcasting.spells.filter(s => !c.spellcasting.spells.some(old => old.id === s.id)).map(s => s.id),
  }
  for (const key of training) acquired[key] = next[key].filter(id => !c[key].includes(id))
  if (benefits.ability) acquired.increase = next.abilities[benefits.ability] - c.abilities[benefits.ability]
  next.features = [...c.features, linkCustom({
    ...model, id: feat.id, source, level, customFeat: true, acquired, benefits,
  }, 'feats', model)]
  return adjustVitals(c, next)
}

function adjustVitals(c, next) {
  const delta = totalLevel(c) * (abilityMod(next.abilities.con) - abilityMod(c.abilities.con))
  if (delta) {
    const max = Math.max(1, c.hp.max + delta)
    const current = c.hp.current ? Math.min(max, Math.max(1, c.hp.current + delta)) : 0
    next.hp = { ...c.hp, max, current }
  }
  if (c.acMode === 'automatic') next.ac = calculateCharacterArmorClass(next)
  return next
}

export function revokeFeat(c, entry) {
  const { acquired, id, benefits } = entry
  const next = { ...c, features: c.features.filter(f => f.id !== id), skillProfSources: {} }
  for (const [skill, sources] of Object.entries(c.skillProfSources)) {
    const kept = sources.filter(s => s.source !== id)
    if (kept.length) next.skillProfSources[skill] = kept
  }
  next.languages = languages(c.languages).filter(l => !acquired.languages.includes(l)).join(', ')
  for (const key of training) next[key] = c[key].filter(value => !acquired[key].includes(value))
  if (acquired.increase) next.abilities = { ...c.abilities, [benefits.ability]: Math.max(1, c.abilities[benefits.ability] - acquired.increase) }
  next.spellcasting = { ...c.spellcasting, spells: c.spellcasting.spells.flatMap(spell => {
    const sources = spell.source?.split('|') ?? []
    if (!sources.includes(id)) return [spell]
    const rest = sources.filter(s => s !== id)
    return !rest.length && acquired.spells.includes(spell.id) ? [] : [{ ...spell, source: rest.join('|') }]
  }) }
  return adjustVitals(c, next)
}

// Older wizard feats have no template. Offer a conversion only when the old
// grants can be attributed to that one feature, and require explicit acceptance.
export function previousFeat(c, model) {
  const match = c.features.find(f => f.customFeat && !f.customRef && f.source?.startsWith('background:') &&
    f.name.trim().toLowerCase() === model.name.trim().toLowerCase())
  const b = match?.benefits
  if (!b || b.ability || ['armor', 'tools', 'weapons', 'cantrips', 'spells', 'expertise'].some(k => b[k]?.length)) return
  if (!b.skills?.length || !b.languages?.length ||
      !b.skills.every(id => c.skillProfSources[id]?.some(s => s.source === match.id))) return
  const types = ['skill', 'language']
  if (model.choices?.some(choice => !types.includes(choice.type))) return
  const picks = {}
  for (const type of types) {
    const saved = b[fields[type]]
    const fixed = model.benefits[fields[type]] ?? []
    if (!fixed.every(id => saved.includes(id))) return
    const chosen = saved.filter(id => !fixed.includes(id))
    const count = model.choices?.find(choice => choice.type === type)?.count ?? 0
    if (chosen.length !== count) return
    if (count) picks[type] = count === 1 ? chosen[0] : chosen
  }
  const acquired = { selections: picks, languages: b.languages, spells: [] }
  for (const key of training) acquired[key] = []
  return { ...match, acquired }
}

export function changeFeat(c, model, selections, previous) {
  const base = previous ? revokeFeat(c, previous) : c
  const updated = acquireFeat(base, model, selections, previous?.source, previous?.level)
  // Replacing a feat is one operation. An intermediate drop in Constitution
  // must not heal a wounded character when the original score is restored.
  if (previous) {
    updated.hp = c.hp
    adjustVitals(c, updated)
  }
  if (previous && previous.id !== namespaced(model) && c.resources[previous.id]) {
    const resources = { ...c.resources }
    resources[namespaced(model)] = resources[previous.id]
    delete resources[previous.id]
    updated.resources = resources
  }
  return updated
}
