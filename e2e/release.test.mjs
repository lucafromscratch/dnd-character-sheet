import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { renderWorker } from '../scripts/offline.mjs'
import { serveBuild } from './site.mjs'

let browser
before(async () => { browser = await chromium.launch() })
after(async () => { await browser?.close() })

const mobile = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }
const button = (page, name) => page.getByRole('button', { name, exact: true })
const nameField = page => page.locator('.character-name')
const saved = page => page.getByText('Salvato su questo dispositivo', { exact: true }).waitFor()
const names = page => page.locator('.recent-name').allTextContents()

async function setup(t, options = {}) {
  const site = await serveBuild()
  t.after(site.close)
  const context = await browser.newContext({ locale: 'it-IT', ...options })
  context.setDefaultTimeout(10_000)
  const errors = []
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  const page = await context.newPage()
  return { ...site, context, page }
}

// Close Chromium between visits. Each launch must restore the worker, cache
// and IndexedDB from disk, including the first time a lazy module is used.
async function temporaryProfile(t) {
  const profile = await mkdtemp(join(tmpdir(), 'scheda-5e-'))
  let context
  const errors = []
  t.after(async () => {
    await context?.close()
    await rm(profile, { recursive: true, force: true })
    assert.deepEqual(errors, [])
  })
  return async offline => {
    await context?.close()
    context = await chromium.launchPersistentContext(profile, { ...mobile, locale: 'it-IT', offline })
    context.setDefaultTimeout(10_000)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    return page
  }
}

async function home(page) {
  await button(page, 'Personaggi').click()
  await button(page, 'Scheda vuota').waitFor()
}

async function upload(page, label, data) {
  const picker = page.waitForEvent('filechooser')
  await button(page, label).click()
  await (await picker).setFiles({
    name: 'prova.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  })
}

test('il nono personaggio rimane in Tutti dopo il riavvio e la migrazione conserva gli originali', async t => {
  const { page, url } = await setup(t)
  const recent = Array.from({ length: 8 }, (_, i) => ({
    name: 'Eroe ' + i, meta: { id: 'hero-' + i, updatedAt: 1700000000000 + i },
  }))
  const key = 'dnd-character-sheet.recent-characters.v1'
  await page.goto(url + 'ATTRIBUTION.txt')
  await page.evaluate(({ key, recent }) => localStorage.setItem(key, JSON.stringify(recent)), { key, recent })
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Nono')
  await saved(page)
  await home(page)
  await page.reload()
  await page.locator('.recent-name').first().waitFor()
  assert.equal((await names(page)).length, 8)
  await page.getByRole('button', { name: /^Tutti/ }).click()
  assert.deepEqual((await names(page)).sort(), [...recent.map(c => c.name), 'Nono'].sort())
  assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key), recent)
})

test('reimportare lo stesso ID come copia o sostituzione conserva la versione locale', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  const meta = { id: 'same-id' }
  await upload(page, 'Importa scheda', { meta, name: 'Locale' })
  await home(page)
  await upload(page, 'Importa scheda', { meta, name: 'Doppione' })
  await button(page, 'Salva come copia').click()
  assert.equal(await nameField(page).inputValue(), 'Doppione (copia)')
  await home(page)
  await upload(page, 'Importa scheda', { meta, name: 'Nuova' })
  await button(page, 'Sostituisci').click()
  assert.equal(await nameField(page).inputValue(), 'Nuova')
  await home(page)
  await page.reload()
  await page.getByRole('button', { name: /^Tutti/ }).click()
  assert.deepEqual((await names(page)).sort(), ['Doppione (copia)', 'Nuova'])
  await page.getByRole('button', { name: /^Cestino/ }).click()
  assert.deepEqual(await names(page), ['Locale'])
})

