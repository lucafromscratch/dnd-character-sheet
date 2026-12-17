import attribution from '../../../public/ATTRIBUTION.txt?raw'
import { format } from '../../i18n/index.js'
import { abilityMod, formatMod, proficiencyBonus, totalLevel } from '../dndCalc.js'
import { getAttacksPerAttackAction } from '../resources.js'
import { formatDistance } from '../distance.js'

export function rulesPage(book, c, tr, unit) {
  const p = book.page(tr('printPdf.turn'))
  const str = c.abilities.str
  const mod = abilityMod(str)
  const hit = mod + proficiencyBonus(totalLevel(c))
  const distance = feet => formatDistance(feet, unit)
  const speed = Number(c.speed) || 0
  const high = Math.max(0, 3 + mod)
  const values = {
    speed: distance(speed), half: distance(Math.floor(speed / 2)), dash: distance(speed * 2),
    run: distance(10), reach: distance(5), high: distance(high), highStanding: distance(Math.floor(high / 2)),
    long: distance(str), longStanding: distance(Math.floor(str / 2)), attacks: getAttacksPerAttackAction(c),
    hit: formatMod(hit), damage: Math.max(0, 1 + mod), dc: 8 + hit,
  }
  const section = (key, top, height) => {
    const { heading, rows } = tr('printPdf.rules.' + key)
    p.box(20, top, 555, height, heading)
    const entries = rows.map(([label, text]) => ({ label, lines: book.wrap(format(text, values), 430, 9.5) }))
    const count = entries.reduce((sum, entry) => sum + entry.lines.length, 0)
    const gap = (height - 26 - count * 11) / entries.length
    let y = top + 32 + gap / 2
    for (const [index, { label, lines }] of entries.entries()) {
      if (index) p.line(29, y - gap / 2 - 9, 566, y - gap / 2 - 9)
      p.text(format(label, values), 30, y, 93, 9.5, 'bold')
      lines.forEach((line, i) => p.text(line, 135, y + 11 * i, 430, 9.5))
      y += lines.length * 11 + gap
    }
  }
  section('movement', 20, 207)
  section('action', 239, 303)
  section('bonus', 554, 91)
  section('reaction', 657, 102)
  const credit = attribution.split(/\r?\n/)[0] + ' ' + tr('printPdf.adapted')
  book.wrap(credit, 549, 7.4, 'small').forEach((line, i) => p.text(line, 23, 775 + i * 9, 549, 7.4, 'small'))
}
