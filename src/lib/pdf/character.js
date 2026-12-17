import { ABILITIES, SKILLS, SPELLS, findFeat, findTrait } from '../dataAccess.js'
import { abilityMod, formatMod, getSavingThrowMod, getSkillMod, getSkillProfLevel, getPassiveScore,
  getAttackBonus, getDamageBonus, proficiencyBonus, totalLevel } from '../dndCalc.js'
import { getCharacterResourcePools, getSpent } from '../resources.js'
import { characterLabel } from '../characterCatalog.js'
import { featureRecord } from '../featureRecord.js'
import { customFeatSummary } from '../customFeat.js'
import { attackMastery } from '../attackDetails.js'
import { formatDistance } from '../distance.js'
import { ARMOR_PROFICIENCY_OPTIONS, WEAPON_PROFICIENCY_OPTIONS, normalizeArmorProficiencies, normalizeWeaponProficiencies } from '../proficiencies.js'
import { gameDataSourceName, toolName } from '../../i18n/index.js'
import { clean, join } from './layout.js'

function identity(p, c, tr) {
  const level = totalLevel(c)
  const classes = c.classes.map(entry => join(
    characterLabel(c, 'classes', entry.classId) + (c.classes.length > 1 ? ' ' + entry.level : ''),
    characterLabel(c, 'subclasses', entry.subclassId),
  ))
  p.path('M20 20 H575 L552 105 H339 L297.5 132 L256 105 H43 Z')
  p.line(256, 20, 256, 105, 0.9)
  p.line(339, 20, 339, 105, 0.9)
  p.field(tr('printPdf.characterName'), c.name, 34, 43, 211, 15)
  p.field(tr('printPdf.classSubclass'), classes[0], 40, 66, 205, 11)
  p.field(tr('printPdf.multiclass'), classes.slice(1).join(' / '), 46, 89, 92)
  p.field(tr('biography.background'), characterLabel(c, 'backgrounds', c.backgroundId), 146, 89, 99)
  p.mid(level, 260, 62, 75, 38)
  p.mid(tr('header.level').toUpperCase(), 260, 73, 75, 9)
  p.bar(267, 78, 61)
  p.mid('+' + proficiencyBonus(level), 260, 95, 75, 16)
  p.mid(tr('header.proficiencyBonus').toUpperCase(), 261, 103, 73, 6.3, 'small')

  const roll = (label, value, x, y, w, size = 14) => {
    p.mid(value, x, y, w, size, 'bold', label)
    p.line(x, y + 3, x + w, y + 3)
    p.mid(label.toUpperCase(), x, y + 11, w, 6.2, 'small')
  }
  for (const [label, x, w] of [['combat.hp', 345, 87], ['combat.hitDice', 444, 44], ['printPdf.death', 500, 60]]) {
    p.mid(tr(label).toUpperCase(), x, 35, w, 8.6)
    p.bar(x, 41, w)
  }
  p.line(438, 20, 438, 105)
  p.line(494, 20, 494, 105)
  roll(tr('combat.current'), c.hp.current, 345, 78, 40, 24)
  roll(tr('combat.max'), c.hp.max, 391, 59, 41)
  roll(tr('combat.temp'), c.hp.temp, 391, 87, 41)
  const dice = c.hitDice.map(d => String(d.total) + d.die).join(' + ')
  roll(tr('combat.max'), dice, 444, 59, 44, 12)
  roll(tr('printPdf.spent'), c.hitDice.reduce((sum, d) => sum + d.total - d.current, 0), 444, 87, 44)
  ;['successes', 'failures'].forEach((key, i) => {
    const y = 55 + i * 28
    for (let j = 0; j < 3; j++) p.dot(510 + 14 * j, y, j < (c.deathSaves?.[key] ?? 0), 3.8)
    p.mid(tr('combat.' + key).toUpperCase(), 499, y + 13, 51, 6.5, 'small')
  })
  p.dot(35, 122, c.inspiration, 4)
  p.text(tr('header.inspiration').toUpperCase(), 44, 125, 98, 8, 'label')
  p.text(tr('printPdf.experience').toUpperCase() + '   ' + c.xp, 149, 125, 98, 8, 'label')
  p.dot(371, 122, 1)
  p.text(tr('abilities.proficient'), 379, 125, 81, 8, 'small')
  p.dot(470, 122, 2)
  p.text(tr('abilities.expertise'), 478, 125, 81, 8, 'small')
}

