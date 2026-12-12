import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const read = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON().root)

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}

async function center(handle: Locator) {
  await expect(handle).toBeVisible()
  const { x, y, width, height } = (await handle.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}

async function drag(page: Page, handle: Locator, dx: number, dy = 0) {
  const { x, y } = await center(handle)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 5 })
  await expect(handle).toHaveAttribute('data-dragging', '')
}

async function openSDK(page: Page, action: string, mobile = false) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.locator('[data-sigil-id="heading"]')).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'box',
          type: 'section',
          name: 'Registration',
          style: {
            'box-sizing': 'border-box',
            background: '#e0e7ff',
            padding: '20px 24px 14px 12px',
            margin: '10px',
            'min-height': '160px',
            'border-radius': '12px',
          },
          responsiveStyles: { mobile: { padding: '20px 24px 14px 12px', 'margin-top': '12px' } },
          children: [
            {
              id: 'intro',
              type: 'text',
              tagName: 'h3',
              content: 'Sunday in the studio',
              style: { color: '#193050', margin: '0', 'font-size': '18px' },
            },
          ],
        },
      ],
    })
    engine.select('box')
  })
  const card = frame.locator('[data-sigil-id="box"]')
  await expect(card).toBeVisible()
  if (mobile) await button(page, 'Mobile').tap()
  const before = await read(page)
  const search = button(page, 'Search commands')
  if (mobile) await search.tap()
  else await search.click()
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill(action)
  await query.press('Enter')
  const form = page.getByRole('group', { name: action, exact: true })
  await expect(form).toBeVisible()
  return { card, before, form, errors }
}

test('Studio links mixed edges, compares the original and undoes the whole edit', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 880 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const card = page.frameLocator('.sigil-canvas-iframe').locator('#event-info')
  await page.getByRole('treeitem', { name: '活動資訊', exact: true }).press('Shift+F10')
  await page.getByRole('menuitem', { name: '調整內距', exact: true }).press('Enter')
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const form = page.getByRole('group', { name: '調整內距', exact: true })
  const side = form.getByRole('combobox', { name: '方向' })
  const value = form.getByRole('spinbutton')
  const left = button(page, '左側 內距')
  const right = button(page, '右側 內距')
  await expect(button(form, '查看原始')).toBeDisabled()
  await value.fill('32')
  await side.selectOption('left')
  await value.fill('17')
  await side.selectOption('horizontal')
  await expect(value).toHaveAttribute('placeholder', '不同數值')
  await form.getByRole('combobox', { name: '拖曳吸附' }).selectOption('8')
  await left.click()
  await expect(card).toHaveCSS('padding', '32px 24px 24px 17px')
  await expect(left).toHaveText('17 px')
  await expect(right).toHaveText('24 px')
  await drag(page, left, 14)
  await expect(card).toHaveCSS('padding', '32px 32px 24px')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(card).toHaveCSS('padding', '32px 24px 24px 17px')
  await expect(value).toHaveAttribute('placeholder', '不同數值')
  await drag(page, right, -17)
  await page.mouse.up()
  await expect(side).toHaveValue('horizontal')
  await expect(card).toHaveCSS('padding', '32px 40px 24px')
  await expect(left).toHaveText('40 px')
  await expect(right).toHaveText('40 px')
  await page.mouse.move(10, 10)
  await capture(page, info, 'studio-linked-padding')
  await button(form, '查看原始').click()
  await expect(card).toHaveCSS('padding', '24px')
  await expect(left).toBeHidden()
  await expect(button(form, '套用內距')).toBeDisabled()
  await expect(value).toHaveValue('24')
  await button(form, '返回預覽').click()
  await expect(card).toHaveCSS('padding', '32px 40px 24px')
  await right.press('ArrowLeft')
  await expect(value).toHaveValue('41')
  await right.press('Shift+ArrowRight')
  await expect(card).toHaveCSS('padding', '32px 31px 24px')
  await right.press('Enter')
  await expect(value).toBeFocused()
  await value.fill('29.5')
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBeNull()
  await button(form, '套用內距').click()
  await expect(card).toHaveCSS('padding', '32px 29.5px 24px')
  await button(page, '復原').click()
  await expect(card).toHaveCSS('padding', '24px')
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').click()
  await expect(card).toHaveCSS('padding', '32px 29.5px 24px')
  expect(errors).toEqual([])
})

