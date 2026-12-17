import { get } from 'svelte/store'
import { locale, t } from '../../i18n/index.js'
import { createBook, clean } from './layout.js'
import { characterPage } from './character.js'
import { spellsPage } from './spells.js'
import { biographyPage } from './biography.js'
import { rulesPage } from './rules.js'
import { sheetFeatures } from './features.js'
import { detailSections } from './details.js'
import { appendix } from './appendix.js'

export function characterSheet(character, distanceUnit = 'ft', { details = true, spells = true } = {}) {
  const tr = get(t)
  const book = createBook(clean(character.name) || tr('wizard.unnamed'), tr)
  const features = sheetFeatures(character, tr)
  characterPage(book, character, tr, distanceUnit, features)
  spellsPage(book, character, tr, distanceUnit, get(locale))
  biographyPage(book, character, tr, distanceUnit)
  rulesPage(book, character, tr, distanceUnit)
  const sections = detailSections(character, features, tr, distanceUnit)
  if (details) appendix(book, tr('printPdf.details'), sections.details, tr)
  if (spells) appendix(book, tr('printPdf.spellDescriptions'), sections.spells, tr)
  return { ...book.finish(), hasDetails: sections.details.length > 0, hasSpells: sections.spells.length > 0 }
}
