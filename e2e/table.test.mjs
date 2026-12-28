import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createTableServer } from '../scripts/table.mjs'
import { browserFor, mobile, button, nameField, saved, upload, championArcher } from './fixtures.mjs'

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
  const instance = secure ? await browserFor() : await chromium.launch({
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
