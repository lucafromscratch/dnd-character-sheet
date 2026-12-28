import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { mobile, button, saved, setup, upload, savedCampaign } from './fixtures.mjs'

async function openJournal(page) {
  await button(page, 'Altro').click()
  await button(page, 'Diario').click()
  await page.locator('.campaign').waitFor()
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
