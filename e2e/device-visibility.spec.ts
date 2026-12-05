import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const hero = (page: Page) => canvas(page).locator('[data-sigil-id="activity-hero"]')
const heroLayer = (page: Page) =>
  page.getByRole('tree').getByRole('treeitem', { name: '主視覺', exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const styleTab = (page: Page) =>
  page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true })
const visibility = (page: Page) => page.getByRole('group', { name: '裝置顯示', exact: true })
const deviceBox = (group: Locator, name: string) =>
  group.getByRole('checkbox', { name, exact: true })

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('device-visibility-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

async function downloadHtml(page: Page, info: TestInfo) {
  await button(page, '匯出').press('Enter')
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).press('Enter')
  const file = info.outputPath('workshop.html')
  await (await downloading).saveAs(file)
  return pathToFileURL(file).href
}

async function measureDeviceOptions(group: Locator) {
  const sizes = await group.locator('label').evaluateAll((labels) =>
    labels.map((label) => {
      const rect = label.getBoundingClientRect()
      const text = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!
      const range = label.ownerDocument.createRange()
      range.selectNodeContents(text)
      return {
        device: text.textContent!,
        width: rect.width,
        height: rect.height,
        lines: range.getClientRects().length,
        overflow: label.scrollWidth - label.clientWidth,
      }
    }),
  )
  expect(sizes).toHaveLength(3)
  const widths = sizes.map((item) => item.width)
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1)
  for (const size of sizes) {
    expect(size.width).toBeGreaterThanOrEqual(44)
    expect(size.height).toBeGreaterThanOrEqual(44)
    expect(size.lines).toBe(1)
    expect(size.overflow).toBe(0)
  }
  expect(await group.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  return sizes
}

async function addHostStyles(head: Locator, css: string) {
  await head.evaluate((el, text) => {
    const sheet = el.ownerDocument.createElement('style')
    sheet.textContent = text
    el.appendChild(sheet)
  }, css)
}