function abilities(book, p, c, tr) {
  const columns = [['str', 'dex', 'int'], ['con', 'wis', 'cha']]
  columns.forEach((ids, col) => {
    const x = 20 + col * 98
    let y = 142
    let remaining = 9
    for (const id of ids) {
      const ability = ABILITIES.find(a => a.id === id)
      const allSkills = SKILLS.filter(s => s.ability === id)
      const skills = allSkills.slice(0, remaining)
      for (const skill of allSkills.slice(remaining)) {
        book.addExtra(join(tr('abilities.skills'), ability?.name), join(skill.name, formatMod(getSkillMod(skill.id, id, c))))
      }
      remaining -= skills.length
      const h = 68 + skills.length * 13
      p.box(x, y, 90, h)
      p.mid((ability?.name || id).toUpperCase(), x + 3, y + 12, 84, 9)
      p.bar(x + 6, y + 16, 78)
      p.path('M' + (x + 7) + ' ' + (y + 23) + ' h76 l-6 15 h-64 Z')
      p.dot(x + 27, y + 31, 0, 12.5)
      p.mid(formatMod(abilityMod(c.abilities[id])), x + 15, y + 35, 24, 12)
      p.mid(c.abilities[id], x + 43, y + 34, 32, 12)
      p.mid(tr('abilities.score').toUpperCase(), x + 40, y + 45, 39, 5.6, 'small')
      p.bar(x, y + 49, 90)
      const row = (label, offset, bonus, prof) => {
        p.dot(x + 7, y + offset - 2.5, prof)
        p.mid(formatMod(bonus), x + 11, y + offset, 16, 8.4)
        p.line(x + 12, y + offset + 2, x + 26, y + offset + 2)
        p.text(label, x + 29, y + offset, 58, 8)
      }
      row(tr('abilities.savingThrow'), 60, getSavingThrowMod(id, c), c.savingThrowProfs[id])
      if (skills.length) p.line(x + 4, y + 65, x + 86, y + 65)
      skills.forEach((s, i) => row(s.name, 75 + i * 13, getSkillMod(s.id, id, c), getSkillProfLevel(s.id, c)))
      y += h + 12
    }
  })
}

