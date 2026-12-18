import { toolName } from '../i18n/index.js'
import { characterLabel } from './characterCatalog.js'
import { findFeature, findSubclassFeature, findTrait, findFeat } from './dataAccess.js'

/** Il record del catalogo (privilegio di classe, di sottoclasse, tratto di specie o talento) per un id salvato sulla scheda. */
export const featureRecord = (id, classId) => findFeature(id, classId) ?? findSubclassFeature(id) ?? findTrait(id) ?? findFeat(id) ?? null

export function pickLabel(c, type, value) {
  if (type === 'skillOrTool') {
    const colon = value.indexOf(':')
    return colon > 0 ? pickLabel(c, value.slice(0, colon), value.slice(colon + 1)) : value
  }
  if (type === 'tool') return toolName(value)
  const group = {
    skill: 'skills', expertise: 'skills', ability: 'abilities', savingThrow: 'abilities',
    spellList: 'classes', spell: 'spells',
  }[type]
  return group ? characterLabel(c, group, value) : value
}
