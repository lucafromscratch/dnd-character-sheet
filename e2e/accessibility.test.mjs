import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AxeBuilder } from '@axe-core/playwright'
import { button, mobile, nameField, setup } from './fixtures.mjs'

async function audit(page, screen) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const failures = violations.flatMap(rule => rule.nodes.map(node =>
    [rule.id, node.target.join(' '), node.failureSummary].join(' · ')))
  assert.equal(failures.length, 0, [screen, ...failures].join('\n'))
}

test('accessibilità della Home su telefono, suggerimenti associati e area di tocco', async t => {
  const { page, url } = await setup(t, mobile)
  await page.goto(url)
  await button(page, 'Scheda vuota').waitFor()
  await audit(page, 'Home')
  const actions = page.locator('.home-actions .action')
  assert.equal(await actions.count(), 3)
  for (const action of await actions.all()) {
    const control = action.getByRole('button')
    const hint = action.locator('.action-hint')
    assert.equal(await control.getAttribute('aria-describedby'), await hint.getAttribute('id'))
    // The title and description are separate, but the whole card must still activate the button.
    for (const part of [hint, action.locator('.action-icon'), action.locator('.action-arrow')]) {
      await part.scrollIntoViewIfNeeded()
      assert.ok(await part.evaluate(node => {
        const box = node.getBoundingClientRect()
        const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        return target?.closest('button') === node.parentElement.querySelector('button')
      }))
    }
  }
})

test('Preferenze da tastiera, focus confinato nella finestra e restituito alla chiusura', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  const open = button(page, 'Preferenze')
  await open.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Preferenze' })
  await dialog.waitFor()
  const focused = () => dialog.evaluate(node => node.contains(document.activeElement))
  assert.ok(await focused())
  await page.keyboard.press('Shift+Tab')
  assert.ok(await focused())
  await page.keyboard.press('Tab')
  assert.ok(await focused())
  await audit(page, 'Preferenze')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await open.evaluate(node => node === document.activeElement))
})

test('accessibilità della scheda appena creata', async t => {
  const { page, url } = await setup(t)
  await page.goto(url)
  await button(page, 'Scheda vuota').click()
  await nameField(page).waitFor()
  await audit(page, 'Scheda')
})
