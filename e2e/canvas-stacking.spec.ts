import { expect, test, type Locator } from '@playwright/test'
import type { HistoryEngine, Style } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK at 320 px' : 'Studio keyboard', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 740 : 860 },
      hasTouch: mobile,
    })

    test('previews real stacking order and saves one device-specific change', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections' : '/')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('[data-sigil-id]').first()).toBeVisible()
      if (mobile) await page.getByRole('button', { name: 'Mobile', exact: true }).tap()
      await page.evaluate((grid) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const placement: Style = grid
          ? { 'grid-area': '1 / 1' }
          : { position: 'absolute', top: '0', left: '0' }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'stack-example',
              type: 'section',
              style: {
                ...(grid ? { display: 'grid' } : { position: 'relative' }),
                'min-height': '186px',
              },
              children: [
                {
                  id: 'booking-card',
                  type: 'text',
                  tagName: 'p',
                  content: 'Workshop booking',
                  style: {
                    ...placement,
                    margin: '0',
                    width: '190px',
                    height: '110px',
                    padding: '12px',
                    background: '#c8e9dc',
                    color: '#132c29',
                  },
                },
                {
                  id: 'schedule-card',
                  type: 'text',
                  tagName: 'p',
                  content: 'Weekend schedule',
                  style: {
                    ...placement,
                    margin: '38px 0 0 28px',
                    width: '180px',
                    height: '100px',
                    padding: '12px',
                    background: '#f7debc',
                    color: '#2e2419',
                    'z-index': '4',
                  },
                },
                {
                  id: 'visit-card',
                  type: 'text',
                  tagName: 'p',
                  content: 'Visitor information',
                  style: {
                    ...placement,
                    margin: '58px 0 0 60px',
                    width: '148px',
                    height: '94px',
                    padding: '12px',
                    background: '#dce4fb',
                    color: '#1a2748',
                    'z-index': '2',
                  },
                },
              ],
            },
          ],
        })
        engine.select('booking-card')
      }, mobile)
      const card = frame.locator('[data-sigil-id="booking-card"]')
      const stackAtOverlap = () =>
        card.evaluate((el) => {
          const doc = el.ownerDocument
          const rect = el.getBoundingClientRect()
          return doc
            .elementsFromPoint(rect.left + 100, rect.top + 70)
            .filter((item) => item.matches('[data-sigil-id$="-card"]'))
            .map((item) => item.getAttribute('data-sigil-id'))
        })
      const topLayer = async () => (await stackAtOverlap())[0]
      const snapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { root: editor.toJSON().root, steps: editor.engine.getHistory().entries.length }
        })
      const before = await snapshot()
      const local = (en: string, zh: string) => (mobile ? en : zh)
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const button = (host: Locator, en: string, zh: string) =>
        host.getByRole('button', { name: local(en, zh), exact: true })
      const title = local('Adjust stacking order', '調整堆疊順序')
      const panel = page.getByRole('group', { name: title, exact: true })
      const value = panel.getByRole('textbox', {
        name: local('Stacking value (z-index)', '堆疊值（z-index）'),
        exact: true,
      })
      const apply = button(panel, 'Apply stacking value', '套用堆疊值')
      const reference = panel.getByRole('combobox', {
        name: local('Overlapping reference', '重疊參照元件'),
      })
      const front = button(panel, 'Try in front', '試放前方')
      const behind = button(panel, 'Try behind', '試放後方')
      async function open() {
        if (mobile) {
          await use(button(page.locator('body'), 'Search commands', '搜尋指令'))
          const palette = page.getByRole('dialog', { name: 'Command palette' })
          await palette.getByRole('combobox').fill('z-index')
          await use(palette.getByRole('option', { name: title, exact: true }))
        } else {
          const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
          const action = button(toolbar, 'Adjust stacking order', title)
          if (!(await action.isVisible()))
            await use(button(toolbar, 'More component actions', '更多元件操作'))
          await use(action)
        }
        await expect(value).toBeFocused()
      }

      await expect(card).toHaveCSS('position', mobile ? 'static' : 'absolute')
      await expect(card).toHaveCSS('z-index', 'auto')
      await expect.poll(topLayer).toBe('schedule-card')
      await open()
      await expect(value).toHaveValue('auto')
      if (mobile) await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
      await expect(reference.locator('option:checked')).toHaveText('Weekend schedule · z-index 4')
      await expect(reference.getByRole('option')).toHaveText([
        'Weekend schedule · z-index 4',
        'Visitor information · z-index 2',
      ])
      await use(front)
      await expect(value).toHaveValue('5')
      if (!mobile) await expect(front).toBeFocused()
      await expect.poll(topLayer).toBe('booking-card')
      expect(await snapshot()).toEqual(before)
      await use(button(panel, 'Show original order', '查看原順序'))
      await expect.poll(topLayer).toBe('schedule-card')
      await expect(apply).toBeDisabled()
      await expect(front).toBeDisabled()
      await use(button(panel, 'Return to preview', '返回預覽'))
      await expect.poll(topLayer).toBe('booking-card')
      await expect(card).toBeInViewport({ ratio: 0.8 })
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('stacking-references-320.png'),
          animations: 'disabled',
        })

      await reference.selectOption({ label: 'Visitor information · z-index 2' })
      await use(behind)
      await expect(value).toHaveValue('1')
      await expect.poll(stackAtOverlap).toEqual(['schedule-card', 'visit-card', 'booking-card'])

      await value.fill('2.5')
      await expect(value).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect.poll(topLayer).toBe('schedule-card')
      expect(await snapshot()).toEqual(before)
      await use(button(panel, 'Auto', '自動'))
      await expect(value).toHaveValue('auto')
      await expect(value).toHaveAttribute('aria-invalid', 'false')
      await use(button(panel, 'Cancel', '取消'))
      await expect(panel).toBeHidden()
      if (mobile) await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
      await expect(card).toHaveCSS('z-index', 'auto')

      await open()
      await use(front)
      await use(apply)
      await expect(panel).toBeHidden()
      await expect.poll(topLayer).toBe('booking-card')
      const saved = await snapshot()
      const booking = saved.root.children![0]!.children![0]!
      expect(booking.style?.['z-index']).toBe(mobile ? undefined : '5')
      expect(booking.responsiveStyles?.mobile?.['z-index']).toBe(mobile ? '5' : undefined)
      expect(saved.steps).toBe(before.steps + 1)

      if (mobile) {
        await open()
        await use(button(panel, 'Preview inherited order', '預覽沿用上層'))
        await expect.poll(topLayer).toBe('schedule-card')
        expect(await snapshot()).toEqual(saved)
        await use(apply)
        expect((await snapshot()).root).toEqual(before.root)
        expect((await snapshot()).steps).toBe(saved.steps + 1)
      } else {
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
        await expect.poll(topLayer).toBe('schedule-card')
        expect((await snapshot()).root).toEqual(before.root)
      }
      expect(errors).toEqual([])
    })
  })
}