test('due finestre concorrenti possono salvare entrambe le versioni', async t => {
  const { page, context, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Aria')
  await saved(page)
  const other = await context.newPage()
  await other.goto(url)
  assert.equal(await nameField(other).inputValue(), 'Aria')
  await nameField(page).fill('Vento')
  await saved(page)
  await nameField(other).fill('Brezza')
  await other.locator('.save-warning').waitFor()
  await button(other, 'Salva come copia').click()
  await saved(other)
  await other.close()
  // The last saved copy is the active sheet, even when the older tab closes its own.
  await home(page)
  await page.reload()
  assert.equal(await nameField(page).inputValue(), 'Brezza (copia)')
  await home(page)
  await page.getByRole('button', { name: /^Tutti/ }).click()
  assert.deepEqual((await names(page)).sort(), ['Brezza (copia)', 'Vento'])
})

test('il ripristino del Diario conserva campagne, collegamenti e indizi su telefono', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  const openJournal = async () => {
    await button(page, 'Altro').click()
    await button(page, 'Diario').click()
  }
  await openJournal()
  await page.locator('.campaign').click()
  await upload(page, 'Importa diario', {
    format: 'dnd-campaign-notes', version: 2,
    notes: {
      id: 'a', name: 'Viaggio',
      entries: [
        { id: 'a', title: 'Inizio', body: '[[Porto]]', links: ['b'], clues: [{ id: 'c', text: 'Lettera', done: true }] },
        { id: 'b', title: 'Porto' },
      ],
      npcs: [{ id: 'n', name: 'Mara', location: 'Porto' }], places: [{ id: 'p', name: 'Porto' }],
    },
  })
  await page.locator('.dialog-actions .btn-accent').click()
  const campaign = page.locator('.campaign').filter({ hasText: 'Viaggio' })
  await campaign.waitFor()
  await page.reload()
  await openJournal()
  await campaign.waitFor()
  const archive = await page.evaluate(() => JSON.parse(localStorage.getItem('dnd-character-sheet.notes.v2')))
  assert.equal(archive.campaigns.length, 2)
  const current = archive.campaigns.find(c => c.id === archive.activeId)
  assert.equal(current.entries[0].references[0].id, current.entries[1].id)
  assert.equal(current.entries[0].clues[0].done, true)
  assert.equal(current.npcs[0].name, 'Mara')
  assert.equal(current.places[0].name, 'Porto')
})

const wallet = page => page.locator('.wallet .coin-cell input').evaluateAll(inputs => inputs.map(i => Number(i.value)))
const numberField = (root, name) => root.getByRole('spinbutton', { name, exact: true })

async function shop(page, name) {
  await button(page, 'Acquista').click()
  const catalog = page.getByRole('dialog', { name: 'Acquista un oggetto' })
  await catalog.getByRole('searchbox').fill(name)
  await catalog.getByRole('button', { name: new RegExp('^' + name) }).click()
  return page.getByRole('dialog', { name: 'Conferma acquisto' })
}

test('incasso, resto e acquisto di confezioni persistono insieme su telefono', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Zaino').click()
  await button(page, 'Incassa').click()
  const income = page.getByRole('dialog', { name: 'Incassa monete' })
  await numberField(income, 'MO').fill('10')
  await button(income, 'Incassa').click()
  await button(page, 'Spendi').click()
  const spend = page.getByRole('dialog', { name: 'Spendi monete' })
  await numberField(spend, 'MR').fill('3')
  await spend.getByText('9 MO · 9 MA · 7 MR').waitFor()
  await button(spend, 'Spendi').click()
  assert.deepEqual(await wallet(page), [0, 9, 0, 9, 7])

  const order = await shop(page, 'Frecce')
  await numberField(order, 'Confezioni da 20').fill('2')
  await order.getByText('2 MO', { exact: true }).waitFor()
  await button(order, 'Acquista').click()
  await saved(page)
  await page.reload()
  await button(page, 'Zaino').click()
  await page.locator('.inventory-item-row').filter({ hasText: 'Frecce' }).getByText('×40').waitFor()
  assert.deepEqual(await wallet(page), [0, 7, 0, 9, 7])
})

