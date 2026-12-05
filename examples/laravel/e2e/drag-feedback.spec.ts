import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

test.use({ viewport: { width: 1440, height: 850 }, contextOptions: { reducedMotion: 'reduce' } })

const doc: SigilDoc = {
  version: 1,
  meta: { title: '工房動線' },
  root: {
    id: 'page',
    type: 'section',
    tagName: 'main',
    style: { padding: '20px', 'max-width': '840px', margin: '0 auto' },
    children: [
      {
        id: 'entry',
        type: 'text',
        tagName: 'h2',
        content: '入場提醒',
        attributes: { id: 'arrival' },
        style: { padding: '14px 0' },
      },
      {
        id: 'protected',
        type: 'section',
        tagName: 'section',
        name: '工作人員專用',
        locked: true,
        style: { 'min-height': '98px', background: '#f1f5f9' },
      },
      {
        id: 'studio',
        type: 'section',
        tagName: 'section',
        name: '下午場',
        attributes: { id: 'afternoon' },
        style: { 'min-height': '150px', background: '#dbeafe' },
      },
      {
        id: 'jump',
        type: 'text',
        tagName: 'a',
        content: '閱讀入場提醒',
        attributes: { href: '#arrival' },
      },
    ],
  },
}

async function center(locator: Locator) {
  const bounds = (await locator.boundingBox())!
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
}

test('依拖曳提示把入場提醒放入下午場，存檔重開並保留成品頁內連結', async ({
  page,
  browser,
}, info) => {
  const key = 'drag-feedback-studio'
  await seedEditorPage(page, key, doc)
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const source = canvas.locator('#arrival')
  const studio = canvas.locator('#afternoon')
  const ghost = page.locator('.sigil-drag-feedback')
  const { x, y } = await center(source)
  await page.mouse.move(x, y)
  await page.mouse.down()
  const locked = await center(canvas.locator('[data-sigil-id="protected"]'))
  await page.mouse.move(locked.x, locked.y, { steps: 8 })
  await expect(ghost).toHaveText('入場提醒無法放在這裡')
  const target = await center(studio)
  await page.mouse.move(target.x, target.y, { steps: 8 })
  await expect(ghost).toHaveAttribute('data-placement', 'inside')
  await expect(ghost.locator('span')).toHaveText('放入「下午場」')
  if (info.project.name === 'chromium')
    await info.attach('studio-drag-feedback', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(ghost).toHaveCount(0)
  await expect(studio.locator(':scope > #arrival')).toHaveText('入場提醒')
  await expect(source).toHaveAttribute('data-sigil-id', 'entry')
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await undo.click()
  await expect(studio.locator(':scope > #arrival')).toHaveCount(0)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(studio.locator(':scope > #arrival')).toBeVisible()
  const saving = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  expect((await saving).status()).toBe(200)
  await page.reload()
  await expect(studio.locator(':scope > #arrival')).toHaveText('入場提醒')
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 .html', exact: true }).click()
  const path = info.outputPath('afternoon-studio.html')
  await (await downloading).saveAs(path)
  const context = await browser.newContext({ javaScriptEnabled: false })
  try {
    const reader = await context.newPage()
    await reader.goto(pathToFileURL(path).href)
    await context.setOffline(true)
    await expect(reader.locator('#afternoon > #arrival')).toHaveText('入場提醒')
    await reader.getByRole('link', { name: '閱讀入場提醒' }).click()
    await expect(reader).toHaveURL(/#arrival$/)
  } finally {
    await context.close()
  }
})

test.describe('手機拖曳', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('用工具列把手移動段落，存檔重開保留段落和頁內連結', async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'Real touch sequences require the Chromium CDP driver.')
    const key = 'touch-move-studio'
    await seedEditorPage(page, key, doc)
    const canvas = page.frameLocator('iframe[title="編輯畫布"]')
    const source = canvas.locator('#arrival')
    const studio = canvas.locator('#afternoon')
    const moved = studio.locator(':scope > #arrival')
    const sourcePoint = await center(source)
    await page.touchscreen.tap(sourcePoint.x, sourcePoint.y)
    const handle = page.getByRole('button', { name: '拖曳移動元件', exact: true })
    await expect(handle).toBeVisible()
    const ghost = page.locator('.sigil-drag-feedback')
    const session = await page.context().newCDPSession(page)
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [await center(handle)],
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [await center(studio)],
      })
      await expect(ghost).toHaveAttribute('data-placement', 'inside')
      await expect(ghost.locator('span')).toHaveText('放入「下午場」')
      await info.attach('studio-touch-drop', {
        contentType: 'image/png',
        body: await page.screenshot(),
      })
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } finally {
      await session.detach()
    }
    await expect(moved).toHaveText('入場提醒')
    await expect(moved).toHaveAttribute('data-sigil-selected', '1')
    await expect(ghost).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: '移動元件', exact: true })).toHaveCount(0)
    const save = page.getByRole('button', { name: '存檔', exact: true })
    if (!(await save.isVisible())) {
      await page.getByRole('button', { name: '更多工具', exact: true }).tap()
    }
    const saving = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
    )
    await save.tap()
    expect((await saving).status()).toBe(200)
    await page.reload()
    await expect(moved).toHaveAttribute('data-sigil-id', 'entry')
    await expect(canvas.getByRole('link', { name: '閱讀入場提醒' })).toHaveAttribute(
      'href',
      '#arrival',
    )
  })
})

