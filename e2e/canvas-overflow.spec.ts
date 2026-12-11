import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const section: ComponentNode = {
  id: 'scroll-panel',
  type: 'section',
  name: 'Workshop timetable',
  style: {
    width: '200px',
    height: '128px',
    'box-sizing': 'border-box',
    overflow: 'visible',
    padding: '10px',
    background: '#fef0d6',
  },
  responsiveStyles: { mobile: { overflow: 'hidden', 'overflow-x': 'scroll', padding: '12px' } },
  children: [
    {
      id: 'title',
      type: 'text',
      tagName: 'h2',
      content: 'Workshop timetable',
      style: { width: '252px', 'font-size': '19px' },
    },
    ...['Morning · Woodcut', 'Noon · Studio tour', 'Afternoon · Colour printing'].map(
      (content, i) => ({
        id: `event-${i}`,
        type: 'text',
        tagName: 'p',
        content,
        style: { width: '252px', padding: '8px', background: '#e1eee2', color: '#283e39' },
      }),
    ),
  ],
}

const nestedScroll: ComponentNode = {
  id: 'schedule-board',
  type: 'section',
  name: 'Workshop schedule',
  style: { width: '235px', height: '170px', overflow: 'auto', background: '#fef0d6' },
  children: [
    {
      id: 'schedule-slots',
      type: 'section',
      name: 'Reservation slots',
      style: { width: '185px', height: '100px', overflow: 'auto', background: '#e1eee2' },
      children: ['Morning · Woodcut', 'Noon · Studio tour', 'Afternoon · Colour printing'].map(
        (content, i) => ({
          id: `schedule-slot-${i}`,
          type: 'text',
          tagName: 'p',
          content,
          style: { width: '360px', 'min-height': '95px', padding: '8px', margin: '0' },
        }),
      ),
    },
    {
      id: 'schedule-notes',
      type: 'text',
      tagName: 'p',
      content: 'If you need an accessible entrance, contact the workshop team.',
      style: { 'min-height': '220px', padding: '8px' },
    },
  ],
}

