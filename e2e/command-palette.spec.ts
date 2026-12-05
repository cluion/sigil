import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

test('embedded palette repeats a recent command within the current workspace', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const toolbar = page.getByRole('button', { name: 'Search commands', exact: true })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const entry = palette.getByRole('combobox', { name: 'Search commands' })
  const recent = palette.getByRole('button', { name: 'Recently used' })
  await toolbar.press('Enter')
  await expect(recent).toBeHidden()
  await entry.fill('Find and replace')
  await entry.press('Enter')
  const find = page.getByRole('dialog', { name: 'Find and replace' })
  await expect(find).toBeVisible()
  await find.getByRole('button', { name: 'Cancel' }).press('Enter')
  await toolbar.press('Enter')
  await expect(recent).toBeInViewport({ ratio: 1 })
  await recent.press('Enter')
  await expect(entry).toBeFocused()
  await expect(palette.getByRole('option')).toHaveCount(1)
  await expect(palette.getByRole('option')).toHaveAccessibleName('Find and replace')
  await entry.press('Enter')
  await expect(find).toBeVisible()
  expect(errors).toEqual([])
})

test('Studio 從鍵盤固定指令，離開管理後可直接執行', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const search = palette.getByRole('combobox', { name: '搜尋指令' })
  const find = page.getByRole('dialog', { name: '尋找與取代', exact: true })

  await trigger.press('Enter')
  await palette.getByRole('button', { name: '管理固定指令', exact: true }).press('Enter')
  await expect(search).toBeFocused()
  await search.fill('尋找與取代')
  await search.press('Enter')
  await expect(palette.getByRole('option', { name: '尋找與取代' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(find).toBeHidden()
  await search.press('Escape')
  await expect(palette).toBeVisible()
  await expect(search).toHaveValue('尋找與取代')
  await search.fill('')
  await expect(palette.getByRole('option').first()).toHaveAccessibleName('尋找與取代')
  await search.press('Enter')
  await expect(find).toBeVisible()
  await find.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '尋找與取代', exact: true })).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('320 px 固定指令', () => {
  test.use({ viewport: { width: 320, height: 620 }, hasTouch: true })

  test('以觸控固定常用指令，重開後依工作區與目前選取列出', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const workspace = '/fixtures/viewport-sdk.html?command-palette-scope=workshop'
    await page.goto(workspace)
    const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox', { name: 'Search commands' })
    const pins = palette.getByRole('button', { name: 'Pinned', exact: true })
    const manage = palette.getByRole('button', { name: 'Manage pins', exact: true })
    const done = palette.getByRole('button', { name: 'Done pinning', exact: true })
    const find = page.getByRole('dialog', { name: 'Find and replace' })
    const results = palette.getByRole('option')
    const heading = page
      .frameLocator('.sigil-canvas-iframe')
      .getByRole('heading', { name: 'Workshop agenda' })
    async function chooseHeading() {
      const rect = (await heading.boundingBox())!
      await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    }

    await chooseHeading()
    await trigger.tap()
    await expect(pins).toBeHidden()
    await manage.tap()
    for (const label of ['Find and replace', 'Open component properties']) {
      await search.fill(label)
      const item = palette.getByRole('option', { name: label, exact: true })
      await item.tap()
      await expect(item).toHaveAttribute('aria-checked', 'true')
      await expect(palette).toBeVisible()
      await expect(find).toBeHidden()
      await expect(palette.getByRole('status')).toHaveText(`Pinned ${label}.`)
    }
    await search.fill('')
    await done.tap()
    await pins.tap()
    await expect(results).toHaveCount(2)
    for (const control of [pins, manage, results.first(), results.last()]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const bounds = (await control.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44 - 0.001)
    }
    if (info.project.name === 'chromium') {
      await info.attach('sdk-320-pinned-commands', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    }

    await page.reload()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAccessibleName('Find and replace')
    await results.tap()
    await expect(find).toBeVisible()
    await find.getByRole('button', { name: 'Cancel' }).tap()
    await chooseHeading()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(2)
    await manage.tap()
    await palette.getByRole('option', { name: 'Open component properties' }).tap()
    await expect(results).toHaveCount(1)
    await expect(palette.getByRole('status')).toHaveText('Unpinned Open component properties.')

    await page.goto('/fixtures/viewport-sdk.html?command-palette-scope=separate-workshop')
    await trigger.tap()
    await expect(pins).toBeHidden()
    await page.goto(workspace)
    await chooseHeading()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAccessibleName('Find and replace')
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  const viewport = touch ? { width: 375, height: 812 } : { width: 1440, height: 900 }
  test.describe(`${viewport.width}px 搜尋指令`, () => {
    test.use({ viewport, hasTouch: touch })
    test('依選取搜尋可執行指令，保留焦點，並開啟內距與歷程', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const section = page.frameLocator('iframe[title="編輯畫布"]').locator('#event-info')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const entry = button('搜尋指令')
      const dialog = page.getByRole('dialog', { name: '指令面板', exact: true })
      const query = dialog.getByRole('combobox', { name: '搜尋指令', exact: true })
      const list = dialog.getByRole('listbox')
      const option = (id: string) => list.locator(`[role="option"][data-command-id="${id}"]`)
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      async function open() {
        if (touch) await entry.tap()
        else await page.keyboard.press('Control+k')
        await expect(query).toBeFocused()
      }
      async function run(id: string) {
        await expect(option(id)).toHaveAttribute('aria-selected', 'true')
        if (touch) await option(id).tap()
        else await query.press('Enter')
        await expect(dialog).toBeHidden()
      }
      await expect(section).toHaveCSS('padding', '24px')
      await expect(entry).toBeInViewport()
      const entryBox = await entry.boundingBox()
      const thumbnail = entry.locator('svg')
      await expect(thumbnail).toHaveCSS('fill', 'none')
      expect((await thumbnail.boundingBox())!.height).toBeLessThanOrEqual(24)
      expect((await page.locator('.sigil-topbar').boundingBox())!.height).toBeLessThanOrEqual(64)
      const preview = button('預覽')
      if (touch) {
        await entry.tap()
      } else {
        await preview.focus()
        await page.keyboard.press('Meta+k')
      }
      await expect(query).toBeFocused()
      await query.fill('內距')
      await expect(list.getByRole('option')).toHaveCount(0)
      await query.press('Enter')
      await expect(query).toBeFocused()
      await query.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(touch ? entry : preview).toBeFocused()

      await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const target = (await section.boundingBox())!
      if (touch) await page.touchscreen.tap(target.x + 12, target.y + 12)
      else await page.mouse.click(target.x + 12, target.y + 12)
      await expect(section).toHaveAttribute('data-sigil-selected', '1')
      if (!touch) {
        const canvasFocus = page.locator('.sigil-canvas-overlay')
        await expect(canvasFocus).toBeFocused()
        await open()
        await query.press('Escape')
        await expect(canvasFocus).toBeFocused()
      }
      await open()
      const choices = list.getByRole('option')
      await expect(choices.nth(1)).toBeVisible()
      if (!touch) {
        const first = await query.getAttribute('aria-activedescendant')
        await query.press('ArrowDown')
        await expect(query).not.toHaveAttribute('aria-activedescendant', first!)
        await query.press('ArrowUp')
        await expect(query).toHaveAttribute('aria-activedescendant', first!)
      }
      const controls = [entryBox, await query.boundingBox(), await choices.first().boundingBox()]
      if (touch) {
        for (const box of controls) {
          expect(box).not.toBeNull()
          expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44)
          expect(box!.x).toBeGreaterThanOrEqual(0)
          expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
      }
      if (info.project.name === 'chromium') {
        // Wait for the native touch highlight on the toolbar button behind the dialog.
        if (touch) await page.waitForTimeout(350)
        await page.screenshot({
          path: info.outputPath(`commands-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await query.fill('內距')
      await run('adjust-padding')
      const padding = page.getByRole('group', { name: '調整內距', exact: true })
      await expect(padding.getByRole('combobox', { name: '方向', exact: true })).toBeFocused()
      await padding.getByRole('spinbutton', { name: '內距（px）' }).fill('41')
      await activate(padding.getByRole('button', { name: '套用內距', exact: true }))
      await expect(section).toHaveCSS('padding-top', '41px')

      await open()
      await query.fill('歷程')
      await run('edit-history')
      const history = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      await expect(history.getByRole('listbox')).toBeFocused()
      await expect(history.getByRole('option')).toHaveCount(2)
      const opened = history.getByRole('option', { name: /開啟文件/ })
      if (touch) await opened.tap()
      else await history.getByRole('listbox').press('Home')
      await activate(history.getByRole('button', { name: '回到這一步', exact: true }))
      await expect(section).toHaveCSS('padding-top', '24px')
      if (touch) await button('更多工具').tap()
      await expect(button('編輯歷程')).toBeVisible()
      await activate(button('快捷鍵'))
      await expect(page.locator('.sigil-help-panel')).toContainText('Ctrl/Cmd+S')
      await activate(button('快捷鍵'))
      if (touch) await button('更多工具').tap()
      await entry.press('Control+Shift+f')
      await expect(page.getByRole('dialog', { name: '尋找與取代', exact: true })).toBeVisible()
      expect(errors).toEqual([])
      await info.attach('command-palette', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          choiceTargets: controls,
          unavailableBeforeSelection: 'adjust-padding',
          executed: ['adjust-padding', 'edit-history'],
          beforeTop: '24px',
          appliedTop: '41px',
          restoredTop: '24px',
          escapeReturnedTo: touch ? '搜尋指令' : '預覽',
        }),
      })
    })
  })
}

test.describe('320px 英文搜尋指令', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('工具列可直接觸控，使用英語介面仍可搜尋中文指令', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/')
    await page.getByRole('button', { name: '中/EN', exact: true }).tap()
    const app = page.locator('.sigil-app')
    const entry = app.getByRole('button', { name: 'Search commands', exact: true })
    await expect(entry).toBeInViewport()
    const toolbar = app.locator('.sigil-topbar')
    const toolbarBounds = (await toolbar.boundingBox())!
    expect(toolbarBounds.height).toBeLessThanOrEqual(64)
    const buttons = await toolbar.locator('button:visible').evaluateAll((controls) =>
      controls.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return {
          name: el.getAttribute('aria-label') || el.textContent,
          x,
          width,
          height,
          hittable: el.contains(el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)),
        }
      }),
    )
    for (const b of buttons) {
      expect(Math.min(b.width, b.height), b.name ?? '').toBeGreaterThanOrEqual(44)
      expect(b.x, b.name ?? '').toBeGreaterThanOrEqual(0)
      expect(b.x + b.width, b.name ?? '').toBeLessThanOrEqual(320)
      expect(b.hittable, b.name ?? '').toBe(true)
    }
    expect(await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('commands-320-en-toolbar.png'),
        animations: 'disabled',
      })
    await entry.tap()
    const dialog = app.getByRole('dialog', { name: 'Command palette', exact: true })
    const query = dialog.getByRole('combobox', { name: 'Search commands', exact: true })
    await expect(query).toBeFocused()
    await query.fill('歷程')
    await dialog.getByRole('option', { name: 'Edit history', exact: true }).tap()
    await expect(app.getByRole('dialog', { name: 'Edit history', exact: true })).toBeVisible()
    expect(errors).toEqual([])
    await info.attach('english-toolbar', {
      contentType: 'application/json',
      body: JSON.stringify({ toolbarBounds, buttons, query: '歷程', opened: 'Edit history' }),
    })
  })
})
