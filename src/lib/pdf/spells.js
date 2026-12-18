import { ABILITIES } from '../dataAccess.js'
import { formatDistance } from '../distance.js'
import { formatMod, getCarryingCapacity, getSpellAttackBonus, getSpellSaveDC } from '../dndCalc.js'
import { getSpellSlotTotals } from '../spellcasting.js'
import { clean, join } from './layout.js'

function casting(p, c, tr) {
  const magic = c.spellcasting
  const bonus = getSpellAttackBonus(c)
  const ability = ABILITIES.find(row => row.id === magic.ability)
  p.box(20, 20, 127, 39)
  p.mid(ability?.name, 24, 39, 119, 12)
  p.bar(27, 43, 113)
  p.mid(tr('customFeat.spellAbility').toUpperCase(), 24, 53, 119, 6.7, 'small')
  p.stat(tr('spells.attackBonus'), bonus == null ? '' : formatMod(bonus), 20, 66, 127)
  p.stat(tr('spells.saveDC'), getSpellSaveDC(c), 20, 117, 127)
  p.box(20, 168, 127, 32)
  p.field(tr('printPdf.changeSpells'), magic.changeSpells, 27, 187, 113)
  p.box(20, 209, 127, 173, tr('spells.slots'))
  const { slots, pact } = getSpellSlotTotals(c.classes)
  const headers = [tr('printPdf.lvl'), tr('printPdf.total'), tr('printPdf.spent')]
  headers.forEach((v, i) => p.mid(v.toUpperCase(), [24, 62, 92][i], 240, [36, 27, 51][i], 6.4, 'label'))
  p.line(61, 233, 61, 376)
  p.line(90, 233, 90, 376)
  p.bar(25, 244, 117)
  const slot = (key, label, total, row) => {
    const y = 254 + row * 13.1
    const used = Math.min(magic.slots?.[key]?.used || 0, total)
    p.mid(label, 23, y, 37, 8)
    p.mid(total || '', 62, y, 27, 9.5)
    if (total > 5) p.mid(used, 92, y, 50)
    else for (let i = 0; i < total; i++) p.dot(117 + (i - (total - 1) / 2) * 9.5, y - 3, i < used)
    p.line(25, y + 3.5, 142, y + 3.5)
  }
  slots.forEach((total, i) => slot(i + 1, i + 1, total, i))
  slot('pact', tr('spells.pact') + (pact ? ' ' + pact.level + '°' : ''), pact?.count || 0, 9)
  p.box(20, 390, 127, 33)
  const rest = [slots.some(Boolean) && tr('combat.longRest'), pact && join(tr('spells.pact'), tr('combat.shortRest'))].filter(Boolean)
  p.mid(rest.join(' / '), 24, 404, 119, 8.5)
  p.bar(27, 409, 113)
  p.mid(tr('printPdf.recovery').toUpperCase(), 25, 418, 117, 6.6, 'small')
}

function inventory(book, p, c, tr, numbers, x, y, w, start, count) {
  const title = tr('printPdf.inventory')
  const pitch = start ? 12.5 : 11
  p.box(x, y, w, 52 + count * pitch, title)
  p.mid(tr('printPdf.equipped'), x + 2, y + 30, 13, 6.3, 'label')
  p.mid(tr('printPdf.item').toUpperCase(), x + 15, y + 30, w - 61, 7, 'label')
  p.mid(tr('printPdf.qty'), x + w - 46, y + 30, 18, 6.5, 'label')
  p.mid('kg', x + w - 27, y + 30, 24, 7, 'label')
  const notes = []
  for (let i = 0; i < count; i++) {
    const item = c.equipment[start + i]
    const row = y + 34 + i * pitch
    p.line(x + 4, row, x + w - 4, row)
    if (!item && notes.length) {
      p.text(notes.shift(), x + 5, row + 8.5, w - 10, 7.7)
      continue
    }
    p.dot(x + 8, row + 5.7, item?.equipped, 2.8)
    if (!item) continue
    const longName = book.wrap(item.name, w - 61, 6.7).length > 1
    p.text(item.name, x + 15, row + 8.5, w - 61, 8.2)
    p.mid(item.qty ?? 1, x + w - 46, row + 8.5, 18, 8)
    p.mid(numbers.format(item.weight ?? 0), x + w - 27, row + 8.5, 24, 8, 'body')
    if (longName || clean(item.notes) || clean(item.description)) notes.push(...book.wrap(join(item.name, item.description, item.notes), w - 10, 7.7))
  }
  book.addExtra(title, notes.join('\n'))
  const end = y + 34 + count * pitch
  p.bar(x + 4, end, w - 8)
  const weight = c.equipment.reduce((sum, item) => sum + (item.qty ?? 1) * (item.weight ?? 0), 0)
  p.mid(numbers.format(weight) + ' / ' + numbers.format(getCarryingCapacity(c)) + ' kg', x + 3, end + 12, w - 6, 9)
}

function coins(p, c, tr) {
  p.box(20, 769, 127, 41)
  p.mid(tr('inventory.currency').toUpperCase(), 24, 780, 119, 9)
  p.bar(25, 783, 117)
  ;['cp', 'sp', 'ep', 'gp', 'pp'].forEach((key, i) => {
    const x = 21 + 25 * i
    if (i) p.line(x, 786, x, 808)
    p.mid(tr('inventory.coin.' + key), x, 793, 25, 7, 'label')
    p.mid(c.currency[key], x, 805, 25, 9, 'bold', tr('inventory.coin.' + key))
  })
}

