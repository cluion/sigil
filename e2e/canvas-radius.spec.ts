import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })
const corner = (page: Page, name: string) =>
  page.locator('.sigil-radius-grip[data-corner="border-' + name + '-radius"]')
const target = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const handles = (page: Page) => page.locator('.sigil-radius-grip:visible')

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}

async function drag(page: Page, handle: Locator, dx: number, dy: number) {
  await expect(handle).toBeVisible()
  const box = (await handle.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 5 })
  await expect(handle).toHaveAttribute('data-dragging', '')
}

async function sdkCard(page: Page, style: Record<string, string> = {}) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  await page.evaluate((style) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'card',
          type: 'section',
          name: 'Exhibition',
          style: {
            height: '150px',
            'box-sizing': 'border-box',
            background: '#c1dcf3',
            'border-radius': '14px',
            ...style,
          },
          responsiveStyles: { mobile: { 'border-radius': '10px', padding: '6px' } },
          children: [
            {
              id: 'text',
              type: 'text',
              tagName: 'h2',
              content: 'Studio 04',
              style: {
                'text-align': 'center',
                'line-height': '130px',
                margin: '0',
                color: '#193956',
              },
            },
          ],
        },
      ],
    })
    engine.select('card')
  }, style)
  return errors
}

async function sdkOpen(page: Page) {
  await button(page, 'Search commands').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Command palette' })
  await dialog.getByRole('combobox').fill('Adjust corner radius')
  await dialog.getByRole('option', { name: 'Adjust corner radius', exact: true }).press('Enter')
  return page.getByRole('group', { name: 'Adjust corner radius', exact: true })
}

test('Studio links corners, preserves a mixed draft on Escape and saves one undoable edit', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1380, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const image = target(page, 'activity-image')
  await page.getByRole('treeitem', { name: '活動圖片', exact: true }).press('Enter')
  const original = await image.evaluate((el) => getComputedStyle(el).borderRadius)
  const source = await image.getAttribute('src')
  const bar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  await button(bar, '搜尋元件操作').click()
  const query = page.getByRole('dialog', { name: '搜尋元件操作' }).getByRole('combobox')
  await query.fill('圓角')
  await query.press('Enter')
  const form = page.getByRole('group', { name: '調整圓角', exact: true })
  const input = form.getByRole('textbox', { name: '圓角', exact: true })
  const scope = form.getByRole('combobox', { name: '範圍', exact: true })
  const tl = button(page, '左上角圓角')
  const br = button(page, '右下角圓角')
  await expect(input).toBeFocused()
  await expect(handles(page)).toHaveCount(4)
  await button(form, '8px').click()
  await expect(tl).toHaveText('8px')
  await drag(page, tl, 22, 22)
  await expect(input).toHaveValue('30px')
  await expect(image).toHaveCSS('border-bottom-right-radius', '30px')
  await page.mouse.up()
  await br.click()
  await expect(scope).toHaveValue('border-bottom-right-radius')
  await br.press('Shift+ArrowUp')
  await expect(input).toHaveValue('40px')
  await expect(image).toHaveCSS('border-top-left-radius', '30px')
  await expect(image).toHaveCSS('border-bottom-right-radius', '40px')
  await capture(page, info, 'single-corner')
  await br.press('Enter')
  await expect(scope).toHaveValue('border-radius')
  await drag(page, tl, 12, 12)
  await expect(image).toHaveCSS('border-bottom-right-radius', '42px')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(form).toBeVisible()
  await expect(image).toHaveCSS('border-bottom-right-radius', '40px')
  await expect(image).toHaveCSS('border-top-left-radius', '30px')
  await button(form, '查看原圓角').click()
  await expect(image).toHaveCSS('border-radius', original)
  await expect(handles(page)).toHaveCount(0)
  await button(form, '返回預覽').click()
  await expect(handles(page)).toHaveCount(4)
  await expect(button(page, '復原')).toBeDisabled()
  await button(form, '套用圓角').click()
  await expect(page.locator('.sigil-radius-grip')).toHaveCount(0)
  await expect(image).toHaveCSS('border-bottom-right-radius', '40px')
  await button(page, '復原').click()
  await expect(image).toHaveCSS('border-radius', original)
  await button(page, '重做').click()
  await button(page, '存檔').click()
  await expect(button(page, '存檔')).toBeDisabled()
  await page.reload()
  await expect(image).toHaveCSS('border-top-left-radius', '30px')
  await expect(image).toHaveCSS('border-bottom-right-radius', '40px')
  await expect(image).toHaveAttribute('src', source!)
  expect(errors).toEqual([])
})

