import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

// The comparison frames disable scripts, including Playwright's DOM snapshots.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const studioDocument: SigilDoc = {
  version: 1,
  root: {
    id: 'agenda',
    type: 'section',
    children: [
      {
        id: 'heading',
        type: 'text',
        tagName: 'h1',
        content: '工作坊場次',
        style: { 'font-size': '32px' },
        responsiveStyles: { tablet: { 'font-size': '24px' }, mobile: { 'font-size': '16px' } },
      },
      {
        id: 'row',
        type: 'section',
        style: { display: 'flex', 'justify-content': 'flex-end' },
        children: [
          {
            id: 'details',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'summary', type: 'text', tagName: 'summary', content: '查看場次' },
              { id: 'time', type: 'text', content: '下午兩點' },
            ],
          },
        ],
      },
    ],
  },
}

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const trigger = (page: Page) => page.locator('.sigil-viewport-width-trigger')
const dialog = (page: Page) => page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openStudio(page: Page, document = studioDocument) {
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    if (!localStorage.getItem('sigil-demo-activity-v1'))
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
    localStorage.setItem('sigil-theme', 'dark')
  }, document)
  await page.goto('/activity/')
  await expect(canvas(page).getByRole('heading', { name: '工作坊場次' })).toBeVisible()
  return errors
}

async function openWidth(page: Page) {
  const more = button(page, '更多工具')
  if (!(await trigger(page).isVisible()) && (await more.isVisible())) await more.click()
  await trigger(page).click()
  const field = dialog(page).getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
  await expect(field).toBeFocused()
  return field
}

async function applyWidth(page: Page, width: number) {
  const field = await openWidth(page)
  await field.fill(String(width))
  await field.press('Enter')
  await expect(dialog(page)).toBeHidden()
  await expectViewport(page, width)
}

async function expectViewport(page: Page, width: number) {
  await expect
    .poll(() =>
      canvas(page)
        .locator('html')
        .evaluate((el, px) => {
          const win = el.ownerDocument.defaultView!
          return [win.innerWidth, win.matchMedia('(width: ' + px + 'px)').matches]
        }, width),
    )
    .toEqual([width, true])
}

