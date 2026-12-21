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
