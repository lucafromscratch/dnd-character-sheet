import { get } from 'svelte/store'
import { locale, t } from '../../i18n/index.js'
import { createBook, clean } from './layout.js'
import { characterPage } from './character.js'
import { spellsPage } from './spells.js'
import { biographyPage } from './biography.js'
import { rulesPage } from './rules.js'

export function characterSheet(character, distanceUnit = 'ft') {
  const tr = get(t)
  const book = createBook(clean(character.name) || tr('wizard.unnamed'), tr)
  characterPage(book, character, tr, distanceUnit)
  spellsPage(book, character, tr, distanceUnit, get(locale))
  biographyPage(book, character, tr, distanceUnit)
  rulesPage(book, character, tr, distanceUnit)
  return book.finish()
}