test('prezzo concordato, annullamento e fondi insufficienti nello zaino', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Inventario').click()
  await numberField(page, 'MO').fill('3')
  await numberField(page, 'MO').blur()
  const order = await shop(page, 'Pugnale')
  await numberField(order, 'Quantità').fill('2')
  await order.getByText(/Monete insufficienti/).waitFor()
  assert.equal(await button(order, 'Acquista').isDisabled(), true)
  await button(order, 'Annulla').click()
  await button(page.getByRole('dialog'), 'Annulla').click()
  assert.equal(await page.locator('.inventory-item-row').count(), 0)
  assert.deepEqual(await wallet(page), [0, 3, 0, 0, 0])

  const discounted = await shop(page, 'Pugnale')
  await discounted.getByRole('radio', { name: 'Prezzo personalizzato' }).click()
  await numberField(discounted, 'MO').fill('1')
  await numberField(discounted, 'MA').fill('5')
  await button(discounted, 'Acquista').click()
  assert.deepEqual(await wallet(page), [0, 1, 0, 5, 0])
  await page.locator('.inventory-item-row').filter({ hasText: 'Pugnale' }).waitFor()

  const unpriced = await shop(page, 'Focus arcano')
  assert.equal(await button(unpriced, 'Acquista').isDisabled(), true)
  await numberField(unpriced, 'MA').fill('15')
  await button(unpriced, 'Acquista').click()
  assert.deepEqual(await wallet(page), [0, 0, 0, 0, 0])
  assert.equal(await page.locator('.inventory-item-row').count(), 2)
})

test('il bottino è gratuito e il sovrapprezzo si applica a ogni oggetto acquistato', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Inventario').click()
  await numberField(page, 'MO').fill('1')
  await button(page, '+ Dal manuale').click()
  await page.getByRole('searchbox').fill('Pugnale')
  await page.getByRole('button', { name: /^Pugnale/ }).click()
  await button(page, 'Fatto').click()
  await page.locator('.inventory-item-row').filter({ hasText: 'Pugnale' }).waitFor()
  assert.deepEqual(await wallet(page), [0, 1, 0, 0, 0])

  const order = await shop(page, 'Torcia')
  await numberField(order, 'Quantità').fill('3')
  await order.getByText('3 MR', { exact: true }).waitFor()
  await order.getByRole('radio', { name: 'Prezzo personalizzato' }).click()
  await numberField(order, 'MR').fill('2')
  await order.getByText('6 MR', { exact: true }).waitFor()
  await button(order, 'Acquista').click()
  await page.locator('.inventory-item-row').filter({ hasText: 'Torcia' }).getByText('×3').waitFor()
  assert.deepEqual(await wallet(page), [0, 0, 0, 9, 4])
})

test('su telefono la vendita parziale e totale di frecce aggiorna zaino e saldo', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Zaino').click()
  await numberField(page, 'MO').fill('2')
  const order = await shop(page, 'Frecce')
  await button(order, 'Acquista').click()
  const sale = page.getByRole('dialog', { name: 'Conferma vendita' })
  await button(page, 'Vendi Frecce').click()
  await sale.getByText('1 MO per 20 pezzi').waitFor()
  await numberField(sale, 'Quantità').fill('21')
  assert.equal(await button(sale, 'Vendi').isDisabled(), true)
  await numberField(sale, 'Quantità').fill('10')
  await sale.getByText('5 MA', { exact: true }).waitFor()
  await button(sale, 'Vendi').click()
  await saved(page)
  await page.reload()
  await button(page, 'Zaino').click()
  await page.locator('.inventory-item-row').getByText('×10').waitFor()
  assert.deepEqual(await wallet(page), [0, 1, 0, 5, 0])

  await button(page, 'Vendi Frecce').click()
  await button(sale, 'Tutti').click()
  await sale.getByRole('radio', { name: 'Prezzo personalizzato' }).click()
  await numberField(sale, 'MR').fill('2')
  await sale.getByText('20 MR', { exact: true }).waitFor()
  await button(sale, 'Vendi').click()
  await saved(page)
  await page.reload()
  await button(page, 'Zaino').click()
  assert.equal(await page.locator('.inventory-item-row').count(), 0)
  assert.deepEqual(await wallet(page), [0, 1, 0, 5, 20])
})

