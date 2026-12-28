import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { mobile, button, saved, setup, home, upload } from './fixtures.mjs'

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
