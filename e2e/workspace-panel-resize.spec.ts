import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const divider = (page: Page, name: string) => page.getByRole('separator', { name, exact: true })
const panelWidth = (panel: Locator) => panel.evaluate((el) => (el as HTMLElement).offsetWidth)

async function dragStart(page: Page, handle: Locator) {
  const bounds = (await handle.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  return (delta: number) => page.mouse.move(x + delta, y, { steps: 5 })
}

for (const studio of [true, false]) {
  test(`${studio ? 'Studio' : 'SDK'} 圖層搜尋與長篩選標籤可隨面板寬度重排`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 840 })
    const errors = await prepareDemo(page)
    await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
    if (studio) await button(page, '中/EN').press('Enter')
    const resize = divider(page, studio ? 'Resize left panel' : 'Resize component settings')
    const panel = page.locator('.sigil-layer-search')
    const query = panel.getByRole('searchbox', { name: 'Search layers' })
    const kind = panel.getByRole('combobox', { name: 'Component type' })
    const state = panel.getByRole('combobox', { name: 'Layer state' })
    const layout = () =>
      panel.evaluate((element) => {
        const search = element.querySelector<HTMLInputElement>('input[type=search]')!
        const [kind, state] = [
          ...element.querySelectorAll<HTMLSelectElement>('.sigil-layer-search-filters select'),
        ]
        const clear = element.querySelector<HTMLButtonElement>('.sigil-layer-search-clear')!
        const select = element.querySelector<HTMLButtonElement>('[data-layer-batch-toggle]')!
        function freeSpace(control: HTMLInputElement | HTMLSelectElement, label: string) {
          const style = getComputedStyle(control)
          const sample = document.createElement('span')
          sample.style.cssText =
            'position:fixed;visibility:hidden;white-space:pre;inline-size:max-content'
          sample.style.fontFamily = style.fontFamily
          sample.style.fontSize = style.fontSize
          sample.style.fontWeight = style.fontWeight
          sample.style.letterSpacing = style.letterSpacing
          sample.textContent = label
          document.body.append(sample)
          const textWidth = sample.getBoundingClientRect().width
          sample.remove()
          // Firefox search inputs report clientWidth without the inline padding.
          return (
            control.getBoundingClientRect().width -
            parseFloat(style.borderInlineStartWidth) -
            parseFloat(style.borderInlineEndWidth) -
            parseFloat(style.paddingInlineStart) -
            parseFloat(style.paddingInlineEnd) -
            textWidth
          )
        }
        return {
          stacked: state!.getBoundingClientRect().top > kind!.getBoundingClientRect().top,
          singleRow: select.getBoundingClientRect().top < search.getBoundingClientRect().bottom,
          placeholder: freeSpace(search, search.placeholder),
          stateValue: freeSpace(state!, state!.selectedOptions[0]!.textContent!),
          clearFits:
            clear.hidden ||
            parseFloat(getComputedStyle(search).paddingInlineEnd) >= clear.offsetWidth,
          overflows: element.scrollWidth > element.clientWidth,
        }
      })

    await resize.press('Home')
    if (studio) {
      expect((await layout()).singleRow).toBe(false)
      await expect(button(page, 'Filter by type “Image”')).toBeHidden()
      const rename = button(page, 'Rename layer')
      await expect(rename).toHaveAttribute('title', 'Rename layer')
      await rename.press('Enter')
      await expect(page.getByText('Choose a layer to rename', { exact: true })).toBeVisible()
      await button(page, 'Cancel picking').press('Enter')
      await expect(rename).toHaveAttribute('aria-pressed', 'false')
    }
    await button(page, 'Filters').press('Enter')
    await state.selectOption('ancestorLocked')
    await expect.poll(async () => (await layout()).stacked).toBe(true)
    await expect.poll(async () => (await layout()).placeholder).toBeGreaterThanOrEqual(0)
    await expect.poll(async () => (await layout()).stateValue).toBeGreaterThanOrEqual(0)
    expect((await layout()).overflows).toBe(false)
    if (info.project.name === 'chromium') {
      await panel.screenshot({
        path: info.outputPath('layer-search-narrow.png'),
        animations: 'disabled',
      })
    }

    await kind.selectOption('heading')
    await query.fill('workshop')
    expect((await layout()).clearFits).toBe(true)
    await resize.press('End')
    await expect(button(page, 'Filter by type “Image”')).toBeVisible()
    await expect(button(page, 'Filter by type “Text”')).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(async () => (await layout()).stacked).toBe(false)
    expect((await layout()).overflows).toBe(false)
    await expect(query).toHaveValue('workshop')
    await expect(kind).toHaveValue('heading')
    await expect(state).toHaveValue('ancestorLocked')
    await panel.getByRole('button', { name: 'Clear search text', exact: true }).press('Enter')
    await expect(query).toBeFocused()
    await expect(query).toHaveValue('')
    await expect(kind).toHaveValue('heading')
    await expect(state).toHaveValue('ancestorLocked')
    await panel.getByRole('button', { name: 'Reset filters', exact: true }).press('Enter')
    await expect(kind).toBeFocused()
    await expect(kind).toHaveValue('all')
    await expect(state).toHaveValue('all')
    await expect.poll(async () => (await layout()).singleRow).toBe(true)
    expect(errors).toEqual([])
  })
}