async function center(target: Locator) {
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('Studio 即時拖曳預覽寬度，Escape 還原裝置預設，放開保留尺寸', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const handle = page.getByRole('slider', { name: '調整預覽寬度', exact: true })
  const heading = canvas(page).getByRole('heading', { name: '工作坊場次' })
  await expect(handle).toHaveCount(0)
  await button(page, '預覽').press('Enter')
  await handle.hover()
  const desktop = Number(await handle.getAttribute('aria-valuenow'))
  expect(desktop).toBeGreaterThan(768)
  const edge = await center(handle)
  await page.mouse.move(edge.x, edge.y)
  await page.mouse.down()
  await page.mouse.move(edge.x - 64, edge.y, { steps: 5 })
  await page.mouse.up()
  await expectViewport(page, desktop - 128)

  await button(page, '平板').press('Enter')
  await expect(handle).toHaveAttribute('aria-valuenow', '768')

  async function dragToMobile() {
    await handle.hover()
    const start = await center(handle)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x - 144, start.y, { steps: 8 })
    await expectViewport(page, 480)
    await expect(heading).toHaveCSS('font-size', '16px')
    await expect(handle).toHaveAttribute('aria-valuetext', '480 px')
  }

  await dragToMobile()
  if (info.project.name === 'chromium')
    await info.attach('studio-preview-viewport-drag', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expectViewport(page, 768)
  await expect(heading).toHaveCSS('font-size', '24px')
  await expect(button(page, '編輯')).toBeVisible()
  const field = await openWidth(page)
  await expect(dialog(page).getByRole('button', { name: '使用裝置預設寬度' })).toBeHidden()
  await field.press('Escape')

  await dragToMobile()
  await page.mouse.up()
  await expectViewport(page, 480)
  await expect(handle).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expectViewport(page, 481)
  await expect(heading).toHaveCSS('font-size', '24px')
  await button(page, '編輯').press('Enter')
  await expectViewport(page, 481)
  await expect(handle).toHaveCount(0)
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('SDK 預覽寬度可用鍵盤微調，並在窄工作區保留數值設定入口', async ({ page }) => {
  await page.setViewportSize({ width: 1320, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  await button(page, 'Preview').press('Enter')
  await applyWidth(page, 600)
  const handle = page.getByRole('slider', { name: 'Resize preview width', exact: true })
  await expect(handle).toHaveAttribute('aria-valuenow', '600')
  await handle.press('Shift+ArrowLeft')
  await expectViewport(page, 590)
  await button(page, 'Pick a component to edit').press('Enter')
  await expect(handle).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(handle).toHaveAttribute('aria-valuenow', '590')
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(handle).toHaveCount(0)
  const field = await openWidth(page)
  await expect(field).toHaveValue('590')
  await field.press('Escape')
  expect(errors).toEqual([])
})

const scrollingDocument: SigilDoc = {
  version: 1,
  root: {
    id: 'agenda',
    type: 'section',
    children: [
      { id: 'heading', type: 'text', tagName: 'h1', content: '工作坊場次' },
      {
        id: 'introduction',
        type: 'section',
        style: { height: '340px' },
        responsiveStyles: { mobile: { height: '1400px' } },
        children: [{ id: 'welcome', type: 'text', content: '工坊介紹' }],
      },
      {
        id: 'schedule',
        type: 'section',
        style: { height: '220px', overflow: 'auto' },
        children: [
          {
            id: 'early',
            type: 'text',
            tagName: 'p',
            content: '上午場',
            style: { height: '380px' },
            responsiveStyles: { mobile: { height: '1000px' } },
          },
          {
            id: 'featured',
            type: 'text',
            tagName: 'h2',
            content: '下午場 · 套色印刷',
            style: { width: '240px' },
          },
          { id: 'late', type: 'text', tagName: 'p', style: { height: '290px' }, content: '晚間場' },
        ],
      },
      {
        id: 'travel',
        type: 'section',
        style: { height: '1100px' },
        children: [{ id: 'address', type: 'text', content: '交通資訊' }],
      },
    ],
  },
}

async function positionSchedule(page: Page, featured: Locator, alignForReading = false) {
  await canvas(page)
    .locator('head')
    .evaluate((head) => {
      const sheet = head.ownerDocument.createElement('style')
      sheet.textContent = 'html, [data-sigil-id="schedule"] { overflow-anchor: none; }'
      head.append(sheet)
    })
  await featured.evaluate((element, reading) => {
    const view = element.ownerDocument.defaultView!
    const port = element.parentElement!
    const top = reading ? element.ownerDocument.documentElement.clientHeight * 0.35 - 88 : 120
    view.scrollTo(0, view.scrollY + port.getBoundingClientRect().top - top)
    port.scrollTop += element.getBoundingClientRect().top - port.getBoundingClientRect().top - 72
  }, alignForReading)
}

async function useWidthShortcut(page: Page, width: 480 | 481 | 768 | 769, touch = false) {
  await openWidth(page)
  const device = width <= 480 ? '手機' : width <= 768 ? '平板' : '桌面'
  const shortcut = dialog(page).getByRole('button', {
    name: width + ' px · ' + device,
    exact: true,
  })
  if (touch) await shortcut.tap()
  else await shortcut.press('Enter')
  await expect(dialog(page)).toBeHidden()
  await expectViewport(page, width)
}

test('長頁有捲動時仍以指定寬度套用原生 CSS 斷點', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page, scrollingDocument)
  const frame = canvas(page)
  const html = frame.locator('html')
  await frame.locator('head').evaluate((head) => {
    const rules = head.ownerDocument.createElement('style')
    rules.textContent = [
      'html { --test-width-layer: desktop; }',
      '@media (max-width: 768px) { html { --test-width-layer: tablet; } }',
      '@media (max-width: 480px) { html { --test-width-layer: mobile; } }',
    ].join('\n')
    head.append(rules)
  })
  const sizes = [
    [481, 'tablet'],
    [480, 'mobile'],
    [768, 'tablet'],
    [769, 'desktop'],
  ] as const
  const readings = []
  for (const mode of ['edit', 'preview'] as const) {
    if (mode === 'preview') await button(page, '預覽').click()
    for (const [width, device] of sizes) {
      await useWidthShortcut(page, width)
      const actual = await html.evaluate((root, px) => {
        const win = root.ownerDocument.defaultView!
        return {
          width: win.innerWidth,
          mediaMatches: win.matchMedia('(width: ' + px + 'px)').matches,
          layer: win.getComputedStyle(root).getPropertyValue('--test-width-layer').trim(),
          scrollable: root.scrollHeight > root.clientHeight,
        }
      }, width)
      expect(actual).toEqual({ width, mediaMatches: true, layer: device, scrollable: true })
      readings.push({ mode, ...actual })
    }
    const box = (await page.locator('.sigil-canvas-iframe').boundingBox())!
    await html.evaluate((root) => root.ownerDocument.defaultView!.scrollTo(0, 0))
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 4)
    await page.mouse.wheel(0, 260)
    await expect
      .poll(() => html.evaluate((root) => root.ownerDocument.defaultView!.scrollY))
      .toBeGreaterThan(0)
  }
  await info.attach('long-page-breakpoints', {
    contentType: 'application/json',
    body: JSON.stringify(readings),
  })
  expect(errors).toEqual([])
})

test('選取區段中的標題後切換斷點，保留畫布與內層捲動中的相對位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page, scrollingDocument)
  const frame = canvas(page)
  const featured = frame.getByRole('heading', { name: '下午場 · 套色印刷', exact: true })
  await useWidthShortcut(page, 481)
  const position = () =>
    featured.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const port = element.parentElement!.getBoundingClientRect()
      return {
        top: Math.round(rect.top),
        local: Math.round(rect.top - port.top),
        view: element.ownerDocument.defaultView!.scrollY,
        nested: element.parentElement!.scrollTop,
      }
    })
  await positionSchedule(page, featured)
  const { x, y } = await center(featured)
  await page.mouse.click(x, y)
  await expect(featured).toHaveAttribute('data-sigil-selected', '1')
  await expect(featured).toBeInViewport({ ratio: 1 })
  const before = await position()
  await useWidthShortcut(page, 480)
  await expect(featured).toBeInViewport({ ratio: 1 })
  await expect(featured).toHaveAttribute('data-sigil-selected', '1')
  const after = await position()
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(3)
  expect(Math.abs(after.local - before.local)).toBeLessThanOrEqual(3)
  expect(after.view - before.view).toBeGreaterThan(1000)
  expect(after.nested - before.nested).toBeGreaterThan(550)
  await expect(trigger(page)).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('viewport-selection-position', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(page, '平板').press('Enter')
  await expect(trigger(page)).toHaveText('768 px')
  await expect(featured).toBeInViewport({ ratio: 1 })
  await expect
    .poll(async () => Math.abs((await position()).top - before.top))
    .toBeLessThanOrEqual(3)
  expect(errors).toEqual([])
})

