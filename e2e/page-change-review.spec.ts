import { expect, test } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

test('the SDK can filter changes, refresh a stale comparison and restore selected fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const title = 'Review unsaved changes'
  await expect(
    page.frameLocator('iframe[title="Canvas"]').getByText('Morning session'),
  ).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.batch(() => {
      engine.move('session-0', root)
      engine.remove('reserve-1')
      engine.update('session-1', { content: 'Evening session update' })
      for (let i = 1; i <= 33; i++)
        engine.insert(root, {
          id: 'change-review-note-' + i,
          type: 'text',
          tagName: 'p',
          content: 'Additional note ' + i,
        })
    })
  })

  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill(title)
  await expect(palette.getByRole('option', { name: title, exact: true })).toBeVisible()
  await query.press('Enter')
  const review = page.getByRole('dialog', { name: title, exact: true })
  const filter = review.getByRole('combobox', { name: 'Change type' })
  const search = review.getByRole('searchbox', { name: 'Search changes' })
  const rows = review.getByRole('listitem')
  await expect(search).toBeFocused()
  await filter.selectOption('added')
  await expect(rows).toHaveCount(30)
  await review.getByRole('button', { name: 'Show more changes', exact: true }).press('Enter')
  await expect(rows).toHaveCount(33)
  await expect(review.getByRole('button', { name: 'Additional note 31 · Added' })).toBeFocused()

  await filter.selectOption('removed')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Removed')
  await filter.selectOption('moved')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Morning session')
  await filter.selectOption('edited')
  await search.fill('Evening')
  const edited = review.getByRole('button', {
    name: 'Evening session update · Edited',
    exact: true,
  })
  await edited.press('Enter')
  await expect(review.getByText('Evening session', { exact: true })).toBeVisible()
  const content = review.getByRole('checkbox', { name: 'Restore “Content”', exact: true })
  const restore = review.getByRole('button', { name: /^Restore selected fields/ })
  await expect(restore).toBeDisabled()
  await content.press('Space')
  await expect(restore).toBeEnabled()
  const reveal = review.getByRole('button', { name: 'Locate on canvas', exact: true })
  await expect(reveal).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-1', {
      name: 'Evening announcement',
      content: 'Evening session moved online',
      style: { color: 'purple' },
    })
  })
  await expect(review.getByRole('status')).toContainText('Refresh the list.')
  await expect(reveal).toBeDisabled()
  await expect(restore).toBeDisabled()
  await review.getByRole('button', { name: 'Refresh', exact: true }).press('Enter')
  await expect(search).toHaveValue('Evening')
  await expect(search).toBeFocused()
  await expect(filter).toHaveValue('edited')
  await review.getByRole('button', { name: 'Evening announcement · Edited' }).press('Enter')
  await expect(content).not.toBeChecked()
  await content.press('Space')
  await review.getByRole('checkbox', { name: 'Restore “Layer name”' }).press('Space')
  await expect(restore).toHaveText('Restore selected fields (2)')
  await restore.press('Enter')
  await expect(review.getByRole('status')).toHaveText('2 fields restored. You can undo this.')
  await expect(review.getByRole('heading', { name: 'Evening session', exact: true })).toBeFocused()
  await expect(review.getByText('purple', { exact: true })).toBeVisible()
  const canvasNode = page
    .frameLocator('iframe[title="Canvas"]')
    .locator('[data-sigil-id="session-1"]')
  await expect(canvasNode).toHaveText('Evening session')
  await expect(canvasNode).toHaveCSS('color', 'rgb(128, 0, 128)')

  await review.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  const snapshot = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.undo()
    const meta = engine.toJSON().meta
    engine.updatePageMetadata?.(meta, { seoTitle: 'Revised browser title', direction: 'rtl' })
    return meta?.seoTitle
  })
  await expect(canvasNode).toHaveText('Evening session moved online')
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  await query.fill(title)
  await query.press('Enter')
  await review.getByRole('button', { name: 'Page details · Edited' }).press('Enter')
  await review.getByRole('checkbox', { name: 'Restore “Browser tab title”' }).press('Space')
  await restore.press('Enter')
  await expect(review.getByRole('status')).toContainText('1 field')
  expect(
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const { seoTitle, direction } = engine.toJSON().meta ?? {}
      return [seoTitle, direction]
    }),
  ).toEqual([snapshot, 'rtl'])
  expect(errors).toEqual([])
})