test('Studio 各自調整兩側面板，在專注、預覽與窄版返回後沿用寬度', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const sidebar = page.locator('.sigil-sidebar')
  const settings = page.locator('.sigil-inspector-wrap')
  const left = divider(page, '調整左側面板寬度')
  const right = divider(page, '調整元件設定寬度')
  const canvas = page.locator('.sigil-canvas-wrap')
  const save = button(page, '存檔')
  await expect(left).toBeVisible()
  await expect(right).toBeVisible()
  const before = await Promise.all([panelWidth(sidebar), panelWidth(settings), panelWidth(canvas)])
  await expect(left).toHaveAttribute('aria-controls', (await sidebar.getAttribute('id'))!)
  await expect(right).toHaveAttribute('aria-controls', (await settings.getAttribute('id'))!)
  await left.press('Shift+ArrowRight')
  await expect.poll(() => panelWidth(sidebar)).toBe(before[0]! + 48)
  await right.press('Shift+ArrowLeft')
  await expect.poll(() => panelWidth(settings)).toBe(before[1]! + 48)
  await expect.poll(() => panelWidth(canvas)).toBe(before[2]! - 96)
  const chosen = [before[0]! + 48, before[1]! + 48]
  await expect(save).toBeDisabled()

  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('studio-resized-panels.png') })
  await button(page, '專注畫布').press('Enter')
  await expect(left).toBeHidden()
  await expect(right).toBeHidden()
  await button(page, '顯示編輯面板').press('Enter')
  await expect(left).toHaveAttribute('aria-valuenow', String(chosen[0]))
  await button(page, '預覽').press('Enter')
  await expect(right).toBeHidden()
  await button(page, '編輯').press('Enter')
  await expect(right).toHaveAttribute('aria-valuenow', String(chosen[1]))

  await right.focus()
  await page.setViewportSize({ width: 760, height: 800 })
  await expect(left).toBeHidden()
  await expect(right).toBeHidden()
  await expect(button(page, '圖層／設定')).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(left).toHaveAttribute('aria-valuenow', String(chosen[0]))
  await expect(right).toHaveAttribute('aria-valuenow', String(chosen[1]))
  await page.reload()
  await expect(left).toHaveAttribute('aria-valuenow', String(chosen[0]))
  await expect(right).toHaveAttribute('aria-valuenow', String(chosen[1]))
  await left.press('Enter')
  await expect.poll(() => panelWidth(sidebar)).toBe(before[0])
  await right.dblclick()
  await expect.poll(() => panelWidth(settings)).toBe(before[1])
  await page.reload()
  await expect(left).toHaveAttribute('aria-valuenow', String(before[0]))
  await expect(right).toHaveAttribute('aria-valuenow', String(before[1]))
  await expect(save).toBeDisabled()
  expect(errors).toEqual([])
})