test('SDK accounts for scale and Alt, cancels interrupted drags and hides grips while switching tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 })
  const errors = await sdkCard(page, { transform: 'scaleX(.5)' })
  const form = await sdkOpen(page)
  const input = form.getByRole('textbox', { name: 'Corner radius', exact: true })
  const card = target(page, 'card')
  const tl = corner(page, 'top-left')
  const tr = corner(page, 'top-right')
  await expect(handles(page)).toHaveCount(4)
  await page.keyboard.down('Alt')
  await drag(page, tr, -10, 20)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(input).toHaveValue('34px')
  await expect(card).toHaveCSS('border-top-right-radius', '34px')
  await expect(card).toHaveCSS('border-top-left-radius', '14px')
  await drag(page, tl, 8, 16)
  await expect(card).toHaveCSS('border-top-left-radius', '30px')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()
  await expect(tr).toHaveAttribute('aria-pressed', 'true')
  await expect(card).toHaveCSS('border-top-left-radius', '14px')
  await expect(input).toHaveValue('34px')
  await button(form, 'Shadow').click()
  await expect(handles(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(handles(page)).toHaveCount(4)
  await input.fill('-12px')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(handles(page)).toHaveCount(0)
  await input.fill('18px 30px')
  await expect(tr).toBeHidden()
  await input.press('Escape')
  await expect(form).toBeHidden()
  await expect(card).toHaveCSS('border-radius', '14px')
  expect(errors).toEqual([])
})

test('SDK keeps manual editing for rotated boxes and removes the handles on selection changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1320, height: 850 })
  const errors = await sdkCard(page, { rotate: '5deg' })
  const form = await sdkOpen(page)
  await expect(handles(page)).toHaveCount(0)
  const input = form.getByRole('textbox', { name: 'Corner radius', exact: true })
  await input.fill('28px')
  const card = target(page, 'card')
  await expect(card).toHaveCSS('border-radius', '28px')
  await input.press('Escape')
  await expect(card).toHaveCSS('border-radius', '14px')
  await page.evaluate(() => {
    const engine = (window as unknown as { __sigil: SigilEditor }).__sigil.engine
    engine.update('card', { style: { rotate: 'none' } })
  })
  await sdkOpen(page)
  const knob = corner(page, 'top-left')
  await expect(handles(page)).toHaveCount(4)
  await knob.press('End')
  await expect(card).toHaveCSS('border-radius', '75px')
  await knob.press('Home')
  await expect(card).toHaveCSS('border-radius', '0px')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('text'),
  )
  await expect(page.locator('.sigil-radius-grip')).toHaveCount(0)
  await expect(card).toHaveCSS('border-radius', '14px')
  expect(errors).toEqual([])
})

test('keeps a host-protected corner read-only while previewing another one', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  const errors = await sdkCard(page)
  const card = target(page, 'card')
  await card.evaluate((el) =>
    (el as HTMLElement).style.setProperty('border-top-left-radius', '7px', 'important'),
  )
  const form = await sdkOpen(page)
  await expect(form.getByRole('textbox', { name: 'Corner radius' })).toBeDisabled()
  await expect(handles(page)).toHaveCount(0)
  await form
    .getByRole('combobox', { name: 'Corners', exact: true })
    .selectOption({ label: 'Top right' })
  await expect(handles(page)).toHaveCount(3)
  await expect(corner(page, 'top-left')).toBeHidden()
  await corner(page, 'top-right').press('ArrowUp')
  await expect(card).toHaveCSS('border-top-right-radius', '15px')
  await expect(card).toHaveCSS('border-top-left-radius', '7px')
  await corner(page, 'top-right').press('Escape')
  await expect(card).toHaveCSS('border-top-right-radius', '14px')
  await expect(card).toHaveCSS('border-top-left-radius', '7px')
  expect(errors).toEqual([])
})

