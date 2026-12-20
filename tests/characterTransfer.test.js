import { describe, it, expect } from 'vitest'
import example from '../docs/examples/homebrew.json'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { exportSheet, importSheet } from '../src/lib/characterTransfer.js'
import { customSchema, emptyCustom, makeModel, syncCustomCharacter } from '../src/lib/customContent.js'
import { acquireFeat, changeFeat } from '../src/lib/libraryFeats.js'
import { fromCustomModel, personalWeaponPatch } from '../src/lib/sheetEntries.js'
import { restPatch } from '../src/lib/health.js'

const library = customSchema.parse(example)
const [persona] = library.data.feats
const id = 'homebrew/' + persona.id
const transfer = (c, lib) => JSON.parse(JSON.stringify(exportSheet(c, lib, 'SRD')))
function adventurer() {
  const c = acquireFeat(defaultCharacter(), persona, { language: 'Elfico' }, 'background:artisan', 1)
  c.resources[id] = { used: 1 }
  return c
}

describe('Trasferimento della scheda e dei contenuti homebrew', () => {
  it('trasferisce solo i modelli in uso, una volta per ID e lista, separati dalle modifiche locali', () => {
    const lib = structuredClone(library)
    const weapon = makeModel('weapons', { name: 'Luna', damageDice: '1d6' }, 'luna')
    const item = makeModel('items', { name: 'Argento' }, 'luna')
    const spell = makeModel('spells', { name: 'Luce tenue', level: 1 }, 'luce')
    const trait = makeModel('traits', { name: 'Vista' }, 'vista')
    lib.data.weapons.push(weapon)
    lib.data.items.push(item, makeModel('items', { name: 'Altro personaggio' }, 'altro'))
    lib.data.spells.push(spell)
    lib.data.traits.push(trait)
    const c = adventurer()
    const attack = { ...fromCustomModel('weapons', weapon), gear: { qty: 1, weight: 0 }, notes: 'Privato' }
    Object.assign(c, personalWeaponPatch(c, attack))
    c.equipment.push({ ...fromCustomModel('items', item), name: 'Mio argento', customOverrides: ['name'] })
    c.spellcasting.spells.push({ ...fromCustomModel('spells', spell), prepared: true })
    c.features.push(fromCustomModel('traits', trait))
    const json = transfer(c, lib)
    expect(json.meta.srdAttribution).toBe('SRD')
    expect(json.homebrew.data).toEqual({ weapons: [weapon], items: [item], spells: [spell], traits: [trait], feats: [persona] })
    expect(c.homebrew).toBeUndefined()
    const result = importSheet(json, emptyCustom())
    expect(result.sheet.homebrew).toBeUndefined()
    const restored = syncCustomCharacter(result.sheet, result.library)
    expect(restored.attacks).toEqual(c.attacks)
    expect(restored.equipment).toEqual(c.equipment)
    expect(restored.spellcasting.spells[0].prepared).toBe(true)
    expect(restored.features).toEqual(c.features)
    expect(restored.resources).toEqual(c.resources)
    expect(transfer(restored, result.library)).toEqual(json)
    expect(importSheet(json, result.library).library).toBe(result.library)
  })

  it('recupera il modello di un talento mancante senza fissare la lingua scelta dal personaggio', () => {
    const file = transfer(adventurer(), emptyCustom())
    expect(file.homebrew.data.feats).toEqual([persona])
    expect(file.features[0].acquired.selections).toEqual({ language: 'Elfico' })
  })

  it('risolve collisioni senza sovrascrivere la libreria né perdere fonti e contatori', () => {
    const c = adventurer()
    c.speciesChoices.human__versatile = id
    c.spellcasting.spells.push({ source: id + '|class:wizard' })
    c.notes = id
    const file = transfer(c, library)
    const original = structuredClone(file)
    const current = structuredClone(library)
    current.data.feats[0].name = 'Versione locale'
    const result = importSheet(file, current)
    expect(file).toEqual(original)
    expect(result.conflicts).toBe(1)
    expect(result.library.data.feats).toHaveLength(2)
    expect(result.library.data.feats[0].name).toBe('Versione locale')
    expect(current.data.feats).toHaveLength(1)
    const model = result.library.data.feats[1]
    const key = 'homebrew/' + model.id
    expect(key).not.toBe(id)
    const next = syncCustomCharacter(result.sheet, result.library)
    expect(next.features[0]).toMatchObject({ name: persona.name, id: key, customRef: { group: 'feats', id: model.id } })
    expect(next.resources).toEqual({ [key]: { used: 1 } })
    expect(restPatch(next, 'long').resources[key].used).toBe(0)
    expect(next.skillProfSources.nature).toEqual([{ level: 1, source: key }])
    expect(next.speciesChoices.human__versatile).toBe(key)
    expect(next.spellcasting.spells[0].source).toBe(key + '|class:wizard')
    expect(next.notes).toBe(id)
    expect(changeFeat(next, model, { language: 'Gigante' }, next.features[0]).languages).toBe('Gigante')
    expect(importSheet(file, result.library).library).toBe(result.library)
  })

  it('ignora modelli non referenziati e rifiuta pacchetti o allegati non validi', () => {
    const current = emptyCustom()
    expect(importSheet(library, current)).toBeNull()
    expect(transfer(defaultCharacter(), library)).not.toHaveProperty('homebrew')
    expect(importSheet({ ...defaultCharacter(), homebrew: library }, current).library).toBe(current)
    expect(importSheet(adventurer(), current).sheet.resources[id].used).toBe(1)
    expect(() => importSheet({ ...adventurer(), homebrew: { manifest: { id: 'book' } } }, current)).toThrow()
    expect(current).toEqual(emptyCustom())
  })
})
