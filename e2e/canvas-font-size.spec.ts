import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const title = (page: Page) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="type-preview"]')

const heading: ComponentNode = {
  id: 'type-preview',
  name: '活動標題',
  type: 'text',
  tagName: 'h2',
  content: 'PRINT PRINT PRINT PRINT',
  style: {
    'font-size': '10px',
    font: '600 16px / 1.25 monospace',
    'max-width': '244px',
    margin: '12px',
  },
  responsiveStyles: {
    tablet: { 'font-size': '22px' },
    mobile: { 'font-size': '20px', 'line-height': '1.4', color: '#314e46' },
  },
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium') {
    const path = info.outputPath(name + '.png')
    await page.screenshot({ path, animations: 'disabled' })
    await info.attach(name, { path, contentType: 'image/png' })
  }
}

const read = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())

async function startDrag(page: Page, grip: Locator, distance: number) {
  await expect(grip).toBeVisible()
  const box = (await grip.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance, y, { steps: 4 })
}

async function openSDK(
  page: Page,
  options: {
    node?: ComponentNode
    zoom?: boolean
    protected?: boolean
    relativeOnly?: boolean
  } = {},
) {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto(
    '/fixtures/viewport-sdk.html?sections&theme=dark' +
      (options.relativeOnly ? '&relative-font-sizes' : ''),
  )
  if (options.zoom)
    await page.getByRole('combobox', { name: 'Editing zoom', exact: true }).selectOption('1.5')
  await page.evaluate((node) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [node] })
    engine.select(node.id)
  }, options.node ?? heading)
  const target = title(page)
  await expect(target).toBeVisible()
  if (options.protected)
    await target.evaluate((el) => {
      const sheet = el.ownerDocument.createElement('style')
      sheet.textContent = 'h2 { font-size: 42px !important }'
      el.ownerDocument.head.append(sheet)
    })
  const name = 'Adjust font size'
  await button(page, 'Search commands').click()
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  await palette.getByRole('combobox').fill(name)
  await palette.getByRole('option', { name, exact: true }).click()
  const panel = page.getByRole('group', { name, exact: true })
  const input = panel.getByRole('textbox', { name: 'Font size', exact: true })
  await expect(panel).toBeVisible()
  const grip = button(page, 'Drag horizontally to adjust font size')
  return { errors, target, panel, input, grip, apply: button(panel, 'Apply font size') }
}