test('Studio 窄窗保留一列主要工具，更多工具可執行宿主指令並接續焦點', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.goto('/')
  await button(page, '中/EN').click()
  const app = page.locator('.sigil-app')
  const top = app.locator('.sigil-topbar')
  const overflow = top.locator('.sigil-extra-tools')
  const more = top.getByRole('button', { name: 'More tools', exact: true })
  const ping = top.getByRole('button', { name: 'Ping', exact: true })
  const history = top.getByRole('button', { name: 'Edit history', exact: true })
  const canvas = app.locator('.sigil-canvas-wrap')
  const width = top.locator('.sigil-viewport-width-trigger')

  async function expectOneRow(controls: Locator[]) {
    const bar = (await top.boundingBox())!
    expect(bar.height).toBeLessThanOrEqual(54)
    for (const control of controls) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(bar.x)
      expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width)
      expect(Math.abs(box.y + box.height / 2 - (bar.y + bar.height / 2))).toBeLessThan(3)
    }
    expect(await top.evaluate((el) => el.scrollWidth)).toBe(
      await top.evaluate((el) => el.clientWidth),
    )
  }

  await ping.focus()
  await page.setViewportSize({ width: 960, height: 860 })
  await expect(app).toHaveAttribute('data-condensed-toolbar', '')
  await expect(app).toHaveAttribute('data-layout', 'desktop')
  await expect(more).toBeFocused()
  await expect(ping).toBeHidden()
  const coreControls = [
    button(page, 'Desktop'),
    button(page, 'Tablet'),
    button(page, 'Mobile'),
    width,
    button(page, 'Save'),
    button(page, 'Export'),
    more,
  ]
  await expectOneRow([...coreControls, button(page, 'Search commands'), button(page, 'Preview')])
  const canvasBox = await canvas.boundingBox()
  await more.press('Enter')
  await expect(overflow).toBeVisible()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  expect(await canvas.boundingBox()).toEqual(canvasBox)
  if (info.project.name === 'chromium') {
    await page.screenshot({ path: info.outputPath('studio-960-tools.png'), animations: 'disabled' })
  }
  await ping.press('Enter')
  await expect(page.getByText('command: demo-ping', { exact: true })).toBeVisible()
  await ping.press('Escape')
  await expect(overflow).toBeHidden()
  await expect(more).toBeFocused()

  await more.press('Enter')
  await history.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Edit history', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()

  await button(page, 'Preview').press('Enter')
  await expectOneRow([
    ...coreControls,
    button(page, 'Edit'),
    button(page, 'Compare devices'),
    button(page, 'Pick a component to edit'),
  ])
  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('studio-960-preview.png'),
      animations: 'disabled',
    })
  }
  await more.press('Enter')
  await more.press('Escape')
  await expect(app).toHaveAttribute('data-mode', 'preview')
  await expect(more).toBeFocused()
  await more.press('Escape')
  await expect(app).toHaveAttribute('data-mode', 'edit')
  await expect(button(page, 'Preview')).toBeFocused()

  await more.press('Enter')
  await ping.focus()
  await page.setViewportSize({ width: 1440, height: 860 })
  await expect(app).not.toHaveAttribute('data-condensed-toolbar')
  await expect(ping).toBeFocused()
  await expect(more).toBeHidden()
  expect(errors).toEqual([])
})

