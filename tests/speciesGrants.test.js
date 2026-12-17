import { describe, it, expect } from 'vitest'
import { TRAITS as traits, SPELLS as spells, getSpecies } from '../src/lib/dataAccess.js'
import { createDraft, autofillDraft, buildCharacter, validateStep } from '../src/lib/characterBuilder.js'
import { grantItems, speciesBenefits, optionGrants } from '../src/lib/speciesGrants.js'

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

describe('benefici del lignaggio', () => {
  const lineage = 'elf__elven_lineage'
  const elf = getSpecies('elf')
  const draftFor = choice => autofillDraft({
    ...createDraft(), classId: 'fighter', backgroundId: 'soldier', speciesId: 'elf', speciesChoices: { [lineage]: choice },
  }, spells)

  it('aggiorna portata e velocità senza alterare la specie di partenza', () => {
    for (const [choice, speed, range] of [['drow', 30, 36], ['wood_elf', 35, 18], ['', 30, 18]]) {
      const result = speciesBenefits(elf, { [lineage]: choice })
      expect(result.speed).toBe(speed)
      expect(result.traits.find(trait => trait.id === 'darkvision').range).toBe(range)
    }
    const drow = buildCharacter(draftFor('drow'), spells)
    expect(drow.features.find(feature => feature.id === 'darkvision').description).toContain('36 metri')
    expect(buildCharacter(draftFor('wood_elf'), spells).speed).toBe(35)
  })

  it('mostra la velocità una volta sola e distingue il bonus del lignaggio', () => {
    const wood = option('wood_elf')
    expect(optionGrants(wood, elf)[0]).toMatchObject({ speedChange: 5 })
    expect(optionGrants(wood, elf, { wizard: true }).every(item => item.spell)).toBe(true)
    expect(optionGrants(wood)).toEqual(wood.grants)
  })

  it('richiede il trucchetto dell’elfo alto e lo esclude se cambia il lignaggio', () => {
    const draft = draftFor('high_elf')
    const cantrip = draft.speciesSpellChoices[lineage]
    expect(byId[cantrip].level).toBe(0)
    expect(validateStep({ ...draft, speciesSpellChoices: {} }, 'species')).toContain('speciesSpell:' + lineage)
    expect(buildCharacter(draft, spells).spellcasting.spells.some(item => item.name === byId[cantrip].name)).toBe(true)
    draft.speciesChoices[lineage] = 'wood_elf'
    expect(buildCharacter(draft, spells).spellcasting.spells.some(item => item.name === byId[cantrip].name)).toBe(false)
  })
})
