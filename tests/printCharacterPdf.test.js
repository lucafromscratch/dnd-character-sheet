import { afterEach, describe, expect, it } from 'vitest'
import { PDFDocument, PDFName } from 'pdf-lib'
import { setLocale } from '../src/i18n/index.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { autofillDraft, buildCharacter, createDraft } from '../src/lib/characterBuilder.js'
import { applyLevelUp, hpGain, levelUpDraft, removeClassPatch } from '../src/lib/levelUp.js'
import { CLASSES, SPELLS } from '../src/lib/dataAccess.js'
import { A4 } from '../src/lib/pdf/layout.js'
import { SHEET_PORTRAIT } from '../src/lib/portrait.js'
import { characterSheet } from '../src/lib/pdf/sheet.js'
import { spellComponents } from '../src/lib/pdf/spells.js'
import { characterPdfFilename, createCharacterPdf } from '../src/lib/printCharacterPdf.js'

const text = items => items.filter(item => item.type === 'text').map(item => item.value)
const portrait = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const numbered = (n, prefix) => Array.from({ length: n }, (_, i) => ({ name: prefix + (i + 1) }))
afterEach(() => setLocale('it'))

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

  it('lascia il riquadro vuoto se il ritratto non è valido', async () => {
    const c = { ...defaultCharacter(), name: 'Èlia del Mare', portrait: 'data:image/png;base64,abc' }
    expect(characterSheet(c).pages.flat().some(item => item.type === 'image')).toBe(false)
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

  it.each([
    ['jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/wAALCAABAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AD//Z'],
    ['png', 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVQI12P8v5SBgYEBAAlBAabnI/wJAAAAAElFTkSuQmCC'],
  ])('usa la foto intera %s nella biografia anche con il profilo zoomato', async (type, data) => {
    const portraitOriginal = 'data:image/' + type + ';base64,' + data
    const c = normalizeCharacter({ portrait, portraitOriginal, portraitFrame: { x: 0.6, y: 0.3, zoom: 3 } })
    const { pages } = characterSheet(c)
    const images = pages[2].filter(item => item.type === 'image')
    expect(images).toHaveLength(1)
    expect(images[0].src).toBe(portraitOriginal)
    const { x, y, width, height } = images[0]
    expect(width / height).toBeCloseTo(SHEET_PORTRAIT.width / SHEET_PORTRAIT.height)
    expect(x).toBeGreaterThan(20)
    expect(x + width).toBeLessThan(215)
    expect(y).toBeGreaterThan(40)
    expect(y + height).toBeLessThan(257)

    const pdf = await createCharacterPdf(c, 'm', { details: false, spells: false })
    const doc = await PDFDocument.load(await pdf.arrayBuffer())
    const objects = doc.getPages().map(page => page.node.Resources().lookup(PDFName.of('XObject')))
    expect(objects.map(dict => dict?.keys().length ?? 0)).toEqual([0, 0, 1, 0])
    const image = objects[2].lookup(objects[2].keys()[0])
    expect(image.dict.lookup(PDFName.of('Subtype'))).toEqual(PDFName.of('Image'))
    expect(image.dict.lookup(PDFName.of('Width')).asNumber()).toBe(2)
    expect(image.dict.lookup(PDFName.of('Height')).asNumber()).toBe(1)
  })

  it('mantiene il ritaglio delle vecchie schede se manca un originale valido', () => {
    const c = normalizeCharacter({ portrait, portraitOriginal: 'https://example.org/untrusted.jpg' })
    expect(characterSheet(c).pages[2].find(item => item.type === 'image').src).toBe(portrait)
  })

  it.each(['data:image/jpeg;base64,/9j/AAAA', 'data:image/png;base64,iVBORw0KGgo='])(
    'esporta la scheda anche se il ritratto è troncato dopo la firma (%s)', async portrait => {
      const c = normalizeCharacter({ portrait })
      expect(c.portrait).toBeTruthy()
      const pdf = await createCharacterPdf(c)
      const doc = await PDFDocument.load(await pdf.arrayBuffer())
      expect(doc.getPageCount()).toBe(4)
      expect(doc.getPage(2).node.Resources().lookup(PDFName.of('XObject'))?.keys().length ?? 0).toBe(0)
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

  it('applica le unità di distanza anche al promemoria e ai dati degli incantesimi', async () => {
    const c = defaultCharacter()
    c.abilities.str = 16
    c.attacks = [{ name: 'Pugnale', range: '20 ft', properties: 'Lancio (gittata 6/18)', notes: 'Gittata lunga 18 m' }]
    c.spellcasting.spells.push({ name: 'Luce', range: '60 ft', level: 0 })
    const { pages } = characterSheet(c, 'm')
    expect(text(pages[0])).toContain('9 m')
    expect(text(pages[0])).toContain('6/18 m · Lancio')
    expect(text(pages[1])).toContain('18 m')
    expect(text(pages[3]).join(' ')).toMatch(/fino a 4\.8 m.*colpire \+5, danni contundenti 4/)
    await setLocale('en')
    const english = characterSheet(c, 'ft').pages
    expect(text(english[0])).toContain('30 ft')
    expect(text(english[0])).toContain('20/60 ft · Lancio')
    expect(text(english[1])).toContain('60 ft')
    expect(text(english[3]).join(' ')).toContain('16 ft')
    expect(text(english[3]).at(-1)).toBe('PAGE 4 / 5')
    expect(text(english[4]).join(' ')).toContain('WEAPON PROPERTIES')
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

  it('riporta nel riquadro Talenti solo i nomi e sposta le descrizioni e i benefici nelle pagine successive', () => {
    const c = defaultCharacter()
    c.features = [
      { id: 'mio', customFeat: true, name: 'Sguardo vigile', description: 'Osserva il cielo.', benefits: { other: 'Leggi le stelle.' } },
      { id: 'alert', source: 'background:criminal', description: 'Allerta personalizzata' },
    ]
    const { pages } = characterSheet(c)
    const front = text(pages[0])
    expect(front).toContain('Sguardo vigile')
    expect(front).toContain('Allerta')
    expect(front.join(' ')).not.toMatch(/Osserva il cielo|Leggi le stelle|Allerta personalizzata/)
    const extra = pages.slice(4).flatMap(text).join(' ')
    expect(extra).toContain('LIVELLO 1 · TALENTI')
    expect(extra).toContain('Allerta personalizzata')
    expect(extra).toContain('Osserva il cielo.')
    expect(extra).toContain('Leggi le stelle.')
  })

  it('ordina per livello e riunisce i privilegi della stessa classe, seguiti dalla sua sottoclasse', () => {
    const c = defaultCharacter()
    c.classes = [{ classId: 'rogue', subclassId: 'thief', level: 3 }, { classId: 'fighter', level: 3 }]
    c.features = [
      { id: 'thief__fast_hands', source: 'subclass:thief' },
      { id: 'second_wind', source: 'class:fighter', level: 1 },
      { id: 'esempio1', name: 'Scelta A', source: 'class:rogue', level: 3 },
      { id: 'esempio2', name: 'Scelta B', source: 'class:rogue', level: 3 },
      { id: 'esempio3', name: 'Scelta C', source: 'class:fighter', level: 3 },
    ]
    c.resources.second_wind = { used: 1 }
    const { pages } = characterSheet(c)
    const front = text(pages[0])
    expect(front.join(' ')).toContain('Guerriero · Livello 1 Recuperare energie · 1/2 Ladro · Livello 3 Scelta A Scelta B Furfante · Livello 3 Mani veloci Guerriero · Livello 3 Scelta C')
    expect(front.filter(label => label === 'Ladro · Livello 3')).toHaveLength(1)
    const extra = pages.slice(4).flatMap(text).join(' ')
    expect(extra).toMatch(/LIVELLO 1 · GUERRIERO.*LIVELLO 3 · LADRO.*Scelta A.*Scelta B.*Mani veloci.*LIVELLO 3 · GUERRIERO/)
    expect(extra).toContain('Sottoclasse · Furfante')
  })

  it('tiene insieme classe e sottoclasse passando alla seconda colonna dei privilegi', () => {
    const c = defaultCharacter()
    c.classes = [{ classId: 'rogue', subclassId: 'thief', level: 10 }]
    c.features = [
      ...numbered(10, 'Privilegio ').map((f, i) => ({ ...f, id: 'p' + i, source: 'class:rogue', level: i + 1 })),
      { id: 's', name: 'Sottoclasse 10', source: 'subclass:thief', level: 10 },
    ]
    const front = characterSheet(c).pages[0]
    const item = name => front.find(row => row.value === name)
    expect(item('Privilegio 9').x).toBeLessThan(item('Privilegio 10').x)
    expect(item('Privilegio 10')).toMatchObject({ face: 'bold', x: item('Sottoclasse 10').x })
    for (const [heading, feature] of [['Ladro · Livello 10', 'Privilegio 10'], ['Furfante · Livello 10', 'Sottoclasse 10']]) {
      expect(item(heading)).toMatchObject({ face: 'small', x: item(feature).x })
      expect(item(heading).y).toBeLessThan(item(feature).y)
    }
  })

  it('mostra la frequenza dei talenti SRD senza attribuire usi ai talenti modificati o a quelli passivi', () => {
    const c = defaultCharacter()
    c.features = [
      { id: 'magic_initiate', source: 'background:sage' },
      { id: 'savage_attacker', source: 'background:soldier', description: 'Regola del tavolo' },
      { id: 'alert', source: 'background:criminal' },
    ]
    const front = text(characterSheet(c).pages[0])
    expect(front).toContain('1 lancio gratuito per riposo lungo')
    expect(front).not.toContain('1 per turno')
    expect(front).not.toContain('1/1')
  })

  it('indica il secondo livello di maestria senza dedurre quando è stata scelta ciascuna abilità', () => {
    const c = defaultCharacter()
    c.classes = [{ classId: 'rogue', level: 6 }]
    c.features = [{ id: 'expertise_rogue', source: 'class:rogue' }]
    c.skillProfSources = { stealth: [{ source: 'class:rogue', level: 2 }] }
    const { pages } = characterSheet(c)
    expect(text(pages[0]).join(' ')).toContain('Ladro · Livello 1 Maestria Ladro · Livello 6 Maestria')
    const extra = pages.slice(4).flatMap(text).join(' ')
    expect(extra).toContain('Abilità attuali · Furtività')
    expect(extra).toContain('LIVELLO 6 · LADRO Maestria Ottieni maestria in altre 2 abilità')
    expect(extra).not.toContain('Aumento dei punteggi')
  })

  it('usa i simboli circolari originali per competenza e maestria nella legenda e nelle abilità', () => {
    const c = defaultCharacter()
    c.skillOverrides = { arcana: { mode: 'proficiency', level: 2 }, stealth: { mode: 'proficiency', level: 1 } }
    const front = characterSheet(c).pages[0]
    const circles = front.filter(item => item.type === 'circle' && item.filled)
    for (const [skill, label, count] of [['Arcano', 'Esperto', 2], ['Furtività', 'Competente', 1]]) {
      const row = front.find(item => item.value === skill)
      const legend = front.find(item => item.value === label)
      expect(row.face).toBe('body')
      const marks = circles.filter(item => item.x === row.x - 22 && item.y === row.y - 2.5)
      const example = circles.filter(item => item.x === legend.x - 8 && item.y === legend.y - 3)
      expect(marks).toHaveLength(count)
      expect(marks.map(({ r, color }) => [r, color])).toEqual(example.map(({ r, color }) => [r, color]))
    }
  })

  it('usa la descrizione di classe del catalogo, le scelte e una sola voce per ogni proprietà delle armi', () => {
    const c = defaultCharacter()
    c.classes = [{ classId: 'fighter', level: 1 }]
    c.features = [{ id: 'fighting_style', source: 'class:fighter' }]
    c.featureChoices = { fighting_style: ['defense'] }
    c.attacks = [{ weaponId: 'dagger', name: 'Pugnale' }]
    c.equipment = [{ ref: 'dagger' }, { ref: 'shortsword' }]
    c.weaponMasteries = ['dagger']
    const { pages } = characterSheet(c, 'ft')
    expect(text(pages[0]).join(' ')).toContain('Guerriero · Livello 1 Stile di combattimento Difesa')
    const extra = pages.slice(4).flatMap(text)
    expect(extra).toContain('Difesa')
    expect(extra.join(' ')).toContain('ottiene un +1 alla Classe Armatura')
    expect(extra.join(' ')).not.toContain('Le regole di questo privilegio dipendono')
    expect(extra.filter(label => label === 'Accurata')).toHaveLength(1)
    expect(extra).toContain('Pugnale · Spada corta')
    expect(extra.join(' ')).toContain('Gittata normale 20 ft')
    expect(extra).toContain('Graffio')
    expect(extra).not.toContain('Vessazione')
  })

  it('conserva le scelte del talento e gli aumenti per livello durante creazione, avanzamento e riapertura', () => {
    const draft = autofillDraft({ ...createDraft(), classId: 'fighter', level: 5, speciesId: 'human', backgroundId: 'soldier' }, SPELLS)
    draft.asi[4] = { mode: 'plus2', a: 'str' }
    const c = normalizeCharacter(buildCharacter(draft, SPELLS))
    const next = autofillDraft(levelUpDraft(c, 'fighter'), SPELLS)
    next.asi[6] = { mode: 'split', a: 'con', b: 'dex' }
    const updated = { ...c, ...applyLevelUp(c, next, hpGain(c, 'fighter')) }
    const loaded = normalizeCharacter(JSON.parse(JSON.stringify(updated)))
    expect(loaded.features.find(f => f.id === 'skilled').picks[0].values).toHaveLength(3)
    const { pages } = characterSheet(loaded)
    expect(text(pages[0])).not.toContain('Aumento dei punteggi')
    const extra = pages.slice(4).flatMap(text).join(' ')
    expect(extra).toMatch(/LIVELLO 4 · GUERRIERO.*Forza \+2.*LIVELLO 6 · GUERRIERO.*Costituzione \+1, Destrezza \+1/)
    expect(removeClassPatch(loaded, 'fighter').abilityChoices).toEqual([])
  })

  it('rende indipendenti i due allegati e ordina gli incantesimi per grado, anche non preparati', async () => {
    const c = defaultCharacter()
    c.features = [{ id: 'extra', name: 'Volo', description: 'Piume dorate' }]
    c.spellcasting.spells = [
      { name: 'Barriera', level: 2, description: 'Crea una barriera', prepared: false },
      { name: 'Scintilla', level: 0, description: 'Accende una candela' },
    ]
    const { pages } = characterSheet(c, 'm', { details: false })
    expect(pages).toHaveLength(5)
    expect(text(pages[4]).join(' ')).toMatch(/TRUCCHETTI.*Accende una candela.*INCANTESIMI DI LIVELLO 2.*Crea una barriera/)
    expect(text(pages[4])).not.toContain('Piume dorate')
    const details = characterSheet(c, 'm', { spells: false }).pages
    expect(details).toHaveLength(5)
    expect(text(details[4])).toContain('Piume dorate')
    expect(text(details[4])).not.toContain('Accende una candela')
    const blob = await createCharacterPdf(c, 'm', { details: false, spells: false })
    expect((await PDFDocument.load(await blob.arrayBuffer())).getPageCount()).toBe(4)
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