// Spell materials are stored alongside the V/S/M flags on the character.
// Split only a leading list of flags, keeping free-form text intact.
export function spellComponents(spell) {
  const raw = clean(spell.components)
  const parts = raw.match(/^([VSM](?:[\s,./]*[VSM])*)\s*(?:\((.*)\))?$/is)
  const material = spell.material || parts?.[2] || (parts ? '' : raw)
  return { flags: parts?.[1].toUpperCase() ?? '', material: /^\([^)]*$/.test(material) ? material.slice(1) : material }
}

function spellList(book, p, spells, tr, unit, start) {
  const x = start ? 20 : 157, w = (575 - x) / 2
  const title = tr('spells.spellList')
  p.box(x, 20, w * 2, 790, title)
  p.dot(x + 12, 30, 1)
  p.text(tr('spells.preparedTitle'), x + 19, 33, 75, 7.5, 'small')
  p.text(tr('printPdf.components'), 478, 33, 90, 7.5, 'small', 'right')
  p.line(x + w, 40, x + w, 810, 0.8)
  const headers = [tr('printPdf.lvl'), tr('spells.fieldName'), tr('spells.fieldRange'), tr('spells.fieldDuration')]
  const bounds = [5, 21, w - 109, w - 75, w - 36, w - 5]
  for (let col = 0; col < 2; col++) {
    const left = x + w * col
    headers.forEach((label, i) => p.mid(label.toUpperCase(), left + bounds[i], 53, bounds[i + 1] - bounds[i], 6.8, 'label'))
    const components = ['V', 'S', 'M']
    components.forEach((letter, k) => p.mid(letter, left + w - 36 + k * 10.5, 53, 10, 6.8, 'label'))
    p.bar(left + 5, 57, w - 10)
    for (let i = 0; i < 20; i++) {
      const row = start + col * 20 + i
      const spell = spells[row]
      const y = 60 + i * 37.4
      for (const b of bounds) p.line(left + b, y, left + b, y + 14)
      p.line(left + 5, y + 14, left + w - 5, y + 14)
      p.line(left + 2, y + 35, left + w - 2, y + 35, 0.65)
      p.dot(left + 26, y + 7, spell?.prepared, 2.5)
      const { flags, material } = spellComponents(spell || {})
      components.forEach((flag, k) => p.dot(left + w - 31 + 10.5 * k, y + 7, flags.includes(flag), 2.6))
      if (!spell) continue
      const name = spell.name || title
      const duration = clean(spell.duration).replace(/^concentrazione,?\s*(fino a\s*)?/i, '')
      const concentration = spell.concentration || /^concentrazione/i.test(spell.duration)
      p.mid(spell.level ?? 0, left + 6, y + 10, 14, 8.6)
      const nameRows = book.wrap(spell.name, w - 142, 6.7, 'bold')
      if (nameRows.length === 2) {
        nameRows.forEach((line, j) => p.text(line, left + 31, y + 5.7 + 6.6 * j, w - 142, 6.7, 'bold'))
      } else {
        p.text(spell.name, left + 31, y + 10, w - 142, 8.3, 'bold', 'left', title)
      }
      p.mid(formatDistance(spell.range, unit), left + w - 108, y + 10, 32, 7.7, 'body', name)
      p.mid(duration, left + w - 74, y + 10, 37, 7.7, 'body', name)
      const ritual = spell.ritual && !/ritual/i.test(spell.castingTime)
      const details = join(formatDistance(spell.castingTime, unit), concentration ? tr('spells.concentrationLabel') : '',
        ritual ? tr('spells.ritualLabel') : '', spell.save, spell.dc, material, spell.notes)
      const lines = book.wrap(details, w - 14, 7.6)
      if (lines.length > 2) {
        const compact = book.wrap(details, w - 14, 6.7)
        compact.slice(0, 3).forEach((line, j) => p.text(line, left + 7, y + 19.8 + j * 6.7, w - 14, 6.7))
        if (compact.length > 3) book.addExtra(name, details)
      } else {
        lines.forEach((line, j) => p.text(line, left + 7, y + 22 + j * 9, w - 14, 7.6))
      }
    }
  }
}

export function spellsPage(book, c, tr, unit, locale) {
  const spells = c.spellcasting.spells
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const p = book.page(join(tr('spells.spellList'), tr('printPdf.inventory')))
  casting(p, c, tr)
  inventory(book, p, c, tr, numbers, 20, 432, 127, 0, 25)
  coins(p, c, tr)
  spellList(book, p, spells, tr, unit, 0)
  for (let i = 40; i < spells.length; i += 40) {
    spellList(book, book.continuation(tr('spells.spellList')), spells, tr, unit, i)
  }
  for (let i = 25; i < c.equipment.length; i += 116) {
    const page = book.continuation(tr('printPdf.inventory'))
    inventory(book, page, c, tr, numbers, 20, 20, 272, i, 58)
    inventory(book, page, c, tr, numbers, 303, 20, 272, i + 58, 58)
  }
}
