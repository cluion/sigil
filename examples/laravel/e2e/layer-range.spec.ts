import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '紙藝展覽' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'board',
        type: 'section',
        name: '參觀資訊',
        attributes: { id: 'board' },
        children: [
          {
            id: 'arrival',
            type: 'text',
            tagName: 'h2',
            content: '入場流程',
            attributes: { id: 'arrival' },
          },
          { id: 'travel', type: 'text', tagName: 'p', content: '交通資訊' },
          {
            id: 'route',
            type: 'text',
            tagName: 'a',
            content: '查看入場流程',
            attributes: { href: '#arrival' },
          },
          { id: 'lock', type: 'text', tagName: 'p', content: '主辦備註', locked: true },
          { id: 'next', type: 'text', tagName: 'p', content: '下一場活動' },
        ],
      },
      { id: 'footer', type: 'text', tagName: 'p', content: '場館資訊' },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('選取同層範圍，於鎖定圖層前建立整批副本', async ({ page }, info) => {
      const key = `layer-range-${touch ? 'touch' : 'keyboard'}-${info.repeatEachIndex}`
      await seedEditorPage(page, key, draft)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      const drawer = page.locator('[data-compact-panel="settings"]')
      if (touch) await button('圖層／設定').tap()
      const parent = row('參觀資訊')
      if ((await parent.getAttribute('aria-expanded')) === 'false') {
        if (touch) await parent.getByRole('button', { name: '展開子圖層 · 參觀資訊' }).tap()
        else await parent.press('ArrowRight')
      }
      const selected = tree.getByRole('treeitem', { selected: true })
      if (touch) {
        await button('多選圖層').tap()
        await row('交通資訊').locator('.sigil-layer-label').tap()
        const actions = layerActions(page, activate)
        const chooseRange = () => actions.choose('選取連續圖層')
        const status = drawer.locator('.sigil-layer-batch').getByRole('status')
        await chooseRange()
        await expect(status).toHaveText('從「交通資訊」開始連選。請選擇終點。')
        const cancelRange = drawer.getByRole('button', { name: '取消連選', exact: true })
        expect((await cancelRange.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        if (info.project.name === 'chromium')
          await info.attach('layer-range-mobile', {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
        await row('下一場活動').locator('.sigil-layer-label').tap()
        await expect(status).toContainText('未被鎖定圖層隔開的終點')
        await expect(selected).toHaveCount(1)
        await cancelRange.tap()
        await expect(actions.trigger).toBeFocused()
        await expect(selected).toHaveCount(1)
        await chooseRange()
        await row('查看入場流程').locator('.sigil-layer-label').tap()
        await expect(row('查看入場流程')).toBeFocused()
        await expect(selected).toHaveCount(2)
        await expect(row('入場流程')).toHaveAttribute('aria-selected', 'false')
      } else {
        await row('交通資訊').press('Shift+End')
        await expect(row('查看入場流程')).toBeFocused()
        await expect(selected).toHaveCount(2)
        await row('查看入場流程').press('Shift+ArrowDown')
        await expect(row('查看入場流程')).toBeFocused()
        await expect(
          page.getByRole('status').filter({ hasText: '已到可連選的同層範圍。' }),
        ).toBeVisible()
        await page.keyboard.press('Shift+Home')
        await expect(row('入場流程')).toBeFocused()
        await expect(row('查看入場流程')).toHaveAttribute('aria-selected', 'false')
        await expect(button('復原')).toBeDisabled()
      }
      const siblings = button('選取同層')
      if (touch) {
        const box = (await siblings.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
      }
      await activate(siblings)
      await expect(siblings).toBeFocused()
      expect(
        await selected.evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-layer-id')),
        ),
      ).toEqual(['arrival', 'travel', 'route'])
      await expect(row('主辦備註')).toHaveAttribute('aria-selected', 'false')
      await expect(row('下一場活動')).toHaveAttribute('aria-selected', 'false')
      await expect(row('場館資訊')).toHaveAttribute('aria-selected', 'false')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const section = frame.locator('#board')
      const copy = section.locator('#arrival-copy')
      const copiedLink = section.locator('a[href="#arrival-copy"]')
      await expect(section.locator('[data-sigil-batch-selected]')).toHaveCount(2)
      const actions = layerActions(page, activate)
      const toolbar = actions.trigger.locator('..')
      await expect(toolbar.getByRole('status')).toHaveText('已選 3 個元件')
      if (touch) {
        expect((await toolbar.boundingBox())!.height).toBeLessThanOrEqual(55)
        await expect(row('交通資訊')).toBeInViewport()
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'layer-actions-mobile' : 'layer-actions-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      const duplicate = actions.item('建立所選圖層副本')
      if (touch) {
        await actions.trigger.tap()
        const menu = (await actions.menu.boundingBox())!
        expect(menu.x).toBeGreaterThanOrEqual(0)
        expect(menu.y).toBeGreaterThanOrEqual(0)
        expect(menu.x + menu.width).toBeLessThanOrEqual(320)
        expect(menu.y + menu.height).toBeLessThanOrEqual(760)
        expect((await duplicate.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        if (info.project.name === 'chromium')
          await info.attach('layer-actions-mobile-menu', {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
        await actions.trigger.tap()
        await expect(actions.menu).toBeHidden()
        await expect(selected).toHaveCount(3)
        await actions.trigger.tap()
      } else {
        await actions.trigger.press('ArrowDown')
        await expect(actions.trigger).toHaveAttribute('aria-expanded', 'true')
        await expect(actions.item('移動所選')).toBeFocused()
        await page.keyboard.press('ArrowDown')
        await expect(duplicate).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(actions.menu).toBeHidden()
        await expect(actions.trigger).toBeFocused()
        await expect(selected).toHaveCount(3)
        await actions.trigger.press('Enter')
        await page.keyboard.press('Tab')
        await expect(actions.menu).toBeHidden()
        await expect(actions.trigger).not.toBeFocused()
        await actions.trigger.press('Enter')
      }
      await activate(duplicate)
      await expect(selected).toHaveCount(3)
      await expect(copy).toHaveText('入場流程')
      await expect(copiedLink.locator('+ [data-sigil-id="lock"]')).toHaveText('主辦備註')
      await expect(section.locator(':scope > [data-sigil-id]')).toHaveCount(8)

      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      if (!(await button('復原').isVisible())) await activate(button('更多工具'))
      await activate(button('復原'))
      await expect(button('復原')).toBeDisabled()
      await expect(section.locator(':scope > [data-sigil-id]')).toHaveCount(5)
      await activate(button('重做'))
      await expect(copiedLink).toHaveText('查看入場流程')
      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await activate(save)
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(copiedLink).toHaveText('查看入場流程')
      await expect(copy).toHaveText('入場流程')
    })
  })
}