test('remembers the narrow overlap used to select the covered layer', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.locator('[data-sigil-id]').first()).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'notice',
          type: 'section',
          style: { position: 'relative', height: '150px' },
          children: [
            {
              id: 'main-content',
              type: 'text',
              tagName: 'p',
              content: 'Main content',
              style: {
                position: 'absolute',
                top: '0',
                left: '0',
                margin: '0',
                width: '180px',
                height: '100px',
                background: '#c8e9dc',
              },
            },
            {
              id: 'corner-label',
              type: 'text',
              tagName: 'p',
              content: 'Corner label',
              style: {
                position: 'absolute',
                top: '0',
                left: '174px',
                margin: '0',
                width: '60px',
                height: '74px',
                background: '#f7debc',
                'z-index': '10',
              },
            },
          ],
        },
      ],
    })
    engine.select('main-content')
  })
  const target = frame.locator('[data-sigil-id="main-content"]')
  const title = '調整堆疊順序'
  const panel = page.getByRole('group', { name: title, exact: true })
  const front = panel.getByRole('button', { name: '試放前方', exact: true })
  const cancel = panel.getByRole('button', { name: '取消', exact: true })
  async function open() {
    await page.getByRole('button', { name: '搜尋指令', exact: true }).press('Enter')
    const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
    await palette.getByRole('combobox').fill('z-index')
    await palette.getByRole('combobox').press('Enter')
    await expect(panel).toBeVisible()
  }

  await open()
  await expect(front).toHaveCount(0)
  await cancel.press('Enter')
  const box = (await target.boundingBox())!
  await page.mouse.click(box.x + box.width - 3, box.y + 34, { button: 'right' })
  const show = page.getByRole('menuitem', { name: '選取重疊元件', exact: true })
  await show.press('ArrowRight')
  const overlap = page.getByRole('menu', { name: '選取重疊元件', exact: true })
  await overlap.getByRole('menuitem', { name: 'Main content', exact: true }).press('Enter')
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
  await open()
  await expect(panel.getByText('Corner label · z-index 10', { exact: true })).toBeVisible()
  await expect(front).toHaveAccessibleDescription('Corner label · z-index 10')
  await front.press('Enter')
  await expect(target).toHaveCSS('z-index', '11')
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const box = element.getBoundingClientRect()
        return element.ownerDocument
          .elementFromPoint(box.right - 3, box.top + 34)
          ?.getAttribute('data-sigil-id')
      }),
    )
    .toBe('main-content')
  await cancel.press('Enter')
  await expect(target).toHaveCSS('z-index', 'auto')
  expect(errors).toEqual([])
})