test.describe('320 px Studio 工具列', () => {
  test.use({ viewport: { width: 320, height: 820 }, hasTouch: true })

  test('英文嵌入容器預覽保留單列控制與選取入口', async ({ page }) => {
    const errors = await prepareDemo(page)
    await page.goto('/')
    await button(page, '中/EN').tap()
    await button(page, 'Preview').tap()
    const toolbar = page.locator('.sigil-topbar')
    const mode = button(page, 'Edit')
    const more = button(page, 'More tools')
    const pick = button(page, 'Pick a component to edit')
    const bar = (await toolbar.boundingBox())!
    expect(bar.height).toBeLessThanOrEqual(54)
    for (const control of [
      mode,
      more,
      pick,
      button(page, 'Compare devices'),
      button(page, 'Save'),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(box.y + box.height).toBeLessThan(bar.y + bar.height + 1)
    }
    const navigation = page.locator('.sigil-preview-navigation')
    const buttons = await navigation.getByRole('button').all()
    expect(buttons).toHaveLength(6)
    for (const control of buttons) await expect(control).toBeInViewport({ ratio: 1 })
    expect((await navigation.boundingBox())!.height).toBe(44)
    await pick.tap()
    await expect(button(page, 'Cancel picking')).toHaveAttribute('aria-pressed', 'true')
    await mode.tap()
    await expect(button(page, 'Preview')).toBeFocused()
    expect(errors).toEqual([])
  })
})

test('SDK drags, cancels and restores panel widths across nested host sizes', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  const blocks = page.locator('.sigil-sdk-blocks')
  const settings = page.locator('.sigil-sdk-settings')
  const canvas = page.locator('.sigil-sdk-canvas-column')
  const left = divider(page, 'Resize block library')
  const right = divider(page, 'Resize component settings')
  const snapshot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
  await expect(left).toBeVisible()
  await expect(right).toBeVisible()
  const before = await snapshot()
  const originalLeft = await panelWidth(blocks)
  const moveLeft = await dragStart(page, left)
  await moveLeft(105)
  await expect.poll(() => panelWidth(blocks)).toBe(originalLeft + 105)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(() => panelWidth(blocks)).toBe(originalLeft)

  const expandLeft = await dragStart(page, left)
  await expandLeft(126)
  await page.mouse.up()
  const expanded = originalLeft + 126
  await expect.poll(() => panelWidth(blocks)).toBe(expanded)
  await right.press('End')
  const expandedRight = await panelWidth(settings)
  expect(expandedRight).toBeGreaterThan(260)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('sdk-resized-panels.png') })

  const host = page.locator('main')
  await host.evaluate((el) => (el.style.width = '820px'))
  await expect.poll(() => panelWidth(canvas)).toBeGreaterThanOrEqual(280)
  await expect.poll(() => panelWidth(blocks)).toBeLessThan(expanded)
  await expect(right).toBeVisible()
  await host.evaluate((el) => (el.style.width = '680px'))
  await expect(left).toBeHidden()
  await expect(right).toBeHidden()
  await host.evaluate((el) => el.style.removeProperty('width'))
  await expect.poll(() => panelWidth(blocks)).toBe(expanded)
  await expect.poll(() => panelWidth(settings)).toBe(expandedRight)
  await expect(right).toHaveAttribute('aria-valuenow', String(expandedRight))
  const cancelled = await dragStart(page, left)
  await cancelled(-64)
  await expect.poll(() => panelWidth(blocks)).toBe(expanded - 64)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.reload()
  await expect(left).toHaveAttribute('aria-valuenow', String(expanded))
  await expect(right).toHaveAttribute('aria-valuenow', String(expandedRight))
  expect(await snapshot()).toEqual(before)
  expect(errors).toEqual([])
})

