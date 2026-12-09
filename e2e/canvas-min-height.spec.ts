import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })

async function openSDKHeight(page: Page) {
  const name = 'Adjust section minimum height'
  await button(page, 'Search commands').click()
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  await palette.getByRole('combobox').fill(name)
  await palette.getByRole('option', { name, exact: true }).click()
  return page.getByRole('group', { name, exact: true })
}

test('從 Studio 圖層預覽區段高度，套用後可匯出及復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const target = page.frameLocator('.sigil-canvas-iframe').locator('#event-info')
  const row = page
    .getByRole('tree', { name: '圖層', exact: true })
    .getByRole('treeitem', { name: '活動資訊', exact: true })
  const title = '調整區段最小高度'
  const panel = page.getByRole('group', { name: title, exact: true })
  const minimum = panel.getByRole('textbox', { name: '最小高度', exact: true })
  const apply = button(panel, '套用最小高度')
  const original = await target.evaluate((el) => getComputedStyle(el).minHeight)

  async function openHeight() {
    await row.press('Shift+F10')
    await page.getByRole('menuitem', { name: title, exact: true }).press('Enter')
    await expect(minimum).toBeFocused()
  }

  await openHeight()
  await minimum.fill('-20')
  await expect(minimum).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(target).toHaveCSS('min-height', original)
  await button(panel, '480px').press('Enter')
  await expect(target).toHaveCSS('min-height', '480px')
  await button(panel, '查看原高度').press('Enter')
  await expect(target).toHaveCSS('min-height', original)
  await button(panel, '返回預覽').press('Enter')
  await expect(target).toHaveCSS('min-height', '480px')
  await minimum.press('Escape')
  await expect(target).toHaveCSS('min-height', original)
  await expect(row).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()

  await openHeight()
  await minimum.fill('600')
  await expect(target).toHaveCSS('min-height', '600px')
  if (info.project.name === 'chromium') {
    const path = info.outputPath('section-height-preview.png')
    await page.screenshot({ path, animations: 'disabled' })
    await info.attach('section-height-preview', { path, contentType: 'image/png' })
  }
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(target).toHaveCSS('min-height', '600px')
  await button(page, '匯出').press('Enter')
  const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  await expect(exportDialog.locator('textarea')).toHaveValue(/min-height:\s*600px/)
  await page.keyboard.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(target).toHaveCSS('min-height', original)
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('bottom-edge dragging previews CSS pixels and Escape restores the earlier height draft', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 860 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'height-preview',
          type: 'section',
          name: 'Workshop hero',
          style: {
            'min-height': '260px',
            'box-sizing': 'content-box',
            'background-color': '#e0e7ff',
            'transform-origin': 'top center',
            transform: 'scaleY(0.8)',
            padding: '20px',
          },
          children: [
            { id: 'hero-title', type: 'text', tagName: 'h2', content: 'Weekend workshop' },
          ],
        },
      ],
    })
    engine.select('height-preview')
  })
  const target = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="height-preview"]')
  const panel = await openSDKHeight(page)
  const minimum = panel.getByRole('textbox', { name: 'Minimum height', exact: true })
  const grip = button(page, 'Drag the bottom edge to adjust height')
  await expect(grip).toBeVisible()
  await grip.press('Shift+ArrowDown')
  await expect(minimum).toHaveValue('270px')
  await expect(target).toHaveCSS('min-height', '270px')

  await minimum.fill('1000px')
  await expect(grip).toBeHidden()
  await target.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await expect(grip).toBeVisible()
  await minimum.fill('270px')
  await target.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await expect(grip).toBeVisible()

  async function dragBottom() {
    const box = (await grip.boundingBox())!
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(center.x, center.y)
    await page.mouse.down()
    await page.mouse.move(center.x, center.y + 32, { steps: 4 })
    await expect(minimum).toHaveValue('310px')
    await expect(target).toHaveCSS('min-height', '310px')
  }
  await dragBottom()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(panel).toBeVisible()
  await expect(minimum).toHaveValue('270px')
  await expect(target).toHaveCSS('min-height', '270px')
  await dragBottom()
  await page.mouse.up()
  await expect(minimum).toHaveValue('310px')
  await expect(grip).toBeVisible()
  if (info.project.name === 'chromium') {
    const path = info.outputPath('section-height-grip.png')
    await page.screenshot({ path, animations: 'disabled' })
    await info.attach('section-height-grip', { path, contentType: 'image/png' })
  }
  await button(panel, 'Apply minimum height').press('Enter')
  await expect(grip).toHaveCount(0)
  await expect(target).toHaveCSS('min-height', '310px')
  await page.evaluate(async () =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
  )
  await expect(target).toHaveCSS('min-height', '260px')
  expect(errors).toEqual([])
})