test('la vendita di oggetti personali richiede un prezzo e si può annullare', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Mara', equipment: [
      { id: 'stones', name: 'Pietre', qty: 3, custom: true },
      { id: 'empty', name: 'Frecce', qty: 0, ref: 'arrows' },
    ],
  })
  await button(page, 'Inventario').click()
  assert.equal(await button(page, 'Vendi Frecce').isDisabled(), true)
  const sale = page.getByRole('dialog', { name: 'Conferma vendita' })
  for (const confirm of [false, true]) {
    await button(page, 'Vendi Pietre').click()
    assert.equal(await button(sale, 'Vendi').isDisabled(), true)
    await numberField(sale, 'Quantità').fill('2')
    await numberField(sale, 'MO').fill('1')
    await numberField(sale, 'MR').fill('4')
    await button(sale, confirm ? 'Vendi' : 'Annulla').click()
    await page.locator('[data-id="stones"]').getByText(confirm ? '×1' : '×3').waitFor()
    assert.deepEqual(await wallet(page), confirm ? [0, 2, 0, 0, 8] : [0, 0, 0, 0, 0])
  }
})

test('la CA manuale sopravvive al passaggio di livello e alla riapertura', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Luce', classes: [{ classId: 'wizard', level: 1 }], acMode: 'automatic',
  })
  const armor = page.getByRole('button', { name: /Classe Armatura/ })
  await armor.click()
  await button(page, 'Automatica dagli oggetti equipaggiati').click()
  await page.getByLabel('Classe Armatura', { exact: true }).fill('19')
  await button(page, 'Salva').click()
  await button(page, 'Sali di Livello').click()
  await page.locator('.levelup button').filter({ hasText: 'Arcano' }).first().click()
  await button(page, 'Mago 2').click()
  await page.locator('.level-stat .stat-value').filter({ hasText: '2' }).waitFor()
  await saved(page)
  await page.reload()
  assert.match(await armor.innerText(), /19/)
  assert.equal(await page.locator('.level-stat .stat-value').innerText(), '2')
  await armor.click()
  assert.equal(await button(page, 'Automatica dagli oggetti equipaggiati').getAttribute('aria-pressed'), 'false')
})

test('la Home SRD rimanda scheda e stampa, la stampa da tastiera è sincrona', async t => {
  const { page, url, files } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Scheda vuota').waitFor()
  const scripts = await page.evaluate(() => performance.getEntriesByType('resource')
    .map(entry => entry.name).filter(name => name.endsWith('.js')))
  const loaded = scripts.map(name => files.get(name.slice(url.length)))
  const bytes = loaded.reduce((sum, file) => sum + file.length, 0)
  const gzip = loaded.reduce((sum, file) => sum + gzipSync(file).length, 0)
  t.diagnostic('Home SRD · JS ' + bytes + ' byte · gzip ' + gzip + ' byte')
  assert.ok(bytes < 1_400_000, 'Superato il budget JavaScript della Home SRD')
  assert.ok(!scripts.some(name => /\/(CharacterWorkspace|sheet|printCharacterPdf|CreationWizard)-/.test(name)))
  await button(page, 'Scheda vuota').click()
  await nameField(page).waitFor()
  const pages = await page.evaluate(() => {
    window.dispatchEvent(new Event('beforeprint'))
    const count = document.querySelectorAll('.print-only .page svg').length
    window.dispatchEvent(new Event('afterprint'))
    return count
  })
  assert.ok(pages > 0)
  await page.locator('.print-only .page').first().waitFor({ state: 'detached' })
})

