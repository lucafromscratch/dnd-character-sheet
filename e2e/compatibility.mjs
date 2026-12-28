import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firefox, webkit } from 'playwright'
import { button, home, nameField, names, saved, setup, upload } from './fixtures.mjs'

for (const engine of [firefox, webkit]) {
  test(engine.name() + ' · importazione, salvataggio, riapertura e archivio', async t => {
    const { page, url } = await setup(t, {}, engine)
    await page.goto(url)
    await upload(page, 'Importa scheda', { name: 'Lia', hp: { current: 7, max: 10 } })
    assert.equal(await nameField(page).inputValue(), 'Lia')
    await nameField(page).fill('Mira')
    await saved(page)
    await page.reload()
    assert.equal(await nameField(page).inputValue(), 'Mira')
    assert.equal(await page.locator('.hp-row .hp-text').innerText(), '7 / 10')
    await home(page)
    assert.deepEqual(await names(page), ['Mira'])
    await page.locator('.recent-open').click()
    assert.equal(await nameField(page).inputValue(), 'Mira')
  })

  test(engine.name() + ' · preferenze, lingua e caricamento della scheda su schermo stretto', async t => {
    const { page, url } = await setup(t, { viewport: { width: 375, height: 812 } }, engine)
    await page.goto(url)
    await button(page, 'Preferenze').press('Enter')
    await page.getByRole('radio', { name: 'English' }).click()
    await page.getByRole('dialog', { name: 'Preferences' }).waitFor()
    await page.keyboard.press('Escape')
    await button(page, 'Blank sheet').waitFor()
    await page.reload()
    await button(page, 'Blank sheet').click()
    await nameField(page).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
  })
}
