import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import WebSocket from 'ws'
import { renderWorker } from '../scripts/offline.mjs'
import { serveBuild } from './site.mjs'
import { createTableServer } from '../scripts/table.mjs'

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

test('avvio senza catalogo SRD mostra un errore e Riprova riapre la scheda salvata', async t => {
  const { page, url, files } = await setup(t)
  await page.goto(url + 'ATTRIBUTION.txt')
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.character.v1', JSON.stringify({ name: 'Lia' })))
  const catalog = [...files.keys()].find(path => path.includes('bundledCatalogIndex-') && path.endsWith('.js'))
  assert.ok(catalog)
  const original = files.get(catalog)
  files.delete(catalog)
  await page.goto(url)
  await page.getByRole('alert').filter({ hasText: 'Impossibile avviare' }).waitFor()
  files.set(catalog, original)
  await button(page, 'Riprova').click()
  assert.equal(await nameField(page).inputValue(), 'Lia')
})

test('un JSON con competenze malformate non entra in archivio e non blocca il riavvio', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', { name: 'Lia', meta: { id: 'hero' } })
  await home(page)
  await upload(page, 'Importa scheda', { name: 'Test', skillProfSources: { acrobatics: 1 } })
  await page.getByRole('dialog').getByText(/skillProfSources\.acrobatics/).waitFor()
  await page.locator('.dialog-actions .btn-accent').click()
  await page.reload()
  await button(page, 'Scheda vuota').waitFor()
  assert.deepEqual(await names(page), ['Lia'])
  await page.locator('.recent-name').click()
  assert.equal(await nameField(page).inputValue(), 'Lia')
})

test('una scheda attiva danneggiata da una vecchia importazione lascia accessibile l’archivio', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', { name: 'Lia', meta: { id: 'hero' } })
  await nameField(page).waitFor()
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('dnd-character-sheet.packages')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('characters', 'readwrite')
      const store = tx.objectStore('characters')
      const row = store.get('hero')
      row.onsuccess = () => {
        row.result.sheet.skillProfSources = { acrobatics: 1 }
        store.put(row.result)
      }
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onabort = () => reject(tx.error)
    }
  }))
  await page.reload()
  await page.getByRole('alert').filter({ hasText: 'Impossibile visualizzare la scheda' }).waitFor()
  await home(page)
  await page.reload()
  await button(page, 'Scheda vuota').waitFor()
  assert.deepEqual(await names(page), ['Lia'])
  await button(page, 'Gestisci Lia').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Esporta JSON').click(),
  ])
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.deepEqual(exported.skillProfSources, { acrobatics: 1 })
  await button(page, 'Scheda vuota').click()
  await nameField(page).waitFor()
})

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

async function openJournal(page) {
  await button(page, 'Altro').click()
  await button(page, 'Diario').click()
  await page.locator('.campaign').waitFor()
}

async function savedCampaign(title) {
  const read = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const db = await read(indexedDB.open('dnd-character-sheet.packages'))
  try {
    const archive = db.transaction('archive').objectStore('archive')
    const { activeId } = await read(archive.get('journals'))
    const campaign = await read(archive.get('journalCampaign:' + (title?.id ?? activeId)))
    return title ? campaign.entries[0].title === (title.title ?? title) : campaign
  } finally { db.close() }
}

test('il ripristino del Diario conserva campagne, collegamenti e indizi su telefono', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  const legacy = JSON.stringify({ activeId: 'old', campaigns: [{ id: 'old', name: 'Isola', entries: [{ title: 'Ritorno' }] }] })
  await page.evaluate(value => localStorage.setItem('dnd-character-sheet.notes.v2', value), legacy)
  await button(page, 'Scheda vuota').click()
  await openJournal(page)
  await page.locator('.campaign').filter({ hasText: 'Isola' }).click()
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
  await openJournal(page)
  await campaign.waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('dnd-character-sheet.notes.v2')), legacy)
  const current = await page.evaluate(savedCampaign)
  assert.equal(current.entries[0].references[0].id, current.entries[1].id)
  assert.equal(current.entries[0].clues[0].done, true)
  assert.equal(current.npcs[0].name, 'Mara')
  assert.equal(current.places[0].name, 'Porto')
  await campaign.click()
  assert.equal(await page.locator('.pick').count(), 2)
  await button(page, 'Isola').click()
  assert.equal(await page.locator('.journal input.heading').inputValue(), 'Ritorno')
})

test('il Diario raggruppa la digitazione e recupera anche l’ultimo tasto prima di ricaricare', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.notes.v1',
    JSON.stringify({ entries: [{ title: 'Viaggio' }] })))
  await button(page, 'Scheda vuota').click()
  await saved(page)
  await openJournal(page)
  const body = page.locator('.journal textarea')
  await body.evaluate(input => {
    window.writes = 0
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'journals') window.writes++
      return put.apply(this, arguments)
    }
    for (const letter of 'Il mercante di Porto') {
      input.value += letter
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  await page.waitForFunction(() => window.writes > 0)
  assert.equal((await page.evaluate(savedCampaign)).entries[0].body, 'Il mercante di Porto')
  assert.equal(await page.evaluate(() => window.writes), 1)
  await body.fill('Ultima modifica')
  await page.reload()
  await openJournal(page)
  assert.equal(await body.inputValue(), 'Ultima modifica')
  assert.equal((await page.evaluate(savedCampaign)).entries[0].body, 'Ultima modifica')
})

test('il Diario recupera la scrittura interrotta anche da una nuova finestra', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.notes.v1',
    JSON.stringify({ entries: [{ title: 'Viaggio' }] })))
  await button(page, 'Scheda vuota').click()
  await saved(page)
  await openJournal(page)
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'journals') this.transaction.abort()
      return put.apply(this, arguments)
    }
  })
  await page.locator('.journal textarea').fill('Appunti interrotti')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.getByRole('alert').filter({ hasText: 'Salvataggio non riuscito' }).waitFor()
  assert.equal((await page.evaluate(savedCampaign)).entries[0].body, '')
  await page.close()
  const reopened = await context.newPage()
  await reopened.goto(url)
  await openJournal(reopened)
  assert.equal(await reopened.locator('.journal textarea').inputValue(), 'Appunti interrotti')
  assert.equal((await reopened.evaluate(savedCampaign)).entries[0].body, 'Appunti interrotti')
  assert.equal(await reopened.evaluate(() => Object.keys(localStorage).some(key => key.includes('notes.pending.'))), false)
})

test('due finestre del Diario conservano la modifica più recente e permettono di esportare quella in conflitto', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.notes.v1',
    JSON.stringify({ entries: [{ title: 'Viaggio' }] })))
  await button(page, 'Scheda vuota').click()
  await saved(page)
  await openJournal(page)
  const other = await context.newPage()
  // Simulate a stale window that missed the update notification.
  await other.addInitScript(() => { window.BroadcastChannel = undefined })
  await other.goto(url)
  await openJournal(other)
  const heading = tab => tab.locator('.journal input.heading')
  await heading(page).fill('Porto')
  await page.waitForFunction(savedCampaign, 'Porto')
  await heading(other).fill('Approdo')
  await other.getByRole('alert').filter({ hasText: 'Il diario è cambiato' }).waitFor()
  const [file] = await Promise.all([other.waitForEvent('download'), button(other, 'Esporta diario').click()])
  assert.equal(JSON.parse(await readFile(await file.path(), 'utf8')).notes.entries[0].title, 'Approdo')
  await button(other, 'Conserva entrambe').click()
  await other.locator('.campaign').filter({ hasText: 'Copia locale' }).waitFor()
  assert.equal(await heading(other).inputValue(), 'Approdo')
  await other.reload()
  await openJournal(other)
  assert.equal(await heading(other).inputValue(), 'Approdo')
  await other.locator('.campaign').click()
  await button(other, 'La mia campagna').click()
  await other.waitForFunction(savedCampaign, 'Porto')
  await page.reload()
  await openJournal(page)
  assert.equal(await heading(page).inputValue(), 'Porto')
})

test('il Diario aggiorna le altre finestre senza cambiare la campagna selezionata', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.notes.v2', JSON.stringify({
    activeId: 'a', campaigns: [
      { id: 'a', name: 'Isola', entries: [{ id: '1', title: 'Porto' }] },
      { id: 'b', name: 'Terra', entries: [{ id: '2', title: 'Oasi' }] },
    ],
  })))
  await button(page, 'Scheda vuota').click()
  await saved(page)
  await openJournal(page)
  const other = await context.newPage()
  await other.goto(url)
  await openJournal(other)
  const heading = tab => tab.locator('.journal input.heading')
  await heading(page).fill('Molo')
  await other.waitForFunction(() => document.querySelector('.journal input.heading')?.value === 'Molo')
  await other.locator('.campaign').click()
  await button(other, 'Terra').click()
  await other.waitForFunction(savedCampaign, 'Oasi')
  await Promise.all([heading(page).fill('Faro'), heading(other).fill('Dune')])
  await other.waitForFunction(savedCampaign, 'Dune')
  await page.waitForFunction(savedCampaign, { id: 'a', title: 'Faro' })
  assert.equal(await heading(page).inputValue(), 'Faro')
  assert.equal(await heading(other).inputValue(), 'Dune')
  for (const tab of [page, other]) assert.equal(await tab.locator('.journal [role=alert]').count(), 0)
  await page.locator('.campaign').click()
  await button(page, 'Terra').click()
  assert.equal(await heading(page).inputValue(), 'Dune')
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

test('la Home richiede solo la lingua scelta e la ricorda alla riapertura', async t => {
  const { page, url } = await setup(t, { serviceWorkers: 'block' })
  const languages = () => page.evaluate(() => performance.getEntriesByType('resource')
    .map(row => row.name.match(/\/(it|en)-[^/]+\.js$/)?.[1]).filter(Boolean))
  await page.goto(url)
  await button(page, 'Preferenze').click()
  assert.deepEqual(await languages(), ['it'])
  await page.getByRole('radio', { name: 'English' }).click()
  await page.getByRole('dialog', { name: 'Preferences' }).waitFor()
  assert.deepEqual(await languages(), ['it', 'en'])
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await page.reload()
  await button(page, 'Blank sheet').waitFor()
  assert.deepEqual(await languages(), ['en'])
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
})

test('la lingua resta invariata se il nuovo dizionario è irraggiungibile', async t => {
  const { page, url, files } = await setup(t, { serviceWorkers: 'block' })
  const english = [...files.keys()].find(path => /^assets\/en-.*\.js$/.test(path))
  assert.ok(files.delete(english))
  await page.goto(url)
  await button(page, 'Preferenze').click()
  await page.getByRole('radio', { name: 'English' }).click()
  await page.getByRole('alert').filter({ hasText: 'Impossibile caricare la lingua' }).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'it')
  assert.equal(await page.getByRole('radio', { name: 'Italiano' }).isChecked(), true)
  await page.reload()
  await button(page, 'Scheda vuota').waitFor()
})

test('la Home e le preferenze restano accessibili senza il testo degli incantesimi', async t => {
  const { page, url, files } = await setup(t, { serviceWorkers: 'block' })
  const texts = [...files.keys()].find(path => /^assets\/bundledCatalog-.*\.js$/.test(path))
  assert.ok(files.delete(texts))
  await page.goto(url)
  await button(page, 'Preferenze').click()
  await page.getByRole('radio', { name: 'English' }).click()
  await page.getByRole('dialog', { name: 'Preferences' }).waitFor()
  await page.keyboard.press('Escape')
  await button(page, 'Blank sheet').click()
  await page.getByRole('alert').filter({ hasText: 'Could not open the sheet' }).waitFor()
})

