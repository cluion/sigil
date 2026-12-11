import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, HistoryEngine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const navigation: ComponentNode = {
  id: 'workshop-menu',
  type: 'section',
  tagName: 'nav',
  name: 'Workshop menu',
  style: { padding: '10px 18px', background: '#e6defa', 'z-index': '5' },
  children: [{ id: 'workshop-title', type: 'text', tagName: 'p', content: 'Workshop menu' }],
}

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px' : 'Studio keyboard', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 670 : 860 },
      hasTouch: mobile,
    })

    test('tests sticky positioning at the same scroll position and applies it in one step', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections' : '/')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      if (mobile) await page.getByRole('button', { name: 'Mobile', exact: true }).tap()
      const children: ComponentNode[] = [
        {
          id: 'workshop-intro',
          type: 'text',
          tagName: 'h2',
          content: 'Woodcut workshop',
          style: { 'min-height': '110px', margin: '0', padding: '20px' },
        },
        navigation,
        ...['Schedule', 'Materials', 'Directions'].map((content, index) => ({
          id: 'section-' + index,
          type: 'text',
          tagName: 'h3',
          content,
          style: { 'min-height': '640px', margin: '0', padding: '20px' },
        })),
      ]
      await page.evaluate(
        (nodes) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: nodes })
        },
        mobile
          ? [
              {
                id: 'workshop-scroll-panel',
                type: 'section',
                tagName: 'article',
                style: { height: '330px', overflow: 'auto' },
                children,
              },
            ]
          : children,
      )
      const box = canvas.locator('[data-sigil-id="workshop-menu"]')
      await expect(box).toBeVisible()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('workshop-menu'),
      )
      const snapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { doc: editor.toJSON(), history: editor.engine.getHistory().entries.length }
        })
      const before = await snapshot()
      const local = (en: string, zh: string) => (mobile ? en : zh)
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const button = (host: Locator, en: string, zh: string) =>
        host.getByRole('button', { name: local(en, zh), exact: true })
      const name = local('Adjust sticky positioning', '調整捲動固定')
      const panel = page.getByRole('group', { name, exact: true })
      const select = panel.getByRole('combobox', { name: local('Scroll behavior', '捲動行為') })
      const offset = panel.getByRole('spinbutton', {
        name: local('Top offset (px)', '距頂端（px）'),
      })
      const apply = button(panel, 'Apply positioning', '套用捲動設定')
      const geometry = () =>
        box.evaluate((el, nested) => {
          const page = el.ownerDocument.scrollingElement!
          const port = nested ? el.parentElement! : page
          const top = nested ? port.getBoundingClientRect().top + port.clientTop : 0
          return {
            top: Math.round(el.getBoundingClientRect().top - top),
            scroll: port.scrollTop,
            pageScroll: page.scrollTop,
          }
        }, mobile)

      async function open() {
        if (mobile) {
          await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
          const commands = page.getByRole('dialog', { name: 'Command palette' })
          await commands.getByRole('combobox').fill('sticky')
          await commands.getByRole('option', { name, exact: true }).tap()
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const edit = button(toolbar, 'Adjust sticky positioning', name)
          if (!(await edit.isVisible()))
            await use(button(toolbar, 'More component actions', '更多元件操作'))
          await use(edit)
        }
        await expect(select).toBeFocused()
      }

      await open()
      await expect(select).toHaveValue('flow')
      await select.selectOption('sticky')
      await offset.fill('16')
      await expect(box).toHaveCSS('position', 'sticky')
      await expect(box).toHaveCSS('top', '16px')
      const beforeTrial = await geometry()
      await use(button(panel, 'Test scroll down', '向下試捲'))
      await expect.poll(async () => (await geometry()).top).toBe(16)
      await expect(box).toBeInViewport({ ratio: 0.5 })
      const scrolled = await geometry()
      expect(scrolled.scroll).toBeGreaterThan(beforeTrial.scroll + 100)
      await expect(panel.getByRole('status').filter({ hasText: '16 px' })).toBeVisible()
      await use(button(panel, 'Show original', '查看原設定'))
      await expect(box).toHaveCSS('position', 'static')
      expect((await geometry()).top).toBeLessThan(0)
      expect((await geometry()).scroll).toBe(scrolled.scroll)
      expect((await geometry()).pageScroll).toBe(scrolled.pageScroll)
      await expect(apply).toBeDisabled()
      await use(button(panel, 'Return to preview', '返回預覽'))
      await expect.poll(async () => (await geometry()).top).toBe(16)
      await expect(box).toBeInViewport({ ratio: 0.5 })
      expect(await snapshot()).toEqual(before)
      if (mobile) {
        await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
        expect(
          (await page.locator('.sigil-canvas-viewport').boundingBox())!.height,
        ).toBeGreaterThan(200)
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('sticky-preview.png'),
          animations: 'disabled',
        })
      await use(button(panel, 'Cancel', '取消'))
      await expect(panel).toBeHidden()
      await expect(box).toHaveCSS('position', 'static')
      await expect.poll(async () => (await geometry()).scroll).toBe(beforeTrial.scroll)

      await open()
      await select.selectOption('sticky')
      await offset.fill('20')
      await use(apply)
      await expect(panel).toBeHidden()
      await expect(box).toHaveCSS('position', 'sticky')
      await expect(box).toHaveCSS('top', '20px')
      const after = await snapshot()
      const parent = mobile ? after.doc.root.children![0]! : after.doc.root
      const node = parent.children!.find(({ id }) => id === navigation.id)!
      const layer = mobile ? node.responsiveStyles?.mobile : node.style
      expect(layer).toMatchObject({ position: 'sticky', top: '20px' })
      expect(after.history).toBe(before.history + 1)

      if (mobile) {
        await open()
        await use(button(panel, 'Preview inherited positioning', '預覽沿用上層裝置'))
        await expect(box).toHaveCSS('position', 'static')
        await use(apply)
        expect((await snapshot()).doc).toEqual(before.doc)
      } else {
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
        expect((await snapshot()).doc).toEqual(before.doc)
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.redo(),
        )
        await open()
        await select.selectOption('flow')
        await expect(box).toHaveCSS('position', 'static')
        await expect(box).toHaveCSS('top', 'auto')
        await use(apply)
        await expect(panel).toBeHidden()
        await expect(box).toHaveCSS('position', 'static')
      }
      expect(errors).toEqual([])
    })
  })
}
