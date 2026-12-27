// @ts-check
import { v4 as uuidv4 } from 'uuid'
import { distanceTextToFeet } from './distance.js'

/** Un incantesimo del catalogo (src/data/spells.json) nel formato salvato sulla scheda.
 * @param {import('./models').Spell} spell
 * @param {{ prepared?: boolean }} [options]
 * @returns {import('./models').CharacterSpell}
 */
export const toCharacterSpell = (spell, { prepared = true } = {}) => {
  const letters = spell.components.split('').join(', ')
  return {
    id: uuidv4(), catalogId: spell.id, name: spell.name, level: spell.level, school: spell.school,
    castingTime: spell.castingTime, range: distanceTextToFeet(spell.range),
    components: spell.material ? `${letters} (${spell.material})` : letters,
    duration: spell.duration, concentration: Boolean(spell.concentration), ritual: Boolean(spell.ritual),
    description: spell.description ?? '', prepared: spell.level === 0 ? true : prepared, page: spell.page,
  }
}
