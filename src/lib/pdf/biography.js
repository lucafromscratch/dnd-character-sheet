import { formatDistance } from '../distance.js'
import { format } from '../../i18n/index.js'
import { CONDITIONS, getSpecies } from '../dataAccess.js'
import { characterLabel } from '../characterCatalog.js'
import { isPortrait, isPortraitOriginal } from '../portrait.js'
import { join } from './layout.js'

function conditions(book, p, c, tr, unit) {
  const title = tr('combat.conditions')
  p.box(20, 356, 195, 454, title)
  const active = new Set(c.conditions)
  const entries = CONDITIONS.map(({ id, name }) => ({ id, name, checked: active.delete(id) }))
  for (const id of active) entries.push({ id, name: characterLabel(c, 'conditions', id), checked: true })
  entries.unshift({ id: 'exhaustion', name: join(tr('combat.exhaustion'), (c.exhaustion ?? 0) + '/6'), checked: c.exhaustion > 0 })
  const summaries = tr('printPdf.conditions')
  entries.forEach(({ id, name, checked }, i) => {
    const hint = Object.hasOwn(summaries, id) ? summaries[id] : ''
    if (i >= 15) {
      book.addExtra(title, join(name, checked ? tr('common.yes') : tr('common.no')))
      return
    }
    const y = 389 + 28.5 * i
    p.dot(31, y - 3, checked, 3.2)
    p.text(name, 39, y, 168, 9.3, 'bold', 'left', title)
    book.wrap(format(hint, { step: formatDistance(5, unit) }), 169, 7.7).forEach((line, n) => p.text(line, 39, y + 8.6 + n * 8.6, 169, 7.7))
  })
}

// Only the notes stored on this particular character belong on the sheet.
// The separate campaign journal can include other characters' private notes.
function notes(book, c, tr) {
  const { entries = [], npcs = [], places = [] } = c.notesData || {}
  if (!entries.length) book.addExtra(tr('printPdf.notes'), c.notes)
  for (const entry of entries) {
    const tags = (entry.tags || []).map(tag => typeof tag === 'string' ? tag : tag.name).filter(Boolean)
    book.addExtra(tr('printPdf.notes'), [join(entry.title || entry.type || tr('notes.untitled'), ...tags), entry.body].filter(Boolean).join('\n'))
  }
  for (const npc of npcs) book.addExtra(tr('notes.npcs'), join(npc.name, npc.role, npc.location, npc.notes))
  for (const place of places) book.addExtra(tr('notes.places'), join(place.name, place.description, place.notes))
}

export function biographyPage(book, c, tr, unit) {
  const p = book.page(join(tr('nav.biography'), tr('combat.conditions')))
  p.box(20, 20, 195, 294, tr('printPdf.portrait'))
  // Older saves only have the profile crop.
  const portrait = isPortraitOriginal(c.portraitOriginal) ? c.portraitOriginal : isPortrait(c.portrait) && c.portrait
  if (portrait) p.image(portrait, 27.5, 47.25, 180, 202.5)
  p.bar(27, 257, 181)
  p.field(tr('printPdf.heightSize'), join(c.height, getSpecies(c.speciesId)?.size), 27, 273, 87)
  p.field(tr('printPdf.hairEyes'), join(c.hair, c.eyes), 121, 273, 87)
  p.field(tr('printPdf.ageWeight'), join(c.age, c.weight), 27, 298, 87)
  p.field(tr('biography.skin'), c.skin, 121, 298, 87)
  p.path('M28 314 L42 340 H193 L207 314')
  p.mid(c.name, 43, 331, 149, 12)
  conditions(book, p, c, tr, unit)
  p.ruled(tr('printPdf.backstory'), c.backstory, 229, 20, 346, 320)
  p.ruled(tr('biography.traits'), c.personalityTraits, 229, 356, 346, 136)
  p.ruled(tr('printPdf.ideals'), c.ideals, 229, 506, 346, 150)
  const bonds = [c.bonds, c.flaws && join(tr('biography.flaws'), c.flaws)].filter(Boolean).join('\n')
  p.ruled(tr('printPdf.bonds'), bonds, 229, 670, 346, 140)
  notes(book, c, tr)
}
