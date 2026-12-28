import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { after } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { serveBuild } from './site.mjs'

const browsers = new Map()
export async function browserFor(engine = chromium) {
  if (!browsers.has(engine)) browsers.set(engine, await engine.launch())
  return browsers.get(engine)
}
after(async () => {
  for (const browser of browsers.values()) await browser.close()
})

export const mobile = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }
export const button = (page, name) => page.getByRole('button', { name, exact: true })
export const nameField = page => page.locator('.character-name')
export const saved = page => page.getByText('Salvato su questo dispositivo', { exact: true }).waitFor()
export const names = page => page.locator('.recent-name').allTextContents()

export async function setup(t, options = {}, engine = chromium) {
  const browser = await browserFor(engine)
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
export async function temporaryProfile(t) {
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

export async function home(page) {
  await button(page, 'Personaggi').click()
  await button(page, 'Scheda vuota').waitFor()
}

export async function upload(page, label, data) {
  const picker = page.waitForEvent('filechooser')
  await button(page, label).click()
  await (await picker).setFiles({
    name: 'prova.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  })
}

export async function savedCampaign(title) {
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

export const wallet = page => page.locator('.wallet .coin-cell input').evaluateAll(inputs => inputs.map(i => Number(i.value)))
export const numberField = (root, name) => root.getByRole('spinbutton', { name, exact: true })

export async function shop(page, name) {
  await button(page, 'Acquista').click()
  const catalog = page.getByRole('dialog', { name: 'Acquista un oggetto' })
  await catalog.getByRole('searchbox').fill(name)
  await catalog.getByRole('button', { name: new RegExp('^' + name) }).click()
  return page.getByRole('dialog', { name: 'Conferma acquisto' })
}

export async function physicalRoll(page, values, total) {
  await button(page, 'Dadi fisici').click()
  const fields = page.locator('.roller .inputs input')
  assert.equal(await fields.count(), values.length)
  for (const [i, value] of values.entries()) await fields.nth(i).fill(String(value))
  await button(page, 'Calcola').click()
  assert.equal(await page.locator('.roller .total').innerText(), String(total))
}

export const championArcher = {
  abilities: { dex: 16 },
  classes: [{ classId: 'fighter', level: 5, subclassId: 'champion' }],
  featureChoices: { fighting_style: ['archery'] },
}
