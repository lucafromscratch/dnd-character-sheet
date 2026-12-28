import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { mobile, button, nameField, setup } from './fixtures.mjs'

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
