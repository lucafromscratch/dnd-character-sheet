// The Home archive checks IDs and sources without reading rule descriptions.
import index from 'virtual:srd-index'
import abilities from '../../data/abilities.json'
import skills from '../../data/skills.json'
import classes from '../../data/classes.json'
import species from '../../data/species.json'
import backgrounds from '../../data/backgrounds.json'
import equipment from '../../data/equipment.json'
import maneuvers from '../../data/maneuvers.json'
import rules from '../../data/rules.json'
import referenceSections from '../../data/referenceSections.json'
import legacyIds from '../../data/legacyIds.json'

export { legacyIds }
export const base = {
  abilities, skills, ...index, classes, species, backgrounds, equipment, maneuvers,
  rules, referenceSections,
}