test('SDK panel widths follow the configured workspace and can stay session-only', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 840 })
  const errors = await prepareDemo(page)
  const fixture = '/fixtures/viewport-sdk.html?sections'
  const settings = page.locator('.sigil-sdk-settings')
  const right = divider(page, 'Resize component settings')
  await page.goto(fixture + '&panel-width-scope=author-a')
  await expect(right).toBeVisible()
  const initial = await panelWidth(settings)
  await right.press('Shift+ArrowLeft')
  await expect(right).toHaveAttribute('aria-valuenow', String(initial + 48))

  await page.goto(fixture + '&panel-width-scope=author-b')
  await expect(right).toHaveAttribute('aria-valuenow', String(initial))
  await page.goto(fixture + '&panel-width-scope=author-a&temporary-panel-widths')
  await expect(right).toHaveAttribute('aria-valuenow', String(initial))
  await right.press('ArrowLeft')
  await expect(right).toHaveAttribute('aria-valuenow', String(initial + 12))
  await page.reload()
  await expect(right).toHaveAttribute('aria-valuenow', String(initial))

  // The right panel keeps its saved preference when the host adds a block library.
  await page.goto(fixture + '&panel-width-scope=author-a&insert-blocks')
  await expect(right).toHaveAttribute('aria-valuenow', String(initial + 48))
  expect(errors).toEqual([])
})

test('窄版 SDK 可分配畫布和面板空間，保留編輯內容及工作區偏好', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const errors = await prepareDemo(page)
  const fixture = '/fixtures/viewport-sdk.html?sections&insert-blocks&panel-width-scope='
  await page.goto(fixture + 'mobile-layout')
  const control = page.getByRole('combobox', { name: 'Workspace space', exact: true })
  const canvas = page.locator('.sigil-sdk-canvas-column')
  const settings = page.locator('.sigil-sdk-settings')
  const height = (panel: Locator) => panel.evaluate((el) => el.getBoundingClientRect().height)
  const snapshot = () =>
    page.evaluate(() => {
      const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
      return { doc: sdk.toJSON(), selection: sdk.engine.getSelection(), dirty: sdk.isDirty() }
    })
  await expect(control).toHaveValue('balanced')
  await page.evaluate(() => {
    const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
    sdk.engine.select('agenda')
  })
  const before = await snapshot()
  const initialCanvas = await height(canvas)
  const initialSettings = await height(settings)
  await control.selectOption('panels')
  await expect.poll(() => height(settings)).toBeGreaterThan(initialSettings + 60)
  await expect(canvas).toBeInViewport()
  expect(await height(canvas)).toBeGreaterThanOrEqual(190)
  expect(await snapshot()).toEqual(before)
  if (info.project.name === 'chromium')
    await info.attach('compact-workspace-panels', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })

  await control.selectOption('canvas')
  await expect.poll(() => height(canvas)).toBeGreaterThan(initialCanvas + 30)
  expect(await height(settings)).toBeGreaterThanOrEqual(140)
  await button(page, 'Preview').click()
  await expect(control).toBeHidden()
  await button(page, 'Back to editing').click()
  await expect(control).toHaveValue('canvas')
  await expect(control).toBeVisible()
  expect(await snapshot()).toEqual(before)

  await page.reload()
  await expect(control).toHaveValue('canvas')
  await page.goto(fixture + 'other-layout')
  await expect(control).toHaveValue('balanced')
  await page.goto(fixture + 'mobile-layout&temporary-panel-widths')
  await expect(control).toHaveValue('balanced')
  await control.selectOption('panels')
  await page.reload()
  await expect(control).toHaveValue('balanced')
  expect(errors).toEqual([])
})