test.describe('320px corner controls', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })
  test('leaves room for the canvas, taps individual corners and keeps the device split and override', async ({
    page,
  }, info) => {
    const errors = await sdkCard(page)
    await button(page, 'Mobile').tap()
    const card = target(page, 'card')
    await expect(card).toHaveCSS('border-radius', '10px')
    const settings = page.locator('.sigil-sdk-settings')
    const split = page.locator('.sigil-sdk-compact-divider')
    const viewport = page.locator('.sigil-canvas-viewport')
    await expect(viewport).not.toHaveAttribute('data-viewport-fitted', '')
    await expect(split).toBeVisible()
    const height = (await settings.boundingBox())!.height
    const bar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
    await button(bar, 'More component actions').tap()
    await bar.getByRole('searchbox', { name: 'Search component actions' }).fill('border-radius')
    await button(bar, 'Adjust corner radius').tap()
    const form = page.getByRole('group', { name: 'Adjust corner radius', exact: true })
    await expect(form).toBeVisible()
    await expect(split).toBeHidden()
    await expect(settings).toBeHidden()
    await expect(viewport).toHaveAttribute('data-viewport-fitted', '')
    const tl = corner(page, 'top-left')
    await expect(handles(page)).toHaveCount(4)
    await expect(card).toBeInViewport({ ratio: 0.95 })
    const boxes = await handles(page).evaluateAll((items) =>
      items.map((el) => el.getBoundingClientRect().toJSON()),
    )
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    if (info.project.name === 'chromium') {
      const session = await page.context().newCDPSession(page)
      const first = boxes[0]!
      const center = { x: first.x + 22, y: first.y + 22 }
      const scale = (await card.boundingBox())!.height / 150
      try {
        for (const end of ['touchCancel', 'touchEnd'] as const) {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [center],
          })
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: center.x + scale * 18, y: center.y + scale * 18 }],
          })
          await expect(card).toHaveCSS('border-bottom-right-radius', '28px')
          await session.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] })
          await expect(card).toHaveCSS(
            'border-bottom-right-radius',
            end === 'touchCancel' ? '10px' : '28px',
          )
        }
      } finally {
        await session.detach()
      }
      await form.getByRole('textbox', { name: 'Corner radius' }).fill('10px')
      await expect(tl).toHaveText('10px')
    }
    await tl.tap()
    await expect(tl).toHaveAttribute('aria-pressed', 'true')
    await button(form, '50%').tap()
    await expect(card).toHaveCSS('border-top-left-radius', '50%')
    await expect(card).toHaveCSS('border-bottom-right-radius', '10px')
    await tl.press('Shift+ArrowDown')
    await expect(card).toHaveCSS('border-top-left-radius', '40%')
    await expect(button(form, 'Show original radius')).toBeInViewport({ ratio: 1 })
    await expect(button(form, 'Preview inherited radius')).toBeInViewport({ ratio: 1 })
    await capture(page, info, 'mobile-corners')
    await button(form, 'Preview inherited radius').tap()
    await expect(handles(page)).toHaveCount(0)
    await expect(card).toHaveCSS('border-radius', '14px')
    await button(form, 'Back to radius settings').tap()
    await expect(handles(page)).toHaveCount(4)
    await button(form, 'Apply radius').tap()
    await expect(form).toBeHidden()
    await expect(settings).toBeVisible()
    await expect(split).toBeVisible()
    await expect(viewport).not.toHaveAttribute('data-viewport-fitted', '')
    await expect.poll(async () => (await settings.boundingBox())!.height).toBe(height)
    await expect(card).toHaveCSS('border-top-left-radius', '40%')
    await expect(card).toHaveCSS('padding', '6px')
    await button(page, 'Desktop').tap()
    await expect(card).toHaveCSS('border-radius', '14px')
    expect(errors).toEqual([])
  })
})
