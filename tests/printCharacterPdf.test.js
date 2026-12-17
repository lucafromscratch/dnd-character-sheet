import { afterEach, describe, expect, it } from 'vitest'
import { PDFDocument, PDFName } from 'pdf-lib'
import { locale } from '../src/i18n/index.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { autofillDraft, buildCharacter, createDraft } from '../src/lib/characterBuilder.js'
import { CLASSES, SPELLS } from '../src/lib/dataAccess.js'
import { A4 } from '../src/lib/pdf/layout.js'
import { characterSheet } from '../src/lib/pdf/sheet.js'
import { spellComponents } from '../src/lib/pdf/spells.js'
import { characterPdfFilename, createCharacterPdf } from '../src/lib/printCharacterPdf.js'

const text = items => items.filter(item => item.type === 'text').map(item => item.value)
const numbered = (n, prefix) => Array.from({ length: n }, (_, i) => ({ name: prefix + (i + 1) }))
afterEach(() => locale.set('it'))

describe('Scheda A4 per la stampa', () => {
  it('mantiene le quattro sezioni anche senza classe, con numeri di pagina e attribuzione', () => {
    const { pages } = characterSheet(defaultCharacter())
    expect(pages).toHaveLength(4)
    expect(text(pages[0])).toContain('TALENTI')
    expect(text(pages[1])).toContain('INVENTARIO')
    expect(text(pages[2])).toContain('RITRATTO DEL PERSONAGGIO')
    expect(text(pages[3])).toContain('MOVIMENTO')
    expect(text(pages[3]).join(' ')).toContain('System Reference Document 5.2.1')
    pages.forEach((items, i) => expect(text(items).at(-1)).toBe('PAGINA ' + (i + 1) + ' / 4'))
  })

  it('crea un PDF di testo e tracciati senza immagini, anche se la scheda contiene un ritratto', async () => {
    const c = { ...defaultCharacter(), name: 'Èlia del Mare', portrait: 'data:image/png;base64,abc' }
    expect(characterPdfFilename(c)).toBe('Èlia_del_Mare_scheda.pdf')
    const blob = await createCharacterPdf(c, 'm')
    expect(blob.type).toBe('application/pdf')
    const doc = await PDFDocument.load(await blob.arrayBuffer())
    expect(doc.getTitle()).toBe(c.name)
    expect(doc.getPageCount()).toBe(4)
    for (const page of doc.getPages()) {
      expect(page.getSize()).toEqual({ width: A4[0], height: A4[1] })
      const resources = page.node.Resources()
      expect(resources.lookup(PDFName.of('Font')).keys().length).toBeGreaterThan(0)
      expect(resources.lookup(PDFName.of('XObject'))?.keys().length ?? 0).toBe(0)
    }
  })

  it('calcola gli slot di classe anche quando la scheda salva solo gli utilizzi', () => {
    const c = defaultCharacter()
    c.classes = [{ classId: 'wizard', level: 3 }]
    c.spellcasting = { ability: 'int', slots: { 1: { used: 2 } }, spells: [] }
    c.abilities.int = 18
    const page = characterSheet(c).pages[1]
    const dots = page.filter(item => item.type === 'circle' && item.x < 147 && item.y < 382)
    expect(dots.map(dot => dot.filled)).toEqual([true, true, false, false, false, false])
    expect(text(page)).toEqual(expect.arrayContaining(['+6', '14']))
  })

  it('distingue il Patto dagli slot normali e rispetta bonus e CD manuali', () => {
    const c = defaultCharacter()
    c.classes = [{ classId: 'wizard', level: 1 }, { classId: 'warlock', level: 3 }]
    c.spellcasting.manualStats = { attackBonus: 10, saveDC: 19 }
    c.spellcasting.slots = { pact: { used: 1 } }
    const page = characterSheet(c).pages[1]
    expect(text(page)).toEqual(expect.arrayContaining(['Patto 2°', '+10', '19']))
    expect(page.filter(item => item.type === 'circle' && item.x < 147 && item.y < 382)
      .map(dot => dot.filled)).toEqual([false, false, true, false])
  })

  it('separa le componenti verbali, somatiche e materiali senza perdere il testo libero', () => {
    expect(spellComponents({ components: 'V, S, M (un filo)' })).toMatchObject({ material: 'un filo' })
    expect(spellComponents({ components: 'SM', material: 'un cristallo' })).toEqual({ flags: 'SM', material: 'un cristallo' })
    expect(spellComponents({ components: 'Vetro rosso' })).toEqual({ flags: '', material: 'Vetro rosso' })
  })

  it('applica le unità di distanza anche al promemoria e ai dati degli incantesimi', () => {
    const c = defaultCharacter()
    c.abilities.str = 16
    c.attacks = [{ name: 'Pugnale', range: '20 ft', properties: 'Lancio (gittata 6/18)', notes: 'Gittata lunga 18 m' }]
    c.spellcasting.spells.push({ name: 'Luce', range: '60 ft', level: 0 })
    const { pages } = characterSheet(c, 'm')
    expect(text(pages[0])).toContain('9 m')
    expect(text(pages[0])).toContain('6/18 m · Lancio')
    expect(text(pages[1])).toContain('18 m')
    expect(text(pages[3]).join(' ')).toMatch(/fino a 4\.8 m.*colpire \+5, danni contundenti 4/)
    locale.set('en')
    const english = characterSheet(c, 'ft').pages
    expect(text(english[0])).toContain('30 ft')
    expect(text(english[0])).toContain('20/60 ft · Lancio')
    expect(text(english[1])).toContain('60 ft')
    expect(text(english[3]).join(' ')).toContain('16 ft')
    expect(text(english[3]).at(-1)).toBe('PAGE 4 / 4')
  })

  it('aggiunge pagine dopo la quarta senza perdere attacchi, magie non preparate, inventario o appunti', () => {
    const c = defaultCharacter()
    c.attacks = numbered(6, 'Arma')
    c.spellcasting.spells = numbered(41, 'Magia')
    c.equipment = numbered(26, 'Oggetto')
    c.backstory = 'Le colline e il mare. '.repeat(400) + 'FINE STORIA'
    c.notesData.entries = [{ title: 'Ritrovamento', body: 'Una lettera sigillata' }]
    c.features = [{ id: 'my_feat', name: 'Disegnare', description: 'Un rotolo di carta. '.repeat(150) + 'FINE PRIVILEGIO' }]
    const { pages } = characterSheet(c)
    expect(text(pages[0])).toContain('Arma5')
    expect(text(pages[1])).toEqual(expect.arrayContaining(['Oggetto25', 'Magia40']))
    expect(text(pages[2])).toContain('STORIA DEL PERSONAGGIO')
    expect(text(pages[3])).toContain('MOVIMENTO')
    const extra = pages.slice(4).flatMap(text)
    expect(extra).toEqual(expect.arrayContaining(['Arma6', 'Magia41', 'Oggetto26', 'Una lettera sigillata']))
    expect(extra.join(' ')).toContain('FINE STORIA')
    expect(extra.join(' ')).toContain('FINE PRIVILEGIO')
    expect(extra.at(-1)).toBe('PAGINA ' + pages.length + ' / ' + pages.length)
  })

  it('mantiene nell’anteprima gli alfabeti che richiedono i font del dispositivo', () => {
    const sheet = characterSheet({ ...defaultCharacter(), name: 'Θάλεια' })
    expect(sheet.needsSystemFonts).toBe(true)
    expect(text(sheet.pages[0])).toContain('Θάλεια')
  })

  it.each(CLASSES.map(c => c.id))('impagina %s al livello 20 senza testo fuori pagina', classId => {
    const draft = autofillDraft({ ...createDraft(), name: 'Elia', speciesId: 'human', backgroundId: 'soldier', level: 20, classId }, SPELLS)
    const c = normalizeCharacter(buildCharacter(draft, SPELLS))
    const { pages, needsSystemFonts } = characterSheet(c)
    expect(needsSystemFonts).toBe(false)
    const labels = pages.flat().filter(item => item.type === 'text')
    expect(labels.filter(item => !(item.x >= 0 && item.x + item.width <= A4[0] && item.y > item.size && item.y < A4[1]))).toEqual([])
    expect(labels.map(item => item.value).join(' ')).not.toMatch(/undefined|NaN|\{\w+\}|printPdf\./)
  })
})
