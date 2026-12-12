import { expect, test, type Locator } from '@playwright/test'
import type { HistoryEngine } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK at 320 px' : 'Studio keyboard', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 740 : 860 },
      hasTouch: mobile,
    })

    test('tests anchor spacing and retests the original link when its target is covered', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections' : '/')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('[data-sigil-id]').first()).toBeVisible()
      if (mobile) await page.getByRole('button', { name: 'Mobile', exact: true }).tap()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'workshop-header',
              type: 'section',
              tagName: 'header',
              content: 'Summer workshop',
              style: {
                position: 'fixed',
                top: '0',
                left: '0',
                width: '100%',
                height: '62px',
                padding: '15px',
                'box-sizing': 'border-box',
                'z-index': '10',
                background: '#23324e',
                color: '#fff',
              },
            },
            {
              id: 'workshop-quick-links',
              type: 'section',
              content: 'Quick links',
              style: {
                display: 'none',
                position: 'fixed',
                top: '62px',
                left: '0',
                width: '100%',
                height: '42px',
                'z-index': '10',
                background: '#334562',
                color: '#fff',
              },
              responsiveStyles: { mobile: { display: 'block' } },
            },
            {
              id: 'workshop-link',
              type: 'text',
              tagName: 'a',
              content: 'See the workshop agenda',
              attributes: { href: '#workshop-agenda' },
              style: { display: 'inline-block', 'margin-top': '132px' },
            },
            { id: 'before-agenda', type: 'section', style: { height: '630px' } },
            {
              id: 'workshop-agenda',
              type: 'text',
              tagName: 'h2',
              content: 'Workshop agenda',
              attributes: { id: 'workshop-agenda' },
              style: { margin: '0', 'scroll-margin-top': '12px', color: '#23324e' },
              responsiveStyles: { mobile: { 'scroll-margin-top': '20px' } },
            },
            {
              id: 'agenda-details',
              type: 'text',
              tagName: 'p',
              content: 'Bring your sketchbook. Check-in begins at 9:30.',
            },
            { id: 'after-agenda', type: 'section', style: { height: '980px' } },
          ],
        })
        engine.select('workshop-agenda')
      })
      const anchor = frame.getByRole('heading', { name: 'Workshop agenda', exact: true })
      const source = frame.getByRole('link', { name: 'See the workshop agenda', exact: true })
      const geometry = () =>
        anchor.evaluate((element) => ({
          y: Math.round(element.getBoundingClientRect().top),
          scroll: element.ownerDocument.defaultView!.scrollY,
        }))
      const frameWidth = () =>
        anchor.evaluate((element) => element.ownerDocument.defaultView!.innerWidth)
      const layerAtTitle = () =>
        anchor.evaluate((element) => {
          const doc = element.ownerDocument
          const text = doc.createRange()
          text.selectNodeContents(element)
          const bounds = text.getBoundingClientRect()
          return doc
            .elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
            ?.closest('[data-sigil-id]')
            ?.getAttribute('data-sigil-id')
        })
      const snapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { root: editor.toJSON().root, steps: editor.engine.getHistory().entries.length }
        })
      const before = await snapshot()
      const locale = (en: string, zh: string) => (mobile ? en : zh)
      const button = (host: Locator, en: string, zh: string) =>
        host.getByRole('button', { name: locale(en, zh), exact: true })
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const title = locale('Adjust anchor spacing', '調整跳轉留白')
      const panel = page.getByRole('group', { name: title, exact: true })
      const spacing = panel.getByRole('spinbutton', {
        name: locale('Top spacing (px)', '頂端留白（px）'),
        exact: true,
      })
      const jump = button(panel, 'Test anchor jump', '試跳至錨點')
      const apply = button(panel, 'Apply spacing', '套用留白')
      const original = mobile ? 20 : 12
      const trySuggestion = button(panel, 'Suggest spacing', '試用建議留白')
      async function open(activate = use) {
        if (mobile) {
          await activate(button(page.locator('body'), 'Search commands', '搜尋指令'))
          const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
          await palette.getByRole('combobox').fill('scroll-margin-top')
          await activate(palette.getByRole('option', { name: title, exact: true }))
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const action = toolbar.getByRole('button', { name: title, exact: true })
          const more = toolbar.getByRole('button', { name: '更多元件操作', exact: true })
          await expect(action.or(more).first()).toBeVisible()
          if (!(await action.isVisible())) await use(more)
          await use(action)
        }
        await expect(spacing).toBeFocused()
      }

      await open()
      await expect(spacing).toHaveValue(String(original))
      await expect(apply).toBeDisabled()
      if (mobile) await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
      const beforeTrial = await geometry()
      await use(jump)
      await expect.poll(async () => (await geometry()).y).toBe(original)
      await expect.poll(layerAtTitle).toBe('workshop-header')
      const dock = frame.locator(
        mobile ? '[data-sigil-id="workshop-quick-links"]' : '[data-sigil-id="workshop-header"]',
      )
      const suggested = await dock.evaluate((el) =>
        Math.ceil(el.getBoundingClientRect().bottom + 8),
      )
      if (!mobile) {
        const dockStyle = await dock.getAttribute('style')
        await spacing.fill('28')
        await dock.evaluate((el: HTMLElement) =>
          el.style.setProperty('height', '100vh', 'important'),
        )
        await use(trySuggestion)
        await expect(
          panel.getByRole('status').filter({ hasText: '找不到能確認露出目的地的留白。' }),
        ).toBeVisible()
        await expect(spacing).toHaveValue('28')
        await expect(anchor).toHaveCSS('scroll-margin-top', '28px')
        await expect.poll(async () => (await geometry()).y).toBe(28)
        await dock.evaluate((el, style) => {
          if (style === null) el.removeAttribute('style')
          else el.setAttribute('style', style)
        }, dockStyle)
      }
      await use(trySuggestion)
      await expect(spacing).toHaveValue(String(suggested))
      await expect.poll(async () => (await geometry()).y).toBe(suggested)
      await expect(anchor).toBeInViewport({ ratio: 0.8 })
      await expect.poll(layerAtTitle).toBe('workshop-agenda')
      await use(button(panel, 'Show original spacing', '查看原留白'))
      await expect.poll(async () => (await geometry()).y).toBe(original)
      await expect(apply).toBeDisabled()
      await use(button(panel, 'Return to preview', '返回預覽'))
      await expect.poll(async () => (await geometry()).y).toBe(suggested)
      expect(await snapshot()).toEqual(before)
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('anchor-spacing-320.png'),
          animations: 'disabled',
        })
      await use(button(panel, 'Cancel', '取消'))
      await expect(panel).toBeHidden()
      await expect.poll(async () => (await geometry()).scroll).toBe(beforeTrial.scroll)
      expect(await snapshot()).toEqual(before)

      await use(button(page.locator('body'), 'Preview', '預覽'))
      await source.scrollIntoViewIfNeeded()
      await source.focus()
      const beforeLink = await geometry()
      const previewWidth = await frameWidth()
      await use(source)
      await expect(anchor).toBeFocused()
      await expect.poll(async () => (await geometry()).y).toBe(original)
      const issue = page.getByRole('group', {
        name: locale('Preview link issue', '預覽連結問題'),
        exact: true,
      })
      await expect(issue).toContainText(
        locale(
          'Destination may be covered by Summer workshop',
          '目的地可能被 Summer workshop 遮住',
        ),
      )
      const quickEdit = button(issue, 'Adjust anchor spacing', '調整跳轉留白')
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('covered-anchor-320.png'),
          animations: 'disabled',
        })
      const retest = button(panel, 'Apply and retest', '套用並重測')
      await use(quickEdit)
      await expect(spacing).toBeFocused()
      await expect(anchor).toHaveAttribute('data-sigil-selected', '1')
      await spacing.fill('88')
      await use(button(panel, 'Cancel', '取消'))
      await expect(anchor).toBeFocused()
      await expect(quickEdit).toBeVisible()
      await expect.poll(async () => (await geometry()).y).toBe(original)
      expect(await snapshot()).toEqual(before)

      await use(quickEdit)
      await expect(spacing).toBeFocused()
      await spacing.fill('30')
      await use(trySuggestion)
      await expect(spacing).toHaveValue(String(suggested))
      await expect(panel.getByRole('status').filter({ hasText: `${suggested} px` })).toBeVisible()
      expect(await snapshot()).toEqual(before)
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('anchor-spacing-suggestion-320.png'),
          animations: 'disabled',
        })
      await use(retest)
      await expect(panel).toBeHidden()
      await expect(issue).toBeHidden()
      await expect(anchor).toBeFocused()
      await expect.poll(frameWidth).toBe(previewWidth)
      await expect.poll(async () => (await geometry()).y).toBe(suggested)
      await expect.poll(layerAtTitle).toBe('workshop-agenda')
      const saved = await snapshot()
      const target = saved.root.children!.find(({ id }) => id === 'workshop-agenda')!
      expect(target.style?.['scroll-margin-top']).toBe(mobile ? '12px' : `${suggested}px`)
      expect(target.responsiveStyles?.mobile?.['scroll-margin-top']).toBe(
        mobile ? `${suggested}px` : '20px',
      )
      expect(saved.steps).toBe(before.steps + 1)

      const back = button(page.locator('body'), 'Back to previous position', '返回預覽上一處')
      await use(back)
      await expect(source).toBeFocused()
      await expect.poll(async () => (await geometry()).scroll).toBe(beforeLink.scroll)
      await expect(back).toBeDisabled()
      await use(button(page.locator('body'), 'Back to editing', '編輯'))

      if (mobile) {
        await open((control) => control.press('Enter'))
        await jump.press('Enter')
        await expect.poll(async () => (await geometry()).y).toBe(suggested)
        const inherit = button(panel, 'Preview inherited spacing', '預覽沿用上層')
        await expect(inherit).toBeInViewport({ ratio: 1 })
        await inherit.press('Enter')
        await expect(anchor).toHaveCSS('scroll-margin-top', '12px')
        await expect.poll(async () => (await geometry()).y).toBe(12)
        await apply.press('Enter')
        await expect(anchor).toHaveCSS('scroll-margin-top', '12px')
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot()).root).toEqual(mobile ? saved.root : before.root)
      expect(errors).toEqual([])
    })
  })
}
