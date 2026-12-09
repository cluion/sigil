import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const grid: ComponentNode = {
  id: 'fill-grid',
  type: 'section',
  name: 'Card grid',
  style: {
    display: 'grid',
    'grid-template-columns': 'repeat(3,minmax(0,1fr))',
    'grid-auto-flow': 'row',
    gap: '8px',
    padding: '8px',
    'max-width': '270px',
  },
  responsiveStyles: {
    tablet: { 'grid-auto-flow': 'row dense' },
    mobile: { 'grid-auto-flow': 'row', gap: '6px' },
  },
  children: [
    {
      id: 'intro',
      type: 'text',
      tagName: 'p',
      content: 'Workshop dates',
      style: { 'grid-column': 'span 2', margin: '0', padding: '6px', background: '#dbeafe' },
    },
    {
      id: 'details',
      type: 'text',
      tagName: 'p',
      content: 'What to bring',
      style: { 'grid-column': 'span 2', margin: '0', padding: '6px', background: '#fef3c7' },
    },
    {
      id: 'note',
      type: 'text',
      tagName: 'p',
      content: 'Free',
      style: { margin: '0', padding: '6px', background: '#dcfce7' },
    },
  ],
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const selectedGrid = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().children?.[0],
  )

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 650 : 860 },
      hasTouch: mobile,
    })

    test('試排 CSS Grid 填入順序，保留原始順序並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections' : '/')
      if (mobile) await button(page, 'Mobile').tap()
      await page.evaluate((node) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [node] })
        engine.select(node.id)
      }, grid)
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const target = frame.locator('[data-sigil-id="fill-grid"]')
      const card = frame.locator('[data-sigil-id="note"]')
      const moved = target.locator('[data-sigil-grid-flow-moved]')
      const name = mobile ? 'Grid fill order' : '格線填入順序'
      const panel = page.getByRole('group', { name, exact: true })
      const apply = button(panel, mobile ? 'Apply fill order' : '套用填入順序')
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const undo = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
      async function open() {
        if (mobile) {
          await button(page, 'Search commands').tap()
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
      const rowOffset = () =>
        card.evaluate(
          (item) =>
            item.getBoundingClientRect().top - item.parentElement!.getBoundingClientRect().top,
        )
      const before = await selectedGrid(page)
      await expect(target).toHaveCSS('grid-auto-flow', 'row')
      const baselineOffset = await rowOffset()
      expect(baselineOffset).toBeGreaterThan(8)
      await open()
      const fillGaps = button(panel, mobile ? 'Fill row gaps' : '逐列補空位')
      await use(fillGaps)
      await expect.poll(rowOffset).toBeLessThan(baselineOffset)
      await expect(moved).toHaveCount(1)
      await expect(moved).toHaveAttribute('data-sigil-id', 'note')
      await expect(
        panel.getByRole('status').filter({ hasText: mobile ? /1 item moved/ : /1 個元件換位/ }),
      ).toBeVisible()
      expect(await selectedGrid(page)).toEqual(before)

      await use(button(panel, mobile ? 'View original' : '查看原版面'))
      await expect.poll(rowOffset).toBe(baselineOffset)
      await expect(moved).toHaveCount(0)
      await expect(apply).toBeDisabled()
      await use(button(panel, mobile ? 'Back to preview' : '回到試排'))
      await expect(moved).toHaveCount(1)
      await expect(target).toBeInViewport({ ratio: 0.98 })
      await expect(card).toBeInViewport({ ratio: 0.98 })
      await expect(apply).toBeInViewport({ ratio: 0.98 })
      if (mobile) {
        const inherit = button(panel, 'Preview inherited order')
        await expect(inherit).toBeInViewport({ ratio: 0.98 })
        expect((await inherit.boundingBox())?.height).toBeGreaterThanOrEqual(44)
        const bounds = (await card.boundingBox())!
        expect(bounds.y + bounds.height).toBeLessThanOrEqual((await panel.boundingBox())!.y)
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('grid-fill-320.png'),
            animations: 'disabled',
          })
      }

      await use(apply)
      await expect(panel).toBeHidden()
      await expect(moved).toHaveCount(0)
      await expect.poll(rowOffset).toBeLessThan(baselineOffset)
      const after = await selectedGrid(page)
      const style = { ...grid.style, 'grid-auto-flow': 'row dense' }
      const responsiveStyles = {
        ...grid.responsiveStyles,
        mobile: { ...grid.responsiveStyles?.mobile, 'grid-auto-flow': 'row dense' },
      }
      expect(after).toEqual({
        ...before,
        style: mobile ? before?.style : style,
        responsiveStyles: mobile ? responsiveStyles : before?.responsiveStyles,
      })
      await undo()
      expect(await selectedGrid(page)).toEqual(before)
      await expect.poll(rowOffset).toBe(baselineOffset)

      await open()
      if (mobile) {
        await use(button(panel, 'Preview inherited order'))
        await expect.poll(rowOffset).toBeLessThan(baselineOffset)
        expect(await selectedGrid(page)).toEqual(before)
        await use(apply)
        expect((await selectedGrid(page))?.responsiveStyles?.mobile).toEqual({ gap: '6px' })
        await undo()
      } else {
        const fillColumns = button(panel, '逐欄填入')
        await use(fillColumns)
        await expect(target).toHaveCSS('grid-auto-flow', 'column')
        await use(button(panel, '逐欄補空位'))
        await expect(target).toHaveCSS('grid-auto-flow', 'column dense')
        await panel.getByRole('button', { name: '逐欄補空位', exact: true }).press('Escape')
      }
      await expect(panel).toBeHidden()
      await expect(moved).toHaveCount(0)
      await expect(target).toHaveCSS('grid-auto-flow', 'row')
      expect(await selectedGrid(page)).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}