test('從文字外觀拖曳字級，可取消一次拖曳、對照並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).press('Enter')
  const target = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  const before = await target.getAttribute('style')
  const original = await target.evaluate((el) => getComputedStyle(el).fontSize)
  const launch = button(page.locator('.sigil-quick-styles'), '在畫布調整字級')
  await launch.press('Enter')
  const panel = page.getByRole('group', { name: '調整字級', exact: true })
  const grip = button(page, '左右拖曳調整字級')
  const input = panel.getByRole('textbox')
  await grip.click()
  await expect(input).toBeFocused()
  await page.keyboard.type('2.5rem')
  await expect(target).toHaveCSS('font-size', '40px')
  await startDrag(page, grip, 30)
  await expect(input).toHaveValue('50px')
  await expect(grip).toHaveText('50 px')
  await expect(target).toHaveCSS('font-size', '50px')
  await expect(launch).toHaveAccessibleDescription('50px')
  expect(await target.getAttribute('style')).toBe(before)
  await capture(page, info, 'drag-font-size')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(input).toHaveValue('2.5rem')
  await expect(grip).toBeFocused()
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await expect(input).toHaveValue('43px')
  await button(panel, '查看原字級').click()
  await expect(grip).toBeHidden()
  await expect(target).toHaveCSS('font-size', original)
  await button(panel, '返回預覽').click()
  await expect(grip).toBeVisible()
  await expect(button(page, '存檔')).toBeDisabled()
  await button(panel, '套用字級').click()
  await expect(grip).toHaveCount(0)
  await expect(target).toHaveCSS('font-size', '43px')
  await expect(launch).toBeFocused()
  await button(page, '復原').click()
  expect(await target.getAttribute('style')).toBe(before)
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('fit measures actual lines, keeps a shared starting size and survives cancelled drag at 150% zoom', async ({
  page,
}, info) => {
  const { errors, target, panel, input, grip, apply } = await openSDK(page, { zoom: true })
  const before = await read(page)
  await input.fill('3rem')
  const one = button(panel, '1 line')
  const two = button(panel, '2 lines')
  const lines = () =>
    target.evaluate((el) => {
      const range = el.ownerDocument.createRange()
      range.selectNodeContents(el)
      return new Set(Array.from(range.getClientRects(), (r) => r.top)).size
    })
  expect(await lines()).toBeGreaterThan(2)
  await one.press('Enter')
  await expect(one).toHaveAttribute('aria-pressed', 'true')
  expect(await lines()).toBe(1)
  const single = await input.inputValue()
  expect(parseFloat(single)).toBeGreaterThanOrEqual(12)
  await startDrag(page, grip, 18)
  await expect(input).toHaveValue(parseFloat(single) + 6 + 'px')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(input).toHaveValue(single)
  await expect(one).toHaveAttribute('aria-pressed', 'true')
  await two.click()
  expect(await lines()).toBe(2)
  expect(parseFloat(await input.inputValue())).toBeGreaterThan(parseFloat(single))
  await two.click()
  await expect(input).toHaveValue('3rem')
  await one.click()
  await grip.press('ArrowRight')
  expect(await lines()).toBeGreaterThan(1)
  await expect(one).toHaveAttribute('aria-pressed', 'false')
  await one.click()
  await expect(input).toHaveValue(single)
  await capture(page, info, 'fit-zoom')
  expect(await read(page)).toEqual(before)
  await apply.click()
  await expect(target).toHaveCSS('font-size', single)
  await expect(target).toHaveCSS('font-weight', '600')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
  )
  expect(await read(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('fitting a clipped nowrap heading checks overflow even with one visible line', async ({
  page,
}) => {
  const { errors, target, panel, input } = await openSDK(page, {
    node: {
      ...heading,
      style: { ...heading.style, 'white-space': 'nowrap', overflow: 'hidden' },
    },
  })
  await input.fill('32')
  const overflow = () => target.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(await overflow()).toBeGreaterThan(50)
  await button(panel, '1 line').click()
  expect(await overflow()).toBeLessThanOrEqual(1)
  await button(panel, '1 line').click()
  await expect(input).toHaveValue('32')
  expect(await overflow()).toBeGreaterThan(50)
  expect(errors).toEqual([])
})

test('a clipped second line never counts as a successful fit within a fixed height', async ({
  page,
}) => {
  const { errors, target, panel, input } = await openSDK(page, {
    node: {
      ...heading,
      style: { ...heading.style, height: '24px', overflow: 'hidden' },
    },
  })
  await input.fill('32px')
  const clipped = () => target.evaluate((el) => el.scrollHeight > el.clientHeight + 1)
  expect(await clipped()).toBe(true)
  await button(panel, '2 lines').click()
  expect(await clipped()).toBe(false)
  expect(parseFloat(await input.inputValue())).toBeGreaterThanOrEqual(12)
  expect(errors).toEqual([])
})

test('a host accepting only rem keeps a valid draft when fit and drag would write px', async ({
  page,
}) => {
  const { errors, target, panel, grip, input, apply } = await openSDK(page, { relativeOnly: true })
  const original = await read(page)
  await input.fill('2rem')
  const warning = panel.getByRole('status').filter({ hasText: 'cannot be saved' })
  await startDrag(page, grip, 18)
  await expect(warning).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(warning).toBeHidden()
  await button(panel, '1 line').click()
  await expect(warning).toBeVisible()
  await expect(input).toHaveValue('2rem')
  await expect(target).toHaveCSS('font-size', '32px')
  expect(await read(page)).toEqual(original)
  await apply.click()
  await expect(target).toHaveCSS('font-size', '32px')
  expect((await read(page)).root.children?.[0]?.style?.['font-size']).toBe('2rem')
  expect(errors).toEqual([])
})

test('impossible fits keep the previous draft and invalid input or locking disables direct editing', async ({
  page,
}) => {
  const { errors, target, panel, input, grip, apply } = await openSDK(page, {
    node: {
      ...heading,
      content: 'https://example.test/' + 'project'.repeat(15),
      style: {
        ...heading.style,
        overflow: 'hidden',
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap',
      },
    },
  })
  const original = await read(page)
  const fit = button(panel, '3 lines')
  await input.fill('-1px')
  await expect(grip).toBeHidden()
  await expect(fit).toBeDisabled()
  await input.fill('2rem')
  await fit.click()
  await expect(panel.getByRole('status').filter({ hasText: '12px' })).toBeVisible()
  await expect(input).toHaveValue('2rem')
  await expect(target).toHaveCSS('font-size', '32px')
  await expect(apply).toBeEnabled()
  expect(await read(page)).toEqual(original)
  await startDrag(page, grip, 12)
  await expect(input).toHaveValue('36px')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('type-preview', {
      locked: true,
    }),
  )
  await page.mouse.up()
  await expect(panel).toHaveCount(0)
  await expect(grip).toHaveCount(0)
  await expect(target).toHaveCSS('font-size', '16px')
  expect(errors).toEqual([])
})

test('CSS priority protection disables both fitting and direct manipulation', async ({ page }) => {
  const { errors, target, panel, grip, apply } = await openSDK(page, { protected: true })
  await expect(target).toHaveCSS('font-size', '42px')
  await expect(grip).toBeHidden()
  await expect(button(panel, '1 line')).toBeDisabled()
  await expect(apply).toBeDisabled()
  await button(panel, 'Cancel').click()
  expect(errors).toEqual([])
})

test('Studio 可在畫布試排字級與換行，套用保留原有文字樣式並可復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '版畫工作坊' },
    root: {
      id: 'type-page',
      type: 'section',
      children: [
        {
          ...heading,
          style: {
            'font-size': '16px',
            'font-family': 'monospace',
            'font-weight': '600',
            'line-height': '1.25',
            'max-width': '244px',
            margin: '12px',
          },
        },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const target = title(page)
  await expect(target).toHaveCSS('font-size', '16px')
  const name = '調整字級'
  const row = page.getByRole('treeitem', { name: '活動標題', exact: true })
  const panel = page.getByRole('group', { name, exact: true })
  const fontSize = panel.getByRole('textbox', { name: '字級', exact: true })
  const measurement = panel.getByRole('status').filter({ hasText: '實際字級' })
  const apply = button(panel, '套用字級')
  await row.press('Shift+F10')
  await page.getByRole('menuitem', { name, exact: true }).press('Enter')
  await expect(fontSize).toBeFocused()
  await expect(measurement).toHaveText('實際字級 16px · 約 1 行')
  await fontSize.fill('-8px')
  await expect(fontSize).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(target).toHaveCSS('font-size', '16px')
  await fontSize.fill('36')
  await expect(target).toHaveCSS('font-size', '36px')
  await expect(measurement).toHaveText('實際字級 36px · 約 2 行')
  await fontSize.press('Shift+ArrowDown')
  await expect(fontSize).toHaveValue('32px')
  await expect(target).toHaveCSS('font-size', '32px')
  await button(panel, '查看原字級').press('Enter')
  await expect(measurement).toHaveText('實際字級 16px · 約 1 行')
  await button(panel, '返回預覽').press('Enter')
  await expect(measurement).toHaveText('實際字級 32px · 約 2 行')
  await expect(button(page, '存檔')).toBeDisabled()
  await capture(page, info, 'font-size-desktop')
  await fontSize.press('Escape')
  await expect(row).toBeFocused()
  await expect(target).toHaveCSS('font-size', '16px')
  await expect(button(page, '復原')).toBeDisabled()

  const actions = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const open = button(actions, name)
  await expect(open).toBeVisible()
  await open.press('Enter')
  await fontSize.fill('2rem')
  await expect(target).toHaveCSS('font-size', '32px')
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(target).toHaveCSS('font-size', '32px')
  await expect(target).toHaveCSS('font-weight', '600')
  await expect(target).toHaveCSS('line-height', '40px')
  await expect(target).toHaveCSS('font-family', /monospace/)
  await button(page, '匯出').press('Enter')
  const exported = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  await expect(exported.locator('textarea')).toHaveValue(/font-size:\s*2rem/)
  await page.keyboard.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(target).toHaveCSS('font-size', '16px')
  await expect(target).toHaveCSS('line-height', '20px')
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px font size controls', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })

  test('手機縮至單行、觸控拖曳與切換行數不會提早覆寫流體字級', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    await button(page, '圖層／設定').tap()
    await page.getByRole('treeitem', { name: '活動標題', exact: true }).tap()
    const target = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('[data-sigil-id="activity-title"]')
    const launch = button(page.locator('.sigil-quick-styles'), '在畫布調整字級')
    const original = await target.getAttribute('style')
    await launch.tap()
    const panel = page.getByRole('group', { name: '調整字級', exact: true })
    const input = panel.getByRole('textbox')
    const before = await input.inputValue()
    expect(before).toContain('clamp(')
    const grip = button(page, '左右拖曳調整字級')
    const one = button(panel, '1 行')
    const apply = button(panel, '套用字級')
    await expect(panel.getByRole('status').filter({ hasText: '約 2 行' })).toBeVisible()
    await expect(one).toBeInViewport({ ratio: 1 })
    await grip.tap()
    await expect(input).toBeFocused()
    expect(
      await input.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!),
    ).toBe(before.length)
    await one.tap()
    await expect(panel.getByRole('status').filter({ hasText: '約 1 行' })).toBeVisible()
    const fitted = await input.inputValue()
    expect(parseFloat(fitted)).toBeLessThan(32)
    await expect(grip).toHaveText(parseFloat(fitted) + ' px')
    await expect(target).toBeInViewport({ ratio: 1 })
    await expect(apply).toBeInViewport({ ratio: 1 })
    await expect(button(panel, '查看原字級')).toBeInViewport({ ratio: 1 })
    expect(
      await panel.evaluate((el) =>
        Array.from(el.querySelectorAll('button'))
          .filter((b) => b.getClientRects().length)
          .every((b) => b.offsetHeight >= 44 && b.offsetWidth >= 44),
      ),
    ).toBe(true)
    const box = (await grip.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    await capture(page, info, 'fit-mobile')
    if (info.project.name === 'chromium') {
      const session = await page.context().newCDPSession(page)
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      try {
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ ...point, x: point.x + 18 }],
        })
        await expect(input).toHaveValue(parseFloat(fitted) + 6 + 'px')
        await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
      } finally {
        await session.detach()
      }
      await expect(input).toHaveValue(fitted)
      await expect(one).toHaveAttribute('aria-pressed', 'true')
    }
    await button(panel, '2 行').tap()
    await expect(input).toHaveValue(before)
    await expect(apply).toBeDisabled()
    await one.tap()
    expect(await target.getAttribute('style')).toBe(original)
    await apply.tap()
    await expect(launch).toBeFocused()
    await expect(target).toHaveCSS('font-size', fitted)
    await expect(grip).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('SDK previews font size on touch and removes only the mobile size declaration', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&plain-font-sizes')
    await page.evaluate((heading) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: [heading] })
      engine.select(heading.id)
    }, heading)
    await button(page, 'Mobile').tap()
    const target = title(page)
    await expect(target).toHaveCSS('font-size', '20px')
    const name = 'Adjust font size'
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill(name)
    await palette.getByRole('option', { name, exact: true }).tap()
    const panel = page.getByRole('group', { name, exact: true })
    const fontSize = panel.getByRole('textbox', { name: 'Font size', exact: true })
    const apply = button(panel, 'Apply font size')
    await expect(fontSize).toBeFocused()
    await fontSize.fill('1.5rem')
    await expect(button(panel, '1 line')).toBeDisabled()
    await expect(button(page, 'Drag horizontally to adjust font size')).toBeHidden()
    await expect(panel.getByRole('status').filter({ hasText: 'cannot be saved' })).toBeVisible()
    await expect(target).toHaveCSS('font-size', '20px')
    await expect(apply).toBeDisabled()
    await button(panel, '24px').tap()
    const increase = button(panel, 'Increase font size by 1 px')
    const bounds = (await increase.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    await increase.tap()
    await expect(target).toHaveCSS('font-size', '25px')
    await expect(fontSize).toHaveValue('25px')
    await button(panel, 'Preview without font size override').tap()
    await expect(button(page, 'Drag horizontally to adjust font size')).toBeHidden()
    await expect(fontSize).toBeHidden()
    await expect(target).toHaveCSS('font-size', '22px')
    await expect(target).toHaveCSS('color', 'rgb(49, 78, 70)')
    await expect(apply).toBeInViewport({ ratio: 0.99 })
    await capture(page, info, 'font-size-320')
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(target).toHaveCSS('font-size', '22px')
    await expect(target).toHaveCSS('font-family', /monospace/)
    await expect(target).toHaveCSS('font-weight', '600')
    const updated = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const size = editor.engine.getTree().children?.[0]?.responsiveStyles
      await editor.runCommand('undo')
      return size
    })
    expect(updated).toEqual({
      tablet: { 'font-size': '22px' },
      mobile: { 'line-height': '1.4', color: '#314e46' },
    })
    await expect(target).toHaveCSS('font-size', '20px')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
