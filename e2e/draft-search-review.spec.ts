import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const first = '校對 A'
const second = '校對 B'
const phrase = '館內集合'
const prefix = 'sigil-demo-activity-page-v1:'
const selected = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator(`[data-sigil-id="${id}"]`)

async function openReview(page: Page, use: (control: Locator) => Promise<void>) {
  await page.addInitScript(
    ({ first, second, phrase, prefix }) => {
      const drafts: Array<[string, ComponentNode[]]> = [
        [
          first,
          [
            { id: 'first-result', type: 'text', name: '第一段', content: phrase + '（上午）' },
            { id: 'second-result', type: 'text', name: '第二段', content: phrase + '（下午）' },
          ],
        ],
        [
          second,
          [
            {
              id: 'mobile-result',
              type: 'text',
              name: '手機告示',
              content: phrase + '（手機）',
              hiddenOn: ['desktop', 'tablet'],
            },
          ],
        ],
        ['校對 C', [{ id: 'other-result', type: 'text', content: phrase + '（未釘選）' }]],
      ]
      for (const [index, [name, children]] of drafts.entries()) {
        const key = prefix + name
        if (localStorage.getItem(key) !== null) continue
        const doc: SigilDoc = { version: 1, root: { id: 'root', type: 'section', children } }
        localStorage.setItem(key, JSON.stringify(doc))
        if (index < 2) localStorage.setItem('sigil-demo-activity-pin-v1:' + key, '1')
      }
    },
    { first, second, phrase, prefix },
  )
  await page.goto('/activity/?draft=' + encodeURIComponent(first))
  const menu = page.locator('.host-options > summary')
  await menu.press('ArrowDown')
  const nav = page.getByRole('navigation', { name: '本機草稿' })
  await nav.getByRole('combobox', { name: '搜尋欄位' }).selectOption('content')
  await use(nav.getByRole('button', { name: '已釘選', exact: true }))
  const search = nav.getByRole('searchbox', { name: '搜尋草稿' })
  await search.fill(phrase)
  const start = nav.getByRole('button', { name: '逐筆核對', exact: true })
  await expect(start).toBeVisible()
  await use(start)
  const review = page.getByRole('region', { name: '核對草稿文字' })
  const previous = review.getByRole('button', { name: '上一處', exact: true })
  const next = review.getByRole('button', { name: '下一處', exact: true })
  const position = review.locator('#draft-search-review-count')
  await expect(nav).toBeHidden()
  await expect(position).toHaveText('第 1 處，共 3 處')
  await expect(previous).toBeDisabled()
  await expect(selected(page, 'first-result')).toHaveAttribute('data-sigil-selected', '1')
  return { review, previous, next, position, search, menu, nav }
}

test('逐筆核對可接續已改掉的命中，跨草稿儲存並跳到對應裝置', async ({ page }, info) => {
  await page.setViewportSize({ width: 1360, height: 820 })
  const errors = await prepareDemo(page)
  const { review, previous, next, position, search, nav } = await openReview(page, (control) =>
    control.press('Enter'),
  )
  const revised = '改至大廳集合'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(revised)
  await expect(position).toHaveText('這處已不符合，還有 2 處')
  await next.press('Enter')
  await expect(selected(page, 'second-result')).toHaveAttribute('data-sigil-selected', '1')
  await expect(position).toHaveText('第 1 處，共 2 處')
  await expect(previous).toBeDisabled()
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await next.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(second)
  await expect(position).toHaveText('第 2 處，共 2 處')
  await expect(next).toBeDisabled()
  await expect(selected(page, 'mobile-result')).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.locator('[data-device="mobile"][aria-pressed="true"]')).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), prefix + first)).toContain(revised)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('cross-draft-review-desktop.png') })

  await review.getByRole('button', { name: '回到搜尋' }).press('Enter')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue(phrase)
  await expect(nav.getByRole('button', { name: '已釘選' })).toHaveAttribute('aria-pressed', 'true')
  await expect(nav.getByRole('link', { name: '校對 C', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('button', { name: '定位上次結果' })).toBeVisible()
  await page.reload()
  await expect(position).toHaveText('第 2 處，共 2 處')
  await expect(selected(page, 'mobile-result')).toHaveAttribute('data-sigil-selected', '1')
  await previous.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(first)
  await expect(selected(page, 'second-result')).toHaveAttribute('data-sigil-selected', '1')
  await expect(position).toHaveText('第 1 處，共 2 處')
  expect(errors).toEqual([])
})

test('逐筆核對遇到存檔衝突時留在原草稿', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 820 })
  const errors = await prepareDemo(page)
  const { review, next, position } = await openReview(page, (control) => control.press('Enter'))
  await next.press('Enter')
  await expect(position).toHaveText('第 2 處，共 3 處')
  const title = phrase + '（新增標示）'
  const content = page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
  await content.fill(title)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.evaluate(
    (key) => localStorage.setItem(key, localStorage.getItem(key)! + ' '),
    prefix + first,
  )
  await expect(next).toBeEnabled()
  await next.press('Enter')
  await expect(review.locator('#draft-search-review-notice')).toContainText('目前草稿未能儲存')
  await expect(page.locator('#workspace-title')).toHaveText(first)
  await expect(page.getByRole('button', { name: '另存目前修改' })).toBeVisible()
  await expect(content).toHaveValue(title)
  await expect(next).toBeEnabled()
  expect(errors).toEqual([])
})

test('逐筆核對會略過其他分頁已改掉的文字', async ({ page, context }) => {
  await page.setViewportSize({ width: 1360, height: 820 })
  const errors = await prepareDemo(page)
  const { next, position } = await openReview(page, (control) => control.press('Enter'))
  await next.press('Enter')
  await expect(position).toHaveText('第 2 處，共 3 處')
  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  await other.goto('/activity/?draft=' + encodeURIComponent(second))
  await other.evaluate((key) => {
    const saved: SigilDoc = JSON.parse(localStorage.getItem(key)!)
    saved.root.children![0]!.content = '已換成其他文字'
    localStorage.setItem(key, JSON.stringify(saved))
  }, prefix + second)
  await expect(position).toHaveText('第 2 處，共 2 處')
  await expect(next).toBeDisabled()
  await expect(page.locator('#workspace-title')).toHaveText(first)
  expect(errors).toEqual([])
  expect(otherErrors).toEqual([])
})

test.describe('320 px 觸控核對', () => {
  test.use({ viewport: { width: 320, height: 756 }, hasTouch: true })

  test('可在窄畫面跨頁定位，結束後保留查詢', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const { review, next, position, search } = await openReview(page, (control) => control.tap())
    await next.tap()
    await expect(position).toHaveText('第 2 處，共 3 處')
    await next.tap()
    await expect(position).toHaveText('第 3 處，共 3 處')
    await expect(page.locator('#workspace-title')).toHaveText(second)
    await expect(selected(page, 'mobile-result')).toHaveAttribute('data-sigil-selected', '1')
    const finish = review.getByRole('button', { name: '結束核對' })
    await expect(finish).toBeInViewport({ ratio: 1 })
    expect((await finish.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('cross-draft-review-320.png') })

    await finish.tap()
    await expect(review).toBeHidden()
    await page.reload()
    await expect(review).toBeHidden()
    await page.locator('.host-options > summary').press('ArrowDown')
    await expect(search).toHaveValue(phrase)
    expect(errors).toEqual([])
  })
})
