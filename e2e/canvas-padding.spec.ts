import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

for (const width of [1440, 375, 320]) {
  const touch = width < 900
  const viewport = { width, height: touch ? 812 : 900 }
  test.describe(`${viewport.width}px 畫布內距`, () => {
    test.use({ viewport, hasTouch: touch })
    test('活動資訊可分邊拖曳及同步內距，單步套用後可復原、重做及重開', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const section = page.frameLocator('iframe[title="編輯畫布"]').locator('#event-info')
      const show = page
        .getByRole('toolbar', { name: '元件操作' })
        .getByRole('button', { name: '調整內距', exact: true })
      const group = page.getByRole('group', { name: '調整內距', exact: true })
      const value = group.getByRole('spinbutton', { name: '內距（px）', exact: true })
      const side = group.getByRole('combobox', { name: '方向', exact: true })
      const apply = group.getByRole('button', { name: '套用內距', exact: true })
      const cancel = group.getByRole('button', { name: '取消', exact: true })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function command(name: string) {
        if (touch && !(await button(name).isVisible())) await button('更多工具').tap()
        await activate(button(name))
      }
      if (touch) await button('圖層／設定').tap()
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const root = tree.getByRole('treeitem', { name: '活動頁', exact: true })
      if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
      const row = tree.getByRole('treeitem', { name: '活動資訊', exact: true })
      await row.press('Shift+F10')
      await activate(page.getByRole('menuitem', { name: '調整內距', exact: true }))
      await expect(side).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(group).toBeHidden()
      await expect(touch ? show : row).toBeFocused()
      await expect(section).toHaveCSS('padding', '24px')

      async function selectSection() {
        await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const target = (await section.boundingBox())!
        if (touch) await page.touchscreen.tap(target.x + 12, target.y + 12)
        else await page.mouse.click(target.x + 12, target.y + 12)
        await expect(section).toHaveAttribute('data-sigil-selected', '1')
      }
      await selectSection()
      await expect(section).toHaveCSS('padding', '24px')

      await activate(show)
      await expect(side).toHaveValue('top')
      await expect(value).toHaveValue('24')
      if (!touch) {
        await expect(side).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(value).toBeFocused()
      }
      await value.fill('60')
      await expect(section).toHaveCSS('padding-top', '60px')
      await side.selectOption('all')
      await expect(value).toHaveValue('')
      await expect(value).toHaveAttribute('placeholder', '不同數值')
      await expect(section).toHaveCSS('padding', '60px 24px 24px')
      await value.fill('30')
      await expect(section).toHaveCSS('padding', '30px')
      expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBeNull()
      if (touch) await cancel.tap()
      else await value.press('Escape')
      await expect(group).toBeHidden()
      await expect(show).toBeFocused()
      await expect(section).toHaveCSS('padding', '24px')
      if (touch) await button('更多工具').tap()
      await expect(button('復原')).toBeDisabled()
      if (touch) await button('更多工具').tap()

      await activate(show)
      await value.fill('36')
      await expect(section).toHaveCSS('padding-top', '36px')
      await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await expect(page.locator('[data-padding-handle]:visible')).toHaveCount(4)
      const touchDrag = touch && info.project.name === 'chromium'
      if (touch && !touchDrag) {
        await side.tap()
        await side.selectOption('right')
        await value.tap()
        await value.fill('40')
      } else {
        const handle = page.locator('[data-padding-handle="right"]')
        await expect
          .poll(async () => {
            const [grip, target] = await Promise.all([handle.boundingBox(), section.boundingBox()])
            if (!grip || !target) return Infinity
            return Math.abs(grip.y + grip.height / 2 - (target.y + target.height / 2))
          })
          .toBeLessThan(2)
        const box = (await handle.boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        if (touchDrag) {
          const session = await page.context().newCDPSession(page)
          try {
            await session.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [{ x, y }],
            })
            await session.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x: x - 16, y }],
            })
            await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          } finally {
            await session.detach()
          }
        } else {
          await page.mouse.move(x, y)
          await page.mouse.down()
          await page.mouse.move(x - 16, y, { steps: 6 })
          await page.mouse.up()
        }
      }
      await expect(section).toHaveCSS('padding', '36px 40px 24px 24px')
      await expect(side).toHaveValue('right')
      await expect(value).toHaveValue('40')
      await side.selectOption('vertical')
      await expect(value).toHaveValue('')
      await value.fill('36')
      await expect(section).toHaveCSS('padding', '36px 40px 36px 24px')
      await side.selectOption('horizontal')
      await expect(value).toHaveValue('')
      await value.fill('40')
      await expect(section).toHaveCSS('padding', '36px 40px')
      const controls = await group
        .locator(':is(select,input,button):visible')
        .evaluateAll((elements) =>
          elements.map((el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            return {
              control: el.getAttribute('aria-label') || el.textContent,
              x,
              y,
              width,
              height,
              hittable: el.contains(
                el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2),
              ),
            }
          }),
        )
      if (touch) {
        for (const box of controls) {
          expect(Math.min(box.width, box.height), box.control ?? '').toBeGreaterThanOrEqual(44)
          expect(box.hittable, box.control ?? '').toBe(true)
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
      }
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`canvas-padding-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await side.selectOption('all')
      await expect(value).toHaveValue('')
      await activate(apply)
      await expect(group).toBeHidden()
      await expect(show).toBeFocused()
      await command('復原')
      await expect(section).toHaveCSS('padding', '24px')
      await expect(button('復原')).toBeDisabled()
      await command('重做')
      await expect(section).toHaveCSS('padding', '36px 40px')
      await command('存檔')
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(section).toHaveCSS('padding', '36px 40px')
      if (touch) {
        await selectSection()
        await activate(show)
        const inherit = group.getByRole('button', { name: '預覽沿用上層', exact: true })
        expect((await inherit.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await activate(inherit)
        await expect(section).toHaveCSS('padding', '24px')
        await expect(page.locator('[data-padding-handle]:visible')).toHaveCount(0)
        await activate(apply)
        await expect(group).toBeHidden()
        await expect(section).toHaveCSS('padding', '24px')
        await command('復原')
        await expect(section).toHaveCSS('padding', '36px 40px')
        await page.setViewportSize({ width: 1440, height: 900 })
        await button('桌面').click()
        await expect(section).toHaveCSS('padding', '24px')
      }
      expect(errors).toEqual([])
      await info.attach('canvas-padding', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          input: touchDrag
            ? '16px touch drag'
            : touch
              ? 'touch and number field'
              : 'keyboard and 16px mouse drag',
          original: '24px',
          canceledAll: '30px',
          committed: '36px 40px',
          discardedDraftKeptStorageEmpty: true,
          layerMenuFocusAfterCancel: touch ? 'canvas padding action' : 'original tree item',
          historySteps: 1,
          controls,
        }),
      })
    })
  })
}
