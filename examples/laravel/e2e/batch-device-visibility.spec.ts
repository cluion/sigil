import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const doc: SigilDoc = {
  version: 1,
  meta: { title: '週末插畫課' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'overview',
        name: '活動介紹',
        type: 'section',
        tagName: 'div',
        attributes: { id: 'overview' },
        style: { display: 'grid', 'grid-template-columns': '1fr 1fr' },
        children: [{ id: 'overview-title', type: 'text', tagName: 'h2', content: '課程簡介' }],
      },
      {
        id: 'note',
        type: 'text',
        tagName: 'p',
        content: '集合時間',
        attributes: { id: 'meeting' },
      },
      {
        id: 'join',
        type: 'text',
        tagName: 'a',
        content: '預約入口',
        attributes: { href: '#registration' },
        hidden: true,
      },
      {
        id: 'target',
        type: 'text',
        tagName: 'h2',
        content: '報名資訊',
        attributes: { id: 'registration' },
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

    test('批次設定桌面與手機顯示，保留平板原本不同的設定', async ({ page, browser }, info) => {
      const key = touch ? 'batch-visibility-touch' : 'batch-visibility-keyboard'
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      const drawer = page.locator('[data-compact-panel="settings"]')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const intro = row('活動介紹')
      const entry = row('預約入口')
      const globallyHidden = entry.locator('[data-layer-action="visibility"]')
      if (touch) await button('圖層／設定').tap()
      await activate(button('多選圖層'))
      for (const layer of [entry, intro]) {
        if (touch) await layer.locator('.sigil-layer-label').tap()
        else await layer.press('Space')
      }
      const actions = layerActions(page, activate, touch ? 'layers' : 'canvas')
      const dialog = page.getByRole('dialog', { name: '裝置顯示', exact: true })
      const field = (name: string) => dialog.getByRole('combobox', { name, exact: true })
      const btnApply = dialog.getByRole('button', { name: '套用', exact: true })
      await expect(globallyHidden).toHaveAttribute('aria-pressed', 'true')
      await actions.choose('裝置顯示')
      await expect(field('桌面')).toBeFocused()
      await expect(btnApply).toBeDisabled()
      for (const device of ['桌面', '平板', '手機'])
        await expect(field(device)).toHaveAccessibleDescription('顯示 1 · 隱藏 1')
      await field('手機').selectOption('hide')
      await expect(field('手機')).toHaveAccessibleDescription('顯示 0 · 隱藏 2')
      if (touch) await dialog.getByRole('button', { name: '取消' }).tap()
      else await field('手機').press('Escape')
      await expect(dialog).toBeHidden()
      await expect(actions.trigger).toBeFocused()
      await expect(globallyHidden).toHaveAttribute('aria-pressed', 'true')
      await expect(intro).not.toHaveAttribute('aria-describedby')

      await actions.choose('裝置顯示')
      await field('桌面').selectOption('show')
      await field('手機').selectOption('hide')
      await expect(field('平板')).toHaveValue('keep')
      await expect(field('平板')).toHaveAccessibleDescription('顯示 1 · 隱藏 1')
      await expect(field('桌面')).toHaveAccessibleDescription('顯示 2 · 隱藏 0')
      await expect(field('手機')).toHaveAccessibleDescription('顯示 0 · 隱藏 2')
      await expect(dialog.getByRole('status')).toHaveText('將更新 2 個圖層')
      if (touch) {
        for (const control of [field('桌面'), field('平板'), field('手機'), btnApply]) {
          const bounds = (await control.boundingBox())!
          expect(bounds.height).toBeGreaterThanOrEqual(44)
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
        }
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-visibility-mobile' : 'batch-visibility-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })

      await activate(btnApply)
      await expect(actions.trigger).toBeFocused()
      await expect(tree.getByRole('treeitem', { selected: true })).toHaveCount(2)
      await expect(intro).toHaveAccessibleDescription('隱藏於手機')
      await expect(entry).toHaveAccessibleDescription('隱藏於平板、手機')
      await expect(globallyHidden).toHaveAttribute('aria-pressed', 'false')
      const applyFeedback = touch
        ? page.getByRole('status').filter({ hasText: '已更新 2 個圖層的裝置顯示' })
        : page.getByRole('group', { name: '畫布多選' }).getByRole('status')
      await expect(applyFeedback).toHaveText('已更新 2 個圖層的裝置顯示')
      await actions.choose('裝置顯示')
      await field('手機').selectOption('hide')
      await expect(dialog.getByRole('status')).toHaveText('所選圖層已符合這些設定。')
      await expect(btnApply).toBeDisabled()
      await activate(dialog.getByRole('button', { name: '取消' }))

      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      if (!(await button('復原').isVisible())) await activate(button('更多工具'))
      await activate(button('復原'))
      await expect(button('復原')).toBeDisabled()
      await expect(canvas.locator('#overview')).not.toHaveAttribute('data-sigil-hidden')
      await expect(canvas.locator('[data-sigil-id="join"]')).toHaveAttribute(
        'data-sigil-hidden',
        '1',
      )
      await activate(button('重做'))
      await expect(canvas.locator('#overview')).toHaveCSS('display', 'grid')
      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await activate(save)
      expect((await saved).status()).toBe(200)
      await page.reload()
      if (touch) await button('圖層／設定').tap()
      await expect(intro).toHaveAccessibleDescription('隱藏於手機')
      await expect(entry).toHaveAccessibleDescription('隱藏於平板、手機')
      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()

      if (!(await button('匯出').isVisible())) await activate(button('更多工具'))
      await activate(button('匯出'))
      const download = page.waitForEvent('download')
      await activate(button('下載 .html'))
      const path = info.outputPath('device-visibility.html')
      await (await download).saveAs(path)
      const context = await browser.newContext({ javaScriptEnabled: false })
      try {
        await context.route(/^https?:/, (route) => route.abort())
        const reader = await context.newPage()
        await reader.goto(pathToFileURL(path).href)
        await context.setOffline(true)
        const info = reader.locator('#overview')
        const link = reader.locator('a[href="#registration"]')
        for (const [width, layout, linkDisplay] of [
          [769, 'grid', 'inline'],
          [768, 'grid', 'none'],
          [481, 'grid', 'none'],
          [480, 'none', 'none'],
        ] as const) {
          await reader.setViewportSize({ width, height: 760 })
          await expect(info).toHaveCSS('display', layout)
          await expect(link).toHaveCSS('display', linkDisplay)
          await expect(reader.locator('#meeting')).toBeVisible()
        }
        await reader.setViewportSize({ width: 769, height: 760 })
        await link.click()
        await expect(reader.locator(':target')).toHaveText('報名資訊')
      } finally {
        await context.close()
      }
    })
  })
}