// The builder writes the same range in three places, including a metric
// "gittata 6/18" in the weapon properties. Keep edited notes intact.
function attackNotes(attack, c, unit) {
  const mastery = attackMastery(attack, c)
  let range = formatDistance(attack.range, unit)
  let notes = formatDistance(attack.notes, unit)
  const properties = clean(attack.properties).replace(
    /gittata\s+([\d.,]+)\/([\d.,]+)/i,
    (_, normal, long) => {
      const shortRange = formatDistance(normal + ' m', unit)
      const longRange = formatDistance(long + ' m', unit)
      const pair = shortRange.split(' ')[0] + '/' + longRange
      if (range !== shortRange) return 'gittata ' + pair
      range = pair
      if (notes === 'Gittata lunga ' + longRange) notes = ''
      return ''
    },
  ).replace(/\s*\(\)/g, '').replace(/\(;\s*/g, '(')
  return join(range, properties, mastery?.active ? mastery.name : '', notes)
}

function attacks(book, p, c, tr, unit, start, count) {
  const x = start ? 20 : 222, y = start ? 20 : 198
  const widths = start ? [134, 55, 134, 232] : [83, 43, 85, 142]
  const labels = [tr('printPdf.attacks'), tr('printPdf.toHit'), tr('printPdf.damage'), tr('printPdf.rangeNotes')]
  const h = 22 + count * 23
  p.box(x, y, 575 - x, h)
  p.bar(x, y + 22, 575 - x)
  let left = x
  widths.forEach((w, index) => {
    if (index) p.line(left, y, left, y + h)
    p.mid(labels[index].toUpperCase(), left + 3, y + 14, w - 6, index ? 8 : 10)
    left += w
  })
  for (let i = 0; i < count; i++) {
    const top = y + 22 + i * 23
    if (i) p.line(x + 4, top, 571, top)
    const a = c.attacks[i + start]
    if (!a) continue
    const damage = getDamageBonus(a, c)
    const notes = attackNotes(a, c, unit)
    const values = [a.name, formatMod(getAttackBonus(a, c)), (a.damageDice || '') + (damage ? formatMod(damage) : '') + ' ' + (a.damageType || ''), notes]
    let left = x
    values.forEach((value, col) => {
      const w = widths[col] - 8
      const size = [8.8, 10, 8.5, 7.8][col]
      const face = col < 2 ? 'bold' : 'body'
      const lines = book.wrap(value, w, size, face)
      if (lines.length > 2) book.addExtra(join(a.name, labels[col]), value)
      lines.slice(0, 2).forEach((line, n) => p.text(line + (n === 1 && lines.length > 2 ? ' …' : ''),
        left + 4, top + (lines.length > 1 ? 9 : 15) + n * 10, w, size, face, col === 1 ? 'center' : 'left'))
      left += widths[col]
    })
  }
}

function features(book, p, c, tr) {
  const pools = getCharacterResourcePools(c)
  const feats = [], classFeatures = [], traits = []
  for (const f of c.features) {
    const isFeat = f.customFeat || findFeat(f.id) || f.source?.startsWith('feat:') || f.source?.startsWith('background:')
    const list = isFeat ? feats : findTrait(f.id) || f.source?.startsWith('species:') ? traits : classFeatures
    const pool = pools.find(pool => pool.id === f.id)
    const uses = pool ? Math.max(0, pool.total - getSpent(c, f.id)) + '/' + pool.total : ''
    const label = f.name || characterLabel(c, 'feature', f.id) || tr('printPdf.feature')
    const selected = c.featureChoices?.[f.id]
    const choices = Array.isArray(selected) ? selected.map(id => characterLabel(c, 'choice', id)) : []
    const source = gameDataSourceName(f.source, null, c)
    const record = featureRecord(f.id, f.source?.split(':')[1])
    const detail = f.customFeat ? [f.description, ...customFeatSummary(f.benefits, SPELLS)].filter(Boolean).join('\n')
      : !record || isFeat || (list === classFeatures && f.description !== record.description) ? f.description : ''
    list.push({ name: join(label, uses), info: join(list === traits ? '' : source, f.level ? tr('header.level') + ' ' + f.level : '', ...choices), detail })
  }
  function block(title, list, x, y, w, h, columns = 1) {
    p.box(x, y, w, h, title)
    const cw = w / columns
    const layout = (size, pitch) => {
      const groups = list.map(f => {
        const parts = [[f.name, 9, 'bold'], [f.info, 7.6, 'small'], [f.detail, size, 'body']]
        return parts.flatMap(([value, fontSize, face]) => clean(value) ?
          book.wrap(value, cw - 14, fontSize, face).map(line => ({ line, size: fontSize, face })) : [])
      })
      return { groups, pitch, rows: Math.floor((h - 25) / pitch) }
    }
    const normal = layout(8.6, 12)
    const compact = normal.groups.flat().length > normal.rows * columns
    const { groups, pitch, rows } = compact ? layout(7.7, 10.1) : normal
    for (let i = 0; i < columns; i++) {
      if (i) p.line(x + cw, y + 24, x + cw, y + h - 5)
      for (let j = 0; j < rows; j++) p.line(x + i * cw + 5, y + 24 + (j + 1) * pitch, x + (i + 1) * cw - 5, y + 24 + (j + 1) * pitch)
    }
    let pos = 0
    for (const [index, lines] of groups.entries()) {
      if (pos % rows && pos % rows + lines.length > rows && pos < rows * (columns - 1)) pos += rows - pos % rows
      const space = Math.max(0, columns * rows - pos)
      for (const { line, size, face } of lines.slice(0, space)) {
        p.text(line, x + Math.floor(pos / rows) * cw + 7, y + 21.5 + (pos % rows + 1) * pitch, cw - 14, size, face)
        pos++
      }
      if (lines.length > space) {
        const rest = lines.slice(space).map(row => row.line)
        book.addExtra(space ? join(title, list[index].name) : title, rest.join(' '))
      }
    }
  }
  block(tr('printPdf.feats'), feats, 20, 500, 188, 310)
  block(tr('printPdf.features'), classFeatures, 222, 348, 353, 266, 2)
  const title = tr('printPdf.speciesLanguages')
  p.box(222, 627, 171, 183, title)
  p.field(tr('wizard.species'), characterLabel(c, 'species', c.speciesId), 229, 663, 68)
  p.field(tr('wizard.alignment'), c.alignment, 303, 663, 83)
  const values = [c.languages, ...traits.map(f => join(f.name, f.info, f.detail))]
  linesWithOverflow(book, p, title, values, 229, 686, 157, 10)
}

function linesWithOverflow(book, p, title, values, x, y, w, count) {
  const lines = values.filter(Boolean).flatMap(value => book.wrap(value, w - 2, 8.8))
  for (let i = 0; i < count; i++) {
    p.text(lines[i], x + 1, y + i * 12, w - 2, 8.8)
    p.line(x, y + i * 12 + 3, x + w, y + i * 12 + 3)
  }
  book.addExtra(title, lines.slice(count).join('\n'))
}

function training(book, p, c, tr) {
  const title = tr('printPdf.training')
  p.box(404, 627, 171, 183, title)
  const checks = (options, selected, y) => options.forEach(({ value, labelKey }, i) => {
    const x = 414 + (i % 2) * 80
    const baseline = y + Math.floor(i / 2) * 14
    p.dot(x, baseline - 2.5, selected.includes(value))
    p.text(tr(labelKey), x + 6, baseline, 69, 8.2)
  })
  checks(ARMOR_PROFICIENCY_OPTIONS, normalizeArmorProficiencies(c.armorProficiencies), 661)
  checks(WEAPON_PROFICIENCY_OPTIONS, normalizeWeaponProficiencies(c.weaponProficiencies), 691)
  p.bar(411, 698, 157)
  const tools = c.toolProficiencies.map(id => c.meta?.catalogRefs?.['tools/' + id]?.name || toolName(id)).join(', ')
  const masteries = c.weaponMasteries.map(id => characterLabel(c, 'weapons', id)).join(', ')
  const other = [...c.weaponProficiencies, ...c.armorProficiencies].filter(id =>
    ![...ARMOR_PROFICIENCY_OPTIONS, ...WEAPON_PROFICIENCY_OPTIONS].some(o => o.value === id))
  linesWithOverflow(book, p, title, [tools, masteries && join(tr('attacks.mastery'), masteries), other.join(', ')], 411, 713, 157, 8)
}

export function characterPage(book, c, tr, unit) {
  const p = book.page(tr('printPdf.sheet'))
  identity(p, c, tr)
  abilities(book, p, c, tr)
  const stats = [
    [tr('combat.speed'), formatDistance(c.speed, unit)], [tr('combat.ac'), c.ac],
    [tr('combat.initiative'), formatMod(c.initiativeBonus)], [tr('abilities.passivePerception'), getPassiveScore(getSkillMod('perception', 'wis', c))],
  ]
  stats.forEach(([label, value], i) => p.stat(label, value, 222 + 90 * i, 142, 83))
  attacks(book, p, c, tr, unit, 0, 5)
  features(book, p, c, tr)
  training(book, p, c, tr)
  for (let i = 5; i < c.attacks.length; i += 33) {
    attacks(book, book.continuation(tr('printPdf.attacks')), c, tr, unit, i, 33)
  }
}
