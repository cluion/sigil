import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const title = (page: Page) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="type-preview"]')

const heading: ComponentNode = {
  id: 'type-preview',
  name: '活動標題',
  type: 'text',
  tagName: 'h2',
  content: 'PRINT PRINT PRINT PRINT',
  style: {
    'font-size': '10px',
    font: '600 16px / 1.25 monospace',
    'max-width': '244px',
    margin: '12px',
  },
  responsiveStyles: {
    tablet: { 'font-size': '22px' },
    mobile: { 'font-size': '20px', 'line-height': '1.4', color: '#314e46' },
  },
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('Studio 可在畫布試排字級與換行，套用保留原有文字樣式並可復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '版畫工作坊' },
    root: {
      id: 'type-page',
      type: 'section',
      children: [
        {
          ...heading,
          style: {
            'font-size': '16px',
            'font-family': 'monospace',
            'font-weight': '600',
            'line-height': '1.25',
            'max-width': '244px',
            margin: '12px',
          },
        },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const target = title(page)
  await expect(target).toHaveCSS('font-size', '16px')
  const name = '調整字級'
  const row = page.getByRole('treeitem', { name: '活動標題', exact: true })
  const panel = page.getByRole('group', { name, exact: true })
  const fontSize = panel.getByRole('textbox', { name: '字級', exact: true })
  const measurement = panel.getByRole('status').filter({ hasText: '實際字級' })
  const apply = button(panel, '套用字級')
  await row.press('Shift+F10')
  await page.getByRole('menuitem', { name, exact: true }).press('Enter')
  await expect(fontSize).toBeFocused()
  await expect(measurement).toHaveText('實際字級 16px · 約 1 行')
  await fontSize.fill('-8px')
  await expect(fontSize).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(target).toHaveCSS('font-size', '16px')
  await fontSize.fill('36')
  await expect(target).toHaveCSS('font-size', '36px')
  await expect(measurement).toHaveText('實際字級 36px · 約 2 行')
  await fontSize.press('Shift+ArrowDown')
  await expect(fontSize).toHaveValue('32px')
  await expect(target).toHaveCSS('font-size', '32px')
  await button(panel, '查看原字級').press('Enter')
  await expect(measurement).toHaveText('實際字級 16px · 約 1 行')
  await button(panel, '返回預覽').press('Enter')
  await expect(measurement).toHaveText('實際字級 32px · 約 2 行')
  await expect(button(page, '存檔')).toBeDisabled()
  await capture(page, info, 'font-size-desktop')
  await fontSize.press('Escape')
  await expect(row).toBeFocused()
  await expect(target).toHaveCSS('font-size', '16px')
  await expect(button(page, '復原')).toBeDisabled()

  const actions = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const open = button(actions, name)
  await expect(open).toBeVisible()
  await open.press('Enter')
  await fontSize.fill('2rem')
  await expect(target).toHaveCSS('font-size', '32px')
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(target).toHaveCSS('font-size', '32px')
  await expect(target).toHaveCSS('font-weight', '600')
  await expect(target).toHaveCSS('line-height', '40px')
  await expect(target).toHaveCSS('font-family', /monospace/)
  await button(page, '匯出').press('Enter')
  const exported = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  await expect(exported.locator('textarea')).toHaveValue(/font-size:\s*2rem/)
  await page.keyboard.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(target).toHaveCSS('font-size', '16px')
  await expect(target).toHaveCSS('line-height', '20px')
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px font size controls', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })

  test('SDK previews font size on touch and removes only the mobile size declaration', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&plain-font-sizes')
    await page.evaluate((heading) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: [heading] })
      engine.select(heading.id)
    }, heading)
    await button(page, 'Mobile').tap()
    const target = title(page)
    await expect(target).toHaveCSS('font-size', '20px')
    const name = 'Adjust font size'
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill(name)
    await palette.getByRole('option', { name, exact: true }).tap()
    const panel = page.getByRole('group', { name, exact: true })
    const fontSize = panel.getByRole('textbox', { name: 'Font size', exact: true })
    const apply = button(panel, 'Apply font size')
    await expect(fontSize).toBeFocused()
    await fontSize.fill('1.5rem')
    await expect(panel.getByRole('status').filter({ hasText: 'cannot be saved' })).toBeVisible()
    await expect(target).toHaveCSS('font-size', '20px')
    await expect(apply).toBeDisabled()
    await button(panel, '24px').tap()
    const increase = button(panel, 'Increase font size by 1 px')
    const bounds = (await increase.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    await increase.tap()
    await expect(target).toHaveCSS('font-size', '25px')
    await expect(fontSize).toHaveValue('25px')
    await button(panel, 'Preview without font size override').tap()
    await expect(fontSize).toBeHidden()
    await expect(target).toHaveCSS('font-size', '22px')
    await expect(target).toHaveCSS('color', 'rgb(49, 78, 70)')
    await expect(apply).toBeInViewport({ ratio: 0.99 })
    await capture(page, info, 'font-size-320')
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(target).toHaveCSS('font-size', '22px')
    await expect(target).toHaveCSS('font-family', /monospace/)
    await expect(target).toHaveCSS('font-weight', '600')
    const updated = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const size = editor.engine.getTree().children?.[0]?.responsiveStyles
      await editor.runCommand('undo')
      return size
    })
    expect(updated).toEqual({
      tablet: { 'font-size': '22px' },
      mobile: { 'line-height': '1.4', color: '#314e46' },
    })
    await expect(target).toHaveCSS('font-size', '20px')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
