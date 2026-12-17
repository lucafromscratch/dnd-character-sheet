// Voci del Manuale consultabile: una lista piatta e cercabile costruita dai cataloghi in src/data.
import {
  REFERENCE_SECTIONS as referenceSections,
  CLASSES, FEATURES, SUBCLASSES, SUBCLASS_FEATURES, SPECIES, TRAITS, BACKGROUNDS, FEATS, WEAPONS, ARMORS, TOOLS, GEAR, CONDITIONS, MASTERY_RULES,
  MANEUVERS, getSkill, getTool, findFeature, findSubclassFeature, getTrait,
} from './dataAccess.js'
import { gameDataText, format, t, locale } from '../i18n/index.js'
import { get } from 'svelte/store'

export const REFERENCE_TYPES = ['class', 'subclass', 'classFeature', 'subclassFeature', 'species', 'trait', 'traitOption', 'background', 'feat', 'spell', 'weapon', 'armor', 'tool', 'gear', 'condition', 'rule']
export const REFERENCE_OVERVIEWS = referenceSections

const normalize = (text) =>
  String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const coin = (cost, translate) => cost ? `${cost.amount} ${translate(`inventory.coin.${cost.coin}`)}` : ''
const kg = (w) => (w || w === 0 ? `${new Intl.NumberFormat(get(locale), { maximumFractionDigits: 1 }).format(w)} kg` : '')
const join = (list) => list.filter(Boolean).join(', ')
const abil = (ids) => ids.map((id) => gameDataText('abilities', id)).join(', ')
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s)

const entry = (type, record, subtitle, fields, extra = {}) => ({
  id: `${type}:${record.id}`, type, name: record.name, subtitle, page: record.page ?? referenceSections[type]?.defaultPage ?? null,
  fields: fields.filter((f) => f.value), description: record.description ?? record.text ?? '',
  sections: [], haystack: normalize(`${record.name} ${subtitle}`), ...extra,
})

const featureDetails = (id, lookup) => {
  const feature = lookup(id) ?? { name: id, description: '' }
  return { title: feature.name, description: feature.description ?? '' }
}

const traitOptionDescription = (option) => option.description ?? option.summary ?? (option.grants ?? [])
  .map((grant) => grant.text ?? (grant.spell ? gameDataText('spells', grant.spell) : ''))
  .filter(Boolean)
  .join('\n\n')

// Alcuni pacchetti contengono le stesse statistiche in campi e in righe di testo.
// Si scartano solo le righe riconosciute, conservando altezze e note narrative.
function speciesProfile(record) {
  let size = record.size
  const body = []
  for (const line of (record.description ?? record.text ?? '').split('\n')) {
    if (/^(tipo di creatura|creature type)\s*:/i.test(line) && record.creatureType) continue
    if (/^(velocità|speed)\s*:\s*[\d.,]+\s*(m|metri|ft|feet)\.?$/i.test(line)) continue
    if (/^(taglia|size)\s*:/i.test(line)) {
      size = line.slice(line.indexOf(':') + 1).trim().replace(/altezza di circa (\d+)-(\d+) centimetri/g, 'ca. $1–$2 cm')
      continue
    }
    body.push(line)
  }
  return { size, description: body.join('\n').trim() }
}

function backgroundProfile(record) {
  const values = {}
  const body = []
  for (const line of (record.description ?? record.text ?? '').split('\n')) {
    const match = line.match(/^(Punteggi di caratteristica|Talento|Competenze nelle abilità|Competenza negli strumenti|Equipaggiamento):\s*(.+)$/i)
    if (match) values[match[1].toLowerCase()] = match[2]
    else body.push(line)
  }
  return { values, description: body.join('\n').trim() }
}

