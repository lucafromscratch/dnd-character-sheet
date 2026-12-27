// The Home archive checks IDs and sources without reading spell descriptions.
import abilities from '../../data/abilities.json'
import skills from '../../data/skills.json'
import conditions from '../../data/conditions.json'
import classes from '../../data/classes.json'
import features from '../../data/features.json'
import subclasses from '../../data/subclasses.json'
import subclassFeatures from '../../data/subclassFeatures.json'
import species from '../../data/species.json'
import traits from '../../data/traits.json'
import backgrounds from '../../data/backgrounds.json'
import feats from '../../data/feats.json'
import equipment from '../../data/equipment.json'
import maneuvers from '../../data/maneuvers.json'
import masteryRules from '../../data/masteryRules.json'
import spells from 'virtual:srd-spells-index'
import rules from '../../data/rules.json'
import referenceSections from '../../data/referenceSections.json'
import legacyIds from '../../data/legacyIds.json'

export { legacyIds }
export const base = {
  abilities, skills, conditions, classes, features, subclasses, subclassFeatures,
  species, traits, backgrounds, feats, equipment, maneuvers, masteryRules, spells,
  rules, referenceSections,
}
