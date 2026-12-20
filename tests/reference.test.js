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

  it('conserva le altezze e mostra una sola serie di statistiche per specie', () => {
    for (const entry of entries.filter(item => item.type === 'species')) {
      expect(entry.description).not.toMatch(/^(tipo di creatura|taglia|velocità):/im)
      expect(entry.fields).toHaveLength(3)
      expect(entry.fields.filter(field => field.speed)).toHaveLength(1)
    }
    const elf = entries.find(item => item.id === 'species:elf')
    // The full manual gives only a size. Heights belong to the SRD edition.
    const srdElf = entries.find(item => item.type === 'species' && item.id.split('@')[0] === 'species:elf'
      && item.sources.some(source => source.id === '#srd'))
    expect(srdElf.fields[1].value).toContain('150–180 cm')
    expect(elf.fields[1].value).toContain('Media')
    expect(elf.sections.find(item => item.id === 'elf__elven_lineage').options[0].grants)
      .toContainEqual({ spell: 'dancing_lights' })
  })

  it('separa le regole delle varianti e indicizza solo opzioni valide', () => {
    expect(entries.some(item => item.id.endsWith('__undefined'))).toBe(false)
    expect(new Set(entries.map(item => item.id)).size).toBe(entries.length)
    const trait = entries.find(item => item.id === 'trait:gnome__gnomish_lineage')
    expect(trait.description).not.toContain('Gnomo delle foreste.')
    expect(trait.options[0].rule).toContain('illusione minore')
    expect(trait.options[0].rule).not.toContain('Gnomo delle rocce.')
  })

  it('preserva equipaggiamento e variante del talento senza duplicare i dati del background', () => {
    const entry = entries.find(item => item.id === 'background:acolyte')
    expect(entry.description).not.toMatch(/Talento:|Punteggi di caratteristica:/)
    expect(entry.fields.find(field => field.link === 'feat:magic_initiate').value).toMatch(/chierico/i)
    expect(entry.fields.some(field => /50 mo/i.test(field.value))).toBe(true)
  })
})