test('avvio a freddo offline, creazione, salvataggio e PDF dopo la sola visita alla Home', async t => {
  const { url, close } = await serveBuild()
  t.after(close)
  const launch = await temporaryProfile(t)
  const page = await launch(false)
  await page.goto(url)
  await button(page, 'Preferenze').click()
  await page.getByText(/App pronta per l’uso offline/).waitFor()

  const cold = await launch(true)
  const response = await cold.goto(url + '?offline')
  assert.equal(response.fromServiceWorker(), true)
  await button(cold, 'Creazione guidata').click()
  await button(cold, 'Annulla creazione').click()
  await button(cold, 'Scheda vuota').click()
  await nameField(cold).fill('Senza rete')
  await saved(cold)

  const reopened = await launch(true)
  await reopened.goto(url + 'index.html')
  assert.equal(await nameField(reopened).inputValue(), 'Senza rete')
  await button(reopened, 'PDF').click()
  const signature = await reopened.locator('a[download]').evaluate(async link => {
    const blob = await (await fetch(link.href)).blob()
    return blob.slice(0, 5).text()
  })
  assert.equal(signature, '%PDF-')
})

test('un download incompleto è segnalato e si può riprovare senza cancellare i dati', async t => {
  const { page, url, files } = await setup(t)
  const icon = files.get('grimoire-512.png')
  files.set('grimoire-512.png', Buffer.from('file di un’altra versione'))
  await page.goto(url)
  await button(page, 'Preferenze').click()
  await page.getByText(/Download incompleto/).waitFor()
  assert.deepEqual(await page.evaluate(() => caches.keys()), [])
  files.set('grimoire-512.png', icon)
  await button(page, 'Riprova').click()
  await page.getByText(/App pronta per l’uso offline/).waitFor()
})

test('aggiornamento in attesa, conservazione della scheda e isolamento delle cache', async t => {
  const { page, url, files, context } = await setup(t)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  const [original] = await page.evaluate(() => caches.keys())
  assert.ok(original.startsWith('scheda-5e:' + url + ':'))
  const foreign = 'scheda-5e:' + url + 'altro/:cache'
  await page.evaluate(async foreign => {
    await caches.open(foreign)
    await fetch('./esempio.dndpack.json')
  }, foreign)
  const cached = await page.evaluate(async key => {
    const cache = await caches.open(key)
    return (await cache.keys()).map(request => request.url)
  }, original)
  assert.deepEqual(cached.sort(), [...files.keys()].filter(file => file !== 'sw.js').map(file => url + file).sort())

  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Viandante')
  await saved(page)
  files.set('index.html', files.get('index.html').toString().replace('<title>', '<title>Nuova versione · '))
  files.set('sw.js', renderWorker([...files.keys()].filter(file => file !== 'sw.js'), file => files.get(file)))
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
  await button(page, 'Preferenze').click()
  await page.getByText(/Aggiornamento pronto/).waitFor()
  assert.ok((await page.evaluate(() => caches.keys())).includes(original))
  assert.doesNotMatch(await page.title(), /Nuova versione/)

  // The last client of the old version must close before activation.
  const monitor = await context.newPage()
  await monitor.goto(new URL('/outside', url).href)
  await page.close()
  await t.waitFor(async () => {
    const keys = await monitor.evaluate(() => caches.keys())
    assert.ok(!keys.includes(original))
    assert.ok(keys.includes(foreign))
    assert.equal(keys.length, 2)
  }, { timeout: 10_000 })
  await context.setOffline(true)
  await monitor.goto(url)
  assert.match(await monitor.title(), /Nuova versione/)
  assert.equal(await nameField(monitor).inputValue(), 'Viandante')
})

test('in modalità aereo il turno compatto riprende dalla fase salvata', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia combattimento').click()
  await button(page, 'Fine turno').click()
  await button(page, 'Inizia turno successivo').waitFor()
  await saved(page)
  await page.reload()
  await button(page, 'Inizia turno successivo').click()
  await page.locator('.dock h2').filter({ hasText: 'Turno 2' }).waitFor()
  await saved(page)
  await page.reload()
  assert.equal(await page.locator('.dock h2').innerText(), 'Turno 2')
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
})

