import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const originalColor = 'rgb(240, 233, 221)'
const paintedColor = 'rgb(130, 73, 56)'
const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫課程' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '18px', display: 'grid', gap: '12px' },
    children: [
      { id: 'heading', type: 'text', tagName: 'h1', content: '版畫課程' },
      {
        id: 'source',
        type: 'section',
        name: '早鳥票',
        attributes: { id: 'source' },
        style: {
          'box-sizing': 'border-box',
          width: '204px',
          padding: '14px',
          'background-color': '#1d3c70',
          color: '#fff',
          'border-radius': '18px',
          'box-shadow': '0 4px 10px #0004',
        },
        responsiveStyles: { mobile: { 'background-color': '#824938' } },
        children: [{ id: 'source-text', type: 'text', tagName: 'h2', content: '早鳥票' }],
      },
      ...(['morning', 'evening'] as const).map((id, index) => ({
        id,
        type: 'section',
        name: index ? '晚間場' : '上午場',
        attributes: { id },
        style: {
          'box-sizing': 'border-box',
          width: '154px',
          padding: '10px',
          'background-color': '#f0e9dd',
          'border-radius': '4px',
        },
        children: [
          {
            id: id + '-text',
            type: 'text',
            tagName: 'h2',
            content: index ? '晚間場' : '上午場',
          },
        ],
      })),
    ],
  },
}

test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

test('從畫布只刷外觀，預覽可還原，兩個元件一次套用及存檔', async ({ page, browser }, info) => {
  const key = 'style-brush-appearance'
  await seedEditorPage(page, key, draft)
  const button = (name: string, host: Locator | Page = page) =>
    host.getByRole('button', { name, exact: true })
  async function tool(name: string) {
    if (!(await button(name).isVisible())) await button('更多工具').tap()
    await button(name).tap()
  }
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const source = frame.locator('#source')
  const morning = frame.locator('#morning')
  const evening = frame.locator('#evening')
  const bar = page.getByRole('toolbar', { name: '元件操作' })
  const brush = button('以此元件刷樣式', bar)
  const panel = page.getByRole('region', { name: '畫布樣式刷' })
  const scope = panel.getByRole('combobox', { name: '樣式範圍' })
  const preview = button('預覽效果', panel)
  const apply = button('套用至 2 個元件', panel)

  async function pointAtCard(card: Locator) {
    await card.scrollIntoViewIfNeeded()
    const bounds = (await card.boundingBox())!
    await page.touchscreen.tap(bounds.x + 5, bounds.y + 16)
  }

  await pointAtCard(source)
  await expect(source).toHaveAttribute('data-sigil-selected', '1')
  await brush.tap()
  await expect(scope).toHaveValue('all')
  await expect(preview).toBeDisabled()
  await pointAtCard(morning)
  await pointAtCard(evening)
  await expect(apply).toBeEnabled()
  await expect(morning).toHaveCSS('background-color', originalColor)
  await preview.tap()
  await expect(preview).toHaveAttribute('aria-pressed', 'true')
  await expect(morning).toHaveCSS('background-color', paintedColor)
  await expect(morning).toHaveCSS('width', '204px')
  await scope.selectOption('appearance')
  for (const card of [morning, evening]) {
    await expect(card).toHaveCSS('background-color', paintedColor)
    await expect(card).toHaveCSS('width', '154px')
    await expect(card).toHaveCSS('box-shadow', /0px 4px 10px/)
  }
  await expect(apply).toBeEnabled()
  await expect(button('存檔')).toBeDisabled()
  const reviewToggle = button('已選元件', panel)
  await reviewToggle.tap()
  const review = panel.getByRole('list', { name: '已選元件' })
  await expect(review.getByRole('listitem')).toHaveCount(2)
  await review.getByRole('button', { name: /^定位 上午場/ }).tap()
  await expect(morning).toHaveAttribute('data-sigil-brush-located', '')
  await expect(morning).toBeInViewport()
  if (info.project.name === 'chromium')
    await info.attach('style-brush-review-mobile', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await review.getByRole('button', { name: /^移除 晚間場/ }).tap()
  await expect(review.getByRole('listitem')).toHaveCount(1)
  await expect(evening).toHaveCSS('background-color', originalColor)
  await expect(morning).toHaveCSS('background-color', paintedColor)
  await expect(button('套用至 1 個元件', panel)).toBeEnabled()
  const addMatching = button('加入 1 個同類', panel)
  if (info.project.name === 'chromium')
    await info.attach('style-brush-add-matching-mobile', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await addMatching.tap()
  await expect(review.getByRole('listitem')).toHaveCount(2)
  await expect(addMatching).toBeHidden()
  await reviewToggle.tap()
  await expect(evening).toHaveCSS('background-color', paintedColor)
  await preview.tap()
  await expect(preview).toHaveAttribute('aria-pressed', 'false')
  await expect(morning).toHaveCSS('background-color', originalColor)
  await expect(apply).toBeEnabled()
  await preview.tap()
  await expect(evening).toHaveCSS('background-color', paintedColor)
  await button('取消', panel).tap()
  await expect(brush).toBeFocused()
  for (const card of [morning, evening])
    await expect(card).toHaveCSS('background-color', originalColor)
  await expect(button('存檔')).toBeDisabled()

  await brush.tap()
  await scope.selectOption('appearance')
  await pointAtCard(morning)
  await reviewToggle.tap()
  await addMatching.tap()
  await reviewToggle.tap()
  await preview.tap()
  await apply.tap()
  for (const card of [morning, evening]) {
    await expect(card).toHaveCSS('background-color', paintedColor)
    await expect(card).toHaveCSS('width', '154px')
  }
  await tool('復原')
  for (const card of [morning, evening])
    await expect(card).toHaveCSS('background-color', originalColor)
  await tool('重做')
  const saving = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  await tool('存檔')
  expect((await saving).status()).toBe(200)
  const stored = (await page.request
    .get('/sigil/pages/' + key)
    .then((response) => response.json())) as { doc: SigilDoc }
  for (const id of ['morning', 'evening']) {
    expect(findNode(stored.doc.root, id)?.responsiveStyles?.mobile).toEqual({
      'background-color': '#824938',
      color: '#fff',
      'border-radius': '18px',
      'box-shadow': '0 4px 10px #0004',
    })
    expect(findNode(stored.doc.root, id)?.style?.width).toBe('154px')
  }
  await page.reload()
  await expect(morning).toHaveCSS('background-color', paintedColor)
  await tool('匯出')
  const dialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const downloading = page.waitForEvent('download')
  await button('下載 .html', dialog).tap()
  const file = info.outputPath('style-brush-appearance.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    viewport: { width: 480, height: 640 },
  })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    await expect(offline.locator('#morning')).toHaveCSS('background-color', paintedColor)
    await expect(offline.locator('#morning')).toHaveCSS('width', '154px')
    await offline.setViewportSize({ width: 481, height: 640 })
    await expect(offline.locator('#morning')).toHaveCSS('background-color', originalColor)
  } finally {
    await reader.close()
  }
})
