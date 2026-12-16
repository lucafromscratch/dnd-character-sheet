import { describe, expect, it } from 'vitest'
import { buildReferenceEntries } from '../src/lib/reference.js'
import { getSpecies, getTrait } from '../src/lib/dataAccess.js'

describe('reference manual links', () => {
  const entries = buildReferenceEntries()

  it('opens a species trait instead of its parent species', () => {
    expect(entries.find((entry) => entry.id === 'trait:darkvision')).toMatchObject({
      name: 'Scurovisione',
      type: 'trait',
    })
  })

  it('uses the darkvision range of the selected species', () => {
    const gnome = getSpecies('gnome')
    const dwarf = getSpecies('dwarf')
    expect(getTrait(gnome.traits.find((trait) => typeof trait === 'object' && trait.id === 'darkvision'))).toMatchObject({ range: 18 })
    expect(getTrait(dwarf.traits.find((trait) => typeof trait === 'object' && trait.id === 'darkvision'))).toMatchObject({ range: 36 })
  })

  it('opens a specific species-trait option', () => {
    expect(entries.find((entry) => entry.id === 'traitOption:gnome__gnomish_lineage__forest_gnome')).toMatchObject({
      name: 'Gnomo delle foreste',
      type: 'traitOption',
    })
  })

  it('opens class and subclass features directly', () => {
    expect(entries.find((entry) => entry.id === 'classFeature:rage')).toMatchObject({ name: 'Ira' })
    expect(entries.find((entry) => entry.id === 'subclassFeature:path_of_the_berserker__frenzy')).toMatchObject({ name: 'Frenesia' })
  })
})
