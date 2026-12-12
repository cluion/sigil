import { expect, test } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'

test('updating an SDK menu preserves authored inline words, the heading target, and the touch area', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  const command = (id: string) =>
    page.evaluate(
      (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
      id,
    )
  expect(await command('insert-table-of-contents')).toBe(true)
  const draft = page.getByRole('dialog', { name: 'Insert table of contents' })
  await draft.getByRole('button', { name: 'Preview contents' }).click()
  await draft.getByRole('button', { name: 'Insert contents', exact: true }).click()
  const nav = frame.getByRole('navigation')
  const first = nav.getByRole('link', { name: 'Morning session', exact: true })
  const id = (await first.getAttribute('data-sigil-id'))!
  await page.evaluate((id) => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.update(id, {
      content: 'Studio ',
      children: [{ id: 'emphasis', type: 'text', tagName: 'em', content: 'tickets' }],
    })
    editor.engine.update('session-0', { attributes: { id: 'new-studio' } })
    editor.engine.select(id)
  }, id)
  await page.locator('[data-update-contents]').click()
  const review = page.getByRole('dialog', { name: 'Update table of contents' })
  await expect(review.locator('[data-toc-update-change=destination]')).toContainText('#new-studio')
  await review.getByRole('button', { name: 'Apply update' }).click()
  const html = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML(),
  )
  const reader = await page.context().newPage()
  try {
    await reader.setContent(html)
    const link = reader.getByRole('link', { name: 'Studio tickets', exact: true })
    await expect(link.locator('em')).toHaveText('tickets')
    expect(await link.innerText()).toBe('Studio tickets')
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await link.click()
    await expect(reader.locator(':target')).toHaveText('Morning session')
  } finally {
    await reader.close()
  }
})
