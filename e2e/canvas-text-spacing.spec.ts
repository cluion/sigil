import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const text: ComponentNode = {
  id: 'text-spacing-sample',
  type: 'text',
  tagName: 'h2',
  name: 'Workshop title',
  content: 'Printmaking tools and materials',
  style: {
    'font-size': '20px',
    'font-family': 'monospace',
    'font-weight': '600',
    'line-height': '1.4',
    'letter-spacing': '0.5px',
    'max-width': '250px',
    margin: '12px',
  },
  responsiveStyles: {
    tablet: { 'line-height': '1.25', 'letter-spacing': '0.75px' },
    mobile: { 'line-height': '1.5', 'letter-spacing': '1px', color: '#314e46' },
  },
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const canvasText = (page: Page) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="text-spacing-sample"]')
const readText = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().children?.[0],
  )

async function installText(page: Page) {
  await page.evaluate((node) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [node] })
    engine.select(node.id)
  }, text)
}

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 740 : 860 },
      hasTouch: mobile,
    })

    test('在畫布一起試排行高與字距，保留裝置範圍並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections&limited-text-spacing' : '/')
      await installText(page)
      const target = canvasText(page)
      const baselineHeight = mobile ? '30px' : '28px'
      const baselineSpacing = mobile ? '1px' : '0.5px'
      const name = mobile ? 'Adjust text spacing' : '調整文字間距'
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      if (mobile) await button(page, 'Mobile').tap()
      async function open() {
        if (mobile) {
          await use(button(page, 'Search commands'))
          const commands = page.getByRole('dialog', { name: 'Command palette' })
          await commands.getByRole('combobox').fill(name)
          await commands.getByRole('option', { name, exact: true }).tap()
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const edit = button(toolbar, name)
          if (!(await edit.isVisible())) await use(button(toolbar, '更多元件操作'))
          await use(edit)
        }
      }
      const panel = page.getByRole('group', { name, exact: true })
      const scope = panel.getByRole('combobox', { name: mobile ? 'Spacing property' : '調整項目' })
      const value = panel.getByRole('textbox', { name: mobile ? 'Spacing value' : '間距值' })
      const apply = button(panel, mobile ? 'Apply text spacing' : '套用文字間距')
      const undo = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
      const before = await readText(page)
      await open()
      await expect(value).toBeFocused()
      await expect(scope).toHaveValue('line-height')
      await value.fill('-1')
      await expect(value).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect(target).toHaveCSS('line-height', baselineHeight)
      if (mobile) {
        const preset = button(panel, '1.8')
        expect((await preset.boundingBox())?.height).toBeGreaterThanOrEqual(44)
        await use(preset)
      } else await value.fill('1.8')
      await expect(target).toHaveCSS('line-height', '36px')
      await scope.selectOption('letter-spacing')
      await expect(button(panel, '-0.5px')).toBeVisible()
      await expect(button(panel, '1.8')).toBeHidden()
      if (mobile) {
        await value.fill('4')
        await expect(
          panel.getByText('This spacing value cannot be saved.', { exact: true }),
        ).toBeVisible()
        await expect(apply).toBeDisabled()
        await expect(target).toHaveCSS('letter-spacing', baselineSpacing)
      }
      await value.fill('-0.5')
      await expect(target).toHaveCSS('letter-spacing', '-0.5px')
      await expect(target).toHaveCSS('line-height', '36px')
      await expect(panel.getByRole('status').filter({ hasText: /36px/ })).toContainText('-0.5px')
      expect(await readText(page)).toEqual(before)
      await use(button(panel, mobile ? 'Show original typography' : '查看原排版'))
      await expect(target).toHaveCSS('line-height', baselineHeight)
      await expect(target).toHaveCSS('letter-spacing', baselineSpacing)
      await expect(apply).toBeDisabled()
      await use(button(panel, mobile ? 'Return to preview' : '返回預覽'))
      await expect(target).toHaveCSS('line-height', '36px')
      await expect(target).toHaveCSS('letter-spacing', '-0.5px')
      await expect(apply).toBeInViewport({ ratio: 0.99 })
      await expect(target).toBeInViewport({ ratio: 0.98 })
      if (mobile) {
        const content = (await target.boundingBox())!
        const controls = (await panel.boundingBox())!
        expect(content.y + content.height).toBeLessThanOrEqual(controls.y)
        await expect(page.getByRole('heading', { name: 'Layers', exact: true })).toBeHidden()
      }
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('text-spacing-320.png'),
          animations: 'disabled',
        })
      await use(apply)
      await expect(panel).toBeHidden()
      if (mobile)
        await expect(page.getByRole('heading', { name: 'Layers', exact: true })).toBeVisible()
      const after = await readText(page)
      if (mobile) {
        expect(after?.style).toEqual(before?.style)
        expect(after?.responsiveStyles?.mobile).toEqual({
          'line-height': '1.8',
          'letter-spacing': '-0.5px',
          color: '#314e46',
        })
      } else {
        expect(after?.style).toEqual({
          ...before?.style,
          'line-height': '1.8',
          'letter-spacing': '-0.5px',
        })
        expect(after?.responsiveStyles).toEqual(before?.responsiveStyles)
      }
      await undo()
      expect(await readText(page)).toEqual(before)
      await expect(target).toHaveCSS('line-height', baselineHeight)
      await expect(target).toHaveCSS('letter-spacing', baselineSpacing)

      await open()
      await value.fill('2')
      if (mobile) {
        await scope.selectOption('letter-spacing')
        await use(button(panel, 'Preview without this override'))
        await expect(target).toHaveCSS('letter-spacing', '0.75px')
        await expect(target).toHaveCSS('line-height', '40px')
        expect(await readText(page)).toEqual(before)
        await use(apply)
        expect((await readText(page))?.responsiveStyles?.mobile).toEqual({
          'line-height': '2',
          color: '#314e46',
        })
        await undo()
      } else await value.press('Escape')
      await expect(panel).toBeHidden()
      expect(await readText(page)).toEqual(before)
      await expect(target).toHaveCSS('font-size', '20px')
      await expect(target).toHaveCSS('line-height', baselineHeight)
      if (mobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      expect(errors).toEqual([])
    })
  })
}

test.describe('Studio 375 px 觸控', () => {
  test.use({ viewport: { width: 375, height: 650 }, hasTouch: true })

  test('短畫面試排時同時保留文字與套用操作', async ({ page }) => {
    await prepareDemo(page)
    await page.goto('/')
    await installText(page)
    const target = canvasText(page)
    await expect(target).toHaveCSS('line-height', '30px')
    await button(page, '搜尋指令').tap()
    const commands = page.getByRole('dialog', { name: '指令面板' })
    await commands.getByRole('combobox').fill('調整文字間距')
    await commands.getByRole('option', { name: '調整文字間距', exact: true }).tap()
    const panel = page.getByRole('group', { name: '調整文字間距', exact: true })
    await button(panel, '1.8').tap()
    await expect(target).toHaveCSS('line-height', '36px')
    await expect(target).toBeInViewport({ ratio: 0.98 })
    await expect(button(panel, '套用文字間距')).toBeInViewport({ ratio: 0.99 })
    await button(panel, '取消').tap()
    await expect(target).toHaveCSS('line-height', '30px')
  })
})