test('SDK modifier drags, snap through zero and keyboard controls preview negative margins', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1360, height: 800 })
  const { card, before, errors, form } = await openSDK(page, 'Adjust margin')
  const top = button(page, 'Top margin')
  const bottom = button(page, 'Bottom margin')
  await form.getByRole('combobox', { name: 'Drag snap' }).selectOption('4')
  await page.keyboard.down('Alt')
  await drag(page, top, 0, 19)
  await expect(card).toHaveCSS('margin', '-8px 10px')
  await expect(bottom).toHaveText('-8 px')
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(form.getByRole('combobox', { name: 'Side' })).toHaveValue('top')
  await top.press('ArrowDown')
  await expect(card).toHaveCSS('margin', '-9px 10px -8px')
  await top.press('Home')
  await expect(card).toHaveCSS('margin-top', '0px')
  await page.keyboard.down('Shift')
  await drag(page, bottom, 0, 26)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(card).toHaveCSS('margin', '20px')
  await form.getByRole('combobox', { name: 'Side' }).selectOption('all')
  await expect(page.locator('.sigil-padding-band[data-negative]')).toHaveCount(0)
  await capture(page, info, 'all-margins')
  expect(await read(page)).toEqual(before)
  await button(form, 'View original').click()
  await expect(card).toHaveCSS('margin', '10px')
  await button(form, 'Cancel').click()
  await expect(form).toBeHidden()
  await expect(card).toHaveCSS('margin', '10px')
  expect(await read(page)).toEqual(before)
  expect(errors).toEqual([])
})

test.describe('320 px embedded SDK', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })
  test('linked edits at fitted zoom restore compact settings and preserve wider styles', async ({
    page,
  }, info) => {
    const { card, before, errors, form } = await openSDK(page, 'Adjust padding', true)
    const settings = page.locator('.sigil-sdk-settings')
    const viewport = page.locator('.sigil-canvas-viewport')
    await expect(settings).toBeHidden()
    await expect(viewport).toHaveAttribute('data-viewport-fitted', '')
    await expect(card).toBeInViewport({ ratio: 0.98 })
    await form.getByRole('combobox', { name: 'Side' }).selectOption('horizontal')
    await form.getByRole('combobox', { name: 'Drag snap' }).selectOption('8')
    const left = button(page, 'Left padding')
    const right = button(page, 'Right padding')
    await expect(left).toBeInViewport({ ratio: 1 })
    await expect(right).toBeInViewport({ ratio: 1 })
    await left.tap()
    await expect(card).toHaveCSS('padding', '20px 24px 14px 12px')
    const scale = (await card.boundingBox())!.height / 160
    if (info.project.name === 'chromium') {
      const session = await page.context().newCDPSession(page)
      try {
        for (const end of ['touchCancel', 'touchEnd'] as const) {
          const start = await center(left)
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [start],
          })
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ ...start, x: start.x + scale * 21 }],
          })
          await expect(card).toHaveCSS('padding', '20px 32px 14px')
          await session.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] })
          if (end === 'touchCancel') await expect(card).toHaveCSS('padding', '20px 24px 14px 12px')
        }
      } finally {
        await session.detach()
      }
    } else {
      await drag(page, left, scale * 21)
      await page.mouse.up()
    }
    await expect(card).toHaveCSS('padding', '20px 32px 14px')
    await expect(right).toHaveText('32 px')
    for (const control of await form.locator(':is(button,select,input):visible').all()) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const bounds = (await control.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    }
    await capture(page, info, 'compact-linked-padding')
    await button(form, 'View original').tap()
    await expect(card).toHaveCSS('padding', '20px 24px 14px 12px')
    await button(form, 'Back to preview').tap()
    await button(form, 'Preview inheritance').tap()
    await expect(button(form, 'View original')).toBeHidden()
    await expect(left).toBeHidden()
    await button(form, 'Return to values').tap()
    await expect(card).toHaveCSS('padding', '20px 32px 14px')
    expect(await read(page)).toEqual(before)
    await button(form, 'Apply padding').tap()
    await expect(settings).toBeVisible()
    await expect(viewport).not.toHaveAttribute('data-viewport-fitted', '')
    await expect(card).toHaveCSS('padding', '20px 32px 14px')
    await button(page, 'Desktop').tap()
    await expect(card).toHaveCSS('padding', '20px 24px 14px 12px')
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    expect(await read(page)).toEqual(before)
    expect(errors).toEqual([])
  })
})