test('le descrizioni SRD vengono caricate per il Manuale anche dopo un avvio dalla Home', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Altro').click()
  await button(page, 'Manuale').click()
  await page.locator('.reference-search').fill('Artificio druidico')
  await page.locator('.reference-item').filter({ hasText: 'Artificio druidico' }).click()
  await page.getByText(/Sussurrando agli spiriti della natura/).first().waitFor()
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
  assert.ok(bytes < 800_000, 'Superato il budget JavaScript della Home SRD')
  assert.ok(!scripts.some(name => /\/(CharacterWorkspace|sheet|printCharacterPdf|CreationWizard|ReferenceTab|ManualPanel|CustomLibrary|bundledCatalog|en)-/.test(name)))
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
  await button(cold, 'Preferenze').click()
  await cold.getByRole('radio', { name: 'English' }).click()
  await cold.getByRole('dialog', { name: 'Preferences' }).waitFor()
  await cold.getByRole('radio', { name: 'Italiano' }).click()
  await cold.getByRole('dialog', { name: 'Preferenze' }).waitFor()
  await cold.keyboard.press('Escape')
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

test('Tavolo rifiuta origini, identità, turni e revisioni non validi e separa i profili', { timeout: 8000 }, async t => {
  const { server, stop } = createTableServer({ password: 'test-only', origins: ['https://app.test'] })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(stop)
  const url = 'ws://127.0.0.1:' + server.address().port + '/tavolo'
  async function connect(origin = 'https://app.test') {
    const socket = new WebSocket(url, { origin })
    await once(socket, 'open')
    return socket
  }
  const receive = socket => once(socket, 'message').then(([data]) => JSON.parse(data.toString()))
  function request(socket, body, recipient = socket) {
    const message = receive(recipient)
    socket.send(JSON.stringify(body))
    return message
  }
  await assert.rejects(connect('https://unlisted.test'))
  const key = 'a'.repeat(48), token = 'b'.repeat(48), other = 'c'.repeat(48)
  const denied = await connect()
  denied.send(JSON.stringify({ op: 'host', key }))
  assert.equal((await once(denied, 'close'))[0], 4004)
  const host = await connect()
  assert.equal((await request(host, { op: 'host', key, password: 'test-only' })).op, 'ready')
  const sync = { op: 'sync', version: 'v1', view: { activeId: 'other', round: 1 },
    seats: [{ id: 'hero', token, profile: { ac: 11 } }, { id: 'other', token: other, profile: { ac: 19 } }] }
  await request(host, { ...sync, grid: { size: 12 } })
  const guest = await connect()
  const presence = receive(host)
  assert.deepEqual(await request(guest, { op: 'join', key: token }), { op: 'state', version: 'v1',
    state: sync.view, id: 'hero', grid: { size: 12 }, profile: { ac: 11 } })
  assert.deepEqual((await presence).ids, ['hero'])
  const action = { op: 'action', kind: 'move', cell: 14, version: 'v1', id: 'other', spent: 0 }
  const reject = async body => assert.deepEqual(await request(guest, body), { op: 'rejected' })
  await reject(action)
  await reject({ ...sync, op: 'sync' })
  async function publish(version) {
    const state = receive(guest)
    await request(host, { ...sync, version, view: { activeId: 'hero', round: 1 } })
    const update = await state
    assert.equal(update.version, version)
    assert.equal(update.grid, undefined)
  }
  await publish('v2')
  await reject(action)
  action.version = 'v2'
  assert.deepEqual(await request(guest, action, host),
    { op: 'command', kind: 'move', cell: 14, version: 'v2', id: 'hero' })
  await reject(action)
  await publish('v3')
  await reject(action)
  const attack = { ...action, kind: 'attack', version: 'v3', target: 'other', attack: 0, damage: 999 }
  assert.deepEqual(await request(guest, attack, host),
    { op: 'command', kind: 'attack', attack: 0, target: 'other', id: 'hero', version: 'v3' })
  assert.deepEqual(await request(host, { op: 'reject', id: 'hero' }, guest), { op: 'rejected' })
  assert.equal((await request(guest, attack, host)).kind, 'attack')
  const updated = receive(guest)
  sync.seats[0].profile.responseOptions = [{ key: 'opportunity' }]
  await request(host, { ...sync, version: 'v4', view: { activeId: 'other', round: 1, interrupt: { id: 'hero' } } })
  await updated
  await reject({ ...action, version: 'v4' })
  const reply = { ...action, version: 'v4', kind: 'react', index: 0, target: 'other', damage: 999 }
  await reject({ ...reply, index: 1 })
  assert.deepEqual(await request(guest, reply, host), { op: 'command', version: 'v4', id: 'hero', kind: 'react', index: 0 })
  await reject(reply)
  host.send(JSON.stringify({ op: 'stop' }))
  assert.equal((await once(guest, 'close'))[0], 4003)
})

async function sharedTable(t, secure) {
  let tls
  if (secure) {
    const dir = await mkdtemp(join(tmpdir(), 'tavolo-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem')
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' })
    tls = { key: await readFile(key), cert: await readFile(cert) }
  }
  // Model a static site hosting the player's local archive on another origin.
  const origins = []
  let archiveUrl
  if (secure) {
    const app = createTableServer({ tls })
    app.server.listen(0, '127.0.0.1')
    await once(app.server, 'listening')
    t.after(app.stop)
    archiveUrl = 'https://127.0.0.1:' + app.server.address().port
    origins.push(archiveUrl)
  }
  const { server, stop } = createTableServer({ tls, origins, password: secure ? 'test-only' : '' })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(stop)
  // Exercise an insecure HTTP context as on a LAN, without listening on
  // the actual network. Chromium treats localhost as a secure exception.
  const instance = secure ? browser : await chromium.launch({
    args: ['--host-resolver-rules=MAP tavolo.test 127.0.0.1', '--no-proxy-server'],
  })
  if (!secure) t.after(() => instance.close())
  const url = (secure ? 'https://127.0.0.1:' : 'http://tavolo.test:') + server.address().port
  if (secure) origins.push(url)
  const errors = []
  async function client(options) {
    const context = await instance.newContext({ ...options, locale: 'it-IT', ignoreHTTPSErrors: secure })
    const page = await context.newPage()
    page.setDefaultTimeout(7500)
    page.on('pageerror', e => errors.push(e.message))
    t.after(() => context.close())
    return page
  }
  t.after(() => assert.deepEqual(errors, []))
  const gm = await client()
  await gm.goto(url)
  assert.equal(await gm.evaluate(() => isSecureContext), secure)
  await button(gm, 'Master').click()
  await button(gm, 'Scontri').click()
  await button(gm, 'Nuovo scontro').click()
  const dialog = gm.getByRole('dialog')
  await button(dialog, 'Prepara scontro').click()
  for (const [name, cell, score] of [['Lia', 50, 20], ['Orin', 52, 16], ['Golem', 53, 8]]) {
    await button(gm, 'Aggiungi partecipante').click()
    if (name === 'Golem') {
      await button(dialog, 'Mostro').click()
      await dialog.getByRole('combobox', { name: 'Bestiario' }).selectOption('goblin')
    }
    await dialog.getByLabel('Nome', { exact: true }).fill(name)
    await button(dialog, 'Aggiungi allo scontro').click()
    await gm.locator('[data-cell="' + cell + '"]').click()
    await button(gm, 'Iniziativa · ' + name).click()
    await dialog.getByLabel('Iniziativa totale').fill(String(score))
    await button(dialog, 'Conferma').click()
    await dialog.waitFor({ state: 'detached' })
  }
  await button(gm, 'Condividi').click()
  if (secure) await dialog.getByLabel(/Password del Master/).fill('test-only')
  await button(dialog, 'Apri tavolo').click()
  await dialog.getByText('Connesso · 0/2').waitFor()
  if (await dialog.getByRole('combobox').count()) await dialog.getByRole('combobox').selectOption(url)
  const link = name => dialog.getByLabel('Link d’invito · ' + name).inputValue()
  assert.equal(await dialog.locator('input[readonly]').count(), 2)
  const first = await link('Lia'), second = await link('Orin')
  assert.ok(first.startsWith(url + '/#tavolo='))
  assert.notEqual(first, second)
  return { gm, dialog, client, first, second, archiveUrl }
}

test('Tavolo LAN, due avventurieri isolati, movimento, attacchi, fine turno, annullamento e revoca', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const lia = await client(mobile), orin = await client()
  await Promise.all([lia.goto(first), orin.goto(second)])
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  await button(gm, 'Inizia combattimento').click()
  await lia.getByText('È il tuo turno').waitFor()
  await orin.getByText(/Turno di Lia/).waitFor()
  const cell = (page, n) => page.locator('[data-cell="' + n + '"]')
  await cell(orin, 53).click()
  assert.equal(await orin.locator('.weapon').count(), 0)
  assert.equal(await button(orin, 'Fine turno').count(), 0)
  await cell(lia, 53).tap()
  assert.ok(await lia.locator('.weapon').isDisabled())
  // An open GM edit rejects the move. The player can retry on the same
  // revision once the dialog closes, without a reload or extra cost.
  await button(gm, 'Aggiungi partecipante').click()
  await dialog.waitFor()
  await cell(lia, 51).tap()
  await button(lia, 'Conferma movimento').tap()
  await lia.getByText(/Richiesta non accettata/).waitFor()
  await button(dialog, 'Annulla').click()
  await cell(lia, 51).tap()
  await button(lia, 'Conferma movimento').tap()
  for (const page of [gm, lia, orin]) await page.locator('[data-cell="51"][aria-label*="Lia"]').waitFor()
  await cell(lia, 52).tap()
  assert.ok(await lia.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await lia.locator('.weapon').tap()
  for (const page of [gm, lia, orin]) await page.getByText('Lia → Orin').waitFor()
  await cell(lia, 52).tap()
  assert.ok(await lia.locator('.weapon').isDisabled())
  await button(gm, 'Annulla').click()
  await lia.getByText(/Attacchi rimasti 1/).waitFor()
  await button(lia, 'Fine turno').tap()
  await button(lia.getByRole('dialog'), 'Fine turno').click()
  await orin.getByText('È il tuo turno').waitFor()
  await cell(orin, 53).click()
  await orin.locator('.weapon').click()
  await gm.getByText('Orin → Golem').waitFor()
  await orin.reload()
  await orin.getByText(/Attacchi rimasti 0/).waitFor()
  await button(gm, 'Prossimo turno').click()
  await orin.getByText(/Turno di Golem/).waitFor()
  await cell(gm, 52).click()
  await button(gm, 'Attacca · Golem').click()
  await button(dialog, 'Tira per colpire').click()
  await dialog.getByRole('button', { name: /Applica danni|Registra mancato/ }).click()
  for (const page of [gm, lia, orin]) await page.getByText('Golem → Orin').waitFor()
  await button(gm, 'Tavolo · 2').click()
  await button(dialog, 'Cambia link').first().click()
  await button(gm.getByRole('dialog', { name: 'Conferma' }), 'Cambia link').click()
  await lia.getByText(/Invito scaduto/).waitFor()
  await button(dialog, 'Interrompi').click()
  await button(gm.getByRole('dialog', { name: 'Conferma' }), 'Interrompi').click()
  await orin.getByText(/Invito scaduto/).waitFor()
})

const championArcher = {
  abilities: { dex: 16 },
  classes: [{ classId: 'fighter', level: 5, subclassId: 'champion' }],
  featureChoices: { fighting_style: ['archery'] },
}

test('Tavolo aggiorna la scheda aperta, risorse, pozioni e frecce. Annulla e scollega senza doppi consumi', async t => {
  const { gm, dialog, client, first } = await sharedTable(t, false)
  const page = await client()
  const origin = new URL(first).origin
  await page.goto(origin)
  await upload(page, 'Importa scheda', {
    name: 'Alba', hp: { current: 9, max: 22, temp: 1 }, ...championArcher,
    weaponMasteries: ['shortbow'],
    features: [{ id: 'action_surge', name: 'Azione impetuosa' }, { id: 'extra_attack' }],
    equipment: [
      { id: 'bow', name: 'Arco corto', ref: 'shortbow', qty: 1, equipped: true },
      { id: 'ammo', name: 'Frecce', ref: 'arrows', qty: 2 },
      { id: 'heal', name: 'Pozione', ref: 'potion_of_healing', qty: 2 },
    ],
  })
  await saved(page)
  const other = await page.context().newPage()
  other.setDefaultTimeout(7500)
  await other.goto(origin)
  const hp = other.locator('.hp-row .hp-text')
  await hp.filter({ hasText: /9\s*\/\s*22/ }).waitFor()
  await page.goto(first)
  await dialog.getByText('Connesso · 1/2').waitFor()
  await button(dialog, 'Fatto').click()
  await page.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Alba' })
  await button(page, 'Proponi scheda').click()
  await button(page.getByRole('dialog'), 'Proponi scheda').click()
  await button(dialog, 'Accetta scheda').click()
  const synced = page.getByText('Scheda sincronizzata · Alba')
  await synced.waitFor()
  await button(gm, 'Inizia combattimento').click()
  await page.getByText('È il tuo turno').waitFor()
  await gm.getByLabel('Quantità di PF').fill('4')
  await button(gm, 'Danni').click()
  await hp.filter({ hasText: /6\s*\/\s*22/ }).waitFor()

  async function checkSave(arrows, potions, used) {
    await page.waitForFunction(async ([arrows, potions, used]) => {
      const db = await new Promise(resolve => {
        const open = indexedDB.open('dnd-character-sheet.packages')
        open.onsuccess = () => resolve(open.result)
      })
      const rows = await new Promise(resolve => {
        const request = db.transaction('characters').objectStore('characters').getAll()
        request.onsuccess = () => resolve(request.result)
      })
      db.close()
      const c = rows.find(row => row.sheet.name.startsWith('Alba')).sheet
      return c.equipment.find(i => i.id === 'ammo').qty === arrows &&
        c.equipment.find(i => i.id === 'heal').qty === potions &&
        (c.resources.action_surge?.used ?? 0) === used && c.hp.temp === 0
    }, [arrows, potions, used])
  }
  await page.getByText('Risorse e zaino', { exact: true }).click()
  for (const name of ['Pozione', 'Azione impetuosa']) {
    await button(page, 'Usa · ' + name).click()
    await button(page.getByRole('dialog'), 'Usa').click()
  }
  await checkSave(2, 1, 1)
  await page.getByText(/Attacchi rimasti 4/).waitFor()
  await page.locator('[data-cell="53"]').click()
  const bow = page.locator('.weapon').filter({ hasText: 'Arco corto' })
  assert.match(await bow.innerText(), /\+8/)
  // The GM rolls for the player. A 19 on the d20 and two sixes on the d6s.
  await gm.evaluate(() => { window.savedRandom = Math.random; Math.random = () => 0.91 })
  await bow.click()
  const result = page.locator('.result').filter({ hasText: 'Alba →' })
  assert.match(await result.innerText(), /Arco corto · 27/)
  assert.match(await result.innerText(), /Critico · 15 PF/)
  await gm.evaluate(() => { Math.random = window.savedRandom; delete window.savedRandom })
  await checkSave(1, 1, 1)
  await page.reload()
  await synced.waitFor()
  await checkSave(1, 1, 1)
  await button(gm, 'Annulla').click()
  await checkSave(2, 1, 1)
  await button(gm, 'Annulla').click()
  await checkSave(2, 1, 0)
  await button(gm, 'Annulla').click()
  await checkSave(2, 2, 0)
  await button(page, 'Scollega').click()
  await button(page.getByRole('dialog'), 'Scollega').click()
  await synced.waitFor({ state: 'detached' })
  await gm.getByLabel('Quantità di PF').fill('2')
  await button(gm, 'Danni').click()
  await page.locator('.mine').getByText(/4\/22 PF/).waitFor()
  await button(page, 'Esci').click()
  await page.locator('.hp-row .hp-text').filter({ hasText: /6\s*\/\s*22/ }).waitFor()
  await nameField(page).fill('Alba II')
  await saved(page)
  await page.reload()
  await checkSave(2, 2, 0)
})

test('Tavolo, soccorso dalla mappa, stabilizzazione, cura e tiro contro morte condiviso', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const lia = await client(mobile), orin = await client()
  await lia.goto(new URL(first).origin)
  await upload(lia, 'Importa scheda', { name: 'Lia', equipment: [
    { id: 'kit', name: 'Kit medico', ref: 'healers_kit', qty: 1 },
    { id: 'flask', name: 'Pozione', ref: 'potion_of_healing', qty: 1 },
  ] })
  await saved(lia)
  await Promise.all([lia.goto(first), orin.goto(second)])
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  await lia.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Lia' })
  await button(lia, 'Proponi scheda').tap()
  await button(lia.getByRole('dialog'), 'Proponi scheda').tap()
  await button(dialog, 'Accetta scheda').click()
  await lia.getByText('Scheda sincronizzata · Lia').waitFor()
  await button(gm, 'Inizia combattimento').click()
  const cell = page => page.locator('[data-cell="52"]')
  await cell(gm).click()
  await gm.getByLabel('Quantità di PF').fill('10')
  await button(gm, 'Danni').click()
  const see = async state => {
    for (const page of [gm, lia, orin]) await page.locator('[data-cell="52"][aria-label*="' + state + '"]').waitFor()
  }
  await see('Morente')
  await cell(lia).tap()
  await lia.getByText(/Per prestare soccorso/).waitFor()
  await lia.locator('[data-cell="51"]').tap()
  await button(lia, 'Conferma movimento').tap()
  await lia.locator('[data-cell="51"][aria-label*="Lia"]').waitFor()
  async function give(name) {
    await cell(lia).tap()
    await lia.locator('.aid button').filter({ hasText: name }).tap()
    await button(lia.getByRole('dialog'), 'Usa').tap()
  }
  await give('Kit medico')
  await see('Stabile')
  await orin.locator('.mine').getByText(/0\/10 PF/).waitFor()
  await give('Pozione')
  await orin.locator('.mine').getByText(/(?:[4-9]|10)\/10 PF/).waitFor()
  assert.equal(await orin.locator('.mine .life').count(), 0)
  assert.ok(await lia.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(gm, 'Annulla').click()
  await see('Stabile')
  await button(gm, 'Annulla').click()
  await see('Morente')
  await button(gm, 'Prossimo turno').click()
  const result = await gm.locator('.death-result').innerText()
  assert.match(result, /Orin.*d20/)
  for (const page of [lia, orin]) assert.equal(await page.locator('.death-result').innerText(), result)
  await orin.reload()
  assert.equal(await orin.locator('.death-result').innerText(), result)
  await button(gm, 'Annulla').click()
  await see('Morente')
  await cell(gm).click()
  await gm.getByLabel('Quantità di PF').fill('10')
  await button(gm, 'Danni').click()
  await see('Morto')
  await button(gm, 'Riporta in vita').click()
  await button(dialog, 'Riporta in vita').click()
  await orin.locator('.mine').getByText(/1\/10 PF/).waitFor()
})

test('Tavolo scambi, due zaini, proposta ripresa, raccolta e attacco con il pugnale altrui', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const lia = await client(mobile), orin = await client(mobile)
  for (const [page, sheet, invite] of [[lia, { name: 'Lia', equipment: [
    { id: 'my-knife', name: 'Pugnale', ref: 'dagger', qty: 1, equipped: true },
    { id: 'potion', name: 'Pozione', ref: 'potion_of_healing', qty: 3, equipped: false },
  ] }, first], [orin, { name: 'Orin', abilities: { dex: 18 }, classes: [{ classId: 'rogue', level: 1 }],
    equipment: [{ id: 'my-torch', name: 'Torcia', ref: 'torch', qty: 1, equipped: true }],
    hands: { right: null, left: 'equipment/my-torch' },
  }, second]]) {
    await page.goto(new URL(first).origin)
    await upload(page, 'Importa scheda', sheet)
    await saved(page)
    await page.goto(invite)
  }
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  for (const [page, label] of [[lia, 'Lia'], [orin, 'Orin']]) {
    await page.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label })
    await button(page, 'Proponi scheda').tap()
    await button(page.getByRole('dialog'), 'Proponi scheda').tap()
    await button(dialog, 'Accetta scheda').click()
    await page.getByText('Scheda sincronizzata · ' + label).waitFor()
  }
  await button(gm, 'Inizia combattimento').click()
  await lia.getByText('È il tuo turno').waitFor()
  await lia.locator('[data-cell="51"]').tap()
  await button(lia, 'Conferma movimento').tap()
  await lia.locator('[data-cell="51"][aria-label*="Lia"]').waitFor()
  await lia.locator('[data-cell="52"]').tap()
  await lia.locator('.give summary').tap()
  await button(lia, 'Offri').tap()
  await button(orin, 'Proponi in cambio Torcia · Mano sinistra').tap()
  await button(lia, 'Conferma scambio').tap()
  await orin.getByText('Consegna completata').waitFor()
  await orin.locator('.hands summary').tap()
  await orin.locator('.hands span').getByText('Pugnale').waitFor()
  await button(gm, 'Annulla').click()
  await button(lia, 'Rifiuta offerta').tap()
  await orin.locator('.hands span').getByText('Torcia').waitFor()
  await lia.getByText('È il tuo turno').waitFor()
  async function offer() {
    await lia.locator('[data-cell="52"]').tap()
    await lia.locator('.give summary').tap()
    await lia.getByLabel('Oggetto da offrire').selectOption({ index: 1 })
    await lia.getByLabel('Quantità da offrire').fill('2')
    await button(lia, 'Offri').tap()
    await orin.locator('.reaction').getByText('Pozione × 2').waitFor()
  }
  await offer()
  await button(orin, 'Rifiuta offerta').tap()
  await lia.getByText('È il tuo turno').waitFor()
  await offer()
  await orin.reload()
  await button(orin, 'Accetta nello zaino').tap()
  await lia.getByText('È il tuo turno').waitFor()
  await lia.locator('.hands summary').tap()
  await lia.locator('.hands button').filter({ hasText: /Lascia cadere/ }).tap()
  await gm.locator('[data-cell="51"] .loot').waitFor()
  await button(gm, 'Prossimo turno').click()
  await orin.getByText('È il tuo turno').waitFor()
  await orin.locator('.floor .line').getByRole('button', { name: /Raccogli · Mano destra/ }).tap()
  await orin.locator('.floor').waitFor({ state: 'detached' })
  async function verify(page, amount, knife) {
    await page.waitForFunction(async ([amount, knife]) => {
      const open = indexedDB.open('dnd-character-sheet.packages')
      const db = await new Promise(resolve => { open.onsuccess = () => resolve(open.result) })
      const request = db.transaction('characters').objectStore('characters').getAll()
      const rows = await new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
      db.close()
      const c = rows.find(row => ['Lia', 'Orin'].includes(row.sheet.name))?.sheet
      const blade = c.equipment.find(item => item.ref === 'dagger')
      return c.equipment.find(item => item.ref === 'potion_of_healing')?.qty === amount &&
        (knife ? blade?.qty === 1 && c.hands?.right === 'equipment/' + blade.id : !blade?.qty && !c.hands?.right)
    }, [amount, knife])
  }
  await verify(lia, 1, false)
  await verify(orin, 2, true)
  await button(gm, 'Annulla').click()
  await verify(orin, 2, false)
  await orin.locator('.floor .line').getByRole('button', { name: /Raccogli · Mano destra/ }).tap()
  await verify(orin, 2, true)
  await orin.reload()
  await orin.locator('[data-cell="53"]').tap()
  const blade = orin.locator('.weapon').filter({ hasText: /Pugnale.*\+6/ })
  await blade.first().tap()
  await orin.getByText(/Attacchi rimasti 0/).waitFor()
  await verify(orin, 2, true)
  assert.ok(await orin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

test('Tavolo armature, scudo ceduto, cambio dopo la riconnessione e CA nelle due schede', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const lia = await client(mobile), orin = await client(mobile)
  for (const [page, name, invite, item] of [
    [lia, 'Lia', first, { id: 'my-shield', name: 'Scudo', ref: 'shield', qty: 1, equipped: true }],
    [orin, 'Orin', second, { id: 'my-armor', name: 'Cuoio', ref: 'leather_armor', qty: 1, equipped: false }],
  ]) {
    await page.goto(new URL(first).origin)
    await upload(page, 'Importa scheda', { name, classes: [{ classId: 'fighter', level: 1 }],
      acMode: 'automatic', abilities: { dex: 14 }, equipment: [item] })
    await saved(page)
    await page.goto(invite)
  }
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  for (const [page, label] of [[lia, 'Lia'], [orin, 'Orin']]) {
    await page.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label })
    await button(page, 'Proponi scheda').tap()
    await button(page.getByRole('dialog'), 'Proponi scheda').tap()
    await button(dialog, 'Accetta scheda').click()
    await page.getByText('Scheda sincronizzata · ' + label).waitFor()
  }

  async function check(page, name, ac, shield, suit) {
    await page.waitForFunction(async ([name, ac, shield, suit]) => {
      const open = indexedDB.open('dnd-character-sheet.packages')
      const db = await new Promise(resolve => { open.onsuccess = () => resolve(open.result) })
      const request = db.transaction('characters').objectStore('characters').getAll()
      const rows = await new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
      db.close()
      const c = rows.find(row => row.sheet.name === name).sheet
      const item = c.equipment.find(i => i.ref === 'shield')
      return c.ac === ac && item?.qty === shield && !!item?.equipped === !!shield &&
        (!shield || c.hands?.left === 'equipment/' + item.id) &&
        !!c.equipment.find(i => i.ref === 'leather_armor')?.equipped === suit
    }, [name, ac, shield, suit])
  }

  await button(gm, 'Inizia combattimento').click()
  await lia.getByText('È il tuo turno').waitFor()
  await lia.locator('.outfit summary').tap()
  await button(lia, 'Togli Scudo · Mano sinistra').tap()
  await lia.locator('.mine').getByText(/CA 12/).waitFor()
  await lia.locator('[data-cell="51"]').tap()
  await button(lia, 'Conferma movimento').tap()
  await lia.locator('[data-cell="51"][aria-label*="Lia"]').waitFor()
  await lia.locator('[data-cell="52"]').tap()
  await lia.locator('.give summary').tap()
  await button(lia, 'Offri').tap()
  await button(orin, 'Accetta nello zaino').tap()
  await check(lia, 'Lia', 12, 0, false)
  await button(gm, 'Prossimo turno').click()
  await orin.getByText('È il tuo turno').waitFor()
  await orin.locator('.outfit summary').tap()
  await button(orin, 'Indossa Scudo · Mano sinistra').tap()
  await check(orin, 'Orin', 14, 1, false)
  assert.ok(await button(orin, 'Indossa Cuoio').isDisabled())
  for (let n = 0; n < 3; n++) await button(gm, 'Prossimo turno').click()
  await button(orin, 'Indossa Cuoio').tap()
  await orin.locator('.outfit summary').getByText(/10 round rimanenti/).waitFor()
  await orin.reload()
  await orin.locator('.outfit summary').getByText(/10 round rimanenti/).waitFor()
  await button(gm, 'Attendi il cambio di armatura').click()
  await button(dialog, 'Attendi il cambio di armatura').click()
  await orin.locator('.mine').getByText(/CA 15/).waitFor()
  await check(orin, 'Orin', 15, 1, true)
  await button(gm, 'Annulla').click()
  await check(orin, 'Orin', 14, 1, false)
  await orin.locator('.outfit summary').tap()
  await button(orin, 'Interrompi cambio').tap()
  await orin.locator('.outfit summary').getByText(/10 round rimanenti/).waitFor({ state: 'detached' })
  assert.ok(await orin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

test('Tavolo Rinascita, lo spirito sceglie dopo la riconnessione e gli oggetti restano a terra finché raccolti', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const cleric = await client(mobile), fighter = await client(mobile)
  for (const [page, data, invite] of [[cleric, {
    name: 'Lia', classes: [{ classId: 'cleric', level: 9 }],
    equipment: [
      { id: 'stone', name: 'Diamante', qty: 1, revivalMaterial: 'diamond', revivalValue: 300 },
      { id: 'stone2', name: 'Diamante grande', qty: 1, revivalMaterial: 'diamond', revivalValue: 500 },
    ],
    spellcasting: { slots: {}, ability: 'wis', spells: [
      { id: 'life', catalogId: 'revivify', name: 'Rinascita', level: 3, castingTime: 'azione', prepared: true },
      { id: 'raise', catalogId: 'raise_dead', name: 'Rianimare morti', level: 5, castingTime: '1 ora', prepared: true },
    ] },
  }, first], [fighter, {
    name: 'Orin', hp: { current: 10, max: 10, temp: 0 },
    equipment: [
      { id: 'sword', ref: 'longsword', name: 'Spada lunga', qty: 1, equipped: true },
      { id: 'light', ref: 'torch', name: 'Torcia', qty: 1, equipped: true },
    ],
  }, second]]) {
    await page.goto(new URL(first).origin)
    await upload(page, 'Importa scheda', data)
    await saved(page)
    await page.goto(invite)
  }
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  for (const [page, label] of [[cleric, 'Lia'], [fighter, 'Orin']]) {
    await page.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label })
    await button(page, 'Proponi scheda').tap()
    await button(page.getByRole('dialog'), 'Proponi scheda').tap()
    await button(dialog, 'Accetta scheda').click()
    await page.getByText('Scheda sincronizzata · ' + label).waitFor()
  }
  await fighter.locator('.hands summary').tap()
  await fighter.locator('.hands button').filter({ hasText: /Impugna · Torcia/ }).tap()
  await fighter.locator('.hands span').getByText('Torcia').waitFor()
  await button(gm, 'Inizia combattimento').click()
  await cleric.getByText('È il tuo turno').waitFor()
  await cleric.locator('[data-cell="51"]').tap()
  await button(cleric, 'Conferma movimento').tap()
  await gm.locator('[data-cell="51"][aria-label*="Lia"]').waitFor()
  await gm.locator('[data-cell="52"]').click()
  await gm.getByLabel('Quantità di PF').fill('20')
  await button(gm, 'Danni').click()
  for (const page of [gm, cleric, fighter]) await page.locator('[data-cell="52"] .loot').getByText('◆2').waitFor()
  await cleric.getByRole('combobox', { name: 'Incantesimi e tecniche' }).selectOption('s0')
  await cleric.locator('[data-cell="52"]').tap()
  await button(cleric, 'Lancia incantesimo').tap()
  await button(fighter, 'Accetta il ritorno').waitFor()
  assert.equal(await button(cleric, 'Accetta il ritorno').count(), 0)
  await fighter.reload()
  await button(fighter, 'Rifiuta il ritorno').tap()
  await gm.getByText('Lo spirito ha rifiutato').waitFor()
  await button(gm, 'Annulla').click()
  await button(fighter, 'Accetta il ritorno').tap()
  await fighter.locator('.mine').getByText(/1\/10 PF/).waitFor()
  await button(gm, 'Prossimo turno').click()
  await fighter.getByText('È il tuo turno').waitFor()
  await fighter.locator('.floor .line').filter({ hasText: 'Spada lunga' })
    .getByRole('button', { name: /Raccogli · Mano destra/ }).tap()
  await gm.locator('[data-cell="52"] .loot').getByText('◆', { exact: true }).waitFor()
  await fighter.locator('[data-cell="53"]').tap()
  assert.ok(await fighter.locator('.weapon').filter({ hasText: /Spada lunga/ }).isEnabled())
  assert.ok(await fighter.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  // The weapon drops again. Wait for the hour-long spell without clicking through 600 rounds.
  await gm.locator('[data-cell="52"]').click()
  await gm.getByLabel('Quantità di PF').fill('11')
  await button(gm, 'Danni').click()
  await gm.locator('[data-cell="52"] .loot').getByText('◆2').waitFor()
  await button(gm, 'Prossimo turno').click()
  await button(gm, 'Prossimo turno').click()
  await cleric.getByText('È il tuo turno').waitFor()
  await cleric.getByRole('combobox', { name: 'Incantesimi e tecniche' }).selectOption('s1')
  await cleric.locator('[data-cell="52"]').tap()
  await button(cleric, 'Lancia incantesimo').tap()
  await button(gm, 'Attendi la fine del lancio').click()
  await button(dialog, 'Attendi la fine del lancio').click()
  await button(fighter, 'Accetta il ritorno').tap()
  await fighter.locator('.mine').getByText(/Penalità del ritorno in vita/).waitFor()
  await button(gm, 'Concludi scontro').click()
  await dialog.getByLabel(/Torcia/).check()
  await dialog.getByLabel(/Spada lunga/).check()
  await button(dialog, 'Concludi scontro').click()
  await fighter.locator('.floor').waitFor({ state: 'detached' })
})

