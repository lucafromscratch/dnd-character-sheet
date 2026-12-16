import { describe, it, expect } from 'vitest'
import { TRAITS as traits, SPELLS as spells } from '../src/lib/dataAccess.js'
import { grantItems } from '../src/lib/speciesGrants.js'

const LABELS = { 'spells.cantrip': 'Trucchetto', 'spells.fieldCastingTime': 'Tempo di Lancio', 'spells.fieldRange': 'Gittata', 'spells.fieldDuration': 'Durata', 'wizard.fromCharacterLevel': 'Dal livello {level}', 'wizard.concentration': 'concentrazione', 'wizard.ritual': 'rituale' }
const t = (k) => LABELS[k] ?? k
const format = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k])
const ctx = { t, format, unit: 'm' }
const byId = Object.fromEntries(spells.map((s) => [s.id, s]))
const options = traits.flatMap((tr) => (tr.choice?.type === 'option' ? tr.choice.options : []))
const option = (id) => options.find((o) => o.id === id)

describe('grantItems', () => {
  it('scrive tra parentesi le note come "sempre preparato", fuori dal nome dell\'incantesimo', () => {
    const items = grantItems(option('forest_gnome'), byId, ctx)
    expect(items.map((i) => i.title)).toEqual([byId.minor_illusion.name, byId.speak_with_animals.name + ' (sempre preparato)'])
  })
  it('descrive ogni incantesimo con la scheda tecnica dei dati', () => {
    const [minore] = grantItems(option('forest_gnome'), byId, ctx)
    expect(minore.text).toBe(`Trucchetto · Illusione\n\nTempo di Lancio: azione · Gittata: 9 m · Durata: 1 minuto\n\n${byId.minor_illusion.description}`)
  })
  it('può omettere la descrizione completa per la creazione guidata', () => {
    const [minore] = grantItems(option('forest_gnome'), byId, { ...ctx, includeDescription: false })
    expect(minore.text).toBe('Trucchetto · Illusione\n\nTempo di Lancio: azione · Gittata: 9 m · Durata: 1 minuto')
  })
  it('indica da quale livello si ottiene e usa solo la prima parte dei tempi di lancio lunghi', () => {
    const items = grantItems(option('infernal'), byId, ctx)
    const intimorire = items.find((i) => i.reference?.id === 'hellish_rebuke')
    expect(intimorire.title).toBe(byId.hellish_rebuke.name)
    expect(intimorire.text.split('\n')[0]).toBe('Dal livello 3 · 1° · Invocazione')
    expect(intimorire.text).toContain('Tempo di Lancio: reazione ·')
  })
  it('tiene le voci senza incantesimo come semplici titoli', () => {
    const items = grantItems(option('rock_gnome'), byId, ctx)
    expect(items.map((i) => i.title)).toEqual(['Riparare', 'Prestidigitazione', 'Può creare piccoli congegni meccanici'])
    expect(items[2].text).toBeUndefined()
  })
  it('mostra comunque i titoli se il catalogo non è ancora caricato', () => {
    const items = grantItems(option('forest_gnome'), {}, ctx)
    expect(items.map((i) => i.title)).toEqual([byId.minor_illusion.name, byId.speak_with_animals.name + ' (sempre preparato)'])
    expect(items.every((i) => !i.text)).toBe(true)
  })
  it('ogni incantesimo citato dai lignaggi esiste nei dati', () => {
    for (const o of options) for (const g of o.grants ?? []) if (g.spell) expect(byId[g.spell], `${o.id}: ${g.spell}`).toBeTruthy()
  })
  it('senza "grants" ripiega sul riassunto separato da punti e virgola', () => {
    expect(grantItems({ summary: 'a b; c' }, {}, ctx).map((i) => i.title)).toEqual(['A b', 'C'])
  })
})
