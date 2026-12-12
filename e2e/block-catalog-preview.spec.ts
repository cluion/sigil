import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

for (const mobile of [false, true]) {
  test.describe(mobile ? '320 px preview catalog' : 'Studio preview catalog', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1440, height: mobile ? 740 : 900 },
      hasTouch: mobile,
    })
    test('searches previews and compares blocks in the same page before inserting one', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const root = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="activity-root"]')
      const before = await root.innerText()
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const library = page.locator('.sigil-blocks-panel')
      await use(button(page, mobile ? '區塊' : '新增區塊'))
      await use(button(library, '預覽 Hero 主視覺'))
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const jump = button(dialog, '切換預覽區塊')
      const chooser = page.getByRole('dialog', { name: '切換預覽區塊', exact: true })
      const search = page.getByRole('searchbox', { name: '搜尋預覽結果' })
      await use(button(dialog, '平板'))
      await use(jump)
      await expect(search).toBeFocused()
      await expect(chooser.locator('[aria-current]')).toContainText('Hero 主視覺')
      await expect(chooser.locator('.sigil-block-diagram svg')).toHaveCount(20)
      await expect(chooser.locator('.sigil-preview-catalog-grid button').first()).toBeVisible()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('preview-choices.png'),
          animations: 'disabled',
        })
      if (mobile) await use(button(chooser, '返回預覽'))
      else {
        await search.press('ArrowDown')
        await page.keyboard.press('ArrowRight')
        await expect(chooser.locator('.sigil-preview-catalog-grid button').nth(1)).toBeFocused()
        await page.keyboard.press('Escape')
      }
      await expect(chooser).toHaveCount(0)
      await expect(jump).toBeFocused()
      await use(jump)
      const searchTop = (await search.boundingBox())!.y
      await search.fill('never-matches')
      await expect(chooser.getByRole('status')).toHaveText('沒有符合的區塊')
      expect((await search.boundingBox())!.y).toBeCloseTo(searchTop, 0)
      await search.fill('行銷 schedule')
      await expect(chooser.locator('.sigil-preview-catalog-grid button')).toHaveCount(1)
      if (mobile) await chooser.getByRole('button', { name: /活動流程/ }).tap()
      else await search.press('Enter')
      await expect(button(dialog, '平板')).toHaveAttribute('aria-pressed', 'true')
      await expect(dialog.locator('.sigil-block-preview-label strong')).toHaveText('活動流程')
      await use(button(dialog, '對照區塊'))
      const compare = page.getByRole('dialog', { name: '選擇對照區塊' })
      await expect(compare.locator('.sigil-preview-catalog-grid button')).toHaveCount(19)
      await expect(compare.getByRole('button', { name: /活動流程/ })).toHaveCount(0)
      await search.fill('pricing')
      await use(compare.getByRole('button', { name: /Pricing 方案價格/ }))
      const panes = dialog.locator('.sigil-block-preview-panes > section')
      const primary = panes.first().frameLocator('iframe')
      const other = panes.last().frameLocator('iframe')
      await expect(primary.getByRole('heading', { name: '活動流程' })).toBeVisible()
      const title = '選擇適合你的成長方案'
      await expect(other.getByRole('heading', { name: title })).toBeVisible()
      await expect(dialog.getByRole('combobox', { name: '比較對象' })).toHaveValue(
        'marketing-pricing',
      )
      await expect(button(dialog, '插入已選區塊')).toBeEnabled()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('preview-comparison.png'),
          animations: 'disabled',
        })
      for (const surface of [dialog, dialog.locator('.sigil-block-preview-body')])
        expect(await surface.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await use(button(dialog, '在頁面對照'))
      await expect(primary.locator('[data-sigil-incoming-block]')).toContainText('活動流程')
      await expect(other.locator('[data-sigil-incoming-block]')).toContainText(title)
      if (mobile) {
        await use(button(dialog, '對照'))
        await expect(panes.first()).toHaveAttribute('inert', '')
      }
      await use(button(dialog, '選用此區塊'))
      await expect(panes).toHaveCount(1)
      await expect(primary.locator('[data-sigil-incoming-block]')).toContainText(title)
      expect(await root.innerText()).toBe(before)
      await use(button(dialog, '插入區塊'))
      await expect(dialog).toHaveCount(0)
      await expect(root.locator(':scope > :last-child')).toContainText(title)
      if (mobile && (await library.isVisible())) await use(button(page, '關閉面板'))
      const undo = button(page, '復原')
      if (mobile && !(await undo.isVisible())) await use(button(page, '更多工具'))
      await use(undo)
      await expect(undo).toBeDisabled()
      expect(await root.innerText()).toBe(before)
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}

test('keeps per-block drafts when comparing two filtered results and using the other block', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '新增區塊').click()
  const library = page.locator('.sigil-blocks-panel')
  await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('FAQ')
  await button(library, '預覽 FAQ 常見問題').click()
  const dialog = page.locator('dialog.sigil-block-preview-dialog')
  const draft = dialog.locator('textarea').first()
  await button(dialog, '編輯插入文案').click()
  const edited = '如何報名週末工作坊？'
  await draft.fill(edited)
  await button(dialog, '切換預覽區塊').click()
  const chooser = page.getByRole('dialog', { name: '切換預覽區塊' })
  await expect(chooser.locator('.sigil-preview-catalog-grid button')).toHaveCount(2)
  await chooser.getByRole('button', { name: /折疊式 FAQ/ }).click()
  const otherDraft = '週末常見問題'
  await draft.fill(otherDraft)
  await button(dialog, '對照區塊').click()
  const panes = dialog.locator('.sigil-block-preview-panes > section')
  await expect(panes.first().frameLocator('iframe').locator('body')).toContainText(otherDraft)
  await expect(panes.last().frameLocator('iframe').locator('body')).toContainText(edited)
  await button(dialog, '選用此區塊').click()
  await expect(draft).toHaveValue(edited)
  await button(dialog, '插入區塊').click()
  const root = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="activity-root"]')
  await expect(root.locator(':scope > :last-child')).toContainText(edited)
  await expect(root).not.toContainText(otherDraft)
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})

test('recovers from a failed block comparison and inserts the primary factory output', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
  await button(page, 'Preview Note').click()
  const snapshot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const before = await snapshot()
  const dialog = page.locator('dialog.sigil-block-preview-dialog')
  await button(dialog, 'Compare blocks').click()
  const chooser = page.getByRole('dialog', { name: 'Choose a block to compare' })
  await expect(chooser.getByRole('button', { name: /Protected/ })).toHaveCount(0)
  await chooser.getByRole('button', { name: /Unavailable block/ }).click()
  const use = button(dialog, 'Use this block')
  await expect(use).toBeDisabled()
  await expect(
    dialog.getByText('This block preview is unavailable.', { exact: true }),
  ).toBeVisible()
  await dialog.getByRole('combobox', { name: 'Compare with' }).selectOption('batch-reminder')
  await expect(use).toBeEnabled()
  await expect(dialog.locator('iframe').last().contentFrame().locator('body')).toContainText(
    'Reminder sample',
  )
  expect(await snapshot()).toEqual(before)
  await button(dialog, 'Insert selected block').click()
  const after = JSON.stringify(await snapshot())
  expect(after).toContain('Bring a notebook')
  expect(after).not.toContain('Arrive early')
  expect(after).not.toContain('Notebook sample')
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})