test('Tavolo, la maestria proposta dipende dall’esito e si applica una sola volta', async t => {
  const { gm, dialog, client, first } = await sharedTable(t, false)
  const page = await client(mobile)
  await page.goto(new URL(first).origin)
  await upload(page, 'Importa scheda', {
    name: 'Vera', classes: [{ classId: 'fighter', level: 9 }], abilities: { str: 16 },
    features: [{ id: 'tactical_master', name: 'Maestro tattico' }], weaponMasteries: ['greatsword'],
    equipment: [{ id: 'blade', name: 'Spadone', ref: 'greatsword', qty: 1, equipped: true }],
  })
  await saved(page)
  await page.goto(first)
  await dialog.getByText('Connesso · 1/2').waitFor()
  await button(dialog, 'Fatto').click()
  await page.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Vera' })
  await button(page, 'Proponi scheda').click()
  await button(page.getByRole('dialog'), 'Proponi scheda').click()
  await dialog.getByText(/Colpo di striscio/).waitFor()
  await button(dialog, 'Accetta scheda').click()
  await page.getByText('Scheda sincronizzata · Vera').waitFor()
  await button(gm, 'Inizia combattimento').click()
  await page.getByText('È il tuo turno').waitFor()
  await page.locator('[data-cell="51"]').tap()
  await button(page, 'Conferma movimento').tap()
  await page.locator('[data-cell="51"][aria-label*="Vera"]').waitFor()
  await page.locator('[data-cell="52"]').tap()
  await page.locator('.weapon').filter({ hasText: /Spadone/ }).tap()
  await page.getByText('Vera → Orin').waitFor()
  const panel = page.getByRole('combobox', { name: 'Incantesimi e tecniche' })
  await panel.selectOption('m0')
  const chosen = (await panel.locator('option:checked').innerText()).trim()
  assert.ok(['Spinta', 'Colpo di striscio'].includes(chosen))
  await button(page, 'Applica tecnica').tap()
  for (const viewer of [page, gm]) {
    await viewer.locator('.summary').getByText('Vera · ' + chosen).waitFor()
  }
  await panel.waitFor({ state: 'detached' })
})