test('窄版 SDK 拖曳分隔把手，可取消、保存或返回原本比例', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  const fixture = '/fixtures/viewport-sdk.html?sections&insert-blocks&panel-width-scope='
  await page.goto(fixture + 'vertical-split')
  const handle = divider(page, 'Resize canvas and panels')
  const control = page.getByRole('combobox', { name: 'Workspace space', exact: true })
  const canvas = page.locator('.sigil-sdk-canvas-column')
  const getHeight = () => canvas.evaluate((el) => el.getBoundingClientRect().height)
  const state = () =>
    page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      return {
        doc: editor.toJSON(),
        selected: editor.engine.getSelection(),
        dirty: editor.isDirty(),
      }
    })
  const beginDrag = async () => {
    const bounds = (await handle.boundingBox())!
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 90, { steps: 5 })
  }

  await expect(handle).toHaveAttribute('aria-orientation', 'horizontal')
  await expect(handle).toHaveAttribute('aria-controls', (await canvas.getAttribute('id'))!)
  expect((await handle.boundingBox())!.height).toBeGreaterThanOrEqual(24)
  await expect(control).toHaveValue('balanced')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('agenda'),
  )
  const before = await state()
  const initialHeight = await getHeight()
  await beginDrag()
  await expect.poll(getHeight).toBeLessThan(initialHeight - 70)
  await expect(control).toHaveValue('custom')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(control).toHaveValue('balanced')
  await expect.poll(getHeight).toBe(initialHeight)

  await beginDrag()
  await page.mouse.up()
  await expect.poll(getHeight).toBeLessThan(initialHeight - 70)
  const chosen = (await handle.getAttribute('aria-valuenow'))!
  await expect(handle).toHaveAttribute('aria-valuetext', chosen + '%')
  await expect(handle).toBeFocused()
  await expect(control).toHaveValue('custom')
  expect(await state()).toEqual(before)
  if (info.project.name === 'chromium')
    await info.attach('compact-resizable-workspace', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })

  await button(page, 'Preview').click()
  await expect(handle).toBeHidden()
  await button(page, 'Back to editing').click()
  await expect(handle).toHaveAttribute('aria-valuenow', chosen)
  await page.setViewportSize({ width: 1360, height: 740 })
  await expect(handle).toBeHidden()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(handle).toHaveAttribute('aria-valuenow', chosen)

  await page.reload()
  await expect(handle).toHaveAttribute('aria-valuenow', chosen)
  await expect(control).toHaveValue('custom')
  const search = page.getByRole('searchbox', { name: 'Search layers', exact: true })
  await search.fill('Morning')
  await expect(page.locator('.sigil-layer-search-results')).toBeVisible()
  await expect(handle).toHaveAttribute('aria-valuenow', chosen)
  await handle.press('Home')
  await expect(handle).toHaveAttribute('aria-valuenow', '30')
  await expect(search).toHaveValue('Morning')
  await handle.press('Shift+ArrowDown')
  await expect(handle).toHaveAttribute('aria-valuenow', '40')
  await handle.press('End')
  await expect(handle).toHaveAttribute('aria-valuenow', '75')
  await handle.press('Enter')
  await expect(control).toHaveValue('balanced')
  await expect(handle).toBeFocused()

  await control.selectOption('panels')
  await handle.press('ArrowDown')
  await expect(control).toHaveValue('custom')
  await handle.dblclick()
  await expect(control).toHaveValue('panels')
  await handle.press('ArrowDown')
  await control.selectOption('panels')
  await expect(control).toHaveValue('panels')
  await page.goto(fixture + 'other-vertical-split')
  await expect(control).toHaveValue('balanced')
  await handle.press('End')
  await page.goto(fixture + 'other-vertical-split&temporary-panel-widths')
  await expect(control).toHaveValue('balanced')
  await handle.press('Home')
  await page.reload()
  await expect(control).toHaveValue('balanced')
  expect(errors).toEqual([])
})

test('手機能用觸控拖曳分隔把手', async ({ browserName, page }) => {
  test.skip(browserName !== 'chromium', 'Touch drag uses Chromium input events')
  await page.setViewportSize({ width: 320, height: 680 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  const handle = divider(page, 'Resize canvas and panels')
  await expect(handle).toBeVisible()
  const initial = Number(await handle.getAttribute('aria-valuenow'))
  const bounds = (await handle.boundingBox())!
  const x = Math.round(bounds.x + bounds.width / 2)
  const y = Math.round(bounds.y + bounds.height / 2)
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: y - 90 }],
  })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect
    .poll(async () => Number(await handle.getAttribute('aria-valuenow')))
    .toBeLessThan(initial - 10)
  await expect(page.getByRole('combobox', { name: 'Workspace space', exact: true })).toHaveValue(
    'custom',
  )
  expect(errors).toEqual([])
})
