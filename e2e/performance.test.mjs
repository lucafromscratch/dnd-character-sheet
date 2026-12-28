import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { mobile, button, nameField, saved, names, setup } from './fixtures.mjs'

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