test('Tavolo, la reazione interrompe il percorso e può essere annullata o rifiutata', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const lia = await client(), orin = await client(mobile)
  await Promise.all([lia.goto(first), orin.goto(second)])
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  await button(gm, 'Inizia combattimento').click()
  await button(gm, 'Prossimo turno').click()
  await orin.getByText('È il tuo turno').waitFor()
  await button(gm, 'Prossimo turno').click()
  await orin.getByText(/Turno di Golem/).waitFor()
  await gm.locator('[data-cell="55"]').click()
  await button(gm, 'Conferma movimento').click()
  const react = orin.getByRole('button', { name: /Attacco di opportunità/ })
  await react.waitFor()
  await lia.locator('.reaction').getByText(/In attesa della reazione/).waitFor()
  assert.equal(await lia.locator('.reaction button').count(), 0)
  assert.ok(await button(gm, 'Prossimo turno').isDisabled())
  await orin.locator('[data-cell="53"][aria-label*="Golem"]').waitFor()
  await orin.reload()
  await react.tap()
  for (const page of [gm, lia, orin]) {
    await page.getByText('Orin → Golem').waitFor()
    await page.locator('[data-cell="55"][aria-label*="Golem"]').waitFor()
  }
  await orin.getByText('Reazione usata').waitFor()
  await button(gm, 'Annulla').click()
  await button(orin, 'Passa senza reagire').tap()
  await orin.locator('[data-cell="55"][aria-label*="Golem"]').waitFor()
  await orin.getByText('Reazione disponibile').waitFor()
  await button(gm, 'Annulla').click()
  await button(gm, 'Passa senza reagire').waitFor()
  await button(gm, 'Annulla').click()
  await gm.locator('[data-cell="53"][aria-label*="Golem"]').waitFor()
  await button(gm, 'Disimpegno · Azione').click()
  await gm.locator('[data-cell="55"]').click()
  await button(gm, 'Conferma movimento').click()
  await orin.locator('[data-cell="55"][aria-label*="Golem"]').waitFor()
  assert.equal(await react.count(), 0)
})

test('Tavolo, il Master imposta le difese e il giocatore lancia Scudo fuori turno', async t => {
  const { gm, dialog, client, first } = await sharedTable(t, false)
  const lia = await client(mobile)
  await lia.goto(first)
  await dialog.getByText('Connesso · 1/2').waitFor()
  await button(dialog, 'Fatto').click()
  await button(gm, 'Inizia combattimento').click()
  async function addSpell(key) {
    await button(gm, 'Modifica').click()
    await dialog.getByText(/^Tiri salvezza e incantesimi/).click()
    await dialog.getByRole('combobox', { name: 'Incantesimo dal catalogo' }).selectOption(key)
    await button(dialog, 'Aggiungi magia').click()
    if (key === 'shield') {
      await dialog.getByText('Resistenze, vulnerabilità e immunità').click()
      await dialog.getByLabel('Resistenze · Fuoco').check()
    }
    await button(dialog, 'Salva').click()
    await dialog.waitFor({ state: 'detached' })
  }
  await addSpell('shield')
  await gm.getByLabel('Quantità di PF').fill('5')
  await gm.getByLabel('Tipo di danno').selectOption('fire')
  await button(gm, 'Danni').click()
  await lia.locator('.mine').getByText(/8\/10 PF/).waitFor()
  await lia.getByText(/5 → 2/).waitFor()
  await button(gm, 'Prossimo turno').click()
  await lia.getByText(/Turno di Orin/).waitFor()
  await addSpell('magic_missile')
  await gm.getByRole('combobox', { name: 'Incantesimi e tecniche' }).selectOption('s0')
  await gm.locator('[data-cell="50"]').click()
  await button(gm, 'Lancia incantesimo').click()
  await button(lia, 'Scudo').tap()
  await lia.locator('.mine').getByText(/8\/10 PF.*CA 15/).waitFor()
  await gm.locator('.summary').getByText(/Orin · Dardo incantato/).waitFor()
  assert.equal(await lia.locator('.summary .line').filter({ hasText: /−0 PF/ }).count(), 3)
})

