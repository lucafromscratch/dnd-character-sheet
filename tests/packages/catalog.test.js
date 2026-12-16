import { describe, expect, it } from 'vitest'
import { composeCatalog } from '../../src/lib/data/composeCatalog.js'
import { packageSchema } from '../../src/lib/data/packageSchema.js'

function pack(data, id = 'demo') {
  return {
    manifest: { id, name: 'Demo', version: '1.0.0', language: 'it', ruleset: '2024', schemaVersion: 2 },
    data,
  }
}
const record = id => ({ id, name: id.toUpperCase() })

describe('composizione del catalogo', () => {
  it('sostituisce record interi e conserva gli ID non inclusi e gli altri gruppi', () => {
    const base = {
      equipment: { gear: [{ ...record('a'), cost: { amount: 1 } }, record('b')], armor: [] },
      traits: [record('a')],
    }
    const first = pack({ equipment: { gear: [record('a'), record('c')] } })
    const last = pack({ equipment: { gear: [{ ...record('a'), name: 'Ultimo' }] } }, 'secondo')
    const result = composeCatalog(base, [first, last])
    expect(result.equipment).toEqual({ gear: [{ id: 'a', name: 'Ultimo' }, record('b'), record('c')], armor: [] })
    expect(result.traits).toEqual([record('a')])
    expect(composeCatalog(base, [first]).equipment.gear[0]).toEqual(record('a'))
    expect(composeCatalog(base, [])).toEqual(base)
  })

  it('conserva l’ordine del pacchetto completo anche se la base ha una prima scelta diversa', () => {
    const traits = ['a', 'b', 'c'].map(record)
    expect(composeCatalog({ traits: [traits[2]] }, [pack({ traits })]).traits).toEqual(traits)
  })

  it('non condivide gli oggetti annidati con le sorgenti', () => {
    const base = { features: [{ ...record('a'), effects: [{ value: 1 }] }] }
    const extra = pack({ features: [{ ...record('b'), effects: [{ value: 2 }] }] })
    const result = composeCatalog(base, [extra])
    for (const row of result.features) row.effects[0].value = 0
    expect(base.features[0].effects[0].value).toBe(1)
    expect(extra.data.features[0].effects[0].value).toBe(2)
  })

  it('risolve riferimenti tra pacchetti solo dopo la composizione', () => {
    const species = { ...record('popolo'), size: 'Media', speed: 30, creatureType: 'Umanoide',
      traits: ['luce', { id: 'ombra', range: 12 }] }
    const extra = pack({ species: [species] })
    const base = { traits: [record('luce')] }
    expect(() => composeCatalog(base, [extra])).toThrow(/species\/popolo.*traits\/ombra/)
    const other = pack({ traits: [record('ombra')] }, 'ombre')
    expect(composeCatalog(base, [extra, other]).species).toEqual([species])
  })

  it('accetta una collezione facoltativa vuota senza cancellare la base', () => {
    expect(composeCatalog({}, [pack({ maneuvers: [] })])).toEqual({ maneuvers: [] })
    const base = { maneuvers: [record('a')] }
    expect(composeCatalog(base, [pack({ maneuvers: [] })])).toEqual(base)
  })
})

describe('formato v2', () => {
  it.each([
    ['versione dello schema', { schemaVersion: 1 }],
    ['versione dei dati', { version: '1' }],
    ['lingua', { language: 'en' }],
    ['regolamento', { ruleset: '2014' }],
    ['nome', { name: ' ' }],
    ['ID', { id: '../altro' }],
  ])('rifiuta %s non valida nel manifest', (_, fields) => {
    const extra = pack({ features: [record('a')] })
    Object.assign(extra.manifest, fields)
    expect(() => composeCatalog({}, [extra])).toThrow(/manifest/)
  })

  it.each([
    [{}, /senza collezioni/],
    [{ equipment: {} }, /senza collezioni/],
    [{ legacyIds: {} }, /legacyIds/],
    [{ spells: {} }, /spells/],
    [{ classes: [record('a')] }, /hitDie/],
    [{ traits: [record('constructor')] }, /riservato/],
    [{ skills: [{ name: 'Forza' }] }, /skills.0.id/],
    [{ traits: [record('a'), record('a')] }, /traits.1.id.*duplicato/],
    [{ equipment: { gear: [record('a'), record('a')] } }, /gear.1.id.*duplicato/],
    [{ equipment: { extra: [] } }, /extra/],
    [{ rules: { standardArray: [] } }, /rules/],
    [{ referenceSections: { class: {} } }, /referenceSections/],
    [{ skills: [{ ...record('a'), ability: 'dex' }] }, /abilities\/dex/],
    [{ features: [{ ...record('a'), upgradeOf: 'base' }] }, /features\/base/],
    [{ feats: [{ ...record('a'), category: 'fighting_style', prerequisiteFeature: 'b' }] }, /features\/b/],
    [{ feats: [{ ...record('a'), category: 'origin', choices: [
      { id: 'instruments', type: 'tool', options: ['musical_instrument:missing'] },
    ] }] }, /tools\/musical_instrument:missing/],
    [{ traits: [{ ...record('a'), choice: {
      type: 'option', options: [{ ...record('b'), grants: [{ spell: 'c' }] }],
    } }] }, /traits\/a\/b.*spells\/c/],
  ])('rifiuta dati non validi, caso %#', (data, error) => {
    expect(() => composeCatalog({}, [pack(data)])).toThrow(error)
  })

  it('rifiuta pacchetti con lo stesso ID e duplicati nella base', () => {
    const p = pack({ traits: [record('a')] })
    expect(() => composeCatalog({}, [p, p])).toThrow(/Pacchetto duplicato/)
    expect(() => composeCatalog({ traits: [record('a'), record('a')] }, [])).toThrow(/base.traits/)
  })

  it('esporta uno schema per gli editor a partire dallo stesso contratto', () => {
    const schema = packageSchema.toJSONSchema({ reused: 'ref' })
    expect(schema.required).toEqual(['manifest', 'data'])
    expect(schema.properties.manifest.properties.schemaVersion.const).toBe(2)
  })
})