test('320 px 觸控預覽切換寬度會接著閱讀原來的長頁內容', async ({ browser }, info) => {
  const session = await browser.newContext({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
  })
  const page = await session.newPage()
  try {
    const errors = await openStudio(page, scrollingDocument)
    const featured = canvas(page).getByRole('heading', { name: '下午場 · 套色印刷', exact: true })
    await useWidthShortcut(page, 481, true)
    await button(page, '預覽').tap()
    await positionSchedule(page, featured, true)
    const before = await featured.evaluate((element) => element.getBoundingClientRect().top)
    await expect(featured).toBeInViewport({ ratio: 1 })
    await useWidthShortcut(page, 480, true)
    await expect(featured).toBeInViewport({ ratio: 1 })
    expect(
      await featured.evaluate(
        (element, top) => Math.abs(element.getBoundingClientRect().top - top),
        before,
      ),
    ).toBeLessThanOrEqual(3)
    await expect(featured).not.toHaveAttribute('data-sigil-selected')
    if (info.project.name === 'chromium')
      await info.attach('viewport-reading-position', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(errors).toEqual([])
  } finally {
    await session.close()
  }
})

async function addPanelReflowExample(page: Page, breakpoint: number) {
  await canvas(page)
    .locator('head')
    .evaluate((head, width) => {
      const styles = head.ownerDocument.createElement('style')
      styles.textContent = `
        [data-sigil-id="featured"] { width: 100% !important; }
        @media (min-width: ${width}px) {
          [data-sigil-id="introduction"] { height: 1400px !important; }
          [data-sigil-id="early"] { height: 1000px !important; }
        }
      `
      head.append(styles)
    }, breakpoint)
  const heading = canvas(page).locator('[data-sigil-id="featured"]')
  await positionSchedule(page, heading, true)
  await expect(heading).toBeInViewport({ ratio: 1 })
  return heading
}

function panelReadingPosition(heading: Locator) {
  return heading.evaluate((element) => {
    const port = element.parentElement!
    const top = element.getBoundingClientRect().top
    return {
      top,
      outerScroll: element.ownerDocument.defaultView!.scrollY,
      innerTop: top - port.getBoundingClientRect().top,
      innerScroll: port.scrollTop,
    }
  })
}

async function expectSamePanelReadingPosition(
  heading: Locator,
  before: Awaited<ReturnType<typeof panelReadingPosition>>,
) {
  await expect
    .poll(async () => {
      const after = await panelReadingPosition(heading)
      return Math.max(Math.abs(after.top - before.top), Math.abs(after.innerTop - before.innerTop))
    })
    .toBeLessThanOrEqual(3)
}

test('Studio 切換專注畫布時保留所選標題在內外捲動區的位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page, scrollingDocument)
  const heading = await addPanelReflowExample(page, 1000)
  const { x, y } = await center(heading)
  await page.mouse.click(x, y)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  const before = await panelReadingPosition(heading)

  await button(page, '專注畫布').press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  const after = await panelReadingPosition(heading)
  expect(after.outerScroll - before.outerScroll).toBeGreaterThan(1000)
  expect(after.innerScroll - before.innerScroll).toBeGreaterThan(550)
  await info.attach('panel-reading-position', {
    contentType: 'application/json',
    body: JSON.stringify({ before, after }),
  })
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '顯示編輯面板')).toBeFocused()
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('focused-reading-position.png') })

  await button(page, '顯示編輯面板').press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()

  const structure = button(page, '頁面結構')
  await structure.press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  await structure.press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  expect(errors).toEqual([])
})