test('從圖層樹拖入場次，存檔重開保留階層與錨點', async ({ page }, info) => {
  const key = 'drag-layer-studio'
  await seedEditorPage(page, key, doc)
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const source = row('entry').locator('.sigil-layer-label')
  const studio = row('studio')
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const moved = canvas.locator('#afternoon > #arrival')
  await expect(source).toBeInViewport()
  const start = await center(source)
  const target = await center(studio)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 7 })
  await expect(studio).toHaveAttribute('data-layer-drop', 'inside')
  const hint = page.locator('.sigil-drag-feedback')
  await expect(hint.locator('span')).toHaveText('放入「下午場」')
  if (info.project.name === 'chromium')
    await info.attach('studio-layer-drop', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(studio).toHaveAttribute('aria-expanded', 'true')
  await expect(row('entry')).toBeFocused()
  await expect(hint).toHaveCount(0)
  await expect(moved).toHaveAttribute('data-sigil-id', 'entry')
  const saving = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  expect((await saving).status()).toBe(200)
  await page.reload()
  await expect(moved).toHaveText('入場提醒')
  await expect(canvas.getByRole('link', { name: '閱讀入場提醒' })).toHaveAttribute(
    'href',
    '#arrival',
  )
})

test('在畫布和圖層樹之間搬移後，離線 HTML 保留原錨點', async ({ page, browser }, info) => {
  const key = 'drag-across-studio'
  await seedEditorPage(page, key, doc)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const source = frame.locator('#arrival')
  const hint = page.locator('.sigil-drag-feedback')
  const start = await center(source)
  const layer = await center(row('studio'))
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(layer.x, layer.y, { steps: 8 })
  await expect(row('studio')).toHaveAttribute('data-layer-drop', 'inside')
  await expect(hint.locator('span')).toHaveText('放入「下午場」')
  if (info.project.name === 'chromium')
    await info.attach('studio-canvas-to-layers', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(frame.locator('#afternoon > #arrival')).toHaveText('入場提醒')
  await expect(row('entry')).toBeFocused()

  const fromLayer = await center(row('entry').locator('.sigil-layer-label'))
  const link = frame.getByRole('link', { name: '閱讀入場提醒' })
  const box = (await link.boundingBox())!
  await page.mouse.move(fromLayer.x, fromLayer.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.85, { steps: 8 })
  await expect(hint.locator('span')).toHaveText('放在「閱讀入場提醒」之後')
  if (info.project.name === 'chromium')
    await info.attach('studio-layers-to-canvas', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(link.locator('+ #arrival')).toHaveAttribute('data-sigil-id', 'entry')
  await expect(hint).toHaveCount(0)

  const saving = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  expect((await saving).status()).toBe(200)
  await page.reload()
  await expect(link.locator('+ #arrival')).toHaveText('入場提醒')
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 .html', exact: true }).click()
  const path = info.outputPath('reordered-workshop.html')
  await (await downloading).saveAs(path)
  const readerContext = await browser.newContext({ javaScriptEnabled: false })
  try {
    await readerContext.route(/^https?:/, (route) => route.abort())
    const reader = await readerContext.newPage()
    await reader.goto(pathToFileURL(path).href)
    await readerContext.setOffline(true)
    const jump = reader.getByRole('link', { name: '閱讀入場提醒' })
    await expect(jump.locator('+ #arrival')).toHaveText('入場提醒')
    await jump.click()
    await expect(reader).toHaveURL(/#arrival$/)
  } finally {
    await readerContext.close()
  }
})

test('從區塊庫拖入下午場圖層，儲存後離線可展開問答', async ({ page, browser }, info) => {
  const key = 'block-to-layer-studio'
  await seedEditorPage(page, key, doc)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page
    .locator('.sigil-workspace-rail')
    .getByRole('button', { name: '新增區塊', exact: true })
    .click()
  await page.getByRole('searchbox', { name: '搜尋區塊', exact: true }).fill('折疊式 FAQ')
  const item = button('插入 折疊式 FAQ')
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const faq = frame.locator('#afternoon > [data-faq-accordion]')
  const source = await center(item)
  await page.mouse.move(source.x, source.y)
  await page.mouse.down()
  await page.mouse.move(source.x + 10, source.y)
  const dropPanel = page.locator('[data-block-drop-layers]')
  const row = dropPanel.getByRole('treeitem', { name: '下午場', exact: true })
  await expect(row).toBeVisible()
  const target = await center(row)
  await page.mouse.move(target.x, target.y, { steps: 12 })
  await expect(row).toHaveAttribute('data-layer-drop', 'inside')
  await expect(faq).toHaveCount(0)
  if (info.project.name === 'chromium')
    await info.attach('block-to-layer-landing', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(dropPanel).toHaveCount(0)
  await expect(faq).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.getByRole('treeitem', { name: '折疊式 FAQ', exact: true })).toBeFocused()
  const saving = page.waitForResponse(
    (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
  )
  await button('存檔').click()
  expect((await saving).status()).toBe(200)
  await page.reload()
  await expect(faq.locator(':scope > details').first()).toBeVisible()

  await button('匯出').click()
  const downloading = page.waitForEvent('download')
  await button('下載 .html').click()
  const path = info.outputPath('workshop-with-faq.html')
  await (await downloading).saveAs(path)
  const context = await browser.newContext({ javaScriptEnabled: false })
  try {
    await context.route(/^https?:/, (route) => route.abort())
    const reader = await context.newPage()
    await reader.goto(pathToFileURL(path).href)
    await context.setOffline(true)
    const first = reader.locator('#afternoon > [data-faq-accordion] > details').first()
    await expect(first).not.toHaveAttribute('open')
    await first.locator('summary').click()
    await expect(first).toHaveAttribute('open', '')
  } finally {
    await context.close()
  }
})
