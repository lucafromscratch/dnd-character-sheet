import { getBackground, getClass, getSpecies, getSubclass, getTrait } from './dataAccess.js'
import { getProgression } from './creationDraft.js'
import { baseId } from './data/sourceIndex.js'
import { classSource, grantsFor, ownsGrant, sameClass, trainingFields } from './classGrants.js'
import { languagesOf } from './proficiencies.js'
import { getCharacterResourcePools, getFeatureClassLevel } from './resources.js'
import { getSpellSlotTotals, getSpellcastingAbility } from './spellcasting.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { abilityMod, totalLevel } from './dndCalc.js'
import { applyEffects } from './effects.js'
import { applyStatisticPatch } from './effectPatch.js'
import { ownedStatisticEffects } from './levelFeatures.js'
import { setMaxHitPoints } from './health.js'
import { refreshAttackTraining } from './creationTraining.js'

// Spells and skills from a feat refer to the feat, not to the class which
// awarded it. A repeated feat still has an owner until its last source goes.
function sourceFilter(entry, removed, kept) {
  const dropped = new Set(removed.map(f => f.id).filter(Boolean))
  for (const f of kept) dropped.delete(f.id)
  return source => classSource(entry, source) || dropped.has(source) ||
    (source?.startsWith('feat:') && dropped.has(source.slice(5)))
}

function remainingChoices(c, row, ownedBy) {
  const choices = { ...c.featureChoices }
  for (const [id, picks] of Object.entries(row.choices ?? {})) {
    if (!choices[id]) continue
    const values = [...choices[id]]
    for (const pick of picks) {
      const i = values.indexOf(pick)
      if (i !== -1) values.splice(i, 1)
    }
    if (values.length) choices[id] = values
    else delete choices[id]
  }
  if (!row.legacy) return choices
  // In older saves the order of the features recorded the acquisition
  // order, which can differ from the order of the classes.
  const grants = [...c.features, ...c.classes.flatMap(cl => getProgression(cl)?.features ?? [])]
  for (const [id, values] of Object.entries(choices)) {
    const sources = [...new Set(grants
      .filter(f => baseId(f.id) === baseId(id) && f.source && !f.custom && !f.customFeat)
      .map(f => f.source))]
    if (!sources.some(ownedBy)) continue
    if (sources.every(ownedBy)) delete choices[id]
    else if (values.length === sources.length) choices[id] = values.filter((_, i) => !ownedBy(sources[i]))
  }
  return choices
}

const customTraining = {
  toolProficiencies: 'tools', armorProficiencies: 'armor', weaponProficiencies: 'weapons', languages: 'languages',
}

function remainingTraining(c, row, others, removed, kept, ownedBy) {
  const skillProfSources = {}
  for (const [skill, sources] of Object.entries(c.skillProfSources)) {
    const remaining = sources.filter(s => !ownedBy(s.source))
    if (remaining.length) skillProfSources[skill] = remaining
  }
  const patch = { skillProfSources, savingThrowProfs: { ...c.savingThrowProfs } }
  const background = getBackground(c.backgroundId)?.toolProficiency
  function retain(field, value) {
    if (!ownsGrant(row, field, value) && !removed.some(f => f.acquired && ownsGrant(f.acquired, field, value))) return true
    if (others.some(other => ownsGrant(other, field, value))) return true
    if (field === 'toolProficiencies' && background?.id === value) return true
    const key = customTraining[field]
    return !!key && kept.some(f => f.customFeat && ownsGrant(f.benefits ?? {}, key, value))
  }
  for (const field of [...trainingFields, 'weaponMasteries']) {
    if (field === 'savingThrowProfs') {
      for (const key of Object.keys(patch.savingThrowProfs)) {
        if (!retain(field, key)) patch.savingThrowProfs[key] = false
      }
    } else patch[field] = c[field].filter(id => retain(field, id))
  }
  const languages = languagesOf(c.languages)
  const next = languages.filter(value => retain('languages', value))
  patch.languages = next.length === languages.length ? c.languages : next.join(', ')
  return patch
}

function remainingResources(c, next, removed, ownedBy) {
  const pools = new Map(getCharacterResourcePools(next).map(pool => [pool.id, pool.total]))
  const lost = new Set(removed.flatMap(f => [f.id, f.resourceId]).filter(Boolean))
  for (const f of next.features) {
    lost.delete(f.id)
    lost.delete(f.resourceId)
  }
  const resources = {}
  for (const [key, resource] of Object.entries(c.resources ?? {})) {
    const limit = pools.get(key)
    const lostOwner = !resource.source && getFeatureClassLevel(c, key) && !getFeatureClassLevel(next, key)
      && !next.features.some(f => f.id === key)
    if (limit == null && (lost.has(key) || ownedBy(resource.source) || ownedBy(key) || lostOwner)) continue
    resources[key] = boundedUses(resource, limit)
  }
  return resources
}

function boundedUses(row, limit) {
  if (limit == null) return row
  const next = { ...row }
  if (row.total != null) next.total = Math.min(row.total, limit)
  if (row.used != null) next.used = Math.min(row.used, next.total ?? limit)
  return next
}

// Species benefits unlock at the combined level. A spell can have both a
// species source and a class or feat source on a single row.
function lostLineage(c, level) {
  const lost = new Set()
  for (const id of getSpecies(c.speciesId)?.traits ?? []) {
    const trait = getTrait(id)
    const option = trait?.choice?.options?.find?.(o => o.id === c.speciesChoices[id])
    for (const grants of [trait?.grants, option?.grants]) {
      if (!Array.isArray(grants)) continue
      for (const g of grants) if (g.spell && (g.level ?? trait.level ?? 1) > level) lost.add(g.spell)
    }
  }
  return lost
}

