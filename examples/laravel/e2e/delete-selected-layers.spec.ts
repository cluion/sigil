import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '木作工作坊' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'check-in',
        type: 'text',
        tagName: 'h2',
        content: '早場報到',
        attributes: { id: 'morning-check-in' },
      },
      {
        id: 'host-note',
        type: 'section',
        name: '主辦備註',
        children: [
          { id: 'protected', type: 'text', tagName: 'p', content: '保留原始紀錄', locked: true },
        ],
      },
      {
        id: 'temporary-link',
        type: 'text',
        tagName: 'a',
        content: '暫用報到入口',
        attributes: { href: '#morning-check-in' },
      },
      {
        id: 'visitor-link',
        type: 'text',
        tagName: 'a',
        content: '查詢活動時間',
        attributes: { href: '#morning-check-in', 'aria-describedby': 'morning-check-in' },
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('檢查鎖定子圖層和保留的參照，刪除後可一次復原', async ({ page }, info) => {
      const key = 'delete-selected-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, draft)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      const choose = (name: string) =>
        touch ? row(name).locator('.sigil-layer-label').tap() : row(name).press('Space')
      const drawer = page.locator('[data-compact-panel="settings"]')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const heading = canvas.locator('#morning-check-in')
      const hostNote = canvas.getByText('保留原始紀錄')
      const temporaryLink = canvas.getByRole('link', { name: '暫用報到入口' })
      const visitorLink = canvas.getByRole('link', { name: '查詢活動時間' })

      if (touch) await button('圖層／設定').tap()
      await activate(button('多選圖層'))
      await choose('早場報到')
      await choose('主辦備註')
      const actions = layerActions(page, activate)
      const dialog = page.getByRole('dialog', { name: '刪除 2 個圖層？' })
      const cancel = dialog.getByRole('button', { name: '取消' })
      const confirm = dialog.getByRole('button', { name: '刪除圖層' })
      await actions.choose('刪除所選')
      await expect(cancel).toBeFocused()
      await expect(dialog.getByText('所選範圍包含鎖定圖層。請先解鎖後再刪除。')).toBeVisible()
      await expect(confirm).toBeDisabled()
      await activate(cancel)
      await expect(actions.trigger).toBeFocused()
      await expect(heading).toHaveCount(1)
      await expect(hostNote).toHaveCount(1)

      await choose('主辦備註')
      await choose('暫用報到入口')
      if (touch) {
        await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
        await layerActions(page, activate, 'canvas').choose('刪除所選')
      } else await row('暫用報到入口').press('Delete')
      await expect(cancel).toBeFocused()
      await expect(dialog.getByRole('listitem')).toHaveText(['早場報到', '暫用報到入口'])
      await expect(dialog.getByRole('status')).toHaveText(
        '保留的圖層中，有 2 處連結或其他參照會失去目標。',
      )
      if (touch) {
        const box = (await confirm.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
      } else {
        await cancel.press('Escape')
        await expect(row('暫用報到入口')).toBeFocused()
        await expect(temporaryLink).toHaveCount(1)
        await row('暫用報到入口').press('Backspace')
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'delete-layers-mobile' : 'delete-layers-desktop', {
          contentType: 'image/png',
          body: await page.screenshot(),
        })
      await activate(confirm)
      await expect(page.getByRole('status').filter({ hasText: '已刪除 2 個圖層' })).toBeVisible()
      if (touch) {
        await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
        await expect(drawer).toHaveAttribute('data-open', 'false')
      } else await expect(row('主辦備註')).toBeFocused()
      await expect(heading).toHaveCount(0)
      await expect(temporaryLink).toHaveCount(0)
      await expect(visitorLink).toHaveAttribute('href', '#morning-check-in')
      await expect(hostNote).toHaveCount(1)

      if (!(await button('復原').isVisible())) await activate(button('更多工具'))
      await activate(button('復原'))
      await expect(button('復原')).toBeDisabled()
      await expect(canvas.locator('[data-sigil-id="page"] > [data-sigil-id]')).toHaveText([
        '早場報到',
        '保留原始紀錄',
        '暫用報到入口',
        '查詢活動時間',
      ])
      await activate(button('重做'))
      await expect(heading).toHaveCount(0)
      if (!(await button('存檔').isVisible())) await activate(button('更多工具'))
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await activate(button('存檔'))
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(hostNote).toHaveCount(1)
      await expect(visitorLink).toHaveAttribute('aria-describedby', 'morning-check-in')
      await expect(heading).toHaveCount(0)
      await expect(temporaryLink).toHaveCount(0)
    })
  })
}
