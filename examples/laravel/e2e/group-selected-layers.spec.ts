import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const doc: SigilDoc = {
  version: 1,
  meta: { title: '週末工藝課' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'intro', type: 'text', tagName: 'p', content: '工作坊說明' },
      {
        id: 'heading',
        type: 'text',
        tagName: 'h2',
        content: '入場流程',
        attributes: { id: 'entrance' },
      },
      { id: 'note', type: 'text', tagName: 'p', content: '集合前請準備圍裙' },
      {
        id: 'shortcut',
        type: 'text',
        tagName: 'a',
        content: '跳到入場流程',
        attributes: { href: '#entrance' },
      },
      {
        id: 'locked',
        type: 'text',
        tagName: 'p',
        content: '安全須知',
        locked: true,
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤與畫布', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('把不相鄰的已選圖層收入容器，保留順序與頁內連結', async ({ page, browser }, info) => {
      const key = touch ? 'group-multiple-touch' : 'group-multiple-desktop'
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      const drawer = page.locator('[data-compact-panel="settings"]')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const root = frame.locator('[data-sigil-id="page"]')
      const heading = frame.locator('#entrance')
      const link = frame.getByRole('link', { name: '跳到入場流程' })
      if (touch) {
        await button('圖層／設定').tap()
        await button('多選圖層').tap()
        for (const name of ['跳到入場流程', '入場流程'])
          await row(name).locator('.sigil-layer-label').tap()
      } else {
        const clickCanvas = async (target: Locator) => {
          const box = (await target.boundingBox())!
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        }
        await clickCanvas(link)
        await page.keyboard.down('Shift')
        try {
          await clickCanvas(heading)
        } finally {
          await page.keyboard.up('Shift')
        }
      }
      const starter = tree.getByRole('treeitem', { selected: true })
      await expect(starter).toHaveCount(2)
      const actions = layerActions(page, activate, touch ? 'layers' : 'canvas')
      await actions.choose('組成容器')
      const dialog = page.getByRole('dialog', { name: '組成容器' })
      const name = dialog.getByRole('textbox', { name: '容器名稱' })
      await expect(name).toBeFocused()
      await expect(dialog.getByText('放在「入場流程」原本的位置')).toBeVisible()
      const preview = dialog.getByRole('status').filter({ hasText: '2 個元件' })
      await expect(preview).toContainText('入場流程 · 跳到入場流程')
      await expect(preview).toContainText('中間 1 個未選元件會留在容器後方 · 集合前請準備圍裙')
      await expect(dialog.getByRole('combobox')).toHaveCount(1)

      if (touch) await activate(dialog.getByRole('button', { name: '取消' }))
      else await name.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(actions.trigger).toBeFocused()
      await expect(starter).toHaveCount(2)
      await expect(heading.locator('..')).toHaveAttribute('data-sigil-id', 'page')

      await actions.choose('組成容器')
      await name.fill('入場資訊')
      const rowLayout = !touch
      await dialog.getByRole('combobox').selectOption(rowLayout ? 'row' : 'column')
      const confirm = dialog.getByRole('button', { name: '建立容器' })
      if (touch) {
        const box = (await confirm.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'group-selected-mobile' : 'group-selected-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await activate(confirm)
      const wrapperRow = row('入場資訊')
      if (touch) {
        await expect(wrapperRow).toBeFocused()
        await expect(wrapperRow).toHaveAttribute('aria-expanded', 'true')
      } else {
        await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
        await expect(actions.trigger).toBeHidden()
      }
      await expect(wrapperRow).toHaveAttribute('aria-selected', 'true')
      await expect(starter).toHaveCount(1)
      const wrapper = heading.locator('..')
      await expect(wrapper).toHaveCSS('flex-direction', rowLayout ? 'row' : 'column')
      await expect(wrapper.locator(':scope > *')).toHaveText(['入場流程', '跳到入場流程'])
      await expect(wrapper.locator('+ [data-sigil-id="note"]')).toHaveText('集合前請準備圍裙')
      await expect(link).toHaveAttribute('href', '#entrance')

      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      if (!(await button('復原').isVisible())) await activate(button('更多工具'))
      await activate(button('復原'))
      await expect(button('復原')).toBeDisabled()
      await expect(root.locator(':scope > [data-sigil-id]')).toHaveText([
        '工作坊說明',
        '入場流程',
        '集合前請準備圍裙',
        '跳到入場流程',
        '安全須知',
      ])
      await activate(button('重做'))
      await expect(heading.locator('..')).toHaveCSS('flex-direction', rowLayout ? 'row' : 'column')
      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await activate(save)
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(wrapper.locator(':scope > *')).toHaveText(['入場流程', '跳到入場流程'])
      await expect(wrapper.locator('+ [data-sigil-id="note"]')).toHaveText('集合前請準備圍裙')
      if (!(await button('匯出').isVisible())) await activate(button('更多工具'))
      await activate(button('匯出'))
      const download = page.waitForEvent('download')
      await activate(button('下載 .html'))
      const path = info.outputPath('grouped-layers.html')
      await (await download).saveAs(path)
      const context = await browser.newContext({ javaScriptEnabled: false })
      try {
        await context.route(/^https?:/, (route) => route.abort())
        const reader = await context.newPage()
        await reader.goto(pathToFileURL(path).href)
        await context.setOffline(true)
        const target = reader.locator('#entrance')
        await expect(target.locator('..')).toHaveCSS('flex-direction', rowLayout ? 'row' : 'column')
        await reader.getByRole('link', { name: '跳到入場流程' }).click()
        await expect(reader).toHaveURL(/#entrance$/)
        await expect(reader.locator(':target')).toHaveText('入場流程')
      } finally {
        await context.close()
      }
    })
  })
}