async function physicalRoll(page, values, total) {
  await button(page, 'Dadi fisici').click()
  const fields = page.locator('.roller .inputs input')
  assert.equal(await fields.count(), values.length)
  for (const [i, value] of values.entries()) await fields.nth(i).fill(String(value))
  await button(page, 'Calcola').click()
  assert.equal(await page.locator('.roller .total').innerText(), String(total))
}

test('dadi offline su telefono, regole dello gnomo, condizioni e formule miste', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await upload(page, 'Importa scheda', {
    name: 'Runa', speciesId: 'gnome', abilities: { str: 8, wis: 14 },
    conditions: ['poisoned'], skillOverrides: { athletics: { mode: 'bonus', value: 5 } },
  })
  await page.getByRole('button', { name: /^Tiro salvezza · Saggezza/ }).click()
  const roller = page.locator('.roller')
  await roller.getByText('Astuzia gnomesca').waitFor()
  assert.equal(await button(page, 'Vantaggio').getAttribute('aria-pressed'), 'true')
  await physicalRoll(page, [7, 16], 18)
  assert.equal(await roller.locator('.discarded b').innerText(), '7')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Prova di caratteristica · Forza/ }).click()
  await roller.getByText('Avvelenato').waitFor()
  await physicalRoll(page, [17, 8], 7)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Prova di abilità · Atletica/ }).click()
  await button(page, 'Normale').click()
  await physicalRoll(page, [13], 18)
  await page.keyboard.press('Escape')
  await button(page, 'Dadi').click()
  assert.equal(await roller.locator('.history').count(), 3)
  await roller.getByLabel('Formula').fill('2d6 + 1d8 + 3')
  await physicalRoll(page, [5, 6, 8], 22)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
  await page.keyboard.press('Escape')
  await button(page, 'Combatt.').click()
  await page.locator('.start').getByRole('button', { name: /Iniziativa/ }).click()
  assert.equal(await button(page, 'Svantaggio').getAttribute('aria-pressed'), 'true')
  await button(page, 'Lancia').click()
  await roller.locator('.total').waitFor()
  assert.equal(await roller.locator('.face').count(), 2)
})

test('sul telefono raggiunge il pugnale lanciato e lo raccoglie solo a portata', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Esploratrice', speed: 30,
    equipment: [{ id: 'p', name: 'Pugnale', ref: 'dagger', qty: 1, equipped: true }],
  })
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia combattimento').click()
  await page.locator('.strike').filter({ hasText: /Pugnale/i }).first().click()
  await button(page, 'Lancio').click()
  assert.equal(await button(page, 'Mancato').isEnabled(), false)
  const distance = page.getByLabel(/Distanza dell’arma/)
  await distance.fill('1.6')
  assert.match(await page.locator('.position small').innerText(), /0\.3 m/)
  await distance.clear()
  assert.equal(await button(page, 'Mancato').isEnabled(), false)
  await distance.fill('6')
  await page.getByLabel(/^Direzione/).selectOption('e')
  await button(page, 'Mancato').click()
  const ground = page.locator('.ground')
  const approach = ground.getByRole('button', { name: /Raggiungi/ })
  const pickup = ground.getByRole('button', { name: /Raccogli/ })
  await approach.waitFor()
  assert.match(await ground.innerText(), /6 m · → Est/i)
  assert.equal(await pickup.count(), 0)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
  await saved(page)
  await page.reload()
  assert.match(await approach.innerText(), /4\.5 m/)
  await approach.click()
  await pickup.waitFor()
  assert.match(await ground.innerText(), /1\.5 m/)
  assert.match(await page.locator('.meter').innerText(), /4\.5 m/)
  await pickup.click()
  assert.equal(await ground.count(), 0)
  await page.locator('.dock').getByRole('button', { name: /Annulla/ }).first().click()
  await pickup.waitFor()
  await page.getByLabel(/^Muoviti verso/).selectOption('w')
  await button(page, '+3 m').click()
  assert.match(await ground.innerText(), /4\.5 m · → Est/i)
  assert.equal(await pickup.count(), 0)
  await ground.getByRole('button', { name: /Correggi posizione/ }).click()
  await button(page, '1.5 m').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Salva', exact: true }).click()
  await pickup.waitFor()
  assert.match(await page.locator('.meter').innerText(), /1\.5 m/)
})

