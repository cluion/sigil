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

    test('previews the position and saves or clears the current device offsets', async ({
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
              id: 'workshop-board',
              type: 'section',
              style: {
                position: 'relative',
                width: '250px',
                height: '180px',
                padding: '0',
                background: '#e7e8fb',
              },
              children: [
                {
                  id: 'booking-banner',
                  type: 'text',
                  tagName: 'p',
                  content: 'Registration opens Friday',
                  style: {
                    position: 'static',
                    margin: '0',
                    padding: '10px',
                    width: '130px',
                    background: '#ffe4ba',
                    color: '#49321b',
                  },
                  responsiveStyles: {
                    mobile: {
                      position: 'absolute',
                      inset: '12px auto auto 24px',
                      'inset-inline-start': '26px',
                      'font-weight': '700',
                    },
                  },
                },
              ],
            },
          ],
        })
        engine.select('booking-banner')
      })
      const banner = frame.locator('[data-sigil-id="booking-banner"]')
      const snapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { root: editor.toJSON().root, steps: editor.engine.getHistory().entries.length }
        })
      const position = () =>
        banner.evaluate((element) => {
          const bounds = element.getBoundingClientRect()
          const parent = element.parentElement!.getBoundingClientRect()
          return {
            left: Math.round(bounds.left - parent.left),
            top: Math.round(bounds.top - parent.top),
            viewportLeft: Math.round(bounds.left),
            viewportTop: Math.round(bounds.top),
          }
        })
      const before = await snapshot()
      const local = (en: string, zh: string) => (mobile ? en : zh)
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const button = (host: Locator, en: string, zh: string) =>
        host.getByRole('button', { name: local(en, zh), exact: true })
      const title = local('Adjust positioning', '調整定位')
      const panel = page.getByRole('group', { name: title, exact: true })
      const mode = panel.getByRole('combobox', { name: local('Position', '定位方式'), exact: true })
      const top = panel.getByRole('textbox', { name: local('Top', '上（top）'), exact: true })
      const left = panel.getByRole('textbox', { name: local('Left', '左（left）'), exact: true })
      const apply = button(panel, 'Apply positioning', '套用定位')
      async function open(focus = mode) {
        if (mobile) {
          await use(button(page.locator('body'), 'Search commands', '搜尋指令'))
          const palette = page.getByRole('dialog', { name: 'Command palette' })
          await palette.getByRole('combobox').fill('inset')
          await use(palette.getByRole('option', { name: title, exact: true }))
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const action = button(toolbar, 'Adjust positioning', title)
          const more = button(toolbar, 'More component actions', '更多元件操作')
          await expect(action.or(more).first()).toBeVisible()
          if (!(await action.isVisible())) await use(more)
          await use(action)
        }
        await expect(focus).toBeFocused()
      }

      await open()
      const original = await position()
      await expect(mode).toHaveValue(mobile ? 'absolute' : 'static')
      await expect(apply).toBeDisabled()
      if (mobile) {
        await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
        await expect(top).toHaveAttribute('placeholder', '12px')
        await expect(left).toHaveAttribute('placeholder', '26px')
        await expect(panel.getByRole('textbox', { name: 'Right', exact: true })).toHaveAttribute(
          'placeholder',
          'auto',
        )
        await expect(panel.getByRole('textbox', { name: 'Bottom', exact: true })).toHaveAttribute(
          'placeholder',
          'auto',
        )
        await mode.selectOption('fixed')
      } else {
        await expect(left).toBeHidden()
        await mode.selectOption('absolute')
      }
      await expect(banner).toHaveCSS('position', mobile ? 'fixed' : 'absolute')
      await top.fill('32')
      await left.fill(mobile ? '24px' : '20%')
      if (mobile) {
        await expect.poll(position).toMatchObject({ viewportTop: 32, viewportLeft: 24 })
      } else {
        await expect.poll(position).toMatchObject({ top: 32, left: 50 })
      }
      await expect(banner).toBeInViewport({ ratio: 0.8 })
      expect(await snapshot()).toEqual(before)
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('position-320.png'), animations: 'disabled' })
      await use(button(panel, 'Show original position', '查看原位置'))
      await expect(banner).toHaveCSS('position', mobile ? 'absolute' : 'static')
      await expect.poll(position).toEqual(original)
      await expect(apply).toBeDisabled()
      await use(button(panel, 'Return to preview', '返回預覽'))
      await expect(banner).toHaveCSS('position', mobile ? 'fixed' : 'absolute')

      await top.fill('bad-value')
      await expect(top).toHaveAttribute('aria-invalid', 'true')
      await expect(left).toHaveAttribute('aria-invalid', 'false')
      await expect(apply).toBeDisabled()
      await top.fill('32')
      await use(apply)
      await expect(panel).toBeHidden()
      await expect(banner).toHaveCSS('position', mobile ? 'fixed' : 'absolute')
      const saved = await snapshot()
      const node = saved.root.children![0]!.children![0]!
      const declarations = mobile ? node.responsiveStyles?.mobile : node.style
      expect(declarations).toMatchObject({
        position: mobile ? 'fixed' : 'absolute',
        left: mobile ? '24px' : '20%',
        top: '32px',
      })
      expect(saved.steps).toBe(before.steps + 1)

      if (mobile) {
        expect(declarations).toMatchObject({
          inset: '12px auto auto 24px',
          'inset-inline-start': '26px',
        })
        await expect.poll(position).toMatchObject({ viewportTop: 32, viewportLeft: 24 })
        await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
        await open()
        await use(button(panel, 'Preview inherited position', '預覽沿用上層'))
        await expect(banner).toHaveCSS('position', 'static')
        expect(await snapshot()).toEqual(saved)
        await use(apply)
        expect(
          (await snapshot()).root.children![0]!.children![0]!.responsiveStyles?.mobile,
        ).toEqual({
          'font-weight': '700',
        })
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot()).root).toEqual(mobile ? saved.root : before.root)
      if (!mobile) {
        await banner.evaluate((element: HTMLElement) =>
          element.style.setProperty('position', 'static', 'important'),
        )
        const cancel = button(panel, 'Cancel', '取消')
        await open(cancel)
        await expect(mode).toBeDisabled()
        await expect(panel.getByRole('status')).toContainText('定位由較高優先順序的 CSS 控制。')
        await expect(apply).toBeDisabled()
        await use(cancel)
      }
      expect(errors).toEqual([])
    })

    test('moves a right-anchored label on the canvas before applying its offsets', async ({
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
              id: 'program-board',
              type: 'section',
              style: {
                position: 'relative',
                width: '250px',
                height: '180px',
                'background-color': '#e0e7ff',
                transform: 'scaleX(.8)',
              },
              children: [
                {
                  id: 'program-badge',
                  type: 'text',
                  tagName: 'p',
                  content: '12 seats left',
                  style: {
                    position: 'absolute',
                    right: '30px',
                    top: '24px',
                    width: '112px',
                    height: '44px',
                    margin: '0',
                    'line-height': '44px',
                    'text-align': 'center',
                    'background-color': '#fed7aa',
                    color: '#431407',
                  },
                },
                {
                  id: 'program-time',
                  type: 'text',
                  tagName: 'p',
                  content: 'Starts at 10:00',
                  style: {
                    position: 'absolute',
                    right: '52px',
                    top: '102px',
                    width: '112px',
                    height: '44px',
                    margin: '0',
                    'line-height': '44px',
                    'text-align': 'center',
                    'background-color': '#dbeafe',
                  },
                },
                {
                  id: 'hidden-program-summary',
                  type: 'text',
                  content: 'Hidden alignment candidate',
                  style: {
                    position: 'absolute',
                    right: '56px',
                    top: '106px',
                    width: '112px',
                    height: '44px',
                    margin: '0',
                    visibility: 'hidden',
                  },
                },
              ],
            },
          ],
        })
        engine.select('program-badge')
      })
      const target = frame.locator('[data-sigil-id="program-badge"]')
      const peer = frame.locator('[data-sigil-id="program-time"]')
      const board = frame.locator('[data-sigil-id="program-board"]')
      const tree = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().root)
      const before = await tree()
      const local = (en: string, zh: string) => (mobile ? en : zh)
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const title = local('Adjust positioning', '調整定位')
      const palette = page.getByRole('dialog', {
        name: local('Command palette', '指令面板'),
        exact: true,
      })
      async function openPositioning() {
        await use(
          page.getByRole('button', { name: local('Search commands', '搜尋指令'), exact: true }),
        )
        await palette.getByRole('combobox').fill(title)
        await use(palette.getByRole('option', { name: title, exact: true }))
      }
      await expect(board).toHaveCSS('padding-left', '8px')
      await openPositioning()
      await expect(board).toHaveCSS('padding-left', '0px')
      const panel = page.getByRole('group', { name: title, exact: true })
      const grip = page.getByRole('button', {
        name: local('Move positioned component', '移動已定位元件'),
        exact: true,
      })
      const right = panel.getByRole('textbox', { name: local('Right', '右（right）'), exact: true })
      const top = panel.getByRole('textbox', { name: local('Top', '上（top）'), exact: true })
      await expect(grip).toBeVisible()
      await grip.press('ArrowRight')
      await expect(right).toHaveValue('29px')
      await grip.press('Shift+ArrowDown')
      await expect(top).toHaveValue('34px')

      const touch =
        mobile && info.project.name === 'chromium'
          ? await page.context().newCDPSession(page)
          : undefined
      async function releaseBadge() {
        if (touch)
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        else await page.mouse.up()
      }
      async function dragBy(offsetX: number, offsetY: number) {
        const bounds = (await target.boundingBox())!
        const handle = (await grip.boundingBox())!
        const x = Math.round(handle.x + handle.width / 2)
        const y = Math.round(handle.y + handle.height / 2)
        const dx = Math.round((bounds.width / 112) * offsetX)
        const dy = Math.round((bounds.height / 44) * offsetY)
        if (touch) {
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x, y }],
          })
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: x + dx, y: y + dy }],
          })
        } else {
          await page.mouse.move(x, y)
          await page.mouse.down()
          await page.mouse.move(x + dx, y + dy, { steps: 4 })
        }
        return { bounds, dx }
      }
      async function dragBadge() {
        const { bounds, dx } = await dragBy(20, 16)
        await expect(right).toHaveValue('9px')
        await expect(top).toHaveValue('50px')
        await expect
          .poll(async () => Math.abs((await target.boundingBox())!.x - bounds.x - dx))
          .toBeLessThan(1)
      }
      await dragBadge()
      expect(await tree()).toEqual(before)
      await page.keyboard.press('Escape')
      await releaseBadge()
      await expect(right).toHaveValue('29px')
      await expect(top).toHaveValue('34px')
      await dragBadge()
      await releaseBadge()
      await use(
        panel.getByRole('button', {
          name: local('Show original position', '查看原位置'),
          exact: true,
        }),
      )
      await expect(grip).toBeHidden()
      await expect(target).toHaveCSS('right', '30px')
      await use(
        panel.getByRole('button', { name: local('Return to preview', '返回預覽'), exact: true }),
      )
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('position-move-320.png'),
          animations: 'disabled',
        })
      await use(
        panel.getByRole('button', { name: local('Apply positioning', '套用定位'), exact: true }),
      )
      await expect(grip).toHaveCount(0)
      const saved = (await tree()).children![0]!.children![0]!
      expect(mobile ? saved.responsiveStyles?.mobile : saved.style).toMatchObject({
        right: '9px',
        top: '50px',
      })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await tree()).toEqual(before)

      await openPositioning()
      const alignment = panel.locator('.sigil-position-alignment')
      const snap = alignment.getByRole('checkbox', {
        name: local('Snap to parent while dragging', '拖曳時吸附父層'),
      })
      const snapSiblings = alignment.getByRole('checkbox', {
        name: local('Snap to siblings while dragging', '拖曳時吸附同層元件'),
      })
      const guide = (axis: 'x' | 'y') =>
        page.locator(`.sigil-position-alignment-line[data-axis="${axis}"]`)
      await use(alignment.locator('summary'))
      await expect(snap).not.toBeChecked()
      await expect(snapSiblings).not.toBeChecked()
      const center = alignment.getByRole('button', {
        name: local('Center horizontally', '水平置中'),
        exact: true,
      })
      await use(center)
      await expect(right).toHaveValue('69px')
      await expect(guide('x')).toBeVisible()
      await use(
        alignment.getByRole('button', {
          name: local('Top edge', '靠上'),
          exact: true,
        }),
      )
      await expect(top).toHaveValue('0px')
      await expect(guide('x')).toBeHidden()
      await expect(guide('y')).toBeVisible()
      await dragBy(66, 0)
      await expect(right).toHaveValue('3px')
      await expect(guide('x')).toBeHidden()
      await page.keyboard.press('Escape')
      await releaseBadge()
      await expect(right).toHaveValue('69px')
      if (mobile) await snap.tap()
      else await snap.press('Space')
      await expect(snap).toBeChecked()
      await dragBy(66, 0)
      await expect(right).toHaveValue('0px')
      await expect(guide('x')).toBeVisible()
      await expect
        .poll(async () => {
          const [outer, badge] = await Promise.all([board.boundingBox(), target.boundingBox()])
          return Math.abs(outer!.x + outer!.width - badge!.x - badge!.width)
        })
        .toBeLessThan(1)
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('position-alignment-320.png'),
          animations: 'disabled',
        })
      await releaseBadge()
      await expect(guide('x')).toBeHidden()
      expect(await tree()).toEqual(before)
      await use(center)
      await expect(right).toHaveValue('69px')
      if (mobile) await snapSiblings.tap()
      else await snapSiblings.press('Space')
      await expect(snapSiblings).toBeChecked()
      await dragBy(13, 0)
      await expect(right).toHaveValue('52px')
      await expect(guide('x')).toBeVisible()
      await expect
        .poll(async () => {
          const [line, reference, badge] = await Promise.all([
            guide('x').boundingBox(),
            peer.boundingBox(),
            target.boundingBox(),
          ])
          return Math.abs(line!.height - (reference!.y + reference!.height - badge!.y))
        })
        .toBeLessThan(2)
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('position-snap-siblings-320.png') })
      await releaseBadge()
      await expect(guide('x')).toBeHidden()
      expect(await tree()).toEqual(before)
      await use(
        panel.getByRole('button', { name: local('Apply positioning', '套用定位'), exact: true }),
      )
      const aligned = (await tree()).children![0]!.children![0]!
      expect(mobile ? aligned.responsiveStyles?.mobile : aligned.style).toMatchObject({
        right: '52px',
        top: '0px',
      })
      await expect(board).toHaveCSS('padding-left', '8px')
      await use(page.getByRole('button', { name: local('Preview', '預覽'), exact: true }))
      await expect(board).toHaveCSS('padding-left', '0px')
      await expect
        .poll(async () => {
          const [reference, badge] = await Promise.all([peer.boundingBox(), target.boundingBox()])
          return Math.abs(reference!.x - badge!.x)
        })
        .toBeLessThan(1)
      await use(page.getByRole('button', { name: local('Back to editing', '編輯'), exact: true }))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await tree()).toEqual(before)

      if (!mobile) {
        await target.evaluate((element) => {
          const style = element.ownerDocument.createElement('style')
          style.textContent =
            '[data-sigil-id="program-badge"] { width: auto !important; left: 32px; }'
          element.ownerDocument.head.append(style)
        })
        await openPositioning()
        await expect(grip).toBeVisible()
        const width = (await target.boundingBox())!.width
        await grip.press('ArrowRight')
        await expect(right).toHaveValue('')
        await grip.press('ArrowDown')
        await expect(top).toHaveValue('25px')
        expect((await target.boundingBox())!.width).toBeCloseTo(width)
        await grip.press('Escape')
        expect(await tree()).toEqual(before)
      }
      expect(errors).toEqual([])
    })
  })
}