test('Tavolo magia, area, tiri salvezza, slot, concentrazione e annullamento', async t => {
  const { gm, dialog, client, first, second } = await sharedTable(t, false)
  const mage = await client(mobile), witness = await client()
  await mage.goto(new URL(first).origin)
  await upload(mage, 'Importa scheda', {
    name: 'Iris', classes: [{ classId: 'wizard', level: 5 }],
    hp: { current: 60, max: 60, temp: 0 }, abilities: { int: 18 },
    spellcasting: { ability: 'int', spells: [
      { id: 'flame', catalogId: 'fireball', name: 'Palla di fuoco', level: 3, castingTime: 'azione', prepared: true },
      { id: 'field', catalogId: 'entangle', name: 'Intralciare', level: 1, castingTime: 'azione', prepared: true, concentration: true },
    ] },
  })
  await saved(mage)
  await Promise.all([mage.goto(first), witness.goto(second)])
  await dialog.getByText('Connesso · 2/2').waitFor()
  await button(dialog, 'Fatto').click()
  await mage.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Iris' })
  await button(mage, 'Proponi scheda').click()
  await button(mage.getByRole('dialog'), 'Proponi scheda').click()
  await button(dialog, 'Accetta scheda').click()
  await mage.getByText('Scheda sincronizzata · Iris').waitFor()
  await button(gm, 'Inizia combattimento').click()
  const panel = mage.getByRole('combobox', { name: 'Incantesimi e tecniche' })
  await panel.selectOption('s0')
  await mage.locator('[data-cell="53"]').tap()
  await mage.locator('.preview b').filter({ hasText: /Iris.*Orin.*Golem/ }).waitFor()
  assert.ok(await mage.locator('.square.area').count() > 5)
  assert.ok(await mage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(mage, 'Lancia incantesimo').tap()
  for (const page of [mage, gm, witness]) {
    await page.locator('.summary').getByText(/Iris · Palla di fuoco/).waitFor()
    assert.equal(await page.locator('.summary .line').filter({ hasText: /TS Des/ }).count(), 3)
  }
  await mage.getByText(/Attacchi rimasti 0/).waitFor()
  await button(gm, 'Annulla').click()
  await mage.getByText(/Attacchi rimasti 1/).waitFor()
  await panel.selectOption('s1')
  await mage.locator('[data-cell="53"]').tap()
  await button(mage, 'Lancia incantesimo').tap()
  for (const page of [mage, gm, witness]) await page.locator('.square.zone').first().waitFor()
  await button(mage, 'Termina concentrazione · Intralciare').tap()
  await witness.locator('.square.zone').first().waitFor({ state: 'detached' })
})

test('Tavolo, il Master assegna una magia personalizzata e ne rimuove gli effetti', async t => {
  const { gm, dialog, client, first } = await sharedTable(t, false)
  const lia = await client(mobile)
  await lia.goto(first)
  await dialog.getByText('Connesso · 1/2').waitFor()
  await button(dialog, 'Fatto').click()
  await button(gm, 'Inizia combattimento').click()
  await button(gm, 'Modifica').click()
  await dialog.getByText(/^Tiri salvezza e incantesimi/).click()
  await dialog.getByRole('combobox', { name: 'Incantesimo dal catalogo' }).selectOption('fireball')
  await button(dialog, 'Aggiungi magia').click()
  await dialog.getByLabel('Personalizza la risoluzione').check()
  await dialog.getByLabel('Formula', { exact: true }).fill('2')
  await dialog.getByRole('combobox', { name: 'Effetto', exact: true }).selectOption('prone')
  await button(dialog, 'Salva').click()
  await lia.getByRole('combobox', { name: 'Incantesimi e tecniche' }).selectOption('s0')
  await lia.locator('[data-cell="53"]').tap()
  await button(lia, 'Lancia incantesimo').tap()
  for (const page of [gm, lia]) {
    await page.locator('.summary .line').filter({ hasText: /Golem.*−2 PF/ }).waitFor()
    await page.locator('.summary .tag').filter({ hasText: /Golem/ }).waitFor()
  }
  await gm.getByRole('button', { name: /^Rimuovi effetto · Golem/ }).click()
  await lia.locator('.summary .tag').waitFor({ state: 'detached' })
})

test('Tavolo HTTPS/WSS, invito da scheda, approvazione del Master e ripresa dopo disconnessione', async t => {
  const { gm, dialog, client, first, archiveUrl } = await sharedTable(t, true)
  const page = await client()
  await page.goto(archiveUrl)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Adel')
  await saved(page)
  await button(page, 'Combattimento').click()
  await page.getByRole('link', { name: 'Unisciti al tavolo' }).click()
  await page.getByLabel('Link d’invito').fill(first)
  await button(page, 'Entra').click()
  await dialog.getByText('Connesso · 1/2').waitFor()
  await button(dialog, 'Fatto').click()
  await page.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Adel' })
  await button(page, 'Proponi scheda').click()
  await button(page.getByRole('dialog'), 'Proponi scheda').click()
  await button(dialog, 'Accetta scheda').click()
  await page.getByText('#1 Adel').waitFor()
  await button(gm, 'Inizia combattimento').click()
  await page.getByText('È il tuo turno').waitFor()
  await gm.reload()
  await page.getByText(/Master disconnesso/).waitFor()
  await button(gm, 'Master').click()
  await button(gm, 'Scontri').click()
  await button(gm, 'Riprendi').click()
  await button(gm, 'Verifica rete').click()
  await dialog.getByLabel(/Password del Master/).fill('test-only')
  await button(dialog, 'Apri tavolo').click()
  await dialog.getByText('Connesso · 1/2').waitFor()
  await page.getByText(/● Connesso/).waitFor()
  await page.locator('[data-cell="51"]').click()
  await button(page, 'Conferma movimento').click()
  await gm.locator('[data-cell="51"][aria-label*="Adel"]').waitFor()
  await button(dialog, 'Fatto').click()
  // The player misses two changes on the wire and reconnects from the
  // archive's origin. Only the final confirmed HP balance should be applied.
  await page.goto(archiveUrl + '/ATTRIBUTION.txt')
  await button(gm, 'Tavolo · 0').waitFor()
  await gm.getByLabel('Quantità di PF').fill('3')
  await button(gm, 'Danni').click()
  await gm.locator('.detail').getByText(/7\/10 PF/).waitFor()
  await button(gm, 'Danni').click()
  await gm.locator('.detail').getByText(/6\/10 PF/).waitFor()
  await page.goBack()
  await page.getByText('Scheda sincronizzata · Adel').waitFor()
  await page.reload()
  await page.getByText('Scheda sincronizzata · Adel').waitFor()
  await page.getByText('È il tuo turno').waitFor()
  await page.locator('[data-cell="51"][aria-label*="Adel"]').waitFor()
  assert.equal(page.url(), archiveUrl + '/#tavolo')
  await button(page, 'Esci').click()
  await page.locator('.hp-row .hp-text').filter({ hasText: /6\s*\/\s*10/ }).waitFor()
  await button(page, 'Combattimento').click()
  await page.getByRole('link', { name: 'Unisciti al tavolo' }).click()
  assert.equal(await page.getByLabel('Link d’invito').inputValue(), '')
})

test('Riprendi da un elenco Master datato conserva i danni salvati nell’altra finestra', async t => {
  const { page, context, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Mira')
  await saved(page)
  await home(page)
  await button(page, 'Master').click()
  await button(page, 'Scontri').click()
  await button(page, 'Nuovo scontro').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Prepara scontro').click()
  await button(page, 'Aggiungi partecipante').click()
  await dialog.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Mira' })
  await button(dialog, 'Aggiungi allo scontro').click()
  await page.getByText('Scheda sincronizzata · Mira').waitFor()

  const other = await context.newPage()
  await other.goto(url)
  await button(other, 'Master').click()
  await button(other, 'Scontri').click()
  await button(other, 'Riprendi').waitFor()
  await page.getByLabel('Quantità di PF').fill('4')
  await button(page, 'Danni').click()
  await page.locator('.detail').getByText(/6\/10 PF/).waitFor()
  await page.getByText('Scheda sincronizzata · Mira').waitFor()
  await button(other, 'Riprendi').click()
  await other.getByText('Scheda sincronizzata · Mira').waitFor()
  assert.match(await other.locator('.detail').innerText(), /6\/10 PF/)
  await other.reload()
  await other.locator('.recent-name').filter({ hasText: 'Mira' }).click()
  await other.locator('.hp-row .hp-text').filter({ hasText: /6\s*\/\s*10/ }).waitFor()
})

test('Master prepara lo scontro da una mappa, importa una scheda e gestisce turni e rinforzi', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Mira')
  await saved(page)
  await home(page)
  await button(page, 'Master').click()
  await button(page, 'Modifica l’esempio').click()
  await button(page, 'Salva mappa').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await button(page, '← Mappe').click()
  await button(page, 'Prepara scontro').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Prepara scontro').click()
  const join = () => button(page, 'Aggiungi partecipante').click()
  const cell = i => page.locator('[data-cell="' + i + '"]')
  const score = async (name, value) => {
    await button(page, 'Iniziativa · ' + name).click()
    await dialog.getByLabel('Iniziativa totale').fill(value)
    await button(dialog, 'Conferma').click()
    await dialog.waitFor({ state: 'detached' })
  }
  await join()
  await dialog.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Mira' })
  await button(dialog, 'Aggiungi allo scontro').click()
  await cell(25).click()
  await page.getByText(/Posizione non valida/).waitFor()
  await cell(82).click()
  await score('Mira', '18')
  await join()
  await button(dialog, 'Mostro').click()
  await dialog.getByRole('combobox', { name: 'Bestiario' }).selectOption('goblin')
  await dialog.getByLabel('Quantità').fill('2')
  await button(dialog, 'Aggiungi allo scontro').click()
  await cell(83).click()
  await cell(84).click()
  await score('Goblin guerriero 1', '12')
  assert.match(await button(page, 'Iniziativa · Goblin guerriero 2').innerText(), /12/)
  await button(page, 'Sposta prima · Goblin guerriero 2').click()
  await button(page, 'Inizia combattimento').click()
  await page.getByText('Round 1', { exact: true }).waitFor()
  await cell(66).click()
  await button(page, 'Conferma movimento').click()
  await page.getByText(/7.5 m \/ 9 m/).waitFor()
  await button(page, 'Prossimo turno').click()
  await page.locator('.actor').filter({ hasText: 'Goblin guerriero 2' }).waitFor()
  await cell(66).click()
  await button(page, 'Attacca · Goblin guerriero 2').click()
  await dialog.getByText('Fuori portata').waitFor()
  await dialog.getByRole('combobox', { name: 'Attacca' }).selectOption('1')
  await button(dialog, 'Tira per colpire').click()
  await dialog.getByRole('status').waitFor()
  await page.keyboard.press('Escape')
  await page.getByLabel('Quantità di PF').fill('4')
  await button(page, 'Danni').click()
  await page.locator('.detail').getByText(/6\/10 PF/).waitFor()
  await page.getByText('Scheda sincronizzata · Mira').waitFor()
  await button(page, 'Prossimo turno').click()
  await page.locator('.actor').filter({ hasText: 'Goblin guerriero 1' }).waitFor()
  await button(page, 'Prossimo turno').click()
  await page.getByText('Round 2', { exact: true }).waitFor()
  await page.reload()
  await button(page, 'Master').click()
  await button(page, 'Scontri').click()
  await button(page, 'Riprendi').click()
  await page.getByText('Round 2', { exact: true }).waitFor()
  assert.match(await cell(66).getAttribute('aria-label'), /Mira/)
  await join()
  await button(dialog, 'Alleato').click()
  await dialog.getByLabel('Nome', { exact: true }).fill('Soccorso')
  await button(dialog, 'Aggiungi allo scontro').click()
  await cell(65).click()
  await page.locator('.member').filter({ hasText: 'Soccorso' }).getByText(/B5/).waitFor()
  await button(page, 'Concludi scontro').click()
  await button(dialog, 'Concludi scontro').click()
  await page.getByText('Concluso', { exact: true }).waitFor()
  await page.reload()
  await page.locator('.recent-name').filter({ hasText: 'Mira' }).click()
  await page.locator('.hp-row .hp-text').filter({ hasText: /6\s*\/\s*10/ }).waitFor()
})

test('Master, armature e addestramento di una pedina senza scheda', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Master').click()
  await button(page, 'Scontri').click()
  await button(page, 'Nuovo scontro').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Prepara scontro').click()
  await button(page, 'Aggiungi partecipante').click()
  await dialog.getByLabel('Nome', { exact: true }).fill('Vedetta')
  await dialog.getByText('Protezioni iniziali e addestramento', { exact: true }).click()
  await dialog.getByLabel('Modificatore di Destrezza').fill('4')
  await dialog.getByLabel('Scudi', { exact: true }).uncheck()
  for (const label of ['Mezza armatura', 'Scudo']) {
    await dialog.getByLabel('Protezione da aggiungere').selectOption({ label })
    await button(dialog, 'Aggiungi protezione').click()
  }
  await button(dialog, 'Aggiungi allo scontro').click()
  await page.locator('[data-cell="32"]').tap()
  await page.locator('.outfit summary').tap()
  await button(page, 'Indossa Mezza armatura').tap()
  await page.locator('.member').getByText(/CA 17/).waitFor()
  await page.locator('.outfit').getByText(/Senza addestramento lo scudo/).waitFor()
  await button(page, 'Indossa Scudo · Mano destra').tap()
  await button(page, 'Togli Scudo · Mano destra').waitFor()
  await page.locator('.member').getByText(/CA 17/).waitFor()
  await button(page, 'Tira iniziativa').tap()
  await button(page, 'Inizia combattimento').tap()
  await page.getByText('Round 1', { exact: true }).waitFor()
  await button(page, 'Togli Mezza armatura').tap()
  await page.locator('.outfit summary').getByText(/10 round rimanenti/).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

test('Master offline sul telefono, dal bestiario personalizzato alla griglia', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await button(page, 'Master').click()
  await button(page, 'Mostri').click()
  await button(page, 'Nuovo mostro').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome', { exact: true }).fill('Chimera')
  await dialog.getByLabel('PF massimi').clear()
  await dialog.getByLabel('PF massimi').fill('48')
  await dialog.getByRole('combobox', { name: 'Taglia' }).selectOption('large')
  await button(dialog, 'Salva').click()
  await page.getByText('Chimera', { exact: true }).waitFor()
  await page.reload()
  await button(page, 'Master').click()
  await button(page, 'Scontri').click()
  await button(page, 'Nuovo scontro').click()
  await button(dialog, 'Prepara scontro').click()
  await button(page, 'Aggiungi partecipante').click()
  await button(dialog, 'Mostro').click()
  await dialog.getByRole('combobox', { name: 'Bestiario' }).selectOption({ label: 'Chimera' })
  await button(dialog, 'Aggiungi allo scontro').click()
  await page.locator('[data-cell="32"]').tap()
  await button(page, 'Tira iniziativa').tap()
  await button(page, 'Inizia combattimento').tap()
  await page.getByText('Round 1', { exact: true }).waitFor()
  assert.equal(await page.locator('.square[aria-label*="Chimera"]').count(), 4)
  await page.locator('[data-cell="33"]').tap()
  await button(page, 'Conferma movimento').tap()
  await page.locator('.member').getByText(/B3/).waitFor()
  assert.equal(await page.locator('.square[aria-label*="Chimera"]').count(), 4)
  assert.match(await page.locator('.member').innerText(), /48\/48 PF/)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(page, 'Prossimo turno').click()
  await page.getByText('Round 2', { exact: true }).waitFor()
  await button(page, 'Annulla').click()
  await page.getByText('Round 1', { exact: true }).waitFor()
})

test('backup Master offline, ripristino su un altro telefono e ripresa del turno', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Master').click()
  await button(page, 'Mostri').click()
  await button(page, 'Nuovo mostro').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome', { exact: true }).fill('Arpia')
  await button(dialog, 'Salva').click()
  await page.getByText('Arpia', { exact: true }).waitFor()
  await button(page, 'Mappe').click()
  await button(page, 'Modifica l’esempio').click()
  await button(page, 'Salva mappa').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await button(page, '← Mappe').click()
  await button(page, 'Prepara scontro').click()
  await button(dialog, 'Prepara scontro').click()
  await button(page, 'Aggiungi partecipante').click()
  await button(dialog, 'Mostro').click()
  await dialog.getByRole('combobox', { name: 'Bestiario' }).selectOption({ label: 'Arpia' })
  await button(dialog, 'Aggiungi allo scontro').click()
  await page.locator('[data-cell="82"]').click()
  await button(page, 'Tira iniziativa').click()
  await button(page, 'Inizia combattimento').click()
  await page.getByText('Round 1', { exact: true }).waitFor()
  await page.getByLabel('Quantità di PF').fill('4')
  await button(page, 'Danni').click()
  await page.locator('.member').getByText(/6\/10 PF/).waitFor()
  await button(page, '← Scontri').click()
  await button(page, 'Backup Master').click()
  const [download] = await Promise.all([page.waitForEvent('download'), button(dialog, 'Scarica backup').click()])
  const data = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(data.encounters[0].encounter.round, 1)

  const { page: phone, context, url: site } = await setup(t, mobile)
  await phone.goto(site)
  await phone.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await button(phone, 'Master').click()
  await button(phone, 'Backup Master').click()
  const importFile = input => upload(phone, 'Importa backup Master', input)
  await importFile({ ...data, version: 99 })
  await phone.getByText(/Backup Master non valido/).waitFor()
  await button(phone, 'Fatto').click()
  await importFile(data)
  await phone.getByText(/Mappe 1 · Mostri personali 1 · Scontri 1/).waitFor()
  await button(phone, 'Annulla').click()
  await phone.getByText(/Mappe 0 · Mostri personali 0 · Scontri 0/).waitFor()
  await importFile(data)
  await button(phone, 'Aggiungi copie').click()
  await phone.getByText(/Backup Master ripristinato/).waitFor()
  await button(phone, 'Fatto').click()
  await phone.reload()
  await button(phone, 'Master').click()
  await button(phone, 'Prepara scontro').waitFor()
  assert.equal(await phone.locator('article').count(), 1)
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(phone, 'Mostri').click()
  await phone.getByText('Arpia', { exact: true }).waitFor()
  await button(phone, 'Scontri').click()
  await button(phone, 'Riprendi').click()
  await phone.locator('.member').getByText(/6\/10 PF/).waitFor()
  await button(phone, 'Prossimo turno').click()
  await phone.getByText('Round 2', { exact: true }).waitFor()
})

test('Master disegna una mappa, annulla un tratto e gestisce le copie', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Master').click()
  await button(page, 'Modifica l’esempio').waitFor()
  await button(page, 'Nuova mappa').click()
  await page.getByLabel('Nome mappa').fill('La torre')
  await button(page, 'Griglia').click()
  await page.getByLabel('Colonne').fill('10')
  await page.getByLabel('Righe').fill('8')
  await button(page, 'Applica dimensioni').click()
  await button(page, 'Disegna').click()
  await page.getByRole('combobox', { name: 'Strumento' }).selectOption('rectangle')
  const paper = page.locator('.paper')
  const { x, y, width, height } = await paper.boundingBox()
  assert.ok(Math.abs(width / height - 10 / 8) < .01)
  await page.mouse.move(x + width * .15, y + height * 1.5 / 8)
  await page.mouse.down()
  await page.mouse.move(x + width * .85, y + height * 6.5 / 8)
  await page.mouse.up()
  const walls = paper.locator('path[fill$="-wall)"]')
  assert.equal((await walls.getAttribute('d')).match(/M/g).length, 24)
  await button(page, 'Annulla modifica').click()
  assert.equal(await walls.count(), 0)
  await button(page, 'Ripeti modifica').click()
  await walls.waitFor()
  await button(page, '← Mappe').click()
  await button(page, 'Annulla').click()
  await button(page, 'Salva mappa').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await button(page, '← Mappe').click()
  await button(page, 'Duplica').click()
  const copy = page.locator('article').filter({ hasText: 'La torre (copia)' })
  await button(copy, 'Elimina').click()
  await button(page.getByRole('dialog'), 'Elimina').click()
  await page.getByRole('button', { name: /^La torre 10/ }).click()
  assert.equal((await walls.getAttribute('d')).match(/M/g).length, 24)
  await button(page, '← Mappe').click()
  await button(page, 'Duplica').waitFor()
  assert.equal(await page.locator('article').count(), 1)
  await button(page, '← Personaggi').click()
  await button(page, 'Scheda vuota').click()
  await button(page, 'Combattimento').click()
  await button(page, 'Inizia combattimento').click()
  await button(page, 'Mappa').click()
  const map = page.getByRole('dialog', { name: 'Mappa di combattimento' })
  await button(map, 'Modifica').click()
  await map.getByRole('button', { name: /^N13 ·/ }).click()
  await button(map, 'Carica mappa').click()
  await page.getByRole('button', { name: /^La torre 10/ }).click()
  await button(page.getByRole('dialog', { name: 'Conferma' }), 'Carica mappa').click()
  const tower = page.getByRole('dialog', { name: 'La torre' })
  assert.equal(await tower.locator('.tile').count(), 80)
  assert.equal(await tower.locator('.wall.tile').count(), 24)
  await button(tower, 'Annulla').click()
  await map.getByRole('button', { name: /^N13 · Muro/ }).waitFor()
})

test('Master allinea lo sfondo sotto i muri e può rimuoverlo senza cancellarli', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Master').click()
  await button(page, 'Modifica l’esempio').click()
  await button(page, 'Sfondo').click()
  const picker = page.waitForEvent('filechooser')
  await button(page, 'Importa immagine').click()
  await (await picker).setFiles(join('public', 'twilight-valley.webp'))
  const paper = page.locator('.paper')
  const background = paper.locator('image')
  await background.waitFor()
  const walls = paper.locator('path[fill$="-wall)"]')
  const original = await walls.getAttribute('d')
  await button(page, 'Estendi').click()
  const { x, y, width, height } = await paper.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + width / 16, y + height / 2)
  await page.mouse.up()
  assert.ok(Math.abs(Number(await background.getAttribute('x')) - 1) < .05)
  await button(page, 'Rimuovi').click()
  assert.equal(await background.count(), 0)
  assert.equal(await walls.getAttribute('d'), original)
  await button(page, 'Annulla modifica').click()
  await background.waitFor()
  await button(page, 'Salva mappa').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
})

