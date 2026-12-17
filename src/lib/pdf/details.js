import { format, toolName } from '../../i18n/index.js'
import { attackMastery, attackWeapon, propertyEntries } from '../attackDetails.js'
import { characterLabel } from '../characterCatalog.js'
import { getRecord, getWeapon } from '../dataAccess.js'
import { formatDistance } from '../distance.js'
import { clean, join } from './layout.js'
import { spellComponents } from './spells.js'

function pickLabel(c, type, value) {
  if (type === 'skillOrTool') {
    const colon = value.indexOf(':')
    return colon > 0 ? pickLabel(c, value.slice(0, colon), value.slice(colon + 1)) : value
  }
  if (type === 'tool') return toolName(value)
  const group = {
    skill: 'skills', expertise: 'skills', ability: 'abilities', savingThrow: 'abilities',
    spellList: 'classes', spell: 'spells',
  }[type]
  return group ? characterLabel(c, group, value) : value
}

function chosenOptions(c, f) {
  if (!f.id) return []
  if (Array.isArray(f.picks) && f.picks.length) {
    return f.picks.flatMap(pick => (Array.isArray(pick?.values) ? pick.values : [])
      .filter(value => typeof value === 'string')
      .map(value => pickLabel(c, pick.type, value))
      .filter(label => !f.name.includes('(' + label + ')')))
  }
  // Older saves retain the grants but not the original feat selections.
  const skills = Object.entries(c.skillProfSources).filter(([, grants]) => Array.isArray(grants) && grants.some(grant =>
    grant.source === 'feat:' + f.id || (f.expertise && grant.source === f.source && grant.level === 2)))
  const spells = c.spellcasting.spells.filter(spell => clean(spell.source).split('|').includes('feat:' + f.id))
  return [...skills.map(([id]) => characterLabel(c, 'skills', id)), ...spells.map(spell => spell.name)]
}

function characterSections(c, summary, tr) {
  const sections = []
  function add(level, title, entries) {
    if (!entries.length) return
    const heading = level ? join(format(tr('reference.level'), { level }), title) : title
    sections.push({ level, heading, entries })
  }

  function detail(f, source) {
    const metadata = [source, f.uses && join(tr('features.usesPool'), f.uses)]
    const selected = chosenOptions(c, f)
    if (selected.length) metadata.push(join(f.expertise ? tr('printPdf.currentExpertise') : '', selected.join(', ')))
    const entries = [{ name: f.name, meta: join(...metadata), description: f.description }]
    for (const choice of f.choices) entries.push({ ...choice, meta: f.name })
    return entries
  }

  // A feat gained while multiclassing stores the overall character level.
  // Class and subclass features use the level of their own class instead.
  for (const [entries, label, title] of [
    [summary.feats, tr('printPdf.feat'), tr('printPdf.feats')],
    [summary.traits, tr('printPdf.trait'), tr('reference.types.trait')],
  ]) {
    for (const level of new Set(entries.map(f => f.level))) {
      add(level, title, entries.filter(f => f.level === level).flatMap(f => detail(f, join(label, f.sourceName))))
    }
  }
  for (const group of summary.groups) {
    const entries = group.rows.flatMap(row => row.items.flatMap(f =>
      detail(f, row.subclass ? join(tr('wizard.subclass'), row.name) : '')))
    add(group.level, group.className, entries)
  }
  return sections.sort((a, b) => (a.level || Infinity) - (b.level || Infinity))
}

// A property can be shared by multiple weapons. Print the rule once, with
// each weapon and its own range, damage die or ammunition next to it.
function weaponSections(c, tr, unit) {
  const properties = new Map(), masteries = new Map()
  function remember(map, name, description, weapon) {
    if (!map.has(name)) map.set(name, { name, description, weapons: new Set() })
    map.get(name).weapons.add(weapon)
  }
  const attacks = [...c.attacks]
  const seen = new Set(attacks.map(a => attackWeapon(a)?.id))
  for (const item of c.equipment) {
    const weapon = getWeapon(item.ref)
    if (weapon && !seen.has(weapon.id)) {
      attacks.push({ name: weapon.name, weaponId: weapon.id })
      seen.add(weapon.id)
    }
  }
  for (const attack of attacks) {
    const weapon = attackWeapon(attack)
    const name = attack.name || weapon?.name || tr('printPdf.attacks')
    const raw = attack.properties || weapon?.properties?.map(p => p.name + (p.detail ? ' (' + p.detail + ')' : '')).join(', ')
    for (const prop of propertyEntries({ properties: raw }, { unit, t: tr, format })) {
      remember(properties, prop.title || prop.label, prop.text, prop.detail ? name + ' (' + prop.detail + ')' : name)
    }
    const mastery = attackMastery(attack, c)
    if (mastery?.active) remember(masteries, mastery.name, mastery.description, name)
  }
  for (const id of c.weaponMasteries) {
    const weapon = getWeapon(id)
    const mastery = weapon && getRecord('masteryRules', weapon.mastery)
    if (mastery) remember(masteries, mastery.name, mastery.description, weapon.name)
  }
  const result = []
  for (const [key, rules] of [['weaponProperties', properties], ['weaponMasteries', masteries]]) {
    if (!rules.size) continue
    const entries = [...rules.values()].map(({ name, description, weapons }) => ({ name, description, meta: [...weapons].join(' · ') }))
    result.push({ heading: tr('printPdf.' + key), entries })
  }
  return result
}

function spellSections(c, tr, unit) {
  const levels = new Map()
  for (const spell of c.spellcasting.spells) {
    const catalog = spell.catalogId && getRecord('spells', spell.catalogId)
    const description = clean(spell.description) || catalog?.description
    if (!description) continue
    const s = { ...catalog, ...spell }
    const level = Number(s.level) || 0
    if (!levels.has(level)) levels.set(level, [])
    const { flags, material } = spellComponents(s)
    const meta = join(s.school, formatDistance(s.castingTime, unit), formatDistance(s.range, unit), s.duration,
      s.concentration && !/concentra/i.test(s.duration) ? tr('spells.concentrationLabel') : '',
      s.ritual && !/ritual/i.test(s.castingTime) ? tr('spells.ritualLabel') : '', flags, material)
    levels.get(level).push({ name: s.name, meta, description })
  }
  return [...levels].sort(([a], [b]) => a - b).map(([level, entries]) => ({
    heading: level ? format(tr('printPdf.spellLevel'), { level }) : tr('printPdf.cantrips'),
    entries: entries.sort((a, b) => a.name.localeCompare(b.name)),
  }))
}

export function detailSections(c, features, tr, unit) {
  return {
    details: [...characterSections(c, features, tr), ...weaponSections(c, tr, unit)],
    spells: spellSections(c, tr, unit),
  }
}
