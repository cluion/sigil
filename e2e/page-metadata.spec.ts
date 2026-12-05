import { expect, test } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

// Playwright snapshots would inject scripts into the reader comparison frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

test('embedded editor previews page details and restores them as one history step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const label = 'Page title and description'
  const search = page.getByRole('button', { name: 'Search commands', exact: true })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await search.press('Enter')
  const input = palette.getByRole('combobox')
  await input.fill(label)
  await expect(palette.getByRole('option', { name: label, exact: true })).toBeVisible()
  await input.press('Enter')
  const dialog = page.getByRole('dialog', { name: label, exact: true })
  const title = dialog.getByRole('textbox', { name: 'Browser tab title' })
  await expect(title).toBeFocused()
  await title.fill('Weekend print workshop')
  await dialog
    .getByRole('textbox', { name: 'Page description' })
    .fill('Find a morning or evening session.')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const context = canvas.getContext('2d')!
    context.fillStyle = '#4338ca'
    context.fillRect(0, 0, 32, 32)
    return canvas.toDataURL().split(',')[1]!
  })
  const icon = dialog.getByLabel('Browser tab icon', { exact: true })
  await expect(icon).toHaveAccessibleName('Browser tab icon Choose PNG')
  await icon.setInputFiles({
    name: 'workshop.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  const preview = dialog.getByRole('region', { name: 'Title and description preview' })
  await expect(preview.locator('canvas')).toBeVisible()
  await expect(preview).toContainText('Weekend print workshop')
  await expect(preview).toContainText('Find a morning or evening session.')
  await title.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(search).toBeFocused()
  const readMetadata = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().meta)
  expect(await readMetadata()).toMatchObject({
    seoTitle: 'Weekend print workshop',
    description: 'Find a morning or evening session.',
    icon: expect.stringMatching(/^data:image\/png;base64,/),
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect((await readMetadata())?.seoTitle).toBeUndefined()
  expect((await readMetadata())?.description).toBeUndefined()
  expect((await readMetadata())?.icon).toBeUndefined()
  expect(errors).toEqual([])
})

test('embedded editor applies reading settings and keeps both previews current', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const label = 'Page language and reading direction'
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill(label)
  await expect(palette.getByRole('option', { name: label, exact: true })).toBeVisible()
  await query.press('Enter')
  const dialog = page.getByRole('dialog', { name: label, exact: true })
  const language = dialog.getByLabel('Content language', { exact: true })
  await expect(language).toBeFocused()
  await language.fill('es-419')
  await dialog.getByRole('combobox', { name: 'Reading direction', exact: true }).selectOption('ltr')
  await dialog.getByRole('button', { name: 'Apply', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()
  const canvas = page.frameLocator('iframe[title="Canvas"]').locator('html')
  await expect(canvas).toHaveAttribute('lang', 'es-419')
  await expect(canvas).toHaveAttribute('dir', 'ltr')
  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Compare devices', exact: true }).press('Enter')
  const comparison = page.getByRole('dialog', { name: 'Compare devices', exact: true })
  function readingSettings() {
    return comparison.evaluate((element) =>
      [...element.querySelectorAll('iframe')].map((frame) => ({
        language: frame.contentDocument?.documentElement.lang,
        direction: frame.contentDocument?.documentElement.dir,
      })),
    )
  }
  await expect.poll(readingSettings).toEqual([
    { language: 'es-419', direction: 'ltr' },
    { language: 'es-419', direction: 'ltr' },
  ])
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.updatePageMetadata?.(engine.toJSON().meta, { language: 'ar', direction: 'rtl' })
  })
  await expect.poll(readingSettings).toEqual([
    { language: 'ar', direction: 'rtl' },
    { language: 'ar', direction: 'rtl' },
  ])
  expect(errors).toEqual([])
})