test('Master sul telefono offline, importa uno sfondo e usa gli ostacoli in combattimento', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await button(page, 'Master').click()
  const picker = page.waitForEvent('filechooser')
  await button(page, 'Importa immagine').click()
  await (await picker).setFiles(join('public', 'twilight-valley.webp'))
  await page.getByLabel('Nome mappa').fill('Passo')
  await button(page, 'Sfondo').click()
  await page.getByLabel('Opacità').press('ArrowLeft')
  await button(page, 'Disegna').click()
  const paper = page.locator('.paper')
  const { x, y, width } = await paper.boundingBox()
  const tap = (col, row) => page.touchscreen.tap(x + (col + .5) * width / 25, y + (row + .5) * width / 25)
  await button(page, 'Partenza').tap()
  await tap(3, 3)
  await button(page, 'Porta chiusa').tap()
  await tap(4, 3)
  await button(page, 'Acqua').tap()
  await tap(3, 2)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(page, 'Salva mappa').tap()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await page.reload()
  await button(page, 'Scheda vuota').click()
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia con mappa').click()
  await page.getByRole('button', { name: /^Passo .*Partenza D4/ }).click()
  const map = page.getByRole('dialog', { name: 'Passo' })
  await map.waitFor()
  assert.equal(await map.locator('.art image').getAttribute('opacity'), '0.99')
  assert.match(await map.locator('.status').innerText(), /D4/)
  await map.getByRole('button', { name: /^E4 · Porta chiusa/ }).click()
  assert.equal(await button(map, 'Conferma movimento').isEnabled(), false)
  await map.getByRole('button', { name: /^D3 · Acqua/ }).click()
  assert.match(await map.locator('.details').innerText(), /Costo 3 m/)
  await button(map, 'Conferma movimento').click()
  await page.keyboard.press('Escape')
  await saved(page)
  await page.reload()
  await button(page, 'Mappa').click()
  assert.match(await map.locator('.status').innerText(), /D3/)
  assert.equal(await map.locator('.art image').getAttribute('opacity'), '0.99')
})

test('mappa di combattimento su telefono offline, ostacoli e conferma del percorso', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Vega')
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia combattimento').click()
  const map = page.getByRole('dialog', { name: 'Mappa di combattimento' })
  const cell = address => map.getByRole('button', { name: new RegExp('^' + address + ' ·') })
  await button(page, 'Mappa').click()
  await button(map, 'Modifica').click()
  await cell('N13').click()
  await button(map, 'Difficile').click()
  await cell('O13').click()
  await button(map, 'Fatto').click()
  await cell('N13').click()
  assert.equal(await button(map, 'Conferma movimento').isEnabled(), false)
  await cell('O13').click()
  assert.equal(await map.locator('.route').count(), 4)
  assert.match(await map.locator('.details').innerText(), /Costo 7\.5 m/)
  assert.match(await map.locator('.status').innerText(), /9 m \/ 9 m/)
  assert.ok(await map.evaluate(el => el.scrollWidth <= el.clientWidth))
  await button(map, 'Conferma movimento').click()
  assert.match(await map.locator('.status').innerText(), /O13.*1\.5 m \/ 9 m/s)
  await button(map, 'Annulla').click()
  assert.match(await map.locator('.status').innerText(), /M13.*9 m \/ 9 m/s)
  await cell('O13').click()
  await button(map, 'Conferma movimento').click()
  await page.keyboard.press('Escape')
  await saved(page)
  await page.reload()
  await button(page, 'Mappa').click()
  assert.match(await map.locator('.status').innerText(), /O13.*1\.5 m \/ 9 m/s)
  assert.match(await cell('N13').getAttribute('aria-label'), /Muro/)
  await page.keyboard.press('Escape')
  await button(page, 'Fine turno').click()
  await button(page, 'Mappa').click()
  assert.equal(await button(map, 'Modifica').isEnabled(), false)
  await cell('P13').click()
  assert.equal(await button(map, 'Conferma movimento').isEnabled(), false)
})

test('mappa di combattimento in vista completa, tastiera e Scatto con annullamento', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await button(page, 'Combattimento').click()
  await button(page, 'Inizia combattimento').click()
  await button(page, 'Vista completa').first().click()
  await button(page, 'Mappa').click()
  const map = page.getByRole('dialog', { name: 'Mappa di combattimento' })
  await button(map, 'Riduci la griglia').click()
  await map.getByRole('button', { name: /^M13 ·/ }).focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  assert.match(await map.locator('.details').innerText(), /M12.*1\.5 m/s)
  await button(map, 'Annulla').click()
  await map.getByRole('button', { name: /^T13 ·/ }).click()
  await button(map, 'Scatta e muovi · Azione').click()
  assert.match(await map.locator('.status').innerText(), /T13.*7\.5 m \/ 18 m/s)
  await button(map, 'Annulla').click()
  assert.match(await map.locator('.status').innerText(), /M13.*9 m \/ 9 m/s)
  await button(map, 'Torna al turno').click()
  assert.match(await page.locator('.meter').innerText(), /9 m \/ 9 m/)
})

test('mappa di combattimento sul telefono, lancio e recupero di un pugnale senza uscire dalla griglia', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Vega', features: [{ id: 'extra_attack' }],
    equipment: [{ id: 'p', name: 'Pugnale', ref: 'dagger', qty: 1, equipped: true }],
  })
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia combattimento').click()
  await button(page, 'Mappa').click()
  const map = page.getByRole('dialog', { name: 'Mappa di combattimento' })
  const cell = address => map.getByRole('button', { name: new RegExp('^' + address + ' ·') })
  const attack = map.getByRole('region', { name: 'Azione', exact: true })
  await button(map, 'Attacca').click()
  await cell('P12').click()
  assert.equal(await attack.getByRole('button', { name: /Pugnale · Mischia/ }).isEnabled(), false)
  assert.ok(await attack.getByText('Pugnale · Lancio').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 12))
  await attack.getByRole('button', { name: /Pugnale · Lancio/ }).click()
  assert.equal(await page.getByLabel(/Distanza dell’arma/).count(), 0)
  await button(page, 'Mancato').click()
  assert.match(await cell('P12').getAttribute('aria-label'), /Pugnale/)
  assert.match(await map.locator('.status').innerText(), /9 m \/ 9 m/)
  await map.getByRole('button', { name: /^Armi/ }).click()
  const gear = page.getByRole('dialog', { name: /^Armi/ })
  await gear.getByRole('button', { name: /Raggiungi/ }).click()
  assert.match(await map.locator('.status').innerText(), /6 m \/ 9 m/)
  await cell('P12').click()
  await button(map, 'Armi').click()
  await gear.getByRole('button', { name: /Raccogli · Pugnale/ }).click()
  assert.doesNotMatch(await cell('P12').getAttribute('aria-label'), /Pugnale/)
  await button(map, 'Attacca').click()
  await cell('P12').click()
  await attack.getByRole('button', { name: /Pugnale · Mischia/ }).click()
  await button(page, 'Mancato').click()
  assert.doesNotMatch(await cell('P12').getAttribute('aria-label'), /Pugnale/)
  await button(map, 'Annulla').click()
  await button(map, 'Annulla').click()
  assert.match(await cell('P12').getAttribute('aria-label'), /Pugnale/)
  await map.getByRole('button', { name: /^Armi/ }).click()
  await gear.getByRole('button', { name: /Correggi posizione/ }).click()
  await cell('N13').click()
  assert.match(await cell('N13').getAttribute('aria-label'), /Pugnale/)
  assert.doesNotMatch(await cell('P12').getAttribute('aria-label'), /Pugnale/)
  assert.ok(await map.evaluate(el => el.scrollWidth <= el.clientWidth))
})

test('mappa di combattimento, il tiro a gittata lunga preimposta lo svantaggio e la chiusura non consuma il dardo', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Arciere',
    equipment: [{ id: 'd', name: 'Dardo', ref: 'dart', qty: 1, equipped: true }],
  })
  await button(page, 'Combattimento').click()
  await button(page, 'Inizia combattimento').click()
  await button(page, 'Mappa').click()
  const map = page.getByRole('dialog', { name: 'Mappa di combattimento' })
  await button(map, 'Modifica').click()
  await map.getByRole('button', { name: /^N13 ·/ }).click()
  await button(map, 'Attacca').click()
  await map.getByRole('button', { name: /^R13 ·/ }).click()
  await map.getByText(/Un muro blocca/).waitFor()
  await map.getByRole('button', { name: /^H13 ·/ }).click()
  const dart = map.getByRole('button', { name: /Dardo · Lancio.*Gittata lunga/ })
  await dart.click()
  await button(page, 'Tiro per colpire').click()
  assert.equal(await button(page, 'Svantaggio').getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await dart.click()
  await button(page, 'Colpito').click()
  await button(page, 'Conferma senza tirare i danni').click()
  await map.locator('.current').waitFor()
  assert.match(await map.getByRole('button', { name: /^H13 ·/ }).getAttribute('aria-label'), /Dardo/)
  await button(map, 'Annulla').click()
  await map.getByRole('button', { name: /^H13 ·/ }).click()
  await dart.waitFor()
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
  await button(page, 'Mappa').click()
  const map = page.getByRole('dialog', { name: 'Mappa di combattimento' })
  await map.getByRole('button', { name: /^Q13 · Pugnale/ }).waitFor()
  await button(map, 'Torna al turno').click()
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

for (const [label, fields, face, bonus] of [
  ['un critico', { abilities: { dex: 16 } }, 20, 3],
  ['il 19 del Campione con Tiro', championArcher, 19, 8],
]) test(`in combattimento ${label} raddoppia i dadi e consuma una sola freccia alla conferma`, async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Arciere', ...fields,
    equipment: [
      { id: 'bow', name: 'Arco corto', ref: 'shortbow', qty: 1, equipped: true },
      { id: 'ammo', name: 'Frecce', ref: 'arrows', qty: 2 },
    ],
  })
  await button(page, 'Combatt.').click()
  await button(page, 'Inizia combattimento').click()
  const bow = page.locator('.strike').filter({ hasText: /Arco corto/i }).first()
  assert.ok((await bow.innerText()).includes('+' + bonus))
  await bow.click()
  await button(page, 'Tiro per colpire').click()
  await physicalRoll(page, [face], face + bonus)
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

test('avanzamento, rimuovere la classe selezionata invalida la vecchia conferma', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Lia', classes: [{ classId: 'rogue', level: 1 }, { classId: 'fighter', level: 1 }],
    abilities: { dex: 16 }, featureChoices: { fighting_style: ['archery'] },
    hitDice: [
      { classId: 'rogue', die: 'd8', total: 1, current: 1 },
      { classId: 'fighter', die: 'd10', total: 1, current: 1 },
    ],
  })
  await button(page, 'Sali di Livello').click()
  await page.locator('.levelup button').filter({ hasText: 'Guerriero 1' }).first().click()
  const stale = button(page, 'Guerriero 2')
  assert.ok(await stale.isEnabled())
  await page.locator('.manage summary').click()
  await button(page, 'Rimuovi Guerriero').click()
  await button(page, 'Elimina').click()
  await page.locator('.level-stat .stat-value').filter({ hasText: /^1$/ }).waitFor({ state: 'attached' })
  assert.ok(!(await stale.isVisible()) || !(await stale.isEnabled()), 'Guerriero 2 è ancora confermabile')
})

test('avanzamento, il Dado Vita rifiuta i risultati frazionari', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Luce', classes: [{ classId: 'wizard', level: 1 }], hp: { current: 6, max: 6, temp: 0 },
    hitDice: [{ classId: 'wizard', die: 'd6', current: 1, total: 1 }],
  })
  await button(page, 'Sali di Livello').click()
  await page.locator('.levelup button').filter({ hasText: 'Arcano' }).first().click()
  await page.locator('.levelup button').filter({ hasText: 'Tiro del dado' }).first().click()
  const roll = page.getByLabel('Risultato del d6')
  await roll.fill('2')
  const confirm = button(page, 'Mago 2')
  assert.ok(await confirm.isEnabled())
  for (const invalid of ['2.5', '', '0', '7']) {
    await roll.fill(invalid)
    assert.ok(await confirm.isDisabled())
    await page.getByText('Inserisci un numero intero da 1 a 6.').waitFor()
  }
  await roll.fill('6')
  await confirm.click()
  await page.locator('.hp-row .hp-text').filter({ hasText: /12\s*\/\s*12/ }).waitFor()
  assert.equal(await page.locator('.level-stat .stat-value').innerText(), '2')
})

test('riposo su telefono, un dado numerico importato si può spendere e i PF temporanei scadono al riposo lungo', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Lia', classes: [{ classId: 'wizard', level: 1 }], hp: { current: 2, max: 6, temp: 7 },
    hitDice: [{ classId: 'wizard', die: 6, current: 1, total: 1 }],
  })
  await button(page, 'Riposo').click()
  await button(page, 'Riposo breve').click()
  await button(page, 'Spendi il Dado Vita d6').click()
  await page.getByLabel('Spendi Dado Vita d6').fill('2')
  await button(page, 'Recupera PF').click()
  await button(page, 'Conferma riposo').click()
  const hp = page.locator('.hp-row .hp-text')
  await hp.filter({ hasText: '4 / 6 (+7)' }).waitFor()
  await button(page, 'Riposo').click()
  await button(page, 'Riposo lungo').click()
  await button(page, 'Conferma riposo').click()
  await hp.filter({ hasText: '6 / 6' }).waitFor()
  await saved(page)
  await page.reload()
  assert.equal(await hp.innerText(), '6 / 6')
})

test('i PF restano interi digitando o incollando decimali e il danno corretto persiste', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await upload(page, 'Importa scheda', { name: 'Lia', hp: { current: 10, max: 10, temp: 0 } })
  await page.locator('.hp-row .hp-block').click()
  const amount = page.locator('#hp-amount')
  for (const text of ['2,5', '2.5']) {
    await amount.clear()
    await amount.pressSequentially(text)
    assert.equal(await amount.inputValue(), '2')
  }
  await amount.evaluate(input => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '3,9')
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  assert.equal(await amount.inputValue(), '3')
  await page.locator('.hp-actions .loss').click()
  await page.locator('.hp-row .hp-text').filter({ hasText: '7 / 10' }).waitFor()
  await saved(page)
  await page.reload()
  assert.equal(await page.locator('.hp-row .hp-text').innerText(), '7 / 10')
})