async function openNestedScroll(page: Page, mobile: boolean, selected = nestedScroll.id) {
  const errors = await prepareDemo(page)
  await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections' : '/')
  if (mobile) await page.getByRole('button', { name: 'Mobile', exact: true }).tap()
  await page.evaluate(
    ({ node, selected }) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [node, { id: 'page-notes', type: 'section', style: { 'min-height': '900px' } }],
      })
      engine.select(selected)
    },
    { node: nestedScroll, selected },
  )
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const board = frame.locator('[data-sigil-id="schedule-board"]')
  const slots = frame.locator('[data-sigil-id="schedule-slots"]')
  const positions = () =>
    slots.evaluate((el) => ({
      innerX: el.scrollLeft,
      innerY: el.scrollTop,
      innerMaxY: el.scrollHeight - el.clientHeight,
      outerY: el.parentElement!.scrollTop,
      pageY: el.ownerDocument.defaultView!.scrollY,
    }))
  async function containVerticalScroll() {
    await page.evaluate((style) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('schedule-slots', { style: { ...style, 'overscroll-behavior-y': 'contain' } })
    }, nestedScroll.children![0]!.style)
    await expect(slots).toHaveCSS('overscroll-behavior-y', 'contain')
    await slots.evaluate((el) => {
      el.parentElement!.scrollTop = 0
      el.scrollTop = el.scrollHeight
    })
  }
  return { frame, board, slots, positions, containVerticalScroll, errors }
}

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px' : 'Studio keyboard', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 720 : 860 },
      hasTouch: mobile,
    })

    test('scrolls nested canvas content before the enclosing area and preserves selection', async ({
      page,
      browserName,
    }) => {
      test.skip(mobile && browserName !== 'chromium', 'Touch swipes use Chromium CDP.')
      const { board, slots, positions, containVerticalScroll, errors } = await openNestedScroll(
        page,
        mobile,
      )
      const session = mobile ? await page.context().newCDPSession(page) : undefined
      const scroll = async (axis: 'x' | 'y', distance: number) => {
        const box = (await slots.boundingBox())!
        const start = { x: box.x + 130, y: box.y + 78 }
        const dx = axis === 'x' ? distance : 0
        const dy = axis === 'y' ? distance : 0
        if (session) {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [start],
          })
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: start.x - dx, y: start.y - dy }],
          })
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } else {
          await page.mouse.move(start.x, start.y)
          await page.mouse.wheel(dx, dy)
        }
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            }),
        )
      }

      try {
        await expect(board).toHaveAttribute('data-sigil-selected', '1')
        await scroll('y', 56)
        await expect.poll(async () => (await positions()).innerY).toBeGreaterThan(20)
        await scroll('x', 56)
        await expect.poll(async () => (await positions()).innerX).toBeGreaterThan(20)
        expect(await positions()).toMatchObject({ outerY: 0, pageY: 0 })

        await slots.evaluate((el) => {
          el.scrollTop = el.scrollHeight - el.clientHeight - 8
        })
        await scroll('y', 56)
        await expect.poll(async () => (await positions()).outerY).toBeGreaterThan(10)
        const afterChain = await positions()
        expect(afterChain.innerY).toBe(afterChain.innerMaxY)
        expect(afterChain.pageY).toBe(0)

        await containVerticalScroll()
        const atBoundary = await positions()
        await scroll('y', 56)
        expect(await positions()).toEqual(atBoundary)

        if (!mobile) {
          const width = () => slots.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
          const renderedWidth = await width()
          await page.getByRole('combobox', { name: '編輯倍率', exact: true }).selectOption('1.5')
          await slots.evaluate((el) => {
            el.scrollLeft = 0
          })
          await scroll('x', 60)
          await expect.poll(async () => (await positions()).innerX).toBe(40)
          expect(await width()).toBe(renderedWidth)
        }
        await expect(board).toHaveAttribute('data-sigil-selected', '1')
        expect(errors).toEqual([])
      } finally {
        await session?.detach()
      }
    })

    test('routes canvas arrow keys through the selected scroller and keeps page navigation available', async ({
      page,
    }) => {
      const { frame, slots, positions, containVerticalScroll, errors } = await openNestedScroll(
        page,
        mobile,
        'schedule-slot-0',
      )
      const selected = frame.locator('[data-sigil-id="schedule-slot-0"]')
      const viewport = page.locator('.sigil-canvas-viewport')
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      await expect(viewport).toHaveAttribute('aria-keyshortcuts', /\bShift\+ArrowDown\b/)
      await viewport.focus()

      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('ArrowRight')
      await expect.poll(positions).toMatchObject({ innerX: 40, innerY: 40, outerY: 0, pageY: 0 })
      await page.keyboard.press('Shift+ArrowDown')
      await expect.poll(positions).toMatchObject({ innerY: 40, outerY: 0, pageY: 40 })
      await page.keyboard.press('Home')

      await slots.evaluate((el) => {
        el.scrollTop = el.scrollHeight - el.clientHeight - 8
      })
      await page.keyboard.press('ArrowDown')
      await expect.poll(async () => (await positions()).outerY).toBe(32)
      const afterChain = await positions()
      expect(afterChain.innerY).toBe(afterChain.innerMaxY)
      expect(afterChain.pageY).toBe(0)

      await containVerticalScroll()
      const contained = await positions()
      await page.keyboard.press('ArrowDown')
      expect(await positions()).toEqual(contained)

      await page.keyboard.press('End')
      const pageEnd = (await positions()).pageY
      expect(pageEnd).toBeGreaterThan(170)
      await expect(slots).not.toBeInViewport()
      await page.keyboard.press('ArrowUp')
      await expect
        .poll(positions)
        .toMatchObject({ innerY: contained.innerY, outerY: 0, pageY: pageEnd - 40 })
      await expect(viewport).toBeFocused()
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      expect(errors).toEqual([])
    })

    test('previews axis overflow, clears device overrides and restores with undo', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections' : '/')
      if (mobile) await page.getByRole('button', { name: 'Mobile', exact: true }).tap()
      await page.evaluate((node) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [node] })
        engine.select(node.id)
      }, section)
      const draft = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return engine.getTree().children![0]
        })
      const undo = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
      const local = (en: string, zh: string) => (mobile ? en : zh)
      const button = (host: Locator, en: string, zh: string) =>
        host.getByRole('button', { name: local(en, zh), exact: true })
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const box = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="scroll-panel"]')
      const name = local('Adjust overflow', '調整內容溢出')
      const panel = page.getByRole('group', { name, exact: true })
      const x = panel.getByRole('combobox', { name: local('Horizontal overflow', '水平溢出') })
      const y = panel.getByRole('combobox', { name: local('Vertical overflow', '垂直溢出') })
      const apply = button(panel, 'Apply overflow', '套用溢出設定')
      const result = panel.locator('.sigil-appearance-overflow-result')
      const initialX = mobile ? 'scroll' : 'visible'
      const initialY = mobile ? 'hidden' : 'visible'
      async function open() {
        if (mobile) {
          await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
          const commands = page.getByRole('dialog', { name: 'Command palette' })
          await commands.getByRole('combobox').fill(name)
          await commands.getByRole('option', { name, exact: true }).tap()
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const edit = button(toolbar, 'Adjust overflow', name)
          if (!(await edit.isVisible()))
            await use(button(toolbar, 'More component actions', '更多元件操作'))
          await use(edit)
        }
      }

      const before = await draft()
      await expect(box).toHaveCSS('overflow-x', initialX)
      await expect(box).toHaveCSS('overflow-y', initialY)
      await open()
      await expect(x).toBeFocused()
      await expect(x).toHaveValue(initialX)
      await expect(y).toHaveValue(initialY)
      await x.selectOption('clip')
      await y.selectOption('auto')
      await expect(box).toHaveCSS('overflow-x', 'hidden')
      await expect(box).toHaveCSS('overflow-y', 'auto')
      await expect(box).toBeInViewport({ ratio: 0.8 })
      await expect(result).toContainText(
        local('Horizontal Hidden, vertical Scroll as needed', '水平隱藏、垂直需要時捲動'),
      )
      expect(await draft()).toEqual(before)
      expect(
        await box.evaluate((el) => {
          el.scrollTop = 20
          return el.scrollTop
        }),
      ).toBeGreaterThan(0)
      await use(button(panel, 'Show original', '查看原設定'))
      await expect(box).toHaveCSS('overflow-x', initialX)
      await expect(box).toHaveCSS('overflow-y', initialY)
      expect(await box.evaluate((el) => el.scrollTop)).toBe(0)
      await expect(apply).toBeDisabled()
      await use(button(panel, 'Return to preview', '返回預覽'))
      await expect(box).toHaveCSS('overflow-x', 'hidden')
      await use(button(panel, 'Cancel', '取消'))
      await expect(panel).toBeHidden()
      await expect(box).toHaveCSS('overflow-x', initialX)
      expect(await draft()).toEqual(before)

      await open()
      await x.selectOption('clip')
      await y.selectOption('auto')
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('canvas-overflow.png'),
          animations: 'disabled',
        })
      await use(apply)
      await expect(panel).toBeHidden()
      await expect(box).toHaveCSS('overflow-y', 'auto')
      const layer = mobile ? (await draft())?.responsiveStyles?.mobile : (await draft())?.style
      expect(layer).toMatchObject({ 'overflow-x': 'clip', 'overflow-y': 'auto' })
      await undo()
      expect(await draft()).toEqual(before)
      await expect(box).toHaveCSS('overflow-x', initialX)

      if (mobile) {
        await open()
        await use(button(panel, 'Preview inherited', '預覽沿用上層'))
        await expect(box).toHaveCSS('overflow-x', 'visible')
        await expect(box).toHaveCSS('overflow-y', 'visible')
        expect(await draft()).toEqual(before)
        await use(apply)
        await expect(panel).toBeHidden()
        expect((await draft())?.responsiveStyles?.mobile).toEqual({ padding: '12px' })
        expect((await draft())?.style).toEqual(before?.style)
        await undo()
        expect(await draft()).toEqual(before)
        await expect(box).toHaveCSS('overflow-x', initialX)
      } else {
        await box.evaluate((el) => {
          const style = el.ownerDocument.createElement('style')
          style.textContent = '[data-sigil-id="scroll-panel"]{overflow-x:clip!important}'
          el.ownerDocument.head.append(style)
        })
        await open()
        await expect(x).toBeDisabled()
        await expect(y).toBeFocused()
        await y.selectOption('auto')
        await expect(box).toHaveCSS('overflow-y', 'auto')
        await use(apply)
        expect((await draft())?.style).toEqual({ ...before?.style, 'overflow-y': 'auto' })
        await undo()
        expect(await draft()).toEqual(before)
      }
      expect(errors).toEqual([])
    })
  })
}
