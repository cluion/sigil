import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const first = '校對 A'
const second = '校對 B'
const phrase = '館內集合'
const prefix = 'sigil-demo-activity-page-v1:'
const selected = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator(`[data-sigil-id="${id}"]`)

async function seedReviewDrafts(page: Page) {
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
}

async function openReview(page: Page, use: (control: Locator) => Promise<void>) {
  await seedReviewDrafts(page)
  await page.goto('/activity/?draft=' + encodeURIComponent(first))
  await expect(page.locator('#workspace-title')).toHaveText(first)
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

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 快速核對' : '鍵盤快速核對', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 820 }, hasTouch: touch })

    test('從快速切換的指定文字開始逐筆核對，沿用目前搜尋範圍', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await seedReviewDrafts(page)
      await page.goto('/activity/')
      await page.evaluate(
        ({ prefix, first, second }) => {
          sessionStorage.setItem(
            'sigil-demo-activity-navigation-v1',
            JSON.stringify({
              view: 'pinned',
              group: '原本的分組',
              recent: ['sigil-demo-activity-v1', prefix + first, prefix + second],
            }),
          )
        },
        { prefix, first, second },
      )

      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const switcher = page.getByRole('dialog', { name: '快速切換草稿', exact: true })
      await use(page.getByRole('button', { name: '快速切換草稿', exact: true }))
      const action = switcher.getByRole('button', { name: '逐筆核對', exact: true })
      await expect(action).toBeHidden()
      const content = switcher.getByRole('checkbox', { name: '搜尋頁面文字' })
      if (touch) await content.tap()
      else await content.press('Space')
      await use(switcher.getByRole('button', { name: '最近開啟', exact: true }))
      const search = switcher.getByRole('combobox', { name: '搜尋草稿中的頁面文字' })
      await search.fill(phrase)
      await expect(switcher.getByRole('option')).toHaveCount(3)
      await expect(switcher.getByRole('option', { name: '校對 C', exact: true })).toHaveCount(0)
      await use(action)
      await expect(action).toHaveAttribute('aria-pressed', 'true')
      const secondHit = switcher.getByRole('option', { name: `${first} · 第二段`, exact: true })
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(touch ? 'switcher-review-320.png' : 'switcher-review-desktop.png'),
        })
      if (touch) await use(secondHit)
      else {
        await expect(search).toBeFocused()
        await search.press('ArrowDown')
        await expect(secondHit).toHaveAttribute('aria-selected', 'true')
        await search.press('Enter')
      }
      const review = page.getByRole('region', { name: '核對草稿文字' })
      const position = review.locator('#draft-search-review-count')
      await expect(page.locator('#workspace-title')).toHaveText(first)
      await expect(position).toHaveText('第 2 處，共 3 處')
      await expect(selected(page, 'second-result')).toHaveAttribute('data-sigil-selected', '1')
      const next = review.getByRole('button', { name: '下一處', exact: true })
      const previous = review.getByRole('button', { name: '上一處', exact: true })
      await expect(next).toBeEnabled()
      await use(next)
      await expect(page.locator('#workspace-title')).toHaveText(second)
      await expect(position).toHaveText('第 3 處，共 3 處')
      await expect(next).toBeDisabled()
      const mobileMatch = selected(page, 'mobile-result')
      await expect(mobileMatch).toHaveAttribute('data-sigil-selected', '1')
      await expect(mobileMatch).toBeVisible()
      await expect(review.getByText('手機版', { exact: true })).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('switcher-review-progress-320.png') })
      await page.reload()
      await expect(position).toHaveText('第 3 處，共 3 處')
      await use(previous)
      await expect(page.locator('#workspace-title')).toHaveText(first)
      await expect(position).toHaveText('第 2 處，共 3 處')
      await expect(selected(page, 'second-result')).toHaveAttribute('data-sigil-selected', '1')

      await use(review.getByRole('button', { name: '回到搜尋', exact: true }))
      const nav = page.getByRole('navigation', { name: '本機草稿' })
      const draftSearch = nav.getByRole('searchbox', { name: '搜尋草稿' })
      await expect(draftSearch).toBeFocused()
      await expect(draftSearch).toHaveValue(phrase)
      await expect(nav.getByRole('button', { name: '最近開啟', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(nav.getByRole('button', { name: '定位上次結果', exact: true })).toBeVisible()
      await expect(nav.getByRole('link', { name: '校對 C', exact: true })).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('完成並繼續會跳過已核對文字，改文、返回和重開時正確更新進度', async ({
      page,
      context,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const { review, previous, next, nav } = await openReview(page, use)
      const progress = review.locator('#draft-search-review-progress')
      const complete = review.getByRole('button', { name: '完成並繼續', exact: true })
      const finishHere = review.getByRole('button', { name: '完成這一處', exact: true })
      const reopen = review.getByRole('button', { name: '改回待核對', exact: true })
      await expect(progress).toHaveText('已核對 0／3')
      await use(next)
      await expect(selected(page, 'second-result')).toHaveAttribute('data-sigil-selected', '1')
      await use(complete)
      await expect(page.locator('#workspace-title')).toHaveText(second)
      await expect(progress).toHaveText('已核對 1／3')

      await use(previous)
      await expect(selected(page, 'second-result')).toHaveAttribute('data-sigil-selected', '1')
      await expect(reopen).toBeEnabled()
      await use(previous)
      await expect(selected(page, 'first-result')).toHaveAttribute('data-sigil-selected', '1')
      await use(complete)
      await expect(page.locator('#workspace-title')).toHaveText(second)
      await expect(selected(page, 'mobile-result')).toHaveAttribute('data-sigil-selected', '1')
      await expect(progress).toHaveText('已核對 2／3')

      if (touch) {
        const positions = await Promise.all(
          [previous, next, finishHere].map((control) => control.boundingBox()),
        )
        expect(positions.every((box) => box && Math.abs(box.y - positions[0]!.y) < 1)).toBe(true)
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('draft-checklist-320.png') })
      }
      await use(finishHere)
      await expect(progress).toHaveText('已核對 3／3')
      await page.reload()
      await expect(progress).toHaveText('已核對 3／3')
      await expect(reopen).toBeEnabled()

      await use(review.getByRole('button', { name: '回到搜尋', exact: true }))
      await use(nav.getByRole('button', { name: '逐筆核對', exact: true }))
      await expect(nav).toBeHidden()
      await expect(progress).toHaveText('已核對 3／3')
      const other = await context.newPage()
      const otherErrors = await prepareDemo(other)
      await other.goto('/activity/?draft=' + encodeURIComponent(first))
      await other.evaluate(
        ({ key, phrase }) => {
          const saved: SigilDoc = JSON.parse(localStorage.getItem(key)!)
          saved.root.children![0]!.content = phrase + '（請改走北門）'
          localStorage.setItem(key, JSON.stringify(saved))
        },
        { key: prefix + first, phrase },
      )
      await expect(progress).toHaveText('已核對 2／3')
      await other.close()

      await use(reopen)
      await expect(progress).toHaveText('已核對 1／3')
      await use(complete)
      await expect(page.locator('#workspace-title')).toHaveText(first)
      await expect(selected(page, 'first-result')).toHaveText(phrase + '（請改走北門）')
      await expect(selected(page, 'first-result')).toHaveAttribute('data-sigil-selected', '1')
      await expect(progress).toHaveText('已核對 2／3')
      await use(finishHere)
      await expect(progress).toHaveText('已核對 3／3')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        touch ? 320 : 1360,
      )
      expect(errors).toEqual([])
      expect(otherErrors).toEqual([])
    })
  })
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
