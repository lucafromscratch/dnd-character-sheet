// Skill ranks, spells and features already carry sources. For the flattened
// fields keep only the grants actually applied, including duplicate grants
// shared between classes. Never save a draft, a rules record or a whole sheet.
import { baseId } from './data/sourceIndex.js'
import { getClass, getSubclass } from './dataAccess.js'
import { buildClassProgression } from './characterProgression.js'
import { featureTraining } from './proficiencyOverlaps.js'
import { normalizeEffectsInput } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { getSpellRequirements } from './creationSpells.js'
import { abilityMod } from './dndCalc.js'
import { languagesOf } from './proficiencies.js'

export const trainingFields = ['toolProficiencies', 'armorProficiencies', 'weaponProficiencies', 'savingThrowProfs']
export const sameClass = (a, b) => !!a && !!b && baseId(a) === baseId(b)

export function classSource(entry, source) {
  if (source?.startsWith('class:')) return sameClass(source.slice(6), entry.classId)
  if (!source?.startsWith('subclass:')) return false
  const id = source.slice(9)
  return sameClass(id, entry.subclassId) || sameClass(getSubclass(id)?.classId, entry.classId)
}

function add(row, field, value) {
  const values = row[field] ??= []
  if (!values.includes(value)) values.push(value)
}

function collectTraining(patches, accept) {
  for (const patch of patches) {
    for (const field of trainingFields) {
      for (const [value, grants] of Object.entries(patch[field] ?? {})) {
        for (const grant of [grants].flat()) accept(field, value, grant.source)
      }
    }
    for (const grant of patch.languages ?? []) accept('languages', grant.value.trim(), grant.source)
  }
}

// Old saves did not record optional picks or HP rolls. Recover fixed grants
// and explicit ability choices only, without guessing from inventory order.
function legacyGrants(c, entry, index) {
  const row = { classId: entry.classId, legacy: true, multiclass: index > 0 }
  const cls = getClass(entry.classId)
  if (cls) {
    row.armorProficiencies = [...(index ? cls.multiclass.armor ?? [] : cls.armorProficiencies)]
    row.weaponProficiencies = [...(index ? cls.multiclass.weapons ?? [] : cls.weaponProficiencies)]
    row.toolProficiencies = [...(index ? cls.multiclass.tools ?? [] : cls.toolProficiencies)]
    row.savingThrowProfs = index ? [] : [...cls.savingThrows]
    for (const f of buildClassProgression(entry).features) {
      const { grants } = featureTraining(f)
      if (!grants) continue
      const { patch } = applyEffects(normalizeEffectsInput({ grants, source: f.source, level: f.level }))
      collectTraining([patch], (field, value) => add(row, field, value))
    }
    row.castingAbility = getSpellRequirements(entry)?.ability
  }
  row.abilities = {}
  for (const choice of c.abilityChoices ?? []) {
    if (!sameClass(choice.classId, entry.classId)) continue
    for (const [id, value] of Object.entries(choice.bonuses ?? {})) {
      row.abilities[id] = (row.abilities[id] ?? 0) + value
    }
  }
  return row
}

export function grantsFor(c) {
  return c.classes.map((entry, index) => c.classGrants?.find(row => sameClass(row.classId, entry.classId))
    ?? legacyGrants(c, entry, index))
}

function valuesOnSheet(c, field) {
  if (field === 'languages') return languagesOf(c.languages)
  if (field === 'savingThrowProfs') return Object.keys(c.savingThrowProfs).filter(id => c.savingThrowProfs[id])
  return c[field] ?? []
}

export function ownsGrant(row, field, value) {
  return field === 'languages'
    ? row.languages?.some(name => name.toLowerCase() === value.toLowerCase())
    : row[field]?.includes(value)
}

export function recordClassGrants(previous, next, draft, {
  patches, baseScores, hp, chosenSpells = [], choices,
}) {
  const rows = previous ? grantsFor(previous) : []
  const entry = next.classes.find(c => sameClass(c.classId, draft.classId))
  const old = rows.find(row => sameClass(row.classId, entry.classId))
  const row = old ? structuredClone(old) : { classId: entry.classId, multiclass: !!draft.multiclass }
  const classFeats = new Set(next.features.filter(f => classSource(entry, f.source)).map(f => 'feat:' + f.id))
  const independent = {}
  const earned = {}
  collectTraining(patches, (field, value, source) => {
    const owned = classSource(entry, source) || classFeats.has(source)
    add(owned ? earned : independent, field, value)
  })
  earned.weaponMasteries = draft.masteries
  for (const [field, values] of Object.entries(earned)) {
    if (previous) {
      for (const value of valuesOnSheet(previous, field)) {
        const fromFeat = previous.features.some(f => f.acquired && ownsGrant(f.acquired, field, value))
        if (!fromFeat && !rows.some(r => ownsGrant(r, field, value))) add(independent, field, value)
      }
    }
    for (const value of values) {
      if (!ownsGrant(independent, field, value)) add(row, field, value)
    }
  }
  for (const [id, values] of Object.entries(choices)) {
    const extra = values.slice(previous?.featureChoices[id]?.length ?? 0)
    if (extra.length) {
      row.choices ??= {}
      row.choices[id] = [...(row.choices[id] ?? []), ...extra]
    }
  }
  for (const [id, score] of Object.entries(next.abilities)) {
    const delta = score - baseScores[id]
    if (delta) {
      row.abilities ??= {}
      row.abilities[id] = (row.abilities[id] ?? 0) + delta
    }
  }
  // Store the actual die contribution independently of later changes to CON.
  if (hp != null && (!old || old.hpBase != null)) {
    row.hpBase = (row.hpBase ?? 0) + hp - (previous ? abilityMod(baseScores.con) : abilityMod(next.abilities.con) * entry.level)
  }
  if (next.spellcasting.ability && !previous?.spellcasting.ability && getSpellRequirements(entry)) {
    row.castingAbility = next.spellcasting.ability
  }
  for (const spell of next.spellcasting.spells) {
    if (chosenSpells.includes(spell.catalogId)) add(row, 'spellIds', spell.id)
    if (!spell.source || !previous) continue
    const original = previous.spellcasting.spells.find(s => s.id === spell.id)
    if (!original || original.source === spell.source) continue
    if ((!original.source && !rows.some(r => r.spellIds?.includes(spell.id))) ||
        rows.some(r => r.manualSpells?.includes(spell.id))) {
      add(row, 'manualSpells', spell.id)
    }
  }
  return old ? rows.map(r => r === old ? row : r) : [...rows, row]
}
