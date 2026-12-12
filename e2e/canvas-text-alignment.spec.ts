import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const target = (page: Page) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="alignment-heading"]')

const title: ComponentNode = {
  id: 'alignment-heading',
  name: '活動標題',
  type: 'text',
  tagName: 'h2',
  content: '秋日版畫工作坊',
  style: { 'text-align': 'right', 'font-weight': '600', 'line-height': '1.5' },
}

test('Studio 在元件工具列試排文字對齊，可比較、取消、套用和復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 860 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    root: { id: 'alignment-page', type: 'section', children: [title] },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const heading = target(page)
  await expect(heading).toHaveCSS('text-align', 'right')
  const row = page.getByRole('treeitem', { name: '活動標題', exact: true })
  await row.press('Enter')
  const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const name = '調整文字對齊'
  const action = button(toolbar, name)
  async function openAlignment() {
    if (!(await action.isVisible())) {
      await button(toolbar, '更多元件操作').press('Enter')
      const find = toolbar.getByRole('searchbox')
      if (await find.isVisible()) await find.fill(name)
    }
    await action.press('Enter')
  }
  const panel = page.getByRole('group', { name, exact: true })
  const center = button(panel, '置中')
  const apply = button(panel, '套用文字對齊')
  await openAlignment()
  await expect(button(panel, '靠右')).toBeFocused()
  await expect(button(panel, '靠右')).toHaveAttribute('aria-pressed', 'true')
  await expect(apply).toBeDisabled()
  await center.press('Enter')
  await expect(center).toHaveAttribute('aria-pressed', 'true')
  await expect(heading).toHaveCSS('text-align', 'center')
  await expect(button(page, '存檔')).toBeDisabled()
  await button(panel, '查看原對齊').press('Enter')
  await expect(heading).toHaveCSS('text-align', 'right')
  await button(panel, '返回預覽').press('Enter')
  await expect(heading).toHaveCSS('text-align', 'center')
  if (info.project.name === 'chromium') {
    await page.screenshot({ path: info.outputPath('studio-text-alignment.png') })
  }
  await center.press('Escape')
  await expect(panel).toBeHidden()
  await expect(heading).toHaveCSS('text-align', 'right')
  await expect(button(page, '復原')).toBeDisabled()

  await openAlignment()
  await button(panel, '左右對齊').press('Enter')
  await expect(heading).toHaveCSS('text-align', 'justify')
  await button(panel, '靠左').press('Enter')
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(heading).toHaveCSS('text-align', 'left')
  await expect(heading).toHaveCSS('font-weight', '600')
  await button(page, '匯出').press('Enter')
  await expect(
    page.getByRole('dialog', { name: '匯出 HTML', exact: true }).locator('textarea'),
  ).toHaveValue(/text-align:\s*left/)
  await page.keyboard.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(heading).toHaveCSS('text-align', 'right')
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320 px SDK 文字對齊', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })

  test('以觸控預覽對齊並移除手機覆寫，保留同裝置的其他樣式', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&no-justified-text')
    await page.evaluate(
      (title) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [title] })
        engine.select(title.id)
      },
      {
        ...title,
        responsiveStyles: {
          tablet: { 'text-align': 'center' },
          mobile: { 'text-align': 'left', color: '#314e46' },
        },
      },
    )
    await button(page, 'Mobile').tap()
    await page.getByRole('combobox', { name: 'Editing zoom', exact: true }).selectOption('fit')
    const heading = target(page)
    await expect(heading).toHaveCSS('text-align', 'left')
    const name = 'Adjust text alignment'
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill(name)
    await palette.getByRole('option', { name, exact: true }).tap()
    const panel = page.getByRole('group', { name, exact: true })
    const left = button(panel, 'Left')
    const right = button(panel, 'Right')
    const apply = button(panel, 'Apply text alignment')
    await expect(left).toBeFocused()
    const size = await right.boundingBox()
    expect(Math.round(size!.height)).toBeGreaterThanOrEqual(44)
    await button(panel, 'Justify').tap()
    await expect(panel.getByRole('status')).toHaveText('This alignment cannot be saved.')
    await expect(left).toHaveAttribute('aria-pressed', 'true')
    await expect(apply).toBeDisabled()
    await expect(heading).toHaveCSS('text-align', 'left')

    await right.tap()
    await expect(apply).toBeEnabled()
    await expect(heading).toHaveCSS('text-align', 'right')
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('sdk-text-alignment-320.png') })
    await button(panel, 'Preview without alignment override').tap()
    await expect(heading).toHaveCSS('text-align', 'center')
    await expect(heading).toHaveCSS('color', 'rgb(49, 78, 70)')
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(heading).toHaveCSS('text-align', 'center')
    const styles = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const styles = editor.engine.getTree().children?.[0]?.responsiveStyles
      await editor.runCommand('undo')
      return styles
    })
    expect(styles).toEqual({ tablet: { 'text-align': 'center' }, mobile: { color: '#314e46' } })
    await expect(heading).toHaveCSS('text-align', 'left')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