// Alcuni lignaggi hanno la regola di ciascuna opzione nel testo del tratto.
export function traitSection(trait) {
  const choices = trait.choice?.type === 'option' ? trait.choice.options : []
  const text = trait.description || trait.summary || ''
  const parts = choices.map(option => ({ option, start: text.indexOf(option.name + '. ') }))
  const separate = parts.length && parts.every((part, i) => part.start >= 0 && (!i || part.start > parts[i - 1].start))
  const options = parts.map(({ option, start }, i) => ({
    ...option,
    rule: separate ? text.slice(start + option.name.length + 2, parts[i + 1]?.start).trim() : option.description,
  }))
  return {
    id: trait.id, title: trait.name, level: trait.level, options,
    description: separate ? text.slice(0, parts[0].start).trim().replace(/:$/, '.') : text,
  }
}

function featText(feat) {
  let text = (feat.description ?? feat.text ?? '').replace(/^Talento (?:Origini|Generale|Stile di combattimento|Dono epico)\s*/i, '')
  if (feat.prerequisite?.raw) text = text.replace(/^\(prerequisito: [^)]+\)\s*/i, '')
  if (feat.repeatable) text = text.replace(/\s*Ripetibile\. Questo talento è ottenibile più di una volta\.?$/i, '')
  return text
}

const classProgression = (record, translate) => record.levels.map((level) => ({
  id: 'level-' + level.level, featureIds: level.features,
  title: format(translate('reference.level'), { level: level.level }),
  fields: [
    { label: translate('reference.proficiencyBonus'), value: `+${Math.ceil(level.level / 4) + 1}` },
    ...record.columns.map((column) => ({ label: column.label, value: level[column.key] })),
    ...(level.spellSlots ? [{ label: translate('spells.slots'), value: level.spellSlots.map((count, index) => count ? format(translate('reference.spellSlotSummary'), { level: index + 1, count }) : '').filter(Boolean).join(' · ') }] : []),
  ].filter((field) => field.value !== undefined && field.value !== null && field.value !== ''),
  children: level.features.map((id) => featureDetails(id, key => findFeature(key, record.id))),
}))

