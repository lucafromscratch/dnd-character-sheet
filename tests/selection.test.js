import { describe, expect, it } from 'vitest'
import { get } from 'svelte/store'
import { t } from '../src/i18n/index.js'
import { manualEntry, previewText } from '../src/components/ui/manual.js'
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

describe('anteprima del manuale', () => {
  it('mostra i tratti della specie senza ripetere le statistiche', () => {
    const elf = manualEntry({ type: 'species', id: 'elf' }, get(t))
    expect(previewText(elf)).toContain(elf.sections[0].title)
    expect(previewText(elf)).not.toContain(elf.fields[1].label + ':')
  })

  it('mantiene il testo completo disponibile quando limita una descrizione lunga', () => {
    const entry = { description: 'Descrizione di prova. '.repeat(30) }
    const preview = previewText(entry)
    expect(preview.length).toBeLessThanOrEqual(280)
    expect(entry.description.startsWith(preview)).toBe(true)
    expect(entry.description.length).toBeGreaterThan(280)
  })
})
