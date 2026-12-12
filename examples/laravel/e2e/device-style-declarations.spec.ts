import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '工作坊報到說明'
const draft: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'heading',
        type: 'text',
        tagName: 'h1',
        content: title,
        style: { padding: '12px 20px', 'min-height': '36px' },
        responsiveStyles: {
          tablet: { padding: '16px', 'min-height': '50px' },
          mobile: { 'padding-bottom': '31px', 'min-height': '70px', 'border-radius': '14px' },
        },
      },
    ],
  },
}

test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })

function mobileInspector(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const heading = frame.getByRole('heading', { name: title, exact: true })
  const panel = page.locator('[data-compact-panel="settings"]')
  const declarations = panel.locator('.sigil-device-declarations')
  const summary = declarations.locator('summary')
  async function tapTool(name: string) {
    if (!(await button(name).isVisible())) await button('更多工具').tap()
    await button(name).tap()
  }
  async function openStyles() {
    await button('圖層／設定').tap()
    const tree = panel.getByRole('tree', { name: '圖層' })
    const item = tree.getByRole('treeitem', { name: title, exact: true })
    await item.locator('.sigil-layer-label').tap()
    await panel.getByRole('tab', { name: '樣式', exact: true }).tap()
  }
  return { heading, panel, declarations, summary, tapTool, openStyles }
}

async function boxSize(el: Locator) {
  const { width, height } = (await el.boundingBox())!
  return Number(Math.min(width, height).toFixed(2))
}

test('手機批次清除兩筆覆寫，復原與 Laravel 存檔保留裝置樣式', async ({ page }, info) => {
  const key = `batch-device-declarations-${info.repeatEachIndex}`
  await seedEditorPage(page, key, draft)
  const { heading, panel, declarations, summary, tapTool, openStyles } = mobileInspector(page)
  await openStyles()
  await expect(summary).toHaveText(/手機覆寫\s*3/)
  await summary.tap()
  const batch = declarations.getByRole('button', { name: '批次移除', exact: true })
  await batch.tap()
  const dialog = page.getByRole('dialog', { name: '批次移除樣式宣告' })
  const checkbox = (property: string) =>
    dialog.getByRole('checkbox', { name: new RegExp(property) })
  const apply = dialog.getByRole('button', { name: '移除所選', exact: true })
  await expect(dialog).toContainText(`${title} · 手機覆寫`)
  await expect(apply).toBeDisabled()
  await checkbox('padding-bottom').locator('..').tap()
  await checkbox('min-height').locator('..').tap()
  await expect(dialog.getByRole('status')).toHaveText('已選 2 項')
  await expect(apply).toBeInViewport({ ratio: 1 })
  expect(await boxSize(apply)).toBeGreaterThanOrEqual(44)
  expect(await boxSize(checkbox('min-height').locator('..'))).toBeGreaterThanOrEqual(44)
  await expect(heading).toHaveCSS('padding-bottom', '31px')
  if (info.project.name === 'chromium')
    await info.attach('touch-remove-selected-declarations', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })

  await apply.tap()
  await expect(dialog).toBeHidden()
  await expect(summary).toBeFocused()
  await expect(summary).toHaveText(/手機覆寫\s*1/)
  await expect(heading).toHaveCSS('padding-bottom', '16px')
  await expect(heading).toHaveCSS('min-height', '50px')
  await expect(heading).toHaveCSS('border-radius', '14px')
  await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
  await tapTool('復原')
  await expect(heading).toHaveCSS('padding-bottom', '31px')
  await expect(heading).toHaveCSS('min-height', '70px')
  await tapTool('重做')
  const save = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await tapTool('存檔')
  expect((await save).status()).toBe(200)
  await page.reload()
  await expect(heading).toHaveCSS('padding-bottom', '16px')
  await expect(heading).toHaveCSS('min-height', '50px')
  await expect(heading).toHaveCSS('border-radius', '14px')
})