/** `spells` è il catalogo caricato in modo differito (può essere omesso); `translate` arriva dal componente (di default la lingua salvata). */
export function buildReferenceEntries(spells = [], translate = get(t)) {
  const out = []
  const ARMOR_LABEL = { light: translate('reference.armorTypes.light'), medium: translate('reference.armorTypes.medium'), heavy: translate('reference.armorTypes.heavy'), shields: translate('reference.armorTypes.shields') }
  const FEAT_LABEL = { origin: translate('wizard.originFeat'), general: translate('reference.featTypes.general'), fighting_style: translate('reference.featTypes.fighting_style'), epic_boon: translate('reference.featTypes.epic_boon') }
  const PROFICIENCY_LABEL = { light: translate('combat.armor_light'), medium: translate('combat.armor_medium'), heavy: translate('combat.armor_heavy'), shields: translate('combat.armor_shields'), simple: translate('customFeat.weaponTypes.simple'), martial: translate('customFeat.weaponTypes.martial') }
  for (const c of CLASSES) {
    out.push(entry('class', c, `${translate('wizard.hitDie')} ${c.hitDie}`, [
      { label: translate('wizard.primaryAbility'), value: abil(c.primaryAbility) },
      { label: translate('wizard.savingThrows'), value: abil(c.savingThrows) },
      { label: translate('wizard.skills'), value: `${format(translate('reference.skillChoices'), { count: c.skillChoices.count })}: ${c.skillChoices.options.map((id) => getSkill(id)?.name).filter(Boolean).join(', ')}` },
      { label: translate('customFeat.armor'), value: c.armorProficiencies.map((id) => PROFICIENCY_LABEL[id] ?? id).join(', ') },
      { label: translate('customFeat.weapons'), value: c.weaponProficiencies.map((id) => PROFICIENCY_LABEL[id] ?? id).join(', ') },
      { label: translate('customFeat.tools'), value: c.toolProficiencies.map((id) => getTool(id)?.name ?? id).join(', ') },
      { label: translate('spells.spellList'), value: c.spellcasting ? `${gameDataText('abilities', c.spellcasting.ability)} (${translate(`reference.spellcasting.${c.spellcasting.type}`)})` : '' },
      { label: translate('reference.subclassLevel'), value: c.subclassLevel },
      { label: translate('reference.standardArray'), value: Object.entries(c.standardArray).map(([id, score]) => `${gameDataText('abilities', id)} ${score}`).join(', ') },
      { label: translate('wizard.startingEquipment'), value: c.startingEquipment.map((option) => {
        const items = option.items ?? []
        return `${option.id.toUpperCase()}: ${join(items.map((item) => `${item.quantity > 1 ? `${item.quantity} ` : ''}${item.name}`))}${option.gold ? `${items.length ? ', ' : ''}${option.gold} ${translate('inventory.coin.gp')}` : ''}`
      }).join(' · ') },
    ], {
      description: referenceSections.class.classDescriptions[c.id] ?? c.description ?? '',
      sections: classProgression(c, translate),
    }))
  }
  for (const s of SUBCLASSES) {
    out.push(entry('subclass', s, `${translate('wizard.subclass')}: ${gameDataText('classes', s.classId)}`, [], {
      description: s.description ?? '',
      fields: [{ label: translate('wizard.class'), value: gameDataText('classes', s.classId), link: 'class:' + s.classId }],
      sections: s.levels.map((level) => ({
        id: 'level-' + level.level, featureIds: level.features,
        title: format(translate('reference.subclassFeatures'), { level: level.level }),
        children: level.features.map((id) => featureDetails(id, findSubclassFeature)),
      })),
    }))
  }
  for (const feature of FEATURES) {
    const sections = Object.entries(feature.byClass ?? {}).map(([id, variant]) => ({
      title: gameDataText('classes', id), description: variant.description,
    }))
    out.push(entry('classFeature', feature, translate('reference.classFeature'), [], { sections }))
  }
  for (const feature of SUBCLASS_FEATURES) out.push(entry('subclassFeature', feature, translate('reference.subclassFeature'), []))
  for (const trait of TRAITS) {
    const section = traitSection(trait)
    out.push(entry('trait', trait, translate('reference.speciesTrait'), [], {
      description: section.description, options: section.options, traitId: trait.id,
    }))
    for (const option of section.options) {
      out.push(entry('traitOption', {
        id: `${trait.id}__${option.id}`,
        name: option.name,
        description: option.rule ?? traitOptionDescription(option),
      }, format(translate('reference.traitOption'), { trait: trait.name }), [], {
        parent: 'trait:' + trait.id, traitId: trait.id, optionId: option.id,
      }))
    }
  }
  for (const s of SPECIES) {
    const profile = speciesProfile(s)
    out.push(entry('species', s, format(translate('reference.speciesSpeed'), { size: s.size, speed: Math.round(s.speed * 0.3 * 10) / 10 }), [
      { label: translate('reference.creatureType'), value: s.creatureType },
      { label: translate('reference.size'), value: profile.size },
      { label: translate('combat.speed'), value: `${Math.round(s.speed * 0.3 * 10) / 10} m`, speed: true },
    ], { description: profile.description, species: s, sections: s.traits.map(id => traitSection(getTrait(id))) }))
  }
  for (const b of BACKGROUNDS) {
    const { values, description } = backgroundProfile(b)
    const toolId = b.toolProficiency?.id
    const feat = values.talento?.replace(/\s*\(vedi [^)]*\)$/i, '') || gameDataText('feats', b.feat)
    out.push(entry('background', b, translate('biography.background'), [
      { label: translate('reference.scores'), value: abil(b.abilityScoreOptions) },
      { label: translate('reference.feat'), value: feat, link: 'feat:' + b.feat },
      { label: translate('wizard.skills'), value: b.skillProficiencies.map(id => getSkill(id)?.name).join(', ') },
      { label: translate('wizard.tool'), value: values['competenza negli strumenti'] || getTool(toolId)?.name, link: toolId && 'tool:' + toolId },
      { label: translate('wizard.backgroundEquipment'), value: values.equipaggiamento },
    ], { description }))
  }
  for (const f of FEATS) {
    out.push(entry('feat', f, FEAT_LABEL[f.category], [
      { label: translate('reference.prerequisite'), value: f.prerequisite?.raw },
      { label: translate('reference.repeatable'), value: f.repeatable ? translate('common.yes') : '' },
    ], { description: featText(f) }))
  }
  for (const s of spells) {
    out.push(entry('spell', s, s.level === 0 ? format(translate('reference.cantripOf'), { school: s.school.toLowerCase() }) : format(translate('reference.spellLevelOf'), { school: s.school, level: s.level }), [
      { label: translate('spells.fieldCastingTime'), value: s.castingTime },
      { label: translate('spells.fieldRange'), value: cap(s.range) },
      { label: translate('spells.fieldComponents'), value: s.components.split('').join(', ') + (s.material ? ` (${s.material.replace(/^\(|\)$/g, '')})` : '') },
      { label: translate('spells.fieldDuration'), value: s.duration },
      { label: translate('reference.types.class'), value: s.classes.map((id) => gameDataText('classes', id)).join(', '), links: s.classes.map(id => 'class:' + id) },
    ]))
  }
  for (const w of WEAPONS) {
    out.push(entry('weapon', w, `${w.category === 'simple' ? translate('reference.weaponSimple') : translate('reference.weaponMartial')} ${w.kind === 'melee' ? translate('reference.melee') : translate('reference.ranged')}`, [
      { label: translate('reference.damage'), value: `${w.damage} ${w.damageType}` },
      { label: translate('attacks.properties'), value: join(w.properties.map((p) => (p.detail ? `${p.name} (${p.detail})` : p.name))) },
      { label: translate('reference.mastery'), value: MASTERY_RULES.find((m) => m.id === w.mastery)?.name, link: 'rule:' + w.mastery },
      { label: translate('biography.weight'), value: kg(w.weight) }, { label: translate('reference.cost'), value: coin(w.cost, translate) },
    ]))
  }
  for (const a of ARMORS) {
    const ac = a.ac.bonus ? `+${a.ac.bonus}` : `${a.ac.base}${a.ac.addDex ? ` + ${translate('reference.dex')}${a.ac.dexMax ? ` (max ${a.ac.dexMax})` : ''}` : ''}`
    out.push(entry('armor', a, ARMOR_LABEL[a.category], [
      { label: translate('combat.ac'), value: ac }, { label: translate('reference.strengthReq'), value: a.strengthReq },
      { label: translate('reference.stealth'), value: a.stealthDisadvantage ? translate('reference.disadvantage') : '' },
      { label: translate('biography.weight'), value: kg(a.weight) }, { label: translate('reference.cost'), value: coin(a.cost, translate) },
    ]))
  }
  for (const tool of TOOLS) {
    out.push(entry('tool', tool, tool.group === 'artisan' ? translate('reference.toolArtisan') : translate('wizard.tool'), [
      { label: translate('wizard.featChoiceAbility'), value: tool.ability ? gameDataText('abilities', tool.ability) : '' },
      { label: translate('biography.weight'), value: kg(tool.weight) }, { label: translate('reference.cost'), value: coin(tool.cost, translate) },
      { label: translate('reference.variants'), value: join((tool.variants ?? []).map((v) => v.name)) },
    ]))
  }
  for (const g of GEAR) {
    out.push(entry('gear', g, g.pack ? translate('reference.pack') : translate('reference.item'), [
      { label: translate('reference.contents'), value: join((g.pack ?? []).map((p) => `${p.quantity > 1 ? p.quantity + ' ' : ''}${p.name}`)) },
      { label: translate('biography.weight'), value: kg(g.weight) }, { label: translate('reference.cost'), value: coin(g.cost, translate) },
    ]))
  }
  for (const c of CONDITIONS) out.push(entry('condition', c, translate('reference.condition'), []))
  for (const m of MASTERY_RULES) out.push(entry('rule', m, translate('wizard.masteries'), []))
  for (const m of MANEUVERS) out.push(entry('rule', m, translate('reference.maneuver'), [], { page: m.page ?? null }))
  return out
}

/** Filtra per tipo e testo (senza accenti, tutte le parole devono comparire). */
export function filterReference(entries, { query = '', type = 'all' } = {}) {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return entries.filter((e) => (type === 'all' || e.type === type) && words.every((w) => e.haystack.includes(w)))
}
