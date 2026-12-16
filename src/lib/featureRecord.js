import { findFeature, findSubclassFeature, findTrait, findFeat } from './dataAccess.js'

/** Il record del catalogo (privilegio di classe, di sottoclasse, tratto di specie o talento) per un id salvato sulla scheda. */
export const featureRecord = (id, classId) => findFeature(id, classId) ?? findSubclassFeature(id) ?? findTrait(id) ?? findFeat(id) ?? null