test.describe('375px section minimum height', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('SDK previews full viewport height and clears only the selected device override', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'hero',
            type: 'section',
            name: 'Workshop hero',
            style: { 'min-height': '180px', 'background-color': '#e0e7ff' },
            responsiveStyles: {
              tablet: { 'min-height': '200px' },
              mobile: { 'min-height': '120px', padding: '12px' },
            },
            children: [{ id: 'heading', type: 'text', tagName: 'h1', content: 'Weekend workshop' }],
          },
        ],
      })
      engine.select('hero')
    })
    await button(page, 'Mobile').tap()
    const target = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="hero"]')
    await expect(target).toHaveCSS('min-height', '120px')
    const panel = await openSDKHeight(page)
    const layers = page.getByRole('tree', { name: 'Layers', exact: true })
    await expect(layers).toBeHidden()
    await expect
      .poll(() => page.locator('.sigil-canvas-iframe').evaluate((el) => el.clientHeight))
      .toBeGreaterThan(180)
    const minimum = panel.getByRole('textbox', { name: 'Minimum height', exact: true })
    await expect(minimum).toHaveValue('120px')
    const grip = button(page, 'Drag the bottom edge to adjust height')
    await expect(grip).toBeVisible()
    if (info.project.name === 'chromium') {
      const session = await page.context().newCDPSession(page)
      const box = (await grip.boundingBox())!
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const before = await target.evaluate((el) => Number.parseFloat(getComputedStyle(el).height))
      try {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [center],
        })
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ ...center, y: center.y + 24 }],
        })
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await session.detach()
      }
      await expect(minimum).toHaveValue(`${Math.round(before + 24)}px`)
    }
    await button(panel, 'Full viewport (100vh)').tap()
    await expect
      .poll(() =>
        target.evaluate((el) => {
          const view = el.ownerDocument.defaultView!
          return Math.round(
            Math.abs(Number.parseFloat(view.getComputedStyle(el).minHeight) - view.innerHeight),
          )
        }),
      )
      .toBeLessThanOrEqual(1)
    await button(panel, 'Preview inherited height').tap()
    await expect(target).toHaveCSS('min-height', '200px')
    await expect(target).toHaveCSS('padding', '12px')
    await expect(minimum).toBeHidden()
    await expect(grip).toBeHidden()
    await button(panel, 'Back to height settings').tap()
    await expect(minimum).toHaveValue('100vh')
    await button(panel, 'Preview inherited height').tap()
    await expect(target).toHaveCSS('min-height', '200px')
    if (info.project.name === 'chromium') {
      const path = info.outputPath('section-height-inheritance-375.png')
      await page.screenshot({ path, animations: 'disabled' })
      await info.attach('section-height-inheritance-375', { path, contentType: 'image/png' })
    }
    await button(panel, 'Apply minimum height').tap()
    await expect(panel).toBeHidden()
    await expect(layers).toBeVisible()
    await expect(target).toHaveCSS('min-height', '200px')
    const result = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const authored = editor.engine.getTree().children?.[0]?.responsiveStyles
      return { authored, undone: await editor.runCommand('undo') }
    })
    expect(result).toEqual({
      authored: { tablet: { 'min-height': '200px' }, mobile: { padding: '12px' } },
      undone: true,
    })
    await expect(target).toHaveCSS('min-height', '120px')
    expect(errors).toEqual([])
  })
})
