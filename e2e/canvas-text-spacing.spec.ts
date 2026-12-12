import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const text: ComponentNode = {
  id: 'text-spacing-sample',
  type: 'text',
  tagName: 'h2',
  name: 'Workshop title',
  content: 'Printmaking tools and materials',
  style: {
    'font-size': '20px',
    'font-family': 'monospace',
    'font-weight': '600',
    'line-height': '1.4',
    'letter-spacing': '0.5px',
    'max-width': '250px',
    margin: '12px',
  },
  responsiveStyles: {
    tablet: { 'line-height': '1.25', 'letter-spacing': '0.75px' },
    mobile: { 'line-height': '1.5', 'letter-spacing': '1px', color: '#314e46' },
  },
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const canvasText = (page: Page) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="text-spacing-sample"]')
const readText = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().children?.[0],
  )

async function installText(page: Page, sample = text) {
  await page.evaluate((node) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [node] })
    engine.select(node.id)
  }, sample)
}

const heightGrip = (page: Page) => button(page, 'Drag vertically to adjust line height')
const spacingGrip = (page: Page) => button(page, 'Drag horizontally to adjust letter spacing')
const panelFor = (page: Page) =>
  page.getByRole('group', { name: 'Adjust text spacing', exact: true })
const undo = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())

async function beginDrag(page: Page, grip: Locator, dx: number, dy: number) {
  await expect(grip).toBeVisible()
  const bounds = (await grip.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
}

async function command(page: Page, name: string) {
  await button(page, 'Search commands').click()
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill(name)
  await palette.getByRole('option', { name, exact: true }).click()
}

test('文字外觀直達字距，兩個把手保留倍數和 em，取消拖曳只回復當次操作', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).press('Enter')
  const target = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  const before = await target.getAttribute('style')
  const quick = page.locator('.sigil-quick-styles')
  const launch = button(quick, '在畫布調整字距')
  await expect(button(quick, '在畫布調整換行')).toBeVisible()
  await launch.press('Enter')
  const panel = page.getByRole('group', { name: '調整文字間距', exact: true })
  const scope = panel.getByRole('combobox')
  const input = panel.getByRole('textbox')
  const height = button(page, '上下拖曳調整行高')
  const spacing = button(page, '左右拖曳調整字距')
  await expect(scope).toHaveValue('letter-spacing')
  await expect(input).toHaveValue('-0.04em')
  await beginDrag(page, height, 0, 20)
  await page.mouse.up()
  await expect(scope).toHaveValue('line-height')
  await expect(input).toHaveValue('1.4')
  await beginDrag(page, spacing, 20, 0)
  await expect(input).toHaveValue('-0.015em')
  await expect(scope).toHaveValue('letter-spacing')
  await expect(page.locator('.sigil-text-line-guides i').first()).toBeVisible()
  await expect(launch).toHaveAccessibleDescription(/^-0\.\d+px$/)
  expect(await target.getAttribute('style')).toBe(before)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('spacing-drag.png'), animations: 'disabled' })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.sigil-text-line-guides i')).toHaveCount(0)
  await expect(input).toHaveValue('1.4')
  await expect(scope).toHaveValue('line-height')
  await expect(spacing).toHaveText('-0.04em')
  await spacing.press('Shift+ArrowRight')
  await expect(input).toHaveValue('-0.015em')
  await button(panel, '查看原排版').click()
  await expect(height).toBeHidden()
  await expect(spacing).toBeHidden()
  await button(panel, '返回預覽').click()
  await expect(button(page, '存檔')).toBeDisabled()
  await button(panel, '套用文字間距').click()
  await expect(launch).toBeFocused()
  await expect(height).toHaveCount(0)
  expect(
    await target.evaluate((el: HTMLElement) => [el.style.lineHeight, el.style.letterSpacing]),
  ).toEqual(['1.4', '-0.015em'])
  await button(page, '復原').click()
  expect(await target.getAttribute('style')).toBe(before)
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('computed letter spacing opens the right field and restores filter, focus and zoom after applying', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  const zoom = page.getByRole('combobox', { name: 'Editing zoom', exact: true })
  await zoom.selectOption('1.5')
  await installText(page)
  const target = canvasText(page)
  const before = await readText(page)
  await command(page, 'Inspect box model')
  const dialog = page.getByRole('dialog', { name: 'Inspect box model' })
  await button(dialog, 'Computed styles').click()
  const search = dialog.getByRole('searchbox')
  await search.fill('letter-spacing')
  const edit = button(dialog, 'Edit letter-spacing')
  await edit.click()
  const panel = panelFor(page)
  await expect(panel.getByRole('combobox')).toHaveValue('letter-spacing')
  await expect(panel.getByRole('textbox')).toBeFocused()
  await beginDrag(page, spacingGrip(page), -32, 0)
  await page.mouse.up()
  await expect(target).toHaveCSS('letter-spacing', '-0.3px')
  await heightGrip(page).press('ArrowDown')
  await expect(target).toHaveCSS('line-height', '29px')
  expect(await readText(page)).toEqual(before)
  await button(panel, 'Apply text spacing').click()
  await expect(edit).toBeFocused()
  await expect(search).toHaveValue('letter-spacing')
  await expect(dialog.getByRole('listitem')).toContainText('-0.3px')
  await page.keyboard.press('Escape')
  await expect(zoom).toHaveValue('1.5')
  expect((await readText(page))?.style).toEqual({
    ...before?.style,
    'line-height': '1.45',
    'letter-spacing': '-0.3px',
  })
  await undo(page)
  expect(await readText(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('preserves an editable draft when the host rejects a step, and discards it on lock', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&limited-text-spacing')
  await installText(page)
  const before = await readText(page)
  await command(page, 'Adjust text spacing')
  const panel = panelFor(page)
  const input = panel.getByRole('textbox')
  await input.fill('140%')
  await button(panel, 'Increase line height').click()
  await expect(input).toHaveValue('145%')
  await spacingGrip(page).click()
  await expect(input).toBeFocused()
  await page.keyboard.type('3.9px')
  await button(panel, 'Increase letter spacing').click()
  await expect(panel.getByRole('status').filter({ hasText: 'previous value' })).toBeVisible()
  await expect(input).toHaveValue('3.9px')
  await expect(canvasText(page)).toHaveCSS('letter-spacing', '3.9px')
  await expect(canvasText(page)).toHaveCSS('line-height', '29px')
  await input.press('ArrowDown')
  await expect(input).toHaveValue('3.8px')
  await expect(panel.getByRole('status').filter({ hasText: 'previous value' })).toBeHidden()
  await beginDrag(page, heightGrip(page), 0, 8)
  await expect(input).toHaveValue('155%')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('text-spacing-sample', {
      locked: true,
    }),
  )
  await page.mouse.up()
  await expect(panel).toHaveCount(0)
  await expect(page.locator('.sigil-text-grips,.sigil-text-line-guides')).toHaveCount(0)
  await expect(canvasText(page)).toHaveCSS('letter-spacing', '0.5px')
  await expect(canvasText(page)).toHaveCSS('line-height', '28px')
  await undo(page)
  expect(await readText(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a protected line height keeps independent letter spacing available', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await installText(page)
  await canvasText(page).evaluate((el) => {
    const sheet = el.ownerDocument.createElement('style')
    sheet.textContent = 'h2 {line-height:2!important}'
    el.ownerDocument.head.append(sheet)
  })
  await command(page, 'Adjust text spacing')
  const panel = panelFor(page)
  await expect(heightGrip(page)).toBeHidden()
  await expect(panel.getByRole('combobox')).toHaveValue('letter-spacing')
  await spacingGrip(page).press('ArrowRight')
  await button(panel, 'Apply text spacing').click()
  await expect(canvasText(page)).toHaveCSS('line-height', '40px')
  await expect(canvasText(page)).toHaveCSS('letter-spacing', '0.6px')
  expect(errors).toEqual([])
})

test('normal line height starts from the rendered line box, and normal tracking starts at zero', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await installText(page, {
    ...text,
    content: 'Poster',
    style: { ...text.style, 'line-height': 'normal', 'letter-spacing': 'normal' },
  })
  await command(page, 'Adjust text spacing')
  const element = canvasText(page)
  const natural = await element.evaluate((el) => el.getBoundingClientRect().height)
  await heightGrip(page).press('ArrowDown')
  await expect
    .poll(() => element.evaluate((el) => el.getBoundingClientRect().height))
    .toBeCloseTo(natural + 1, 0)
  await spacingGrip(page).press('ArrowLeft')
  await expect(element).toHaveCSS('letter-spacing', '-0.1px')
  await spacingGrip(page).press('Escape')
  await expect(element).toHaveCSS('line-height', 'normal')
  await expect(element).toHaveCSS('letter-spacing', 'normal')
  expect(errors).toEqual([])
})

test.describe('手機文字外觀', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  test('點按把手切換欄位，可微調、取消觸控拖曳和套用', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    await button(page, '圖層／設定').tap()
    await page.getByRole('treeitem', { name: '活動標題', exact: true }).tap()
    const launch = button(page.locator('.sigil-quick-styles'), '在畫布調整行高')
    await launch.tap()
    const panel = page.getByRole('group', { name: '調整文字間距', exact: true })
    const input = panel.getByRole('textbox')
    const height = button(page, '上下拖曳調整行高')
    const spacing = button(page, '左右拖曳調整字距')
    const title = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('[data-sigil-id="activity-title"]')
    const before = await title.getAttribute('style')
    await spacing.tap()
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('-0.04em')
    await button(panel, '增加字距').tap()
    await expect(input).toHaveValue('-0.035em')
    await expect(button(panel, '1px')).toBeInViewport({ ratio: 1 })
    const subtitle = title.locator('xpath=preceding-sibling::*[1]')
    await expect(subtitle).toBeVisible()
    const subtitleBox = (await subtitle.boundingBox())!
    for (const handle of [height, spacing]) {
      const rect = (await handle.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
      expect(rect.x).toBeGreaterThan(0)
      expect(rect.x + rect.width).toBeLessThan(320)
      expect(rect.y + rect.height).toBeLessThanOrEqual(subtitleBox.y + 1)
    }
    if (info.project.name === 'chromium') {
      const session = await page.context().newCDPSession(page)
      try {
        for (const cancel of [true, false]) {
          const box = (await height.boundingBox())!
          const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [point],
          })
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ ...point, y: point.y + 20 }],
          })
          await expect(input).toHaveValue('1.4')
          await expect(page.locator('.sigil-text-line-guides i')).toHaveCount(2)
          if (!cancel)
            await page.screenshot({
              path: info.outputPath('spacing-touch.png'),
              animations: 'disabled',
            })
          await session.send('Input.dispatchTouchEvent', {
            type: cancel ? 'touchCancel' : 'touchEnd',
            touchPoints: [],
          })
          if (cancel) await expect(input).toHaveValue('-0.035em')
        }
      } finally {
        await session.detach()
      }
    } else {
      await height.tap()
      for (let i = 0; i < 5; i++) await button(panel, '增加行高').tap()
    }
    await expect(input).toHaveValue('1.4')
    await expect(title).toBeInViewport({ ratio: 1 })
    await expect(button(panel, '查看原排版')).toBeInViewport({ ratio: 1 })
    const apply = button(panel, '套用文字間距')
    await expect(apply).toBeInViewport({ ratio: 1 })
    expect(await title.getAttribute('style')).toBe(before)
    await apply.tap()
    await expect(launch).toBeFocused()
    expect(
      await title.evaluate((el: HTMLElement) => [el.style.lineHeight, el.style.letterSpacing]),
    ).toEqual(['1.4', '-0.035em'])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 740 : 860 },
      hasTouch: mobile,
    })

    test('在畫布一起試排行高與字距，保留裝置範圍並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections&limited-text-spacing' : '/')
      await installText(page)
      const target = canvasText(page)
      const baselineHeight = mobile ? '30px' : '28px'
      const baselineSpacing = mobile ? '1px' : '0.5px'
      const name = mobile ? 'Adjust text spacing' : '調整文字間距'
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      if (mobile) await button(page, 'Mobile').tap()
      async function open() {
        if (mobile) {
          await use(button(page, 'Search commands'))
          const commands = page.getByRole('dialog', { name: 'Command palette' })
          await commands.getByRole('combobox').fill(name)
          await commands.getByRole('option', { name, exact: true }).tap()
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const edit = button(toolbar, name)
          if (!(await edit.isVisible())) await use(button(toolbar, '更多元件操作'))
          await use(edit)
        }
      }
      const panel = page.getByRole('group', { name, exact: true })
      const scope = panel.getByRole('combobox', { name: mobile ? 'Spacing property' : '調整項目' })
      const value = panel.getByRole('textbox', { name: mobile ? 'Spacing value' : '間距值' })
      const apply = button(panel, mobile ? 'Apply text spacing' : '套用文字間距')
      const before = await readText(page)
      await open()
      await expect(value).toBeFocused()
      await expect(scope).toHaveValue('line-height')
      await value.fill('-1')
      await expect(value).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect(target).toHaveCSS('line-height', baselineHeight)
      if (mobile) {
        const preset = button(panel, '1.8')
        expect((await preset.boundingBox())?.height).toBeGreaterThanOrEqual(44)
        await use(preset)
      } else await value.fill('1.8')
      await expect(target).toHaveCSS('line-height', '36px')
      await scope.selectOption('letter-spacing')
      await expect(button(panel, '-0.5px')).toBeVisible()
      await expect(button(panel, '1.8')).toBeHidden()
      if (mobile) {
        await value.fill('4')
        await expect(
          panel.getByText('This spacing value cannot be saved.', { exact: true }),
        ).toBeVisible()
        await expect(apply).toBeDisabled()
        await expect(target).toHaveCSS('letter-spacing', baselineSpacing)
      }
      await value.fill('-0.5')
      await expect(target).toHaveCSS('letter-spacing', '-0.5px')
      await expect(target).toHaveCSS('line-height', '36px')
      await expect(panel.getByRole('status').filter({ hasText: /36px/ })).toContainText('-0.5px')
      expect(await readText(page)).toEqual(before)
      await use(button(panel, mobile ? 'Show original typography' : '查看原排版'))
      await expect(target).toHaveCSS('line-height', baselineHeight)
      await expect(target).toHaveCSS('letter-spacing', baselineSpacing)
      await expect(apply).toBeDisabled()
      await use(button(panel, mobile ? 'Return to preview' : '返回預覽'))
      await expect(target).toHaveCSS('line-height', '36px')
      await expect(target).toHaveCSS('letter-spacing', '-0.5px')
      await expect(apply).toBeInViewport({ ratio: 0.99 })
      await expect(target).toBeInViewport({ ratio: 0.98 })
      if (mobile) {
        const content = (await target.boundingBox())!
        const controls = (await panel.boundingBox())!
        expect(content.y + content.height).toBeLessThanOrEqual(controls.y)
        await expect(page.getByRole('heading', { name: 'Layers', exact: true })).toBeHidden()
      }
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('text-spacing-320.png'),
          animations: 'disabled',
        })
      await use(apply)
      await expect(panel).toBeHidden()
      if (mobile)
        await expect(page.getByRole('heading', { name: 'Layers', exact: true })).toBeVisible()
      const after = await readText(page)
      if (mobile) {
        expect(after?.style).toEqual(before?.style)
        expect(after?.responsiveStyles?.mobile).toEqual({
          'line-height': '1.8',
          'letter-spacing': '-0.5px',
          color: '#314e46',
        })
      } else {
        expect(after?.style).toEqual({
          ...before?.style,
          'line-height': '1.8',
          'letter-spacing': '-0.5px',
        })
        expect(after?.responsiveStyles).toEqual(before?.responsiveStyles)
      }
      await undo(page)
      expect(await readText(page)).toEqual(before)
      await expect(target).toHaveCSS('line-height', baselineHeight)
      await expect(target).toHaveCSS('letter-spacing', baselineSpacing)

      await open()
      await value.fill('2')
      if (mobile) {
        await scope.selectOption('letter-spacing')
        await use(button(panel, 'Preview without this override'))
        await expect(target).toHaveCSS('letter-spacing', '0.75px')
        await expect(target).toHaveCSS('line-height', '40px')
        expect(await readText(page)).toEqual(before)
        await use(apply)
        expect((await readText(page))?.responsiveStyles?.mobile).toEqual({
          'line-height': '2',
          color: '#314e46',
        })
        await undo(page)
      } else await value.press('Escape')
      await expect(panel).toBeHidden()
      expect(await readText(page)).toEqual(before)
      await expect(target).toHaveCSS('font-size', '20px')
      await expect(target).toHaveCSS('line-height', baselineHeight)
      if (mobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      expect(errors).toEqual([])
    })
  })
}

test.describe('Studio 375 px 觸控', () => {
  test.use({ viewport: { width: 375, height: 650 }, hasTouch: true })

  test('短畫面試排時同時保留文字與套用操作', async ({ page }) => {
    await prepareDemo(page)
    await page.goto('/')
    await installText(page)
    const target = canvasText(page)
    await expect(target).toHaveCSS('line-height', '30px')
    await button(page, '搜尋指令').tap()
    const commands = page.getByRole('dialog', { name: '指令面板' })
    await commands.getByRole('combobox').fill('調整文字間距')
    await commands.getByRole('option', { name: '調整文字間距', exact: true }).tap()
    const panel = page.getByRole('group', { name: '調整文字間距', exact: true })
    await button(panel, '1.8').tap()
    await expect(target).toHaveCSS('line-height', '36px')
    await expect(target).toBeInViewport({ ratio: 0.98 })
    await expect(button(panel, '套用文字間距')).toBeInViewport({ ratio: 0.99 })
    await button(panel, '取消').tap()
    await expect(target).toHaveCSS('line-height', '30px')
  })
})