test('從手機跨裝置移除兩筆指定覆寫，Laravel 重開後保持其餘樣式', async ({ page }, info) => {
  const key = `remove-cross-device-overrides-${info.repeatEachIndex}`
  await seedEditorPage(page, key, draft)
  const { heading, panel, declarations, summary, tapTool, openStyles } = mobileInspector(page)
  await openStyles()
  await summary.tap()
  await declarations.getByRole('button', { name: '對照裝置宣告', exact: true }).tap()
  const dialog = page.locator('dialog.sigil-declaration-comparison')
  await dialog.getByRole('button', { name: '批次移除覆寫', exact: true }).tap()
  const search = dialog.getByRole('searchbox', { name: '搜尋覆寫', exact: true })
  const review = dialog.getByRole('button', { name: '核對要移除的覆寫', exact: true })
  const remove = dialog.getByRole('button', { name: '移除所選', exact: true })
  await search.fill('min-height')
  const tablet = dialog.getByRole('checkbox', { name: /min-height.*平板.*50px/ }).locator('..')
  expect(await boxSize(tablet)).toBeGreaterThanOrEqual(44)
  await tablet.tap()
  await search.fill('下方內距')
  await dialog
    .getByRole('checkbox', { name: /padding-bottom.*手機.*31px/ })
    .locator('..')
    .tap()
  await expect(dialog.getByRole('status')).toHaveText('已選 2 項')
  await review.tap()
  await expect(dialog).toHaveAccessibleName('核對要移除的覆寫')
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByRole('listitem').filter({ hasText: '平板' })).toContainText('50px')
  await expect(dialog.getByRole('listitem').filter({ hasText: '手機' })).toContainText('31px')
  await expect(remove).toBeInViewport({ ratio: 1 })
  expect(await boxSize(remove)).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await info.attach('touch-review-device-override-removal', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await dialog.getByRole('button', { name: '修改勾選', exact: true }).tap()
  await expect(search).toHaveValue('下方內距')
  await expect(dialog.getByRole('status')).toHaveText('已選 2 項')
  await review.tap()
  await remove.tap()
  await expect(dialog).toHaveAccessibleName('裝置宣告對照')
  await expect(dialog.getByRole('status')).toHaveText('已移除 2 項覆寫，可一次復原。')
  await dialog.getByRole('button', { name: '關閉', exact: true }).tap()
  await expect(summary).toHaveText(/手機覆寫\s*2/)
  await expect(heading).toHaveCSS('min-height', '70px')
  await expect(heading).toHaveCSS('padding-bottom', '16px')
  await expect(heading).toHaveCSS('border-radius', '14px')
  await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
  const save = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await tapTool('存檔')
  expect((await save).status()).toBe(200)
  await page.reload()
  await expect(heading).toHaveCSS('min-height', '70px')
  await expect(heading).toHaveCSS('padding-bottom', '16px')
  await expect(heading).toHaveCSS('border-radius', '14px')
  await tapTool('平板')
  await expect(heading).toHaveCSS('min-height', '36px')
  await expect(heading).toHaveCSS('padding-bottom', '16px')
})

