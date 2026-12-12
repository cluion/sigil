import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { childComponentIds, seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '活動開場' },
  root: {
    id: 'batch-page',
    type: 'section',
    children: [
      { id: 'intro', type: 'text', name: '活動開場', tagName: 'h1', content: '活動開場' },
      { id: 'outro', type: 'text', name: '報名提醒', content: '報名提醒' },
    ],
  },
}

test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })

test('手機跨搜尋挑選並排序多個區塊，Laravel 重開後保留原位置', async ({ page }, info) => {
  const key = `block-batch-${info.repeatEachIndex}`
  await seedEditorPage(page, key, draft)
  const button = (name: string, host: Pick<typeof page, 'getByRole'> | Locator = page) =>
    host.getByRole('button', { name, exact: true })
  async function tapTool(name: string) {
    if (!(await button(name).isVisible())) await button('更多工具').tap()
    await button(name).tap()
  }
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const root = frame.locator('[data-sigil-id="batch-page"]')
  const settings = page.locator('[data-compact-panel="settings"]')
  await button('圖層／設定').tap()
  await settings
    .getByRole('treeitem', { name: '活動開場', exact: true })
    .locator('.sigil-layer-label')
    .tap()
  await button('關閉面板', settings).tap()
  await button('在此新增區塊', page.getByRole('toolbar', { name: '元件操作' })).tap()
  const library = page.locator('.sigil-blocks-panel')
  const catalog = library.getByRole('searchbox', { name: '搜尋區塊', exact: true })
  await catalog.fill('折疊式 FAQ')
  await button('批次加入', library).tap()
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const choose = dialog.getByRole('searchbox', { name: '搜尋要加入的區塊', exact: true })
  await expect(choose).toHaveValue('折疊式 FAQ')
  const candidatePreview = button('預覽 折疊式 FAQ', dialog)
  const previewAction = (await candidatePreview.boundingBox())!
  expect(
    Number(Math.min(previewAction.height, previewAction.width).toFixed(2)),
  ).toBeGreaterThanOrEqual(44)
  await candidatePreview.tap()
  await expect(dialog).toHaveAccessibleName('區塊預覽')
  await expect(
    dialog.frameLocator('iframe').getByRole('heading', { name: '常見問題' }),
  ).toBeVisible()
  await expect(button('加入這批', dialog)).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await info.attach('touch-batch-candidate-preview', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await button('加入這批', dialog).tap()
  await expect(choose).toHaveValue('折疊式 FAQ')
  await expect(dialog.getByRole('checkbox', { name: /折疊式 FAQ/ })).toBeChecked()
  await expect(dialog.getByRole('status')).toHaveText('已選 1 個區塊')
  await choose.fill('活動流程')
  await dialog
    .getByRole('checkbox', { name: /活動流程/ })
    .locator('..')
    .tap()
  await expect(dialog.getByRole('status')).toHaveText('已選 2 個區塊')
  await button('核對區塊順序', dialog).tap()
  await expect(dialog.getByText(/在「活動開場」之後.*在「報名提醒」之前/)).toBeVisible()
  await button('上移 活動流程', dialog).tap()
  const duplicate = button('再加一份 活動流程', dialog)
  const duplicateBox = (await duplicate.boundingBox())!
  expect(
    Number(Math.min(duplicateBox.height, duplicateBox.width).toFixed(2)),
  ).toBeGreaterThanOrEqual(44)
  await duplicate.tap()
  await button('上移 折疊式 FAQ', dialog).tap()
  await expect(dialog.getByRole('listitem')).toHaveText([
    /活動流程.*第 1 份，共 2 份/,
    /折疊式 FAQ/,
    /活動流程.*第 2 份，共 2 份/,
  ])
  await expect(dialog.getByRole('status')).toHaveText('已選 3 個區塊')
  const selectInserted = dialog.getByRole('checkbox', { name: '插入後選取整批' })
  const checkboxLabel = selectInserted.locator('..')
  await expect(checkboxLabel).toBeInViewport({ ratio: 1 })
  expect((await checkboxLabel.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await checkboxLabel.tap()
  await expect(selectInserted).toBeChecked()
  const insert = button('一次加入', dialog)
  await expect(insert).toBeInViewport({ ratio: 1 })
  const { height, width } = (await insert.boundingBox())!
  expect(Number(Math.min(height, width).toFixed(2))).toBeGreaterThanOrEqual(44)
  expect(await childComponentIds(root)).toEqual(['intro', 'outro'])
  if (info.project.name === 'chromium')
    await info.attach('touch-batch-block-review', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await button('預覽版面', dialog).tap()
  await expect(dialog).toHaveAccessibleName('預覽所選區塊')
  const previewFrame = dialog.locator('iframe')
  const preview = dialog.frameLocator('iframe')
  await expect(button('手機', dialog)).toHaveAttribute('aria-pressed', 'true')
  await expect(previewFrame).toHaveCSS('width', '375px')
  await expect(preview.locator('body')).toContainText(/活動流程.*常見問題.*活動流程/s)
  await expect(selectInserted).toBeChecked()
  await button('平板', dialog).tap()
  await expect(previewFrame).toHaveCSS('width', '768px')
  await button('手機', dialog).tap()
  await expect(previewFrame).toHaveCSS('width', '375px')
  const position = dialog.getByRole('combobox', { name: '插入位置', exact: true })
  await expect(position).toHaveValue('after')
  await expect(position.locator('..')).toHaveCSS('display', 'flex')
  const positionBox = (await position.boundingBox())!
  expect(Number(positionBox.height.toFixed(2))).toBeGreaterThanOrEqual(44)
  await position.selectOption('before')
  await expect(dialog.getByText('在「活動開場」之前')).toBeVisible()
  await expect(previewFrame).toHaveCSS('width', '375px')
  await expect(preview.locator('body')).toContainText(/活動流程.*常見問題.*活動流程/s)
  await expect(insert).toBeInViewport({ ratio: 1 })
  expect(await childComponentIds(root)).toEqual(['intro', 'outro'])
  if (info.project.name === 'chromium')
    await info.attach('touch-batch-block-layout-preview', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await insert.tap()
  await expect(dialog).toBeHidden()
  const agenda = root.getByRole('heading', { name: '活動流程', exact: true }).locator('..')
  const faq = root.locator(':scope > [data-faq-accordion]')
  await expect(agenda).toHaveCount(2)
  await expect(agenda.first()).toHaveAttribute('data-sigil-selected', '1')
  await expect(faq).toHaveCount(1)
  await expect(
    root.locator(':scope > :is([data-sigil-selected], [data-sigil-batch-selected])'),
  ).toHaveCount(3)
  await expect(faq).toHaveAttribute('data-sigil-batch-selected', '1')
  const selection = page.getByRole('group', { name: '畫布多選', exact: true })
  await expect(selection.getByRole('status')).toHaveText('已選 3 個元件')
  const actions = button('圖層動作', selection)
  await expect(actions).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('touch-batch-inserted-selection', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await actions.tap()
  await expect(page.getByRole('menuitem', { name: '移動所選', exact: true })).toBeVisible()
  const placed = [
    await agenda.first().getAttribute('data-sigil-id'),
    await faq.getAttribute('data-sigil-id'),
    await agenda.last().getAttribute('data-sigil-id'),
    'intro',
    'outro',
  ]
  expect(await childComponentIds(root)).toEqual(placed)
  await page.getByRole('menuitem', { name: '組成容器', exact: true }).tap()
  const group = page.getByRole('dialog', { name: '組成容器', exact: true })
  await group.getByRole('textbox', { name: '容器名稱' }).fill('活動流程組合')
  await button('建立容器', group).tap()
  await expect(group).toBeHidden()
  const wrapper = root.locator(
    ':scope > [data-sigil-id]:not([data-sigil-id="intro"], [data-sigil-id="outro"])',
  )
  await expect(wrapper).toHaveCount(1)
  expect(await childComponentIds(wrapper)).toEqual(placed.slice(0, 3))
  await tapTool('復原')
  await expect(agenda).toHaveCount(2)
  expect(await childComponentIds(root)).toEqual(placed)
  await tapTool('復原')
  await expect(selection).toBeHidden()
  await expect(faq).toHaveCount(0)
  expect(await childComponentIds(root)).toEqual(['intro', 'outro'])
  await tapTool('重做')
  await expect(faq).toHaveCount(1)
  expect(await childComponentIds(root)).toEqual(placed)

  const saving = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await tapTool('存檔')
  expect((await saving).status()).toBe(200)
  await page.reload()
  await expect(faq).toHaveCount(1)
  expect(await childComponentIds(root)).toEqual(placed)
})
