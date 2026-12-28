import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { button, nameField, saved, names, setup, home, upload } from './fixtures.mjs'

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