test('importazione JSON, mostra le correzioni prima di scrivere e rispetta Annulla', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  const input = {
    name: 'Mira', classes: [{ classId: 'wizard', level: 2.5 }], hp: { current: 60, max: 10 },
    hitDice: [{ classId: 'wizard', die: 6, total: 1, current: 9 }],
  }
  for (const accept of [false, true]) {
    await upload(page, 'Importa scheda', input)
    const dialog = page.getByRole('dialog')
    await dialog.getByText(/classes\.0\.level\s+2\.5 → 2/).waitFor()
    assert.match(await dialog.innerText(), /hp\.current\s+60 → 10/)
    assert.match(await dialog.innerText(), /hitDice\.0\.current\s+9 → 1/)
    await button(dialog, accept ? 'Accetta le correzioni' : 'Annulla').click()
    if (!accept) {
      await page.reload()
      await button(page, 'Scheda vuota').waitFor()
      assert.deepEqual(await names(page), [])
    }
  }
  await nameField(page).waitFor()
  await saved(page)
  await page.reload()
  assert.equal(await page.locator('.hp-row .hp-text').innerText(), '10 / 10')
  assert.equal(await page.locator('.level-stat .stat-value').innerText(), '2')
})

async function linkedWizard(t, fields = {}) {
  const { page: master, context, url } = await setup(t)
  await master.goto(url)
  await upload(master, 'Importa scheda', {
    name: 'Mira', classes: [{ classId: 'wizard', level: 1 }], hp: { current: 10, max: 10 },
    currency: { gp: 2 }, equipment: [{ id: 'torch', name: 'Torcia', ref: 'torch', qty: 1 }],
    ...fields,
  })
  await home(master)
  await button(master, 'Master').click()
  await button(master, 'Scontri').click()
  await button(master, 'Nuovo scontro').click()
  const dialog = master.getByRole('dialog')
  await button(dialog, 'Prepara scontro').click()
  await button(master, 'Aggiungi partecipante').click()
  await dialog.getByRole('combobox', { name: 'Scheda locale' }).selectOption({ label: 'Mira' })
  await button(dialog, 'Aggiungi allo scontro').click()
  await master.getByText('Scheda sincronizzata · Mira').waitFor()
  const sheet = await context.newPage()
  await sheet.goto(url)
  await sheet.locator('.recent-name').filter({ hasText: 'Mira' }).click()
  async function damage(amount) {
    await master.getByLabel('Quantità di PF').fill(String(amount))
    await button(master, 'Danni').click()
  }
  return { master, sheet, damage, context, url }
}

test('una conferma obsoleta non consuma la pozione e non annulla i danni del Master', async t => {
  const { sheet, damage } = await linkedWizard(t, {
    combat: { turn: 1 },
    equipment: [{ id: 'heal', name: 'Pozione', ref: 'potion_of_healing', qty: 2, equipped: true }],
  })
  await sheet.locator('.dock .status').getByRole('button', { name: /Bonus/ }).click()
  await sheet.locator('#turn-panel .choices').getByRole('button', { name: /Pozione/ }).first().click()
  const dialog = sheet.getByRole('dialog', { name: 'Pozione' })
  await numberField(dialog, 'PF recuperati').fill('5')
  assert.ok(await button(dialog, 'Pozione').isEnabled())
  await damage(3)
  await dialog.getByText(/La scheda è cambiata/).waitFor()
  assert.equal(await button(dialog, 'Pozione').count(), 0)
  await sheet.reload()
  await button(sheet, 'Inventario').click()
  await sheet.locator('[data-id="heal"]').getByText('×2').waitFor()
  assert.equal(await sheet.locator('.hp-row .hp-text').innerText(), '7 / 10')
})

test('il Master sincronizza i danni mortali a conferma di livello aperta', async t => {
  const { sheet, damage } = await linkedWizard(t)
  await button(sheet, 'Sali di Livello').click()
  await sheet.locator('.levelup button').filter({ hasText: 'Arcano' }).first().click()
  assert.ok(await button(sheet, 'Mago 2').isEnabled())
  await damage(20)
  await button(sheet, 'Vedi scheda').click()
  await sheet.getByText(/La scheda è cambiata/).waitFor()
  assert.equal(await button(sheet, 'Mago 2').count(), 0)
  await sheet.reload()
  await button(sheet, 'Vedi scheda').click()
  assert.equal(await sheet.locator('.hp-row .hp-text').innerText(), '0 / 10')
  assert.equal(await sheet.locator('.level-stat .stat-value').innerText(), '1')
})

test('i danni del Master invalidano le conferme obsolete di riposo, vendita e acquisto', async t => {
  const { sheet, damage } = await linkedWizard(t)
  async function invalidate(dialog, name) {
    const confirm = button(dialog, name)
    await confirm.waitFor()
    assert.ok(await confirm.isEnabled())
    await damage(1)
    await dialog.getByText(/La scheda è cambiata/).waitFor()
    assert.equal(await confirm.count(), 0)
    await button(dialog, 'Chiudi').last().click()
  }
  await button(sheet, 'Riposo').click()
  await button(sheet, 'Riposo lungo').click()
  await invalidate(sheet.getByRole('dialog'), 'Conferma riposo')
  await button(sheet, 'Inventario').click()
  await button(sheet, 'Vendi Torcia').click()
  await invalidate(sheet.getByRole('dialog', { name: 'Conferma vendita' }), 'Vendi')
  await invalidate(await shop(sheet, 'Frecce'), 'Acquista')
  await sheet.reload()
  assert.equal(await sheet.locator('.hp-row .hp-text').innerText(), '7 / 10')
  await button(sheet, 'Inventario').click()
  assert.deepEqual(await wallet(sheet), [0, 2, 0, 0, 0])
  assert.equal(await button(sheet, 'Vendi Torcia').count(), 1)
  assert.equal(await button(sheet, 'Vendi Frecce').count(), 0)
})

test('al livello 20 il riepilogo della rimozione permette di annullare o confermare anche su telefono', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await upload(page, 'Importa scheda', {
    name: 'Lia', classes: [{ classId: 'fighter', level: 19 }, { classId: 'rogue', level: 1 }],
    hp: { current: 64, max: 98 }, hitDice: [{ classId: 'rogue', die: 8, total: 1, current: 1 }],
    features: [{ id: 'sneak_attack', name: 'Attacco furtivo', source: 'class:rogue' }],
    skillProfSources: {
      stealth: [{ source: 'class:rogue', level: 1 }],
      athletics: [{ source: 'background:soldier', level: 1 }, { source: 'class:rogue', level: 2 }],
    },
    toolProficiencies: ['thieves_tools'], languages: 'Comune, Gergo Ladresco',
  })
  const level = page.locator('.level-stat .stat-value')
  await button(page, 'Sali di Livello').click()
  await page.getByText('Questo personaggio ha già raggiunto il 20° livello.').waitFor()
  assert.equal(await button(page, 'Guerriero 20').count(), 0)
  const preview = page.getByRole('dialog', { name: 'Rimuovi Ladro' })
  for (const confirm of [false, true]) {
    await button(page, 'Rimuovi Ladro').click()
    const summary = await preview.innerText()
    for (const text of ['20 → 19', '64/98', 'Furtività', 'Atletica', 'Gergo Ladresco', 'Attacco furtivo']) {
      assert.ok(summary.includes(text), text + ' mancante nel riepilogo')
    }
    assert.doesNotMatch(summary, /undefined|NaN/)
    assert.ok(await preview.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth))
    await button(preview, confirm ? 'Elimina' : 'Annulla').click()
    if (!confirm) assert.equal(await level.innerText(), '20')
  }
  await level.filter({ hasText: /^19$/ }).waitFor({ state: 'attached' })
  await saved(page)
  await page.reload()
  assert.equal(await level.innerText(), '19')
})

test('una modifica del Master invalida anche il riepilogo della rimozione di classe', async t => {
  const { sheet, damage } = await linkedWizard(t, {
    classes: [{ classId: 'wizard', level: 1 }, { classId: 'rogue', level: 1 }],
  })
  await button(sheet, 'Sali di Livello').click()
  await sheet.locator('.manage summary').click()
  await button(sheet, 'Rimuovi Ladro').click()
  const preview = sheet.getByRole('dialog', { name: 'Rimuovi Ladro' })
  await button(preview, 'Elimina').waitFor()
  await damage(2)
  await preview.getByText(/La scheda è cambiata/).waitFor()
  assert.equal(await button(preview, 'Elimina').count(), 0)
  await sheet.reload()
  assert.equal(await sheet.locator('.level-stat .stat-value').innerText(), '2')
  assert.equal(await sheet.locator('.hp-row .hp-text').innerText(), '8 / 10')
})

test('multiclasse Guerriero e Ladro, dopo la riapertura perde solo le competenze aggiunte', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  const original = {
    name: 'Lia', classes: [{ classId: 'fighter', level: 1 }], abilities: { str: 14, dex: 14 },
    hp: { current: 8, max: 10, temp: 3 },
    skillProfSources: {
      acrobatics: [{ source: 'class:fighter', level: 1 }], athletics: [{ source: 'manual', level: 1 }],
    },
    weaponMasteries: ['longsword'], toolProficiencies: ['smiths_tools'], languages: 'Comune, Elfico',
  }
  await upload(page, 'Importa scheda', original)
  await button(page, 'Sali di Livello').click()
  await page.locator('.newclass summary').click()
  await page.locator('.newclass button').filter({ hasText: 'Ladro' }).first().click()
  const choose = (group, text) => page.locator('.levelup').getByRole('group', { name: group, exact: true })
    .locator('button').filter({ hasText: text }).first().click()
  await choose('Abilità di classe', 'Furtività')
  await choose('Maestria', 'Atletica')
  await choose('Maestria', 'Furtività')
  await choose('Padronanza d’armi', 'Pugnale')
  await choose('Padronanza d’armi', 'Spada corta')
  await button(page, 'Ladro 1').click()
  await page.locator('.level-stat .stat-value').filter({ hasText: /^2$/ }).waitFor()
  await saved(page)
  await page.reload()
  await button(page, 'Sali di Livello').click()
  await page.locator('.manage summary').click()
  await button(page, 'Rimuovi Ladro').click()
  const dialog = page.getByRole('dialog', { name: 'Rimuovi Ladro' })
  for (const name of ['Furtività', 'Atletica', 'Gergo Ladresco', 'Pugnale', 'Spada corta']) {
    assert.ok((await dialog.innerText()).includes(name), name)
  }
  await button(dialog, 'Elimina').click()
  await page.locator('.level-stat .stat-value').filter({ hasText: /^1$/ }).waitFor()
  await saved(page)
  await home(page)
  await button(page, 'Gestisci Lia').click()
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Esporta JSON').click()])
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'))
  for (const key of ['classes', 'skillProfSources', 'weaponMasteries', 'toolProficiencies', 'languages', 'hp']) {
    assert.deepEqual(exported[key], original[key])
  }
})

test('Master scollega la pedina, riassocia la scheda e sincronizza anche Annulla', async t => {
  const { master, sheet, damage } = await linkedWizard(t)
  const hp = sheet.locator('.hp-row .hp-text')
  const sync = master.getByText('Scheda sincronizzata · Mira')
  const detail = master.locator('.detail')
  const dialog = master.getByRole('dialog')
  await hp.waitFor()
  await damage(2)
  await hp.filter({ hasText: '8 / 10' }).waitFor()
  await button(master, 'Scollega').click()
  await button(dialog, 'Scollega').click()
  await master.getByText('Scheda non collegata').waitFor()
  await damage(3)
  await detail.getByText(/5\/10 PF/).waitFor()
  assert.equal(await hp.innerText(), '8 / 10')
  await master.reload()
  await home(master)
  await button(master, 'Master').click()
  await button(master, 'Scontri').click()
  await button(master, 'Riprendi').click()
  await master.getByText('Scheda non collegata').waitFor()
  await button(master, 'Aggiungi partecipante').click()
  assert.equal(await dialog.locator('option').filter({ hasText: /^Mira$/ }).count(), 1)
  await button(dialog, 'Annulla').click()
  await detail.locator('.sync summary').click()
  await detail.getByLabel('Scheda locale').selectOption({ label: 'Mira' })
  await button(detail, 'Collega scheda').click()
  await button(dialog, 'Annulla').click()
  assert.match(await detail.innerText(), /5\/10 PF/)
  await button(detail, 'Collega scheda').click()
  await button(dialog, 'Collega scheda').click()
  await sync.waitFor()
  assert.match(await detail.innerText(), /8\/10 PF/)
  await damage(1)
  await hp.filter({ hasText: '7 / 10' }).waitFor()
  await button(master, 'Annulla').click()
  await hp.filter({ hasText: '8 / 10' }).waitFor()
  await button(master, 'Annulla').click()
  await master.getByText('Scheda non collegata').waitFor()
  assert.match(await detail.innerText(), /5\/10 PF/)
  assert.equal(await hp.innerText(), '8 / 10')
})

test('Master salva una copia indipendente dopo un conflitto fra due finestre', async t => {
  const { master, sheet, damage, context, url } = await linkedWizard(t)
  await nameField(sheet).waitFor()
  const other = await context.newPage()
  await other.goto(url)
  await home(other)
  await button(other, 'Master').click()
  await button(other, 'Scontri').click()
  await button(other, 'Riprendi').click()
  await other.getByText('Scheda sincronizzata · Mira').waitFor()
  await damage(2)
  const hp = sheet.locator('.hp-row .hp-text')
  await hp.filter({ hasText: '8 / 10' }).waitFor()
  await other.getByLabel('Quantità di PF').fill('4')
  await button(other, 'Danni').click()
  await button(other.getByRole('dialog'), 'Salva copia').click()
  await other.getByText('Scheda non collegata').waitFor()
  assert.match(await other.locator('.detail').innerText(), /6\/10 PF/)
  await button(other, 'Annulla').click()
  await other.locator('.detail').getByText(/10\/10 PF/).waitFor()
  await other.getByText('Scheda non collegata').waitFor()
  assert.equal(await hp.innerText(), '8 / 10')
  await damage(1)
  await hp.filter({ hasText: '7 / 10' }).waitFor()
})