test('SDK 拖曳設定面板時保留未選取的閱讀位置，取消拖曳後也保留', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    children?.slice(1).forEach((node) => engine.insert(engine.getTree().id, node))
  }, scrollingDocument.root.children)
  const heading = await addPanelReflowExample(page, 800)
  const before = await panelReadingPosition(heading)
  const intro = canvas(page).locator('[data-sigil-id="introduction"]')
  await expect(intro).toHaveCSS('height', '1400px')
  const divider = page.getByRole('separator', { name: 'Resize component settings', exact: true })
  const { x, y } = await center(divider)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 170, y, { steps: 9 })
  await expect(intro).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  const after = await panelReadingPosition(heading)
  expect(before.outerScroll - after.outerScroll).toBeGreaterThan(1000)
  expect(before.innerScroll - after.innerScroll).toBeGreaterThan(550)
  await info.attach('panel-reading-position', {
    contentType: 'application/json',
    body: JSON.stringify({ before, after }),
  })
  await expect(heading).not.toHaveAttribute('data-sigil-selected')
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('sdk-divider-reading-position.png') })

  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(intro).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  await expect(divider).toBeFocused()

  await divider.press('End')
  await expect(intro).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  await button(page, 'Focus canvas').press('Enter')
  await expect(intro).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  await button(page, 'Show editing panels').press('Enter')
  await expect(intro).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  expect(errors).toEqual([])
})

