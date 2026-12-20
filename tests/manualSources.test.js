import { describe, it, expect } from 'vitest'
import { get } from 'svelte/store'
import { t } from '../src/i18n/index.js'
import { ORIGIN_FEATS, FEATS, origins, books } from '../src/lib/dataAccess.js'
import { referenceSources, selectedSources } from '../src/lib/catalogChoices.js'
import { savedSources } from '../src/lib/data/sourceIndex.js'
import { manualCatalog, manualPage } from '../src/components/ui/manual.js'
import { acquireFeat, libraryFeat, featOption } from '../src/lib/libraryFeats.js'
import { customSchema, emptyCustom, makeModel } from '../src/lib/customContent.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { featureGroups } from '../src/lib/sheetFeatures.js'
import { exportSheet, importSheet } from '../src/lib/characterTransfer.js'
import example from '../docs/examples/homebrew.json'

const tr = get(t)
const library = customSchema.parse(example)
const [model] = library.data.feats
const { index } = manualCatalog(tr, library)
const sourceIds = ref => referenceSources(ref).map(s => s.id)

describe('Fonti e lettura dei talenti', () => {
  it('mostra la fonte salvata anche senza il manuale installato', () => {
    expect(savedSources({ packageId: 'phb-2024-it', packageName: 'Manuale del Giocatore 2024' }))
      .toEqual([{ id: 'phb-2024-it', name: 'Manuale del Giocatore 2024', label: 'PHB-2024' }])
    expect(savedSources({ packageId: '#srd' })[0].label).toBe('SRD')
    expect(savedSources(undefined)).toEqual([])
  })

  it('apre la stessa voce Homebrew dalla lista e dalla scheda senza rivelare le scelte dello gnomo', () => {
    const { reference } = featOption(libraryFeat(model))
    const page = manualPage(index, reference)
    const article = index.get(page.key)
    expect(sourceIds(reference)).toEqual(['#homebrew'])
    expect(article.sources[0]).toMatchObject({ name: 'Homebrew', label: 'HOMEBREW' })
    expect(article.fields).toEqual(expect.arrayContaining([
      { label: 'Competenze nelle abilità', value: 'Natura, Sopravvivenza, Addestrare Animali' },
      { label: 'Lingue', value: '1 a scelta' }, { label: 'Utilizzi', value: 1 },
      { label: 'Ricarica', value: 'un riposo lungo' },
    ]))
    expect(JSON.stringify(article)).not.toContain('Elfico')
    const c = acquireFeat(defaultCharacter(), model, { language: 'Elfico' }, 'background:artisan')
    const [item] = featureGroups(c, index, tr).flatMap(g => g.items)
    expect(item.reference).toEqual(reference)
    expect(c.languages).toBe('Elfico')
    const missing = manualCatalog(tr, emptyCustom()).index
    const [fallback] = featureGroups(c, missing, tr).flatMap(g => g.items)
    expect(manualPage(missing, fallback.reference).article.fields).toEqual(article.fields)
    expect(missing.has(page.key)).toBe(false)
  })

  it('mostra i valori ammessi, il tipo di azione e la ricarica anche per un altro talento', () => {
    const other = makeModel('feats', { name: 'Guida', category: 'general',
      benefits: { uses: 2, recharge: 'short', combat: 'bonus' },
      choices: [{ type: 'skill', options: ['nature', 'survival'] }],
    }, 'guida')
    const lib = emptyCustom()
    lib.data.feats.push(other)
    const { index: catalog } = manualCatalog(tr, lib)
    const { reference } = featOption(libraryFeat(other))
    const entry = catalog.get(manualPage(catalog, reference).key)
    expect(entry.fields.map(f => f.value)).toEqual(['1 a scelta · Natura, Sopravvivenza', 2, 'un riposo breve', tr('turn.bonus')])
  })

  it('legge un talento locale senza aggiungerlo alla libreria', () => {
    const c = defaultCharacter()
    c.features.push({ id: 'mio', customFeat: true, name: 'Solo mio', benefits: { languages: ['Nanico'] } })
    const [item] = featureGroups(c, index, tr).flatMap(g => g.items)
    const page = manualPage(index, item.reference)
    expect(page.article.name).toBe('Solo mio')
    expect(page.article.fields[0].value).toBe('Nanico')
    expect(index.has(page.key)).toBe(false)
  })

  it('mantiene Elfico solo sulla scheda anche importando il precedente JSON completo', () => {
    const c = acquireFeat(defaultCharacter(), model, { language: 'Elfico' })
    const old = structuredClone(exportSheet(c, library, 'SRD'))
    old.homebrew.data.feats[0].choices[0].suggested = ['Elfico']
    old.features[0].choices[0].suggested = ['Elfico']
    const parsed = importSheet(old, library)
    expect(parsed.conflicts).toBe(0)
    const file = exportSheet(normalizeCharacter(parsed.sheet), parsed.library, 'SRD')
    expect(file.features[0].acquired.selections).toEqual({ language: 'Elfico' })
    expect(JSON.stringify(file)).not.toContain('suggested')
    expect(JSON.stringify(file.homebrew)).not.toContain('Elfico')
  })

  it('usa le fonti della voce effettiva, anche per stringhe e per i riferimenti senza suffisso', () => {
    for (const feat of FEATS) {
      const { reference } = featOption(feat)
      const sources = referenceSources(reference)
      expect(sources.length, feat.id).toBeGreaterThan(0)
      expect(sources).toEqual(origins('feats', feat.id))
      expect(sources).toEqual(referenceSources('feat:' + feat.id))
      expect(manualPage(index, reference)).not.toBeNull()
    }
    const srdFeat = ORIGIN_FEATS.find(f => origins('feats', f.id + '@#srd').some(s => s.id === '#srd'))
    expect(selectedSources('feat', srdFeat.id + '@#srd').map(s => s.label)).toEqual(['SRD'])
    expect(referenceSources({ type: 'class', id: 'fighter', feature: 'second_wind' })).toEqual(origins('features', 'second_wind'))
    for (const book of books) {
      expect([...index.values()].some(e => e.sources.some(s => s.id === book.id))).toBe(true)
    }
  })
})
