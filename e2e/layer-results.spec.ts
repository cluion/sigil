import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { layerSearchActions, openLayerResultOptions, prepareDemo } from './demo-fixture'

const button = (panel: Locator, name: string) => panel.getByRole('button', { name, exact: true })
type EditorWindow = Window & { __sigil: SigilEditor }

async function seed(page: Page, size: number) {
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  await page.evaluate((count) => {
    const { engine } = (window as unknown as EditorWindow).__sigil
    engine.update(engine.getTree().id, {
      children: Array.from({ length: count }, (_, index) => ({
        id: 'card-' + index,
        name: 'Draft workshop ' + index,
        type: 'text',
        content: 'Book now',
        locked: index === 3,
      })),
    })
  }, size)
  const panel = page.locator('.sigil-layer-search')
  const search = panel.getByRole('searchbox', { name: 'Search layers' })
  await search.fill('workshop')
  const row = (index: number) => panel.locator('[data-layer-result="card-' + index + '"]')
  return {
    panel,
    search,
    row,
    toggle: button(panel, 'Choose batch layers'),
    status: panel.getByRole('status'),
  }
}

test('Studio 矮視窗先顯示結果，展開同層範圍後可用鍵盤回到操作列', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const panel = page.locator('.sigil-layer-browser')
  await panel.getByRole('treeitem', { name: '活動資訊', exact: true }).press('Enter')
  const search = panel.getByRole('searchbox', { name: '搜尋圖層' })
  await search.fill('活動')
  const group = button(panel, '同層範圍')
  const scope = panel.getByRole('combobox', { name: '選取範圍' })
  const rows = panel.locator('[data-layer-result]')
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await expect(scope).toBeHidden()
  await expect(rows.nth(2)).toBeInViewport({ ratio: 1 })
  const actions = panel.locator('.sigil-layer-search-actions')
  const bounds = await actions.boundingBox()
  expect(bounds!.height).toBeLessThanOrEqual(44)
  expect(await actions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  if (info.project.name === 'chromium')
    await panel.screenshot({ path: info.outputPath('studio-results.png') })
  await group.press('Enter')
  await expect(scope).toBeVisible()
  await group.press('Escape')
  await expect(group).toBeFocused()
  await expect(scope).toBeHidden()
  await button(panel, '勾選批次範圍').press('Enter')
  await expect(rows.first()).toBeDisabled()
  await search.press('Enter')
  await expect(rows.first()).toBeFocused()
  await rows.first().press('ArrowDown')
  await rows.nth(1).press('Space')
  await expect(rows.nth(1)).not.toBeChecked()
  await rows.nth(1).press('Escape')
  await expect(button(panel, '勾選批次範圍')).toBeFocused()
  await expect(rows.nth(1)).toHaveAccessibleDescription(/已從搜尋批次範圍排除/)
  await expect(search).toHaveValue('活動')
  expect(errors).toEqual([])
})

test('SDK 跨頁連選略過鎖定項目，批次改名只更新勾選項目且可一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const { panel, row, toggle, status } = await seed(page, 35)
  const batch = layerSearchActions(page, panel, (control) => control.press('Enter'))
  const read = () => page.evaluate(() => (window as unknown as EditorWindow).__sigil.toJSON())
  const before = await read()
  await toggle.press('Enter')
  await expect(status).toHaveText('Selected 34 of 34')
  await expect(row(3)).toBeDisabled()
  await expect(row(3)).not.toBeChecked()
  await button(panel, 'None').press('Enter')
  await expect(batch.trigger).toBeDisabled()
  await row(2).click()
  await row(5).click({ modifiers: ['Shift'] })
  await expect(status).toHaveText('Selected 3 of 34')
  await expect(row(3)).not.toBeChecked()
  await expect(row(4)).toBeChecked()
  await button(panel, 'Invert').press('Enter')
  await expect(status).toHaveText('Selected 31 of 34')
  await button(panel, 'None').press('Enter')
  await row(28).press('Space')
  await button(panel, 'Show more results').press('Enter')
  await expect(row(30)).toBeFocused()
  await row(30).press('Shift+Space')
  await expect(row(30)).toBeChecked()
  await expect(row(29)).toBeChecked()
  await expect(status).toHaveText('Selected 3 of 34')
  await expect(batch.trigger).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await page.locator('.sigil-sdk-layers').screenshot({ path: info.outputPath('sdk-choose.png') })
  expect(await read()).toEqual(before)
  await batch.choose('Rename matches (3)')
  const dialog = page.getByRole('dialog', { name: 'Rename matching layers' })
  await dialog.getByRole('textbox', { name: 'Find text' }).fill('Draft ')
  await expect(dialog.getByRole('status')).toHaveText('3 layer names will change.')
  await button(dialog, 'Apply names').press('Enter')
  await expect(dialog).toBeHidden()
  const next = await read()
  const changed = next.root.children!.filter(
    (node, index) => node.name !== before.root.children![index]!.name,
  )
  expect(changed.map(({ id }) => id)).toEqual(['card-28', 'card-29', 'card-30'])
  await page.evaluate(() => (window as unknown as EditorWindow).__sigil.engine.undo())
  expect(await read()).toEqual(before)
  expect(errors).toEqual([])
})

test.describe('320px 批次勾選', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })
  test('共用核對視窗的勾選，關閉工具保留範圍，換查詢則清除', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const { panel, search, row, toggle, status } = await seed(page, 7)
    const tap = (control: Locator) => control.tap()
    await openLayerResultOptions(panel, tap)
    await toggle.tap()
    await button(panel, 'None').tap()
    await button(panel, 'All').tap()
    await row(1).tap()
    await expect(status).toHaveText('Selected 5 of 6')
    await expect(row(1)).not.toBeChecked()
    for (const control of [toggle, button(panel, 'Invert'), row(1)]) {
      const size = await control.evaluate((el: HTMLElement) =>
        Math.min(el.offsetWidth, el.offsetHeight),
      )
      expect(size).toBeGreaterThanOrEqual(44)
    }
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('choose-320.png') })
    await button(panel, 'Review matches').tap()
    const review = page.getByRole('dialog', { name: 'Review matching layers' })
    await expect(
      review.getByRole('checkbox', { name: 'Draft workshop 1', exact: true }),
    ).not.toBeChecked()
    await review.getByRole('checkbox', { name: 'Draft workshop 4', exact: true }).tap()
    await button(review, 'Use selection').tap()
    await expect(row(4)).not.toBeChecked()
    await expect(status).toHaveText('Selected 4 of 6')
    await button(panel, 'Result actions').tap()
    await expect(panel.getByRole('checkbox')).toHaveCount(0)
    await expect(status).toContainText('Batch selection: 4 of 6')
    await expect(row(1)).toHaveAccessibleDescription(/Excluded from search batch/)
    await openLayerResultOptions(panel, tap)
    await toggle.tap()
    await expect(row(4)).not.toBeChecked()
    await search.fill('Draft')
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(status).not.toContainText('Batch selection')
    await toggle.tap()
    await expect(status).toHaveText('Selected 6 of 6')
    expect(errors).toEqual([])
  })
})
