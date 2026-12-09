import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })

test('從 Studio 試看區段寬度和對齊，可一起匯出、復原及存檔', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')

  const target = page.frameLocator('.sigil-canvas-iframe').locator('#event-info')
  const row = page
    .getByRole('tree', { name: '圖層', exact: true })
    .getByRole('treeitem', { name: '活動資訊', exact: true })
  const title = '調整區段最大寬度'
  const panel = page.getByRole('group', { name: title, exact: true })
  const width = panel.getByRole('textbox', { name: '最大寬度', exact: true })
  const alignment = panel.getByRole('combobox', { name: '區段對齊', exact: true })
  const apply = button(panel, '套用區段版面')
  const original = await target.evaluate((el) => getComputedStyle(el).maxWidth)

  async function open() {
    await row.press('Shift+F10')
    await page.getByRole('menuitem', { name: title, exact: true }).press('Enter')
    await expect(width).toBeFocused()
  }

  await open()
  await width.fill('-20')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(target).toHaveCSS('max-width', original)
  await button(panel, '720px').press('Enter')
  await expect(target).toHaveCSS('max-width', '720px')
  await expect(panel.getByText(/區段實際寬度 \d+ px/)).toBeVisible()
  await button(panel, '查看原版面').press('Enter')
  await expect(target).toHaveCSS('max-width', original)
  await button(panel, '返回預覽').press('Enter')
  await expect(target).toHaveCSS('max-width', '720px')
  await width.press('Escape')
  await expect(target).toHaveCSS('max-width', original)
  await expect(row).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()

  await open()
  await width.fill('48 rem')
  await alignment.selectOption('center')
  await expect(target).toHaveCSS('max-width', '768px')
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(target).toHaveCSS('max-width', '768px')
  await button(page, '匯出').press('Enter')
  const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const markup = exportDialog.locator('textarea')
  await expect(markup).toHaveValue(/max-width:\s*48rem/)
  await expect(markup).toHaveValue(/margin-inline:\s*auto/)
  await page.keyboard.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(target).toHaveCSS('max-width', original)
  await expect(target).not.toHaveAttribute('style', /margin-inline:/)
  await button(page, '重做').press('Enter')
  await button(page, '存檔').press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(target).toHaveCSS('max-width', '768px')
  await expect(target).toHaveAttribute('style', /margin-inline:\s*auto/)
  expect(errors).toEqual([])
})

test.describe('320 px SDK width controls', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })

  test('previews direction-aware alignment and applies it with inherited width in one edit', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'width-example',
            type: 'section',
            name: 'Workshop introduction',
            attributes: { dir: 'rtl' },
            style: {
              width: '100%',
              'max-width': '720px',
              'box-sizing': 'border-box',
              'background-color': '#e0e7ff',
              margin: '14px 20px 18px 12px',
            },
            responsiveStyles: {
              tablet: { 'max-width': '280px' },
              mobile: { 'max-width': '180px', padding: '12px' },
            },
            children: [{ id: 'headline', type: 'text', tagName: 'h1', content: 'Workshop' }],
          },
        ],
      })
      engine.select('width-example')
    })
    await button(page, 'Mobile').tap()
    const target = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('[data-sigil-id="width-example"]')
    await expect(target).toHaveCSS('max-width', '180px')
    const title = 'Adjust section maximum width'
    await button(page, 'Search commands').tap()
    const command = page.getByRole('dialog', { name: 'Command palette' })
    await command.getByRole('combobox').fill(title)
    await command.getByRole('option', { name: title, exact: true }).tap()
    const panel = page.getByRole('group', { name: title, exact: true })
    const width = panel.getByRole('textbox', { name: 'Maximum width', exact: true })
    const alignment = panel.getByRole('combobox', { name: 'Section alignment', exact: true })
    const apply = button(panel, 'Apply section layout')
    const layers = page.getByRole('tree', { name: 'Layers', exact: true })
    await expect(layers).toBeHidden()
    await expect(width).toBeFocused()
    await expect(width).toHaveValue('180px')
    await expect(panel.getByText('Rendered section width 180 px')).toBeVisible()

    await button(panel, 'No limit').tap()
    await expect(target).toHaveCSS('max-width', 'none')
    await expect(panel.getByText('Rendered section width 180 px')).toHaveCount(0)
    await width.fill('230')
    await expect(target).toHaveCSS('max-width', '230px')
    const left = () => target.evaluate((el) => el.getBoundingClientRect().left)
    const currentLeft = await left()
    await expect(alignment).toBeVisible()
    await alignment.selectOption('start')
    const startLeft = await left()
    await alignment.selectOption('end')
    const endLeft = await left()
    expect(startLeft).toBeGreaterThan(endLeft)
    await alignment.selectOption('')
    await expect.poll(left).toBeCloseTo(currentLeft)
    await alignment.selectOption('center')
    const centerLeft = await left()
    expect(centerLeft).toBeGreaterThan(endLeft)
    expect(centerLeft).toBeLessThan(startLeft)
    await expect(target).toHaveCSS('margin-top', '14px')
    await expect(target).toHaveCSS('margin-bottom', '18px')
    await button(panel, 'Original layout').tap()
    await expect(target).toHaveCSS('max-width', '180px')
    await expect(alignment).toBeDisabled()
    await button(panel, 'Return to preview').tap()
    await expect.poll(left).toBeCloseTo(centerLeft)
    await expect(target).toBeInViewport({ ratio: 0.75 })
    await expect(panel.getByText('Rendered section width 230 px')).toBeInViewport({ ratio: 1 })
    await expect(panel.getByText('Section alignment', { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(button(panel, '720px')).toBeInViewport({ ratio: 1 })
    await expect(apply).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('section-alignment-at-320.png') })
    }
    await button(panel, 'Preview inherited width').tap()
    await expect(target).toHaveCSS('max-width', '280px')
    await expect(target).toHaveCSS('padding', '12px')
    await button(panel, 'Back to width settings').tap()
    await expect(width).toHaveValue('230')
    await expect(target).toHaveCSS('max-width', '230px')
    await expect(alignment).toHaveValue('center')
    await button(panel, 'Preview inherited width').tap()
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(layers).toBeVisible()
    await expect(target).toHaveCSS('max-width', '280px')
    const result = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const authored = editor.engine.getTree().children?.[0]
      const undone = await editor.runCommand('undo')
      return {
        baseWidth: authored?.style?.['max-width'],
        responsiveStyles: authored?.responsiveStyles,
        undone,
      }
    })
    expect(result).toEqual({
      baseWidth: '720px',
      responsiveStyles: {
        tablet: { 'max-width': '280px' },
        mobile: { padding: '12px', 'margin-inline': 'auto' },
      },
      undone: true,
    })
    await expect(target).toHaveCSS('max-width', '180px')
    expect(errors).toEqual([])
  })
})