test('只在平板隱藏主視覺，鍵盤復原、重做、重開及離線輸出保留原有網格', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const card = hero(page)
  const layer = heroLayer(page)
  const group = visibility(page)
  const tablet = deviceBox(group, '平板')
  await layer.press('Enter')
  await styleTab(page).press('Enter')
  await expect(tablet).toBeChecked()
  await button(page, '平板').press('Enter')
  await tablet.press('Space')
  await expect(tablet).not.toBeChecked()
  await expect(tablet).toBeFocused()
  await expect(deviceBox(group, '桌面')).toBeChecked()
  await expect(deviceBox(group, '手機')).toBeChecked()
  await expect(card).toBeVisible()
  await expect(card).toHaveCSS('display', 'grid')
  await expect
    .poll(() => card.evaluate((el) => Number(getComputedStyle(el).opacity)))
    .toBeLessThan(1)
  await expect(layer).toContainText('平板')
  await expect(layer).toHaveAccessibleDescription(/隱藏於平板/)
  await screenshot(page, info, 'desktop')
  await button(page, '復原').press('Enter')
  await expect(tablet).toBeChecked()
  await expect(card).toHaveCSS('opacity', '1')
  await button(page, '重做').press('Enter')
  await expect(tablet).not.toBeChecked()
  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  await search.fill('活動標題')
  await search.press('Enter')
  await expect(deviceBox(group, '平板')).toBeChecked()
  await expect(group.getByRole('status')).toContainText(/上層.*平板/)
  await button(page, '預覽').press('Enter')
  await expect(card).toBeHidden()
  for (const device of ['手機', '桌面']) {
    await button(page, device).press('Enter')
    await expect(card).toHaveCSS('display', 'grid')
    await expect(card.getByRole('link', { name: '查看活動資訊' })).toBeVisible()
  }
  await button(page, '編輯').press('Enter')
  await button(page, '存檔').press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await layer.press('Enter')
  await styleTab(page).press('Enter')
  await expect(tablet).not.toBeChecked()
  await expect(deviceBox(group, '手機')).toBeChecked()

  const url = await downloadHtml(page, info)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(url)
    const exported = offline
      .locator('h1')
      .filter({ hasText: '秋日設計工作坊' })
      .locator('xpath=../..')
    const original = exported.getByRole('link', { name: '查看活動資訊' })
    const samples = []
    for (const [width, display] of [
      [480, 'grid'],
      [481, 'none'],
      [768, 'none'],
      [769, 'grid'],
    ] as const) {
      await offline.setViewportSize({ width, height: 812 })
      await expect(exported).toHaveCSS('display', display)
      await expect(offline.locator('#event-info')).toBeVisible()
      if (display === 'grid') {
        await expect(original).toHaveAttribute('href', '#event-info')
        await expect(original).toBeVisible()
      } else await expect(original).toBeHidden()
      const dimensions = await exported.evaluate((el) => ({
        width: el.getBoundingClientRect().width,
        columns: getComputedStyle(el).gridTemplateColumns,
      }))
      if (display === 'grid') {
        expect(dimensions.width).toBeGreaterThan(0)
        expect(dimensions.columns.split(' ')).toHaveLength(width === 480 ? 1 : 2)
      } else expect(dimensions.width).toBe(0)
      samples.push({ width, display, cardWidth: dimensions.width, columns: dimensions.columns })
    }
    const nested = await offline.evaluateHandle((src) => {
      const frame = document.createElement('iframe')
      frame.title = '分數寬度預覽'
      frame.style.cssText = 'height:1600px;border:0;'
      frame.src = src
      document.body.append(frame)
      return frame
    }, url)
    const content = offline.frameLocator('iframe[title="分數寬度預覽"]')
    const fractional = []
    for (const requested of [480.5, 768.5]) {
      await nested.evaluate((frame, width) => {
        frame.style.width = width + 'px'
      }, requested)
      expect(await nested.evaluate((frame) => frame.getBoundingClientRect().width)).toBe(requested)
      const measured = await content.locator('html').evaluate((el, width) => {
        const view = el.ownerDocument.defaultView!
        const matches = [Math.floor(width), width, Math.ceil(width)].filter(
          (candidate) => view.matchMedia('(width: ' + candidate + 'px)').matches,
        )
        return { matches, innerWidth: view.innerWidth }
      }, requested)
      expect(measured.matches).toHaveLength(1)
      const actual = measured.matches[0]!
      const display = actual > 480 && actual <= 768 ? 'none' : 'grid'
      await expect(content.locator('h1').locator('xpath=../..')).toHaveCSS('display', display)
      fractional.push({ requested, actual, display, innerWidth: measured.innerWidth })
    }
    await info.attach('offline-device-widths', {
      body: JSON.stringify({ integer: samples, fractional }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test.describe('375px 觸控', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('在手機關閉顯示後，從圖層找回主視覺、重新顯示並預覽', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const opener = button(page, '圖層／設定')
    const drawer = page.locator('[data-compact-panel="settings"]')
    const close = drawer.getByRole('button', { name: '關閉面板' })
    const card = hero(page)
    const group = visibility(page)
    const mobile = deviceBox(group, '手機')
    await opener.tap()
    await heroLayer(page).tap()
    await styleTab(page).tap()
    const targets375 = await measureDeviceOptions(group)
    await mobile.locator('xpath=ancestor::label[1]').tap()
    await expect(mobile).not.toBeChecked()
    await expect(card).toBeVisible()
    await screenshot(page, info, 'mobile')
    await page.setViewportSize({ width: 320, height: 812 })
    await expect(drawer).toBeVisible()
    const targets320 = await measureDeviceOptions(group)
    expect(await drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
    await screenshot(page, info, 'mobile-320')
    await page.setViewportSize({ width: 375, height: 812 })
    await info.attach('touch-target-sizes', {
      body: JSON.stringify({ targets375, targets320 }),
      contentType: 'application/json',
    })
    await close.tap()
    await button(page, '預覽').tap()
    await expect(card).toBeHidden()
    await expect(canvas(page).locator('#event-info')).toBeVisible()
    await button(page, '編輯').tap()
    await opener.tap()
    const search = drawer.getByRole('searchbox', { name: '搜尋圖層' })
    await search.fill('手機 隱藏')
    await drawer.locator('[data-layer-result="activity-hero"]').tap()
    await expect(card).toHaveAttribute('data-sigil-selected', '1')
    await styleTab(page).tap()
    await mobile.tap()
    await expect(mobile).toBeChecked()
    await close.tap()
    await button(page, '預覽').tap()
    await expect(card).toHaveCSS('display', 'grid')
    await expect(card.getByRole('link', { name: '查看活動資訊' })).toBeVisible()
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(375)
    expect(errors).toEqual([])
  })
})

test('英文嵌入版可同時隱藏桌面與手機，平板保留標題及其字級', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await query.fill('Workshop agenda')
  await query.press('Enter')
  const heading = canvas(page).locator('h1')
  const group = page.getByRole('group', { name: 'Device visibility', exact: true })
  await deviceBox(group, 'Desktop').press('Space')
  await deviceBox(group, 'Mobile').press('Space')
  await expect(deviceBox(group, 'Tablet')).toBeChecked()
  await expect(heading).toBeVisible()
  await expect(
    page.getByRole('treeitem', { name: 'Workshop agenda', exact: true }),
  ).toHaveAccessibleDescription('Hidden on Desktop, Mobile')
  await screenshot(page, info, 'english')
  await button(page, 'Preview').press('Enter')
  const device = (name: string) => page.locator('button[data-device="' + name + '"]')
  for (const name of ['desktop', 'mobile', 'tablet']) {
    await device(name).press('Enter')
    if (name === 'tablet') {
      await expect(heading).toBeVisible()
      await expect(heading).toHaveCSS('font-size', '24px')
    } else await expect(heading).toBeHidden()
  }
  await button(page, 'Back to editing').press('Enter')
  await expect(deviceBox(group, 'Desktop')).not.toBeChecked()
  await expect(deviceBox(group, 'Mobile')).not.toBeChecked()
  await page.setViewportSize({ width: 320, height: 812 })
  await expect(page.locator('.sigil-sdk-panels')).toHaveAttribute('data-compact', '')
  await page.getByRole('treeitem', { name: 'Page', exact: true }).press('Enter')
  const viewport = page.locator('.sigil-canvas-viewport')
  await viewport.scrollIntoViewIfNeeded()
  const bounds = (await viewport.boundingBox())!
  const pointer = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  await page.mouse.move(pointer.x, pointer.y)
  await page.mouse.wheel(1200, 0)
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft + el.clientWidth)).toBe(770)
  const scroll = await viewport.evaluate((el) => {
    const frame = el.querySelector('iframe')!
    const overlay = el.querySelector('.sigil-canvas-overlay')!
    const edge = el.getBoundingClientRect()
    return {
      viewport: el.clientWidth,
      scrollWidth: el.scrollWidth,
      offset: el.scrollLeft,
      frameWidth: frame.clientWidth,
      frameRight: frame.getBoundingClientRect().right,
      overlayRight: overlay.getBoundingClientRect().right,
      hitsOverlay: overlay.contains(
        el.ownerDocument.elementFromPoint(edge.right - 10, edge.top + edge.height / 2),
      ),
    }
  })
  expect(scroll.viewport).toBe(320)
  expect(scroll.frameWidth).toBe(768)
  expect(scroll.offset).toBeGreaterThan(0)
  expect(scroll.scrollWidth).toBe(770)
  expect(scroll.overlayRight).toBeGreaterThanOrEqual(scroll.frameRight)
  expect(scroll.hitsOverlay).toBe(true)
  await viewport.press('ArrowLeft')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(scroll.offset - 40)
  await viewport.press('ArrowRight')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(scroll.offset)
  const headingRect = (await heading.boundingBox())!
  const point = await viewport.evaluate((el, heading) => {
    const overlay = el.querySelector('.sigil-canvas-overlay')!
    const edge = el.getBoundingClientRect()
    const x = Math.min(edge.right, heading.x + heading.width) - 6
    const top = Math.ceil(Math.max(edge.top, heading.y)) + 2
    const bottom = Math.floor(Math.min(edge.bottom, heading.y + heading.height)) - 2
    // Locate the heading's exposed edge below or above the fixed preview controls.
    for (let y = bottom; y >= top; y--) {
      if (overlay.contains(el.ownerDocument.elementFromPoint(x, y))) return { x, y }
    }
    return null
  }, headingRect)
  expect(point).not.toBeNull()
  await page.mouse.click(point!.x, point!.y)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await page.mouse.wheel(-1200, 0)
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(0)
  await group.scrollIntoViewIfNeeded()
  const options = await measureDeviceOptions(group)
  await expect.poll(() => page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
  await info.attach('english-compact-width', {
    body: JSON.stringify({ options, scroll }),
    contentType: 'application/json',
  })
  await screenshot(page, info, 'english-320')
  expect(errors).toEqual([])
})

test('匯入含 !important 的排版，預覽與離線 HTML 在顯示時保有原本的 display 與 opacity', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  const doc = {
    version: 1,
    root: {
      id: 'schedule',
      type: 'section',
      children: [
        {
          id: 'room',
          type: 'text',
          content: '版畫教室',
          className: 'venue',
          attributes: { id: 'room', style: 'display: inline-grid !important; opacity: 0.75' },
          hiddenOn: ['tablet'],
        },
        {
          id: 'materials',
          type: 'text',
          content: '版畫用具',
          className: 'materials',
          attributes: { id: 'materials' },
          style: { display: 'flex' },
          hiddenOn: ['tablet'],
        },
        {
          id: 'times',
          type: 'text',
          content: '開課時間',
          attributes: { id: 'times' },
          style: { display: 'grid !important' },
          responsiveStyles: { mobile: { display: 'flex !important' } },
          hiddenOn: ['tablet'],
        },
      ],
    },
  }
  await page.evaluate((draft) => localStorage.setItem('sigil-demo', JSON.stringify(draft)), doc)
  await button(page, '讀 localStorage').click()
  const room = canvas(page).locator('#room')
  const times = canvas(page).locator('#times')
  const hostCss =
    '#room.venue.venue{display:block!important}#materials.materials.materials{display:block}'
  await addHostStyles(canvas(page).locator('head'), hostCss)
  const devices = [
    ['平板', 768, 'none', 'none'],
    ['手機', 480, 'inline-grid', 'flex'],
    ['桌面', 769, 'inline-grid', 'grid'],
  ] as const
  await button(page, '平板').press('Enter')
  await expect(room).toHaveCSS('display', 'inline-grid')
  await expect(room).toHaveCSS('opacity', '0.4')
  await expect(times).toHaveCSS('display', 'grid')
  await button(page, '預覽').press('Enter')
  for (const [device, , roomDisplay, timesDisplay] of devices) {
    await button(page, device).press('Enter')
    await expect(room).toHaveCSS('display', roomDisplay)
    await expect(times).toHaveCSS('display', timesDisplay)
    if (device !== '平板') await expect(room).toHaveCSS('opacity', '0.75')
  }
  await button(page, '編輯').press('Enter')
  const invalid = structuredClone(doc)
  invalid.root.children[0]!.hiddenOn = ['mobile', 'mobile']
  invalid.root.children[0]!.content = '重複裝置的文件'
  await page.evaluate((draft) => localStorage.setItem('sigil-demo', JSON.stringify(draft)), invalid)
  await button(page, '讀 localStorage').click()
  await expect(page.locator('#toolbar')).toContainText(/讀取失敗.*hiddenOn/)
  await expect(room).toHaveText('版畫教室')
  const url = await downloadHtml(page, info)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(url)
    await addHostStyles(offline.locator('head'), hostCss)
    for (const [, width, roomDisplay, timesDisplay] of devices) {
      await offline.setViewportSize({ width, height: 812 })
      await expect(offline.locator('#room')).toHaveCSS('display', roomDisplay)
      await expect(offline.locator('#times')).toHaveCSS('display', timesDisplay)
      await expect(offline.locator('#room')).toHaveCSS('opacity', '0.75')
      await expect(offline.locator('#materials')).toHaveCSS(
        'display',
        roomDisplay === 'none' ? 'none' : 'flex',
      )
    }
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})