test('Master sospende la sincronizzazione e rifiuta una riassociazione superata da una modifica della scheda', async t => {
  const { master, sheet, damage } = await linkedWizard(t)
  const detail = master.locator('.detail')
  const dialog = master.getByRole('dialog')
  await nameField(sheet).fill('Mira II')
  await saved(sheet)
  await detail.getByRole('alert').filter({ hasText: 'Sincronizzazione sospesa' }).waitFor()
  await damage(2)
  await detail.getByText(/8\/10 PF/).waitFor()
  assert.equal(await sheet.locator('.hp-row .hp-text').innerText(), '10 / 10')
  await detail.locator('.sync summary').click()
  const select = detail.getByLabel('Scheda locale')
  await select.selectOption({ label: 'Mira II' })
  await button(detail, 'Collega scheda').click()
  await nameField(sheet).fill('Mira III')
  await saved(sheet)
  await select.locator('option').filter({ hasText: 'Mira III' }).waitFor({ state: 'attached' })
  await button(dialog, 'Collega scheda').click()
  await detail.getByText(/Collegamento non riuscito/).waitFor()
  assert.match(await detail.innerText(), /8\/10 PF/)
  await select.selectOption({ label: 'Mira III' })
  await button(detail, 'Collega scheda').click()
  await button(dialog, 'Collega scheda').click()
  await detail.getByText('Scheda sincronizzata · Mira III').waitFor()
  assert.match(await detail.innerText(), /10\/10 PF/)
  await damage(1)
  await sheet.locator('.hp-row .hp-text').filter({ hasText: '9 / 10' }).waitFor()
})

test('bozza guidata, recupero offline dopo la chiusura e pulizia dopo la creazione', async t => {
  const { page, context, url } = await setup(t, mobile)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await button(page, 'Creazione guidata').click()
  await page.getByRole('radio', { name: /^Nano/ }).click()
  await button(page, 'Avanti →').click()
  await page.getByRole('radio', { name: /^Guerriero/ }).click()
  await button(page, 'Compila le scelte mancanti').click()
  await button(page, 'Avanti →').click()
  await page.locator('[data-issue="background"] [role=radio]').first().click()
  await button(page, 'Compila le scelte mancanti').click()
  await button(page, 'Avanti →').click()
  await button(page, 'Avanti →').click()
  const field = 'Come si chiama il tuo personaggio?'
  await page.getByPlaceholder(field).fill('Nora')
  await page.getByText('Bozza salvata').waitFor()
  await page.close()
  await context.setOffline(true)
  const reopened = await context.newPage()
  await reopened.goto(url)
  await reopened.getByText('Nora', { exact: true }).waitFor()
  await button(reopened, 'Riprendi bozza').click()
  assert.equal(await reopened.getByPlaceholder(field).inputValue(), 'Nora')
  await button(reopened, 'Crea il personaggio').click()
  await saved(reopened)
  assert.equal(await nameField(reopened).inputValue(), 'Nora')
  await button(reopened, 'Altro').click()
  await home(reopened)
  await reopened.reload()
  await reopened.getByText('Nora', { exact: true }).waitFor()
  assert.equal(await button(reopened, 'Riprendi bozza').count(), 0)
})

test('bozza mappa, quota esaurita prima della chiusura e ripresa offline', async t => {
  const { page, context, url } = await setup(t)
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await button(page, 'Master').click()
  await button(page, 'Modifica l’esempio').click()
  await page.getByText('Bozza salvata').waitFor()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (key?.startsWith('editorDraft:')) throw new DOMException('Full', 'QuotaExceededError')
      return put.apply(this, arguments)
    }
  })
  await page.getByLabel('Nome mappa').fill('Ponte interrotto')
  await page.getByText(/Bozza non salvata/).waitFor()
  await context.setOffline(true)
  await page.reload()
  await button(page, 'Master').click()
  await page.getByText('Ponte interrotto', { exact: true }).waitFor()
  await button(page, 'Riprendi bozza').click()
  assert.equal(await page.getByLabel('Nome mappa').inputValue(), 'Ponte interrotto')
  await page.locator('.paper path[fill$="-wall)"]').waitFor()
  await button(page, 'Salva mappa').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await button(page, '← Mappe').click()
  await button(page, 'Prepara scontro').waitFor()
  assert.equal(await button(page, 'Riprendi bozza').count(), 0)
})

test('backup generale, anteprima e ripristino su un nuovo telefono offline', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await nameField(page).fill('Mara')
  await saved(page)
  await home(page)
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.notes.v1',
    JSON.stringify({ entries: [{ title: 'Viaggio' }] })))
  await button(page, 'Backup generale').click()
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Scarica backup').click()])
  const file = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(file.journals.campaigns[0].entries[0].title, 'Viaggio')
  const { page: phone, context, url: site } = await setup(t, mobile)
  await phone.goto(site)
  await phone.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await button(phone, 'Backup generale').click()
  await upload(phone, 'Apri backup', { ...file, master: null })
  await phone.getByText(/Backup non valido/).waitFor()
  await upload(phone, 'Apri backup', file)
  await phone.getByText('Anteprima del ripristino').waitFor()
  await button(phone, 'Annulla').click()
  assert.deepEqual(await names(phone), [])
  await upload(phone, 'Apri backup', file)
  await button(phone, 'Ripristina (2)').click()
  await button(phone, 'Fatto').click()
  await phone.reload()
  await phone.getByText('Mara', { exact: true }).waitFor()
  assert.equal((await phone.evaluate(savedCampaign)).entries[0].title, 'Viaggio')
  await button(phone, 'Backup generale').click()
  await upload(phone, 'Apri backup', file)
  assert.ok(await button(phone, 'Ripristina (0)').isDisabled())
  await phone.getByRole('checkbox', { name: /Importa anche i duplicati/ }).check()
  await button(phone, 'Ripristina (2)').click()
  await button(phone, 'Fatto').click()
  assert.deepEqual((await names(phone)).sort(), ['Mara', 'Mara (copia)'])
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

test('una mappa lasciata in bozza rileva le modifiche concorrenti e si salva come copia', async t => {
  const { page, context, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Master').click()
  await button(page, 'Nuova mappa').click()
  await page.getByLabel('Nome mappa').fill('Ponte')
  await button(page, 'Salva mappa').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await page.getByLabel('Nome mappa').fill('Bozza del ponte')
  await button(page, '← Mappe').click()
  await button(page, 'Mantieni bozza').click()
  await button(page, 'Riprendi bozza').waitFor()

  const other = await context.newPage()
  await other.goto(url)
  await button(other, 'Master').click()
  await other.getByRole('button', { name: /^Ponte 20/ }).click()
  await other.getByLabel('Nome mappa').fill('Ponte aggiornato')
  await button(other, 'Salva mappa').click()
  await other.getByText('Salvata', { exact: true }).waitFor()
  await other.close()

  await button(page, 'Riprendi bozza').click()
  await button(page, 'Salva mappa').click()
  await page.getByText(/Questa mappa è stata modificata/).waitFor()
  await button(page, 'Fatto').click()
  await button(page, 'Salva copia').click()
  await page.getByText('Salvata', { exact: true }).waitFor()
  await button(page, '← Mappe').click()
  await page.getByRole('button', { name: /^Ponte aggiornato 20/ }).waitFor()
  await page.getByRole('button', { name: /^Bozza del ponte 20/ }).waitFor()
  assert.equal(await button(page, 'Riprendi bozza').count(), 0)
})

test('bozze guidate indipendenti, uscita volontaria e cancellazione selettiva', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Creazione guidata').click()
  await page.getByRole('radio', { name: /^Nano/ }).click()
  await button(page, 'Avanti →').click()
  await button(page, 'Annulla creazione').click()
  await button(page, 'Riprendi bozza').waitFor()
  await button(page, 'Creazione guidata').click()
  await page.getByRole('radio', { name: /^Elfo/ }).click()
  await button(page, 'Annulla creazione').click()
  const drafts = page.getByRole('region', { name: 'Personaggi in creazione' })
  await button(drafts, 'Riprendi bozza').nth(1).waitFor()
  await button(drafts, 'Elimina bozza').first().click()
  await button(page.getByRole('dialog'), 'Annulla').click()
  assert.equal(await button(drafts, 'Riprendi bozza').count(), 2)
  await button(drafts, 'Elimina bozza').first().click()
  await button(page.getByRole('dialog'), 'Elimina bozza').click()
  await button(drafts, 'Riprendi bozza').nth(1).waitFor({ state: 'detached' })
  await button(drafts, 'Riprendi bozza').click()
  await page.getByText('Scegli una classe', { exact: true }).waitFor()
  await button(page, '← Indietro').click()
  await page.getByRole('button', { name: /Specie · Nano/ }).waitFor()
})

// Count IndexedDB operations instead of setting timing limits tied to a
// particular device. The upgrade itself is measured separately from a reload.
function trackArchiveReads() {
  window.archiveReads = []
  for (const method of ['get', 'getAll', 'openCursor']) {
    const read = IDBObjectStore.prototype[method]
    IDBObjectStore.prototype[method] = function (key) {
      const lower = key instanceof IDBKeyRange ? key.lower : key
      if (this.name === 'characters' || this.name === 'characterCards' ||
          (this.name === 'archive' && /^master(Map|Encounter):/.test(lower))) {
        window.archiveReads.push([this.name, method, lower])
      }
      return read.apply(this, arguments)
    }
  }
}

async function oldArchive({ count, background }) {
  const request = indexedDB.open('dnd-character-sheet.packages', 2)
  request.onupgradeneeded = () => {
    const db = request.result
    db.createObjectStore('catalog')
    db.createObjectStore('characterOriginals')
    const sheets = db.createObjectStore('characters', { keyPath: 'sheet.meta.id' })
    sheets.createIndex('portrait', 'sheet.portraitKey')
    const archive = db.createObjectStore('archive')
    archive.add({ count, warning: false }, 'migration')
    for (let i = 0; i < count; i++) {
      const id = 'hero-' + i
      if (background) {
        const grid = { name: 'Torre ' + i, size: 20, actor: i, tiles: { 200: 'wall' },
          background: { src: background, width: 20, height: 20, ratio: 1, x: 0, y: 0, opacity: 0.8 } }
        archive.add({ id, revision: 'v' + i, updatedAt: i, grid }, 'masterMap:' + id)
      } else {
        const sheet = { meta: { id }, name: 'Eroe ' + i, backstory: 'Storia ' + i + 'a'.repeat(80000) }
        sheets.add({ opened: i, sheet, revision: 'v' + i })
      }
    }
  }
  await new Promise((resolve, reject) => {
    request.onsuccess = () => { request.result.close(); resolve() }
    request.onerror = () => reject(request.error)
  })
}

test('archivio voluminoso, 100 personaggi e 5 modifiche fra finestre senza scansioni', async t => {
  const { page, context, url } = await setup(t)
  await page.goto(url + 'ATTRIBUTION.txt')
  await page.evaluate(oldArchive, { count: 100 })
  await context.addInitScript(trackArchiveReads)
  await page.goto(url)
  await button(page, 'Gestisci Eroe 99').waitFor()
  assert.equal((await names(page)).length, 8)
  const other = await context.newPage()
  await other.goto(url)
  await button(other, 'Gestisci Eroe 99').waitFor()
  assert.equal(await other.evaluate(() => window.archiveReads.filter(([store]) => store === 'characters').length), 0)
  await page.locator('.recent-open').first().click()
  await nameField(page).waitFor()
  await other.waitForFunction(() => window.archiveReads.some(([store, op]) => store === 'characterCards' && op === 'get'))
  await other.evaluate(() => { window.archiveReads = [] })
  await page.evaluate(() => { window.archiveReads = [] })
  for (let i = 0; i < 5; i++) {
    await nameField(page).fill('Nome ' + i)
    await saved(page)
    await button(other, 'Gestisci Nome ' + i).waitFor()
  }
  const reads = await other.evaluate(() => window.archiveReads)
  t.diagnostic('100 personaggi · 5 modifiche · seconda finestra · ' + reads.length + ' letture di indice')
  assert.deepEqual(reads, Array.from({ length: 5 }, () => ['characterCards', 'get', 'hero-99']))
  assert.deepEqual(await page.evaluate(() => window.archiveReads.filter(([store]) => store === 'characters')), [])
  await other.getByRole('button', { name: /^Tutti/ }).click()
  assert.equal((await names(other)).length, 100)
  await button(other, 'Gestisci Nome 4').click()
  await button(other, 'Duplica').click()
  await button(other, 'Gestisci Nome 4 (copia)').click()
  const [download] = await Promise.all([other.waitForEvent('download'), button(other, 'Esporta JSON').click()])
  const copy = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(copy.backstory, 'Storia 99' + 'a'.repeat(80000))
})

test('esportazione completa dopo un errore dell’indice e dalla copia locale di emergenza', async t => {
  const { page, url } = await setup(t)
  async function exportStory(name) {
    await button(page, 'Scarica dati precedenti').waitFor()
    await button(page, 'Gestisci ' + name).click()
    const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Esporta JSON').click()])
    return JSON.parse(await readFile(await download.path(), 'utf8')).backstory
  }
  await page.goto(url + 'ATTRIBUTION.txt')
  await page.evaluate(() => localStorage.setItem('dnd-character-sheet.recent-characters.v1',
    JSON.stringify([{ name: 'Lia', backstory: 'Il porto' }])))
  await page.goto(url)
  await button(page, 'Gestisci Lia').waitFor()
  await page.evaluate(() => {
    const getAll = IDBObjectStore.prototype.getAll
    IDBObjectStore.prototype.getAll = function () {
      if (this.name === 'characterCards') throw new Error('Index unavailable')
      return getAll.apply(this, arguments)
    }
    window.dispatchEvent(new Event('focus'))
  })
  assert.equal(await exportStory('Lia'), 'Il porto')
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new Error('Database unavailable') }
  })
  await page.reload()
  assert.equal(await exportStory('Lia'), 'Il porto')
})

test('archivio voluminoso, anteprime delle sole mappe visibili e apertura dopo lo scorrimento', async t => {
  const { page, url } = await setup(t, mobile)
  const count = 64
  const background = 'data:image/webp;base64,' + (await readFile('public/twilight-valley.webp')).toString('base64')
  await page.goto(url + 'ATTRIBUTION.txt')
  await page.evaluate(oldArchive, { count, background })
  await page.goto(url)
  await button(page, 'Master').waitFor()
  await page.addInitScript(trackArchiveReads)
  await page.reload()
  await button(page, 'Master').click()
  await page.locator('article .frame image').first().waitFor()
  assert.equal(await page.locator('article').count(), count)
  const reads = await page.evaluate(() => window.archiveReads.filter(([store]) => store === 'archive'))
  t.diagnostic(count + ' mappe con sfondo · ' + reads.length + ' anteprime lette sul telefono')
  assert.ok(reads.length > 0 && reads.length < count / 2)
  assert.ok(reads.every(([, method]) => method === 'get'))
  const last = page.locator('article').last()
  await last.scrollIntoViewIfNeeded()
  await last.locator('image').waitFor()
  await last.locator('.preview').click()
  assert.equal(await page.getByLabel('Nome mappa').inputValue(), 'Torre 0')
  assert.equal(await page.locator('.paper image').getAttribute('opacity'), '0.8')
})