test('in combattimento un critico raddoppia i dadi e consuma una sola freccia alla conferma', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Arciere', abilities: { dex: 16 },
    equipment: [
      { id: 'bow', name: 'Arco corto', ref: 'shortbow', qty: 1, equipped: true },
      { id: 'ammo', name: 'Frecce', ref: 'arrows', qty: 2 },
    ],
  })
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia combattimento').click()
  const bow = page.locator('.strike').filter({ hasText: /Arco corto/i }).first()
  await bow.click()
  await button(page, 'Tiro per colpire').click()
  await physicalRoll(page, [20], 23)
  await button(page, 'Usa risultato').click()
  await button(page, 'Colpito').click()
  await physicalRoll(page, [5, 6], 14)
  assert.match(await bow.innerText(), /×2/)
  await button(page, 'Conferma colpo').click()
  await page.locator('.last').filter({ hasText: /Danni.*14/ }).waitFor()
  assert.match(await page.locator('.last').innerText(), /2 → 1/)
  await page.locator('.dock').getByRole('button', { name: /Annulla/ }).first().click()
  assert.match(await bow.innerText(), /×2/)
})

test('circostanze, regole bloccanti, magie e armi versatili prima del turno', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Luce', speciesId: 'elf', conditions: ['blinded'], abilities: { int: 16, str: 14 },
    spellcasting: { ability: 'int', spells: [{ id: 'flame', name: 'Scintilla', level: 0, description: '1d10 o 2d10' }] },
    equipment: [{ id: 'sword', name: 'Spada lunga', ref: 'longsword', qty: 1, equipped: true }],
  })
  const roller = page.locator('.roller')
  await page.getByRole('button', { name: /^Tiro salvezza · Saggezza/ }).click()
  await roller.getByLabel(/Contro Affascinato/).check()
  assert.equal(await button(page, 'Vantaggio').getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Prova di abilità · Percezione/ }).click()
  await roller.getByLabel(/richiede la vista/).check()
  await roller.locator('.formula').filter({ hasText: 'Fallimento automatico' }).waitFor()
  assert.equal(await button(page, 'Lancia').count(), 0)
  await page.keyboard.press('Escape')
  await button(page, 'Incantesimi').click()
  await button(page, 'Attacco magico +5').click()
  await roller.getByText('Condizioni del bersaglio').click()
  await button(roller, 'Prono').click()
  await roller.getByLabel(/Entro 1[.,]5 m/).check()
  await roller.getByText('Vantaggio e svantaggio si annullano.').waitFor()
  await button(roller, 'Prono').click()
  await physicalRoll(page, [5, 15], 10)
  await page.keyboard.press('Escape')
  await button(page, 'Dadi incantesimo · Scintilla').click()
  await button(page, '2d10').click()
  await physicalRoll(page, [7, 8], 15)
  await page.keyboard.press('Escape')
  await button(page, 'Combattimento').click()
  await page.locator('.strike').filter({ hasText: 'Spada lunga' }).click()
  await page.getByLabel(/A due mani · 1d10/).check()
  await button(page, 'Danni').click()
  await physicalRoll(page, [10], 12)
  await button(page, 'Usa risultato').click()
  assert.equal(await button(page, 'Colpito').count(), 0)
  await page.keyboard.press('Escape')
  await button(page, 'Inizia combattimento').waitFor()
})

test('salvezza contro morte con vantaggio e 18 del campione', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Roccia', hp: { current: 0, max: 100 }, features: [{ id: 'champion__survivor', name: 'Sopravvissuto' }],
  })
  await button(page, 'Tira d20').click()
  await physicalRoll(page, [1, 18], 18)
  await button(page, 'Usa risultato').click()
  await page.locator('.hp-row .hp-text').filter({ hasText: /1\s*\/\s*100/ }).waitFor()
})