test('自訂寬度反映真實媒體查詢與裝置斷點，保留選取且不產生文件變更', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const title = canvas(page).getByRole('heading')
  const pos = await center(title)
  await page.mouse.click(pos.x, pos.y)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  for (const [width, device, size] of [
    [1, '手機', '16px'],
    [390, '手機', '16px'],
    [480, '手機', '16px'],
    [481, '平板', '24px'],
    [600, '平板', '24px'],
    [768, '平板', '24px'],
    [7680, '桌面', '32px'],
    [769, '桌面', '32px'],
  ] as const) {
    if (width === 480 || width === 481 || width === 768 || width === 769) {
      await useWidthShortcut(page, width)
      await expect(trigger(page)).toBeFocused()
    } else await applyWidth(page, width)
    await expect(button(page, device)).toHaveAttribute('aria-pressed', 'true')
    await expect(title).toHaveCSS('font-size', size)
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
  }
  await button(page, '預覽').click()
  await expectViewport(page, 769)
  await openWidth(page)
  const recent = dialog(page).getByRole('region', { name: '最近使用的寬度', exact: true })
  const custom = recent.getByRole('button', { name: '600 px · 平板', exact: true })
  await expect(recent.getByRole('button')).toHaveCount(4)
  if (info.project.name === 'chromium')
    await info.attach('studio-quick-widths', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await custom.press('Enter')
  await expectViewport(page, 600)
  await expect(title).toHaveCSS('font-size', '24px')
  if (info.project.name === 'chromium')
    await info.attach('studio-600px-preview', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(page, '編輯').click()
  await expectViewport(page, 600)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('取消無效寬度會還原焦點，同裝置預設與重設按鈕都能結束自訂寬度', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const tablet = button(page, '平板')
  await tablet.click()
  const normal = await canvas(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  await applyWidth(page, 600)
  const field = await openWidth(page)
  await expect(field).toHaveValue('600')
  for (const invalid of ['0', '481.5', '7681']) {
    await field.fill(invalid)
    await field.press('Enter')
    await expect(dialog(page)).toBeVisible()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog(page).getByRole('alert')).toContainText('7680')
    await expectViewport(page, 600)
  }
  await field.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await expect(trigger(page)).toBeFocused()
  await tablet.click()
  await expectViewport(page, normal)
  await applyWidth(page, 600)
  await openWidth(page)
  await dialog(page).getByRole('button', { name: '使用裝置預設寬度' }).click()
  await expectViewport(page, normal)
  await expect(trigger(page)).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('481px 編輯會寫入平板樣式，存檔重開後手機繼承、桌面維持原值', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const title = canvas(page).getByRole('heading')
  const pos = await center(title)
  await page.mouse.click(pos.x, pos.y)
  await applyWidth(page, 481)
  const inspector = page.locator('.sigil-inspector')
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await expect(inspector.locator('[data-style-device]')).toHaveAttribute(
    'data-style-device',
    'tablet',
  )
  const padding = inspector.locator('input[data-style-property="padding"]')
  await padding.fill('19px')
  await padding.press('Enter')
  await expect(title).toHaveCSS('padding-top', '19px')
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await expect(button(page, '存檔')).toBeDisabled()
  const doc = await page.evaluate((): SigilDoc =>
    JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!),
  )
  const saved = doc.root.children!.find((node) => node.id === 'heading')!
  expect(saved.style?.padding).toBeUndefined()
  expect(saved.responsiveStyles?.tablet?.padding).toBe('19px')
  expect(saved.responsiveStyles?.mobile?.padding).toBeUndefined()
  await page.reload()
  await expect(title).toHaveCSS('padding-top', '0px')
  await applyWidth(page, 480)
  await expect(title).toHaveCSS('padding-top', '19px')
  await applyWidth(page, 769)
  await expect(title).toHaveCSS('padding-top', '0px')
  expect(errors).toEqual([])
})

test('Studio 的平板預設以 768 px 排版，在窄版可捲到畫布右端', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  await button(page, '手機').press('Enter')
  await expectViewport(page, 375)
  await button(page, '平板').press('Enter')
  await expectViewport(page, 768)
  const width = await openWidth(page)
  await expect(width).toHaveValue('768')
  await width.press('Escape')

  await page.setViewportSize({ width: 320, height: 812 })
  await expect(page.locator('.sigil-app')).toHaveAttribute('data-layout', 'compact')
  await expectViewport(page, 768)
  const viewport = page.getByRole('region', { name: '編輯畫布', exact: true })
  await viewport.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  const origin = await center(viewport)
  await page.mouse.move(origin.x, origin.y)
  await page.mouse.wheel(600, 0)
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(400)
  await button(page, '預覽').press('Enter')
  await expectViewport(page, 768)
  await canvas(page).getByText('查看場次', { exact: true }).click()
  await expect(canvas(page).locator('details')).toHaveJSProperty('open', true)
  if (info.project.name === 'chromium')
    await info.attach('studio-320px-tablet-preset', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })

  await button(page, '更多工具').press('Enter')
  await button(page, '手機').press('Enter')
  const fitted = await page.locator('.sigil-canvas-viewport').evaluate((el) => el.clientWidth - 2)
  expect(fitted).toBeLessThan(375)
  await expectViewport(page, fitted)
  await expect(viewport).toHaveCount(0)
  await applyWidth(page, 375)
  await expect(viewport).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('SDK 顯示宿主調整後的實際寬度，保留寬度設定中的輸入', async ({ page }) => {
  await page.setViewportSize({ width: 1320, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  const readWidth = () =>
    canvas(page)
      .locator('html')
      .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  const initial = await readWidth()
  await expect(trigger(page)).toHaveAccessibleName(`Canvas width (${initial} px)`)

  const panels = page.locator('.sigil-sdk-panels')
  await page.locator('main').evaluate((el) => (el.style.width = '540px'))
  await expect(panels).toHaveAttribute('data-compact', '')
  const controls = page.getByRole('group', { name: 'Canvas controls', exact: true })
  const viewport = page.locator('.sigil-canvas-viewport')
  const controlBox = (await controls.boundingBox())!
  expect(controlBox.y + controlBox.height).toBeLessThanOrEqual((await viewport.boundingBox())!.y)
  await expect.poll(readWidth).toBeLessThan(initial)
  const narrow = await readWidth()
  await expect(trigger(page)).toHaveText(`${narrow} px`)
  const field = await openWidth(page)
  await expect(field).toHaveValue(String(narrow))
  await field.fill('481')
  await page.locator('main').evaluate((el) => (el.style.width = '780px'))
  await expect(panels).not.toHaveAttribute('data-compact')
  await expect.poll(readWidth).not.toBe(narrow)
  await expect(field).toHaveValue('481')
  await field.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await expect(trigger(page)).toHaveAccessibleName(`Canvas width (${await readWidth()} px)`)
  expect(errors).toEqual([])
})

test.describe('320px 常用尺寸', () => {
  test.use({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
  })

  test('固定常用尺寸後可重開套用，取消固定時維持目前畫布', async ({ page, context }, info) => {
    const errors = await openStudio(page)
    const initial = (await trigger(page).textContent())!
    const panel = dialog(page)
    const pinned = panel.getByRole('region', { name: '常用寬度', exact: true })
    const field = await openWidth(page)
    for (const width of [390, 600]) {
      await field.fill(String(width))
      const pin = panel.getByRole('button', { name: `固定 ${width} px`, exact: true })
      const bounds = (await pin.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
      await pin.tap()
      await expect(panel.getByRole('status')).toHaveText(`已固定 ${width} px。`)
    }
    await expect(pinned.getByRole('button')).toHaveCount(2)
    if (info.project.name === 'chromium')
      await info.attach('studio-320px-pinned-widths', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await panel.getByRole('button', { name: '取消', exact: true }).tap()
    await expect(trigger(page)).toHaveText(initial)
    await expect(button(page, '存檔')).toBeDisabled()

    await page.reload()
    await openWidth(page)
    await pinned.getByRole('button', { name: '600 px · 平板', exact: true }).tap()
    await expectViewport(page, 600)
    const editing = await openWidth(page)
    await expect(
      pinned.getByRole('button', { name: '600 px · 平板', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(panel.getByRole('region', { name: '最近使用的寬度' })).toHaveCount(0)
    await editing.fill('390')
    await panel.getByRole('button', { name: '取消固定 390 px', exact: true }).tap()
    await expect(pinned.getByRole('button')).toHaveCount(1)
    await panel.getByRole('button', { name: '取消', exact: true }).tap()
    await expectViewport(page, 600)
    await expect(button(page, '存檔')).toBeDisabled()

    const sdk = await context.newPage()
    const sdkErrors = await prepareDemo(sdk)
    await sdk.goto('/fixtures/viewport-sdk.html')
    await openWidth(sdk)
    const sdkPins = dialog(sdk).getByRole('region', { name: 'Pinned widths', exact: true })
    await expect(sdkPins.getByRole('button')).toHaveCount(1)
    await sdkPins.getByRole('button', { name: '600 px · Tablet', exact: true }).press('Enter')
    await expectViewport(sdk, 600)
    await button(sdk, 'Preview').tap()
    await button(sdk, 'Compare devices').tap()
    const comparison = sdk.getByRole('dialog', { name: 'Compare devices', exact: true })
    await comparison.getByRole('button', { name: 'Second preview width', exact: true }).tap()
    const second = sdk.getByRole('dialog', { name: 'Second preview width', exact: true })
    await second.getByRole('button', { name: '600 px · Tablet', exact: true }).tap()
    await expect(
      comparison.getByRole('button', { name: 'Second preview width (600 px)' }),
    ).toBeVisible()
    await expect
      .poll(() =>
        comparison
          .locator('iframe')
          .evaluateAll((frames) =>
            frames.map((frame) => (frame as HTMLIFrameElement).contentWindow!.innerWidth),
          ),
      )
      .toEqual([1024, 600])
    await comparison.getByRole('button', { name: 'Close', exact: true }).tap()
    await expectViewport(sdk, 600)
    expect(await sdk.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
    expect(sdkErrors).toEqual([])
  })
})

test.describe('320px 工作區', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })

  test('SDK 獨立工具列保留所有按鈕，橫向捲到底仍可點到首段標題', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections=1')
    const toolbar = page.getByRole('group', { name: 'Canvas controls', exact: true })
    const viewport = page.locator('.sigil-canvas-viewport')
    const title = canvas(page).getByRole('heading', { name: 'Workshop agenda', level: 1 })
    const tablet = toolbar.getByRole('button', { name: 'Tablet', exact: true })
    const mode = toolbar.locator('.sigil-canvas-mode-btn')

    async function expectDocked() {
      await expect(toolbar).toBeInViewport({ ratio: 1 })
      const bar = (await toolbar.boundingBox())!
      const view = (await viewport.boundingBox())!
      expect(bar.y + bar.height).toBeLessThanOrEqual(view.y)
      expect(bar.height).toBeLessThanOrEqual(54)
      const controls = toolbar.getByRole('button')
      await expect(controls).toHaveCount(5)
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport({ ratio: 1 })
        const box = (await control.boundingBox())!
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
        expect(box.x).toBeGreaterThanOrEqual(bar.x)
        expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    }
    async function capture(name: string) {
      if (info.project.name === 'chromium')
        await info.attach(name, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
    }

    await expect(mode).toHaveAccessibleName('Preview')
    await expectDocked()
    await tablet.tap()
    await expect(tablet).toHaveAttribute('aria-pressed', 'true')
    await expectViewport(page, 768)
    await capture('sdk-320px-docked-edit')
    const originalPosition = await mode.boundingBox()
    const origin = await center(viewport)
    await page.mouse.move(origin.x, origin.y)
    await page.mouse.wheel(1400, 0)
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft + el.clientWidth)).toBe(770)
    expect(await mode.boundingBox()).toEqual(originalPosition)

    const view = (await viewport.boundingBox())!
    const heading = (await title.boundingBox())!
    const point = {
      x: Math.min(view.x + view.width, heading.x + heading.width) - 6,
      y: heading.y + heading.height / 2,
    }
    const hitsCanvas = await viewport.evaluate((el, { x, y }) => {
      const overlay = el.querySelector('.sigil-canvas-overlay')
      return overlay?.contains(el.ownerDocument.elementFromPoint(x, y))
    }, point)
    expect(hitsCanvas).toBe(true)
    await page.touchscreen.tap(point.x, point.y)
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    await capture('sdk-320px-docked-edge')
    await mode.tap()
    await expect(mode).toHaveAccessibleName('Back to editing')
    await expectDocked()
    await expectViewport(page, 768)
    await viewport.evaluate((el) => (el.scrollLeft = 0))
    await capture('sdk-320px-docked-preview')
    await mode.tap()
    await expect(mode).toHaveAccessibleName('Preview')
    await expect(mode).toBeFocused()
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    await expectViewport(page, 768)
    expect(errors).toEqual([])
  })

  test('Studio 在窄版直接顯示並調整畫布寬度', async ({ page }, info) => {
    const errors = await openStudio(page)
    const width = trigger(page)
    const editorWidth = page.locator('.sigil-status').locator('.sigil-viewport-width-trigger')
    const more = button(page, '更多工具')
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    const initial = await canvas(page)
      .locator('html')
      .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
    await expect(width).toHaveText(`${initial} px`)
    await expect(width).toHaveAccessibleName(`畫布寬度 (${initial} px)`)
    await expect(width).toBeInViewport({ ratio: 1 })
    const hitArea = (await width.boundingBox())!
    expect(Math.min(hitArea.width, hitArea.height)).toBeGreaterThanOrEqual(44)
    await expect(editorWidth).toBeVisible()
    const multiSelect = page.locator('.sigil-status .sigil-canvas-select-toggle')
    await multiSelect.focus()
    await page.keyboard.press('Tab')
    await expect(width).toBeFocused()
    await width.tap()
    const field = dialog(page).getByRole('spinbutton')
    await expect(field).toHaveValue(String(initial))
    await dialog(page).getByRole('button', { name: '481 px · 平板', exact: true }).tap()
    await expect(width).toHaveText('481 px')
    await expectViewport(page, 481)
    await expect(width).toBeFocused()
    if (info.project.name === 'chromium')
      await info.attach('studio-320px-edit-width-readout', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await button(page, '預覽').tap()
    await expect(width).toHaveText('481 px')
    await expect(page.locator('.sigil-primary-tools').locator(width)).toBeVisible()
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await button(page, '編輯').tap()
    await expect(editorWidth).toHaveText('481 px')
    await applyWidth(page, 7680)
    await expect(editorWidth).toBeInViewport({ ratio: 1 })
    expect((await page.locator('.sigil-topbar').boundingBox())!.height).toBeLessThanOrEqual(64)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('SDK 在窄版保留 375 與 768 px 的裝置預設', async ({ page }) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html')
    await button(page, 'Mobile').tap()
    await expectViewport(page, 375)
    await button(page, 'Tablet').tap()
    await expectViewport(page, 768)
    await button(page, 'Preview').tap()
    await expectViewport(page, 768)
    const width = await openWidth(page)
    await expect(width).toHaveValue('768')
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).tap()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('寬畫布只在工作區內捲動，捲到右端後仍能選取與預覽原生互動', async ({ page }, info) => {
    const errors = await openStudio(page)
    await applyWidth(page, 1280)
    const more = button(page, '更多工具')
    if ((await more.getAttribute('aria-expanded')) === 'true') await more.tap()
    const summary = canvas(page).locator('summary')
    expect((await center(summary)).x).toBeGreaterThan(1000)
    const viewport = page.getByRole('region', { name: '編輯畫布', exact: true })
    await viewport.focus()
    await expect(viewport).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    const origin = await center(viewport)
    await page.mouse.move(origin.x, origin.y)
    await page.mouse.wheel(1800, 0)
    await expect.poll(async () => (await center(summary)).x).toBeLessThan(320)
    const visible = await center(summary)
    await page.touchscreen.tap(visible.x, visible.y)
    await expect(summary).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '預覽').tap()
    await expectViewport(page, 1280)
    await summary.tap()
    await expect(canvas(page).locator('details')).toHaveJSProperty('open', true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await button(page, '編輯').tap()
    await expect(summary).toHaveAttribute('data-sigil-selected', '1')
    const field = await openWidth(page)
    await expect(field).toHaveValue('1280')
    await expect(dialog(page)).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('studio-320px-width-dialog', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(errors).toEqual([])
  })

  test('SDK 的英文斷點捷徑和最近寬度可在窄版直接觸控套用', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html')
    await openWidth(page)
    const edges = dialog(page).getByRole('region', { name: 'Breakpoint edges', exact: true })
    await edges.getByRole('button', { name: '481 px · Tablet', exact: true }).tap()
    await expectViewport(page, 481)
    await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toHaveCSS(
      'font-size',
      '24px',
    )
    await expect(page.locator('button[data-device="tablet"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await applyWidth(page, 1280)
    await expect(canvas(page).getByRole('heading')).toHaveCSS('font-size', '32px')
    await expect(trigger(page)).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await openWidth(page)
    const recent = dialog(page).getByRole('region', { name: 'Recently used widths', exact: true })
    const wide = recent.getByRole('button', { name: '1280 px · Desktop', exact: true })
    await expect(wide).toHaveAttribute('aria-pressed', 'true')
    await expect(dialog(page)).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('sdk-320px-quick-widths', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await edges.getByRole('button', { name: '480 px · Mobile', exact: true }).tap()
    await expectViewport(page, 480)
    await openWidth(page)
    await wide.tap()
    await expectViewport(page, 1280)
    await openWidth(page)
    await dialog(page).getByRole('button', { name: 'Use device preset' }).tap()
    await expect(dialog(page)).toBeHidden()
    await expect(trigger(page)).toBeFocused()
    expect(
      await canvas(page)
        .locator('html')
        .evaluate((el) => el.ownerDocument.defaultView!.innerWidth),
    ).toBeLessThanOrEqual(320)
    expect(errors).toEqual([])
  })
})
