import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

const button = (panel: Locator, name: string) => panel.getByRole('button', { name, exact: true })

async function checkToolbar(panel: Locator) {
  const controls = panel.locator('.sigil-layer-search .sigil-layer-search-controls')
  const layout = await controls.evaluate((el) => {
    const buttons = [...el.querySelectorAll('button')]
      .map((button) => button.getBoundingClientRect())
      .filter(({ width }) => width > 0)
    return {
      fits: el.scrollWidth <= el.clientWidth,
      sameRow: buttons.every(
        ({ top, bottom }) => top < buttons[0]!.bottom && bottom > buttons[0]!.top,
      ),
      smallestTarget: Math.min(...buttons.map(({ width, height }) => Math.min(width, height))),
    }
  })
  expect(layout.fits).toBe(true)
  expect(layout.sameRow).toBe(true)
  expect(layout.smallestTarget).toBeGreaterThanOrEqual(24)
}

test.use({ viewport: { width: 1440, height: 900 } })

test('Studio 首屏保留圖層空間，快捷類型和進階篩選共用搜尋條件', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const panel = page.locator('.sigil-layer-browser')
  const tree = panel.getByRole('tree')
  const search = panel.getByRole('searchbox', { name: '搜尋圖層' })
  const text = button(panel, '篩選「文字」圖層')
  const image = button(panel, '篩選「圖片」圖層')
  const results = panel.locator('[data-layer-result]')
  await tree.getByRole('treeitem', { name: '活動資訊', exact: true }).press('Enter')
  await expect(button(panel, '篩選')).toHaveAttribute('aria-expanded', 'false')
  await expect
    .poll(async () => (await tree.boundingBox())!.height / (await panel.boundingBox())!.height)
    .toBeGreaterThan(0.65)
  await checkToolbar(panel)
  if (info.project.name === 'chromium')
    await panel.screenshot({ path: info.outputPath('studio-layers.png'), animations: 'disabled' })
  await search.fill('活動')
  await expect(results.first()).toBeInViewport({ ratio: 1 })
  const total = await results.count()
  await text.press('Enter')
  await expect(text).toBeFocused()
  await expect(text).toHaveAttribute('aria-pressed', 'true')
  await expect(results.filter({ hasText: '活動說明' }).first()).toBeVisible()
  await expect(image).toHaveAttribute('title', /\([1-9]\d*\)$/)
  await image.press('Space')
  await expect(text).toHaveAttribute('aria-pressed', 'false')
  await expect(results.first()).toContainText('活動圖片')
  await button(panel, '篩選 (1)').press('Enter')
  const kind = panel.getByRole('combobox', { name: '元件類型' })
  await expect(kind).toHaveValue('image')
  await kind.selectOption('text')
  await expect(text).toHaveAttribute('aria-pressed', 'true')
  await button(panel, '篩選 (1)').press('Escape')
  await text.press('Enter')
  await expect(results).toHaveCount(total)
  await expect(search).toHaveValue('活動')
  await expect(button(panel, '篩選')).toHaveAttribute('aria-expanded', 'false')
  expect(errors).toEqual([])
})

test('暗色 SDK 開啟圖層時不用先捲動，類型捷徑支援鍵盤、零結果和個別移除', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  const panel = page.locator('.sigil-sdk-layers')
  const search = panel.getByRole('searchbox', { name: 'Search layers' })
  const rows = panel.getByRole('treeitem')
  const link = button(panel, 'Filter by type “Link”')
  await expect(rows).toHaveCount(6)
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
  await expect(search).toBeInViewport({ ratio: 1 })
  expect(await panel.evaluate((el) => el.scrollTop)).toBe(0)
  await checkToolbar(panel)
  if (info.project.name === 'chromium')
    await panel.screenshot({ path: info.outputPath('sdk-layers.png'), animations: 'disabled' })
  await search.fill('session')
  await link.press('Enter')
  await expect(link).toHaveAttribute('aria-pressed', 'true')
  await expect(link).toHaveAttribute('title', 'Filter by type “Link” (0)')
  await expect(panel.getByText('No matching layers', { exact: true })).toBeVisible()
  await button(panel, 'Remove component type filter “Link”').press('Enter')
  await expect(button(panel, 'Filters')).toBeFocused()
  await expect(link).toHaveAttribute('aria-pressed', 'false')
  await expect(search).toHaveValue('session')
  await expect(panel.locator('[data-layer-result]')).toHaveCount(2)
  await link.press('Enter')
  await link.press('Escape')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
  expect(errors).toEqual([])
})
