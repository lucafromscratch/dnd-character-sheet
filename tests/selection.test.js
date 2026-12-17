import { describe, expect, it } from 'vitest'
import { get } from 'svelte/store'
import { t } from '../src/i18n/index.js'
import { manualCatalog, manualPage, ruleSummary, featureReference } from '../src/components/ui/manual.js'
import { filterOptions, toggleValue } from '../src/components/ui/selection.js'

describe('selezioni', () => {
  it('cerca in etichette, dettagli e suggerimenti ignorando gli accenti', () => {
    const options = [
      { value: 0, label: 'Trucchetto', detail: 'Velocità' },
      { value: 1, label: 'Incantesimo', hint: 'Concentrazione' },
    ]
    expect(filterOptions(options, ' VELOCITA ')).toEqual([options[0]])
    expect(filterOptions(options, 'concentrazione')).toEqual([options[1]])
    expect(filterOptions(options, 'TRUCC')).toEqual([options[0]])
    expect(filterOptions(options, ' ')).toEqual(options)
  })

  it('mantiene la selezione al limite e permette di liberare un posto', () => {
    const current = [0, 1]
    expect(toggleValue(current, 2, 2)).toEqual(current)
    expect(toggleValue(current, 0, 2)).toEqual([1])
    expect(toggleValue(current, 2, 0)).toEqual([0, 1, 2])
    expect(current).toEqual([0, 1])
  })
})

describe('navigazione del manuale', () => {
  const { index } = manualCatalog(get(t))

  it('apre la variante cercata nel contesto del tratto', () => {
    const page = manualPage(index, 'traitOption:elf__elven_lineage__drow')
    expect(page).toMatchObject({
      key: 'trait:elf__elven_lineage', anchor: 'elf__elven_lineage',
      choices: { elf__elven_lineage: 'drow' },
    })
  })

  it('mantiene una copia locale delle scelte e il collegamento al tratto', () => {
    const choices = { elf__elven_lineage: 'drow' }
    const page = manualPage(index, { type: 'species', id: 'elf', anchor: 'darkvision', choices })
    expect(page).toMatchObject({ key: 'species:elf', anchor: 'darkvision', choices })
    page.choices.elf__elven_lineage = 'wood_elf'
    expect(choices.elf__elven_lineage).toBe('drow')
    expect(manualPage(index, { type: 'species' })).toBeNull()
    expect(manualPage(index, 'spell:dancing_lights').anchor).toBe('')
  })

  it('individua il privilegio nella progressione della classe o sottoclasse', () => {
    for (const feature of [
      { id: 'arcane_recovery', source: 'class:wizard', level: 1 },
      { id: 'path_of_the_berserker__frenzy', source: 'subclass:path_of_the_berserker', level: 3 },
    ]) {
      const page = manualPage(index, featureReference(feature))
      const section = index.get(page.key).sections.find(item => item.id === page.anchor)
      expect(section.featureIds).toContain(page.feature)
    }
  })

  it('mostra integralmente le regole brevi e riassume i testi lunghi rispettando le frasi', () => {
    const first = 'Questa è una regola completa su come si applica un beneficio.'
    expect(ruleSummary(first)).toBe(first)
    expect(ruleSummary(first + ' ' + 'Seconda frase '.repeat(30))).toBe(first)
  })
})