test('手機比對宣告後直接定位平板與手機欄位，可修改並存檔重開', async ({ page }, info) => {
  const key = `compare-device-declarations-${info.repeatEachIndex}`
  await seedEditorPage(page, key, draft)
  const { heading, panel, declarations, summary, tapTool, openStyles } = mobileInspector(page)
  await openStyles()
  await summary.tap()
  const compare = declarations.getByRole('button', { name: '對照裝置宣告', exact: true })
  await compare.tap()
  const dialog = page.getByRole('dialog', { name: '裝置宣告對照', exact: true })
  const search = dialog.getByRole('searchbox', { name: '搜尋屬性或宣告值', exact: true })
  const list = dialog.getByRole('list', { name: '裝置宣告對照', exact: true })
  const minHeight = list.getByRole('listitem').filter({ hasText: 'min-height' })
  await expect(dialog.getByRole('heading', { name: '裝置宣告對照' })).toBeFocused()
  await expect(minHeight).toContainText('36px')
  await expect(minHeight).toContainText('50px')
  await expect(minHeight).toContainText('70px')
  const tablet = minHeight.getByRole('button', { name: /50px.*定位平板的 min-height/ })
  await search.fill('50px')
  await expect(dialog.getByRole('status')).toHaveText('1 個屬性')
  expect(await boxSize(tablet)).toBeGreaterThanOrEqual(44)
  await expect(dialog.getByRole('button', { name: '關閉', exact: true })).toBeInViewport({
    ratio: 1,
  })
  if (info.project.name === 'chromium')
    await info.attach('touch-device-declaration-comparison', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await tablet.tap()
  await expect(dialog).toBeHidden()
  await expect(summary).toHaveText(/平板覆寫\s*2/)
  await expect(declarations.locator('li[data-declaration="min-height"]')).toBeFocused()
  await expect(heading).toHaveCSS('min-height', '50px')

  await compare.tap()
  await search.fill('下方內距')
  await expect(dialog.getByRole('status')).toHaveText('1 個屬性')
  const overrides = dialog.getByRole('checkbox', { name: '只看平板或手機覆寫', exact: true })
  await overrides.locator('..').tap()
  await search.fill('31px')
  await list.getByRole('button', { name: /31px.*定位手機的 padding-bottom/ }).tap()
  const bottom = panel.getByLabel('下方內距', { exact: true })
  await expect(bottom).toBeFocused()
  await bottom.fill('33px')
  await bottom.press('Enter')
  await expect(heading).toHaveCSS('padding-bottom', '33px')
  const resume = panel.getByRole('button', { name: '返回宣告對照', exact: true })
  await expect(resume).toBeInViewport({ ratio: 1 })
  expect(await boxSize(resume)).toBeGreaterThanOrEqual(44)
  await resume.tap()
  await expect(panel.locator('.sigil-return-declaration-comparison')).toHaveCSS(
    'visibility',
    'hidden',
  )
  await expect(search).toHaveValue('31px')
  await expect(overrides).toBeChecked()
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list.getByRole('button', { name: /33px.*定位手機的 padding-bottom/ })).toBeFocused()
  await expect(list.getByText('手機從 31px 改為 33px')).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('touch-return-to-declaration-comparison', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await dialog.getByRole('button', { name: '關閉', exact: true }).tap()
  await expect(resume).toBeFocused()
  await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
  const save = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await tapTool('存檔')
  expect((await save).status()).toBe(200)
  await page.reload()
  await expect(heading).toHaveCSS('padding-bottom', '33px')
  await tapTool('平板')
  await expect(heading).toHaveCSS('padding-bottom', '16px')
})

test('在手機畫布核對並複製指定宣告到平板，存檔重開仍保留兩層', async ({ page }, info) => {
  const key = `copy-device-declarations-${info.repeatEachIndex}`
  await seedEditorPage(page, key, draft)
  const { heading, panel, declarations, summary, tapTool, openStyles } = mobileInspector(page)
  await openStyles()
  await expect(summary).toHaveText(/手機覆寫\s*3/)
  await summary.tap()
  const copy = declarations.getByRole('button', { name: '複製到其他裝置', exact: true })
  await copy.tap()
  const dialog = page.getByRole('dialog', { name: '複製樣式宣告', exact: true })
  const destination = dialog.getByRole('combobox', { name: '目標裝置', exact: true })
  const css = (property: string) =>
    dialog.getByRole('checkbox', { name: new RegExp(`^${property} `) })
  const apply = dialog.getByRole('button', { name: '複製所選', exact: true })
  await expect(destination).toHaveValue('tablet')
  await expect(dialog).toContainText('目標目前值 → 寫入值')
  await expect(css('min-height')).toHaveAccessibleName(/50px.*70px/)
  await expect(css('border-radius')).toHaveAccessibleName(/未設定.*14px/)
  await css('padding-bottom').locator('..').tap()
  await css('border-radius').locator('..').tap()
  await expect(dialog.getByRole('status')).toHaveText('已選 2 項')
  await expect(apply).toBeInViewport({ ratio: 1 })
  expect(await boxSize(destination)).toBeGreaterThanOrEqual(44)
  expect(await boxSize(apply)).toBeGreaterThanOrEqual(44)
  expect(await boxSize(css('border-radius').locator('..'))).toBeGreaterThanOrEqual(44)
  if (info.project.name === 'chromium')
    await info.attach('touch-copy-device-declarations', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })

  await apply.tap()
  await expect(dialog).toBeHidden()
  await expect(copy).toBeFocused()
  await expect(declarations.getByRole('status')).toHaveText('已將宣告複製到平板。')
  await expect(summary).toHaveText(/手機覆寫\s*3/)
  await expect(heading).toHaveCSS('min-height', '70px')
  await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
  const save = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await tapTool('存檔')
  expect((await save).status()).toBe(200)
  await page.reload()
  await expect(heading).toHaveCSS('min-height', '70px')
  await expect(heading).toHaveCSS('padding-bottom', '31px')
  await tapTool('平板')
  await expect(heading).toHaveCSS('padding-bottom', '31px')
  await expect(heading).toHaveCSS('min-height', '50px')
  await expect(heading).toHaveCSS('border-radius', '14px')
})