function remainingSpells(c, next, row, ownedBy) {
  const casting = c.spellcasting
  const lineage = lostLineage(c, totalLevel(next))
  const spells = casting.spells.flatMap(spell => {
    const sources = spell.source?.split('|') ?? []
    const remaining = sources.filter(source => !ownedBy(source) &&
      !(source === 'species:' + c.speciesId && lineage.has(spell.catalogId)))
    const selected = row.spellIds?.includes(spell.id)
    if (!selected && sources.length === remaining.length) return [spell]
    if (remaining.length) return [{ ...spell, source: remaining.join('|') }]
    if (row.manualSpells?.includes(spell.id) ||
        next.classGrants.some(r => r.spellIds?.includes(spell.id) || r.manualSpells?.includes(spell.id))) {
      const { source, ...manual } = spell
      return [manual]
    }
    return []
  })
  let ability = casting.ability
  if (ability && ability === row.castingAbility) {
    ability = getSpellcastingAbility({ classes: next.classes }) || c.speciesSpellcastingAbility || ''
    const holder = ability && next.classGrants.find((_, i) => {
      const entry = next.classes[i]
      return getSpellcastingAbility({ classes: [entry] }) === ability
    })
    if (holder) holder.castingAbility = ability
  }
  const known = next.classes.every(cl => getClass(cl.classId) && (!cl.subclassId || getSubclass(cl.subclassId)))
  const slots = {}
  const totals = getSpellSlotTotals(next.classes)
  for (const [key, slot] of Object.entries(casting.slots)) {
    const limit = key === 'pact' ? totals.pact?.count : totals.slots[key - 1]
    if (!known || limit) slots[key] = known ? boundedUses(slot, limit) : slot
  }
  return { ...casting, ability, spells, slots }
}

function statisticBonuses(c) {
  const level = totalLevel(c)
  const base = { hp: { max: 0 }, speed: 0, initiativeBonus: 0, ac: 0 }
  if (!level) return base
  const { patch } = applyEffects(ownedStatisticEffects(c.features))
  return applyStatisticPatch(base, patch.statistics, { level })
}

function remainingStats(c, next, row) {
  const before = statisticBonuses(c)
  const after = statisticBonuses(next)
  const stats = {
    speed: Math.max(0, c.speed + after.speed - before.speed),
    initiativeBonus: c.initiativeBonus + after.initiativeBonus - before.initiativeBonus,
    ac: c.acMode === 'automatic' ? calculateCharacterArmorClass(next) : c.ac,
  }
  // Leave the unrecorded part of an older sheet intact. Only subtract a
  // known contribution when the pre-removal maximum is still consistent.
  if (!next.classes.length || row.hpBase == null) return stats
  const bonus = (character, effects) => totalLevel(character) * abilityMod(character.abilities.con) + effects.hp.max
  const base = c.hp.max - row.hpBase - bonus(c, before)
  const recorded = next.classGrants.every(r => r.hpBase != null) &&
    base === next.classGrants.reduce((sum, r) => sum + r.hpBase, 0)
  if (recorded || row.hpAfter === c.hp.max) {
    Object.assign(stats, setMaxHitPoints(c, base + bonus(next, after)))
    for (const other of next.classGrants) {
      if (stats.hp && other.hpAfter === c.hp.max) other.hpAfter = stats.hp.max
    }
  }
  return stats
}

export function removeClassPatch(c, classId) {
  const entry = c.classes.find(cl => sameClass(cl.classId, classId))
  if (!entry) return {}
  const rows = grantsFor(c)
  const row = rows[c.classes.indexOf(entry)]
  const classes = c.classes.filter(cl => cl !== entry)
  const classGrants = rows.filter(r => r !== row).map(r => ({ ...r }))
  const level = totalLevel({ classes })
  const features = c.features.filter(f => !classSource(entry, f.source) &&
    !(f.source === 'species:' + c.speciesId && (getTrait(f.id)?.level ?? f.level ?? 1) > Math.max(1, level)))
  const removed = c.features.filter(f => !features.includes(f))
  const ownedBy = sourceFilter(entry, removed, features)
  const abilities = { ...c.abilities }
  for (const [id, delta] of Object.entries(row.abilities ?? {})) {
    if (Object.hasOwn(abilities, id)) abilities[id] = Math.max(0, abilities[id] - delta)
  }
  for (const f of removed) {
    const key = f.benefits?.ability
    if (f.acquired?.increase && Object.hasOwn(abilities, key)) abilities[key] = Math.max(0, abilities[key] - f.acquired.increase)
  }
  const patch = {
    classes, classGrants, features, abilities,
    hitDice: c.hitDice.filter(d => !sameClass(d.classId, classId)),
    featureChoices: remainingChoices(c, row, ownedBy),
    abilityChoices: (c.abilityChoices ?? []).filter(choice => !sameClass(choice.classId, classId)),
    ...remainingTraining(c, row, classGrants, removed, features, ownedBy),
  }
  const next = { ...c, ...patch }
  patch.attacks = refreshAttackTraining(next)
  patch.resources = remainingResources(c, next, removed, ownedBy)
  patch.spellcasting = remainingSpells(c, next, row, ownedBy)
  if (c.concentration?.id && c.spellcasting.spells.some(s => s.id === c.concentration.id) &&
      !patch.spellcasting.spells.some(s => s.id === c.concentration.id)) patch.concentration = null
  return { ...patch, ...remainingStats(c, next, row) }
}
