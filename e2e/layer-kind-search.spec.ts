import { expect, test, type Page } from '@playwright/test'
import { createActivityDocument } from '../examples/laravel/resources/js/activity-template'
import { prepareDemo } from './demo-fixture'

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')

async function openWorkshop(page: Page) {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const cover = await canvas(page).getByRole('img').getAttribute('src')
  const draft = createActivityDocument('秋日設計工作坊', cover!)
  const [hero, info] = draft.root.children!
  info!.children = [
    { id: 'sign-heading', type: 'text', tagName: 'h2', content: '報名' },
    {
      id: 'sign-link',
      type: 'text',
      tagName: 'a',
      content: '報名',
      attributes: { href: '#event-info' },
    },
    { id: 'sign-button', type: 'button', tagName: 'button', content: '報名' },
  ]
  draft.root.children = [hero!, info!]
  await page.evaluate(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.reload()
  await expect(canvas(page).getByRole('heading', { name: '報名', exact: true })).toBeVisible()
  return errors
}

test('在同名的報名標題、連結與按鈕之間用鍵盤找到正確圖層', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openWorkshop(page)
  const panel = page.locator('.sigil-layer-search')
  const query = panel.getByRole('searchbox', { name: '搜尋圖層' })
  const kind = panel.getByRole('combobox', { name: '元件類型' })
  const rows = panel.locator('[data-layer-result]')
  await query.fill('報名')
  await expect(rows).toHaveCount(3)
  await expect(kind.locator('option[value="all"]')).toHaveText('全部類型 (3)')
  await expect(rows.locator('.sigil-layer-search-name')).toHaveText(['報名', '報名', '報名'])
  for (const [id, label] of [
    ['sign-heading', 'H2'],
    ['sign-link', '連結'],
    ['sign-button', '按鈕'],
  ] as const) {
    const row = panel.locator(`[data-layer-result="${id}"]`)
    await expect(row.locator('.sigil-layer-search-kind')).toContainText(label)
    await expect(row).toHaveAccessibleName(/報名/)
    await expect(row).toHaveAccessibleName(/活動資訊/)
    await expect(row).toHaveAccessibleName(new RegExp(label))
  }
  if (info.project.name === 'chromium') {
    const labels = await rows.evaluateAll((results) =>
      results.map((row) => ({
        id: row.getAttribute('data-layer-result'),
        accessibleName: row.getAttribute('aria-label'),
        visibleText: (row as HTMLElement).innerText,
      })),
    )
    await info.attach('same-name-results', {
      body: JSON.stringify(labels),
      contentType: 'application/json',
    })
    await info.attach('desktop-same-name', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }

  await kind.selectOption('heading')
  await expect(kind.locator('option[value="link"]')).toHaveText('連結 (1)')
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveAttribute('data-layer-result', 'sign-heading')
  await kind.selectOption('button')
  await expect(rows).toHaveAttribute('data-layer-result', 'sign-button')
  await kind.selectOption('link')
  await expect(rows).toHaveAttribute('data-layer-result', 'sign-link')
  await query.fill('#event-info')
  await expect(rows).toHaveCount(2)
  await expect(rows.last()).toHaveAccessibleName(/#event-info/)
  await query.fill('')
  await expect(rows.locator('.sigil-layer-search-name')).toHaveText(['主要行動', '報名'])
  await query.press('ArrowDown')
  await expect(rows.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(canvas(page).getByRole('link', { name: '報名', exact: true })).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await expect(
    page
      .getByRole('treeitem', { name: '報名', exact: true })
      .and(page.locator('[data-layer-id="sign-link"]')),
  ).toBeFocused()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })
  test('從同名結果開啟連結設定，返回圖層後保留類型、搜尋與焦點', async ({ page }, info) => {
    const errors = await openWorkshop(page)
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    const query = drawer.getByRole('searchbox', { name: '搜尋圖層' })
    const kind = drawer.getByRole('combobox', { name: '元件類型' })
    await query.fill('報名')
    await kind.selectOption('link')
    const link = drawer.locator('[data-layer-result="sign-link"]')
    await expect(link).toHaveAccessibleName(/連結/)
    await expect(link).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() => kind.evaluate((el) => el.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(44)
    await link.tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#event-info',
    )
    await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
    await expect(link).toBeFocused()
    await expect(kind).toHaveValue('link')
    await expect(query).toHaveValue('報名')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await info.attach('mobile-link-filter', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
    await expect(canvas(page).getByRole('link', { name: '報名', exact: true })).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test.describe('手機橫向圖層抽屜', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true })

  test('可捲過搜尋控制，用手指從樹狀清單和搜尋結果開啟元件', async ({ page }) => {
    const errors = await openWorkshop(page)
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    const tree = drawer.getByRole('tree', { name: '圖層', exact: true })
    for (const name of ['活動頁', '活動資訊']) {
      const branch = tree.getByRole('treeitem', { name, exact: true })
      if ((await branch.getAttribute('aria-expanded')) === 'false')
        await branch.getByRole('button', { name: '展開子圖層 · ' + name }).tap()
    }
    await tree.locator('[role=treeitem][data-layer-id="sign-link"]').tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#event-info',
    )

    await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
    await drawer.getByRole('searchbox', { name: '搜尋圖層' }).fill('報名')
    await drawer.getByRole('combobox', { name: '元件類型' }).selectOption('link')
    await drawer.locator('[data-layer-result="sign-link"]').tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#event-info',
    )
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('英文暗色 SDK 可只找標題、重設空結果並選取畫布元件', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const panel = page.locator('.sigil-sdk-layers .sigil-layer-search')
  const query = panel.getByRole('searchbox', { name: 'Search layers' })
  const kind = panel.getByRole('combobox', { name: 'Component type' })
  const result = panel.locator('[data-layer-result]')
  await expect(page.locator('.sigil-sdk')).toHaveClass(/sigil-theme-dark/)
  await kind.selectOption('link')
  await expect(panel.getByRole('status')).toHaveText('No matching layers')
  await expect(result).toHaveCount(0)
  await kind.press('h')
  await expect(kind).toHaveValue('heading')
  await expect(result).toHaveAttribute('data-layer-result', 'heading')
  await expect(result).toHaveAccessibleName(/Workshop agenda/)
  await expect(result).toHaveAccessibleName(/H1/)
  await expect(result.locator('.sigil-layer-search-kind')).toContainText('H1')
  if (info.project.name === 'chromium')
    await info.attach('sdk-dark-heading-filter', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await query.press('Escape')
  await expect(kind).toHaveValue('all')
  await expect(query).toBeFocused()
  await expect(page.getByRole('tree')).toBeVisible()
  await kind.selectOption('heading')
  await query.press('Enter')
  await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  expect(errors).toEqual([])
})
