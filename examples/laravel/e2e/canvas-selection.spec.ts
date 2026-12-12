import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const doc: SigilDoc = {
  version: 1,
  meta: { title: '手作工作坊' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'welcome',
        type: 'text',
        tagName: 'h2',
        content: '入口資訊',
        attributes: { id: 'entrance' },
      },
      {
        id: 'note',
        type: 'text',
        tagName: 'p',
        content: '拍攝前請先詢問',
        style: { padding: '12px' },
      },
      {
        id: 'link',
        type: 'text',
        tagName: 'a',
        content: '查看入口',
        attributes: { href: '#entrance' },
      },
      { id: 'lock', type: 'text', tagName: 'p', content: '主辦備註', locked: true },
      { id: 'after-lock', type: 'text', tagName: 'p', content: '下一場活動' },
      { id: 'spacer', type: 'section', style: { 'min-height': '740px' } },
    ],
  },
}

const line = (id: string, content: string, locked = false): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'p',
  content,
  locked,
})

const card = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  name,
  attributes: { id },
  style: { padding: '8px', 'margin-bottom': '8px', background: '#eef2ff' },
  children,
})

const nested: SigilDoc = {
  version: 1,
  meta: { title: '活動卡片' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      card('check-in', '報到卡', [
        line('check-in-title', '報到時間'),
        line('check-in-note', '請帶入場券'),
      ]),
      card('venue', '場地卡', [
        line('venue-title', '活動地點'),
        line('venue-note', '主辦資訊', true),
      ]),
      { ...card('staff', '主辦卡', [line('staff-note', '工作人員專用')]), locked: true },
      card('closing', '閉幕卡', [line('closing-title', '閉幕時間')]),
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面畫布', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從畫布選定連選終點，保留已選圖層和鎖定界線', async ({ page }, info) => {
      const key = `canvas-layer-range-${touch ? 'touch' : 'desktop'}`
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await activate(button('更多工具'))
        await activate(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      const heading = node('welcome')
      const note = node('note')
      const link = node('link')
      const after = node('after-lock')
      const bar = page.getByRole('group', { name: '畫布多選', exact: true })
      const actions = layerActions(page, activate, 'canvas')
      async function select(target: Locator, extend = false) {
        await target.scrollIntoViewIfNeeded()
        const { x, y, width, height } = (await target.boundingBox())!
        if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
        else if (extend) {
          await page.keyboard.down('Shift')
          try {
            await page.mouse.click(x + width / 2, y + height / 2)
          } finally {
            await page.keyboard.up('Shift')
          }
        } else await page.mouse.click(x + width / 2, y + height / 2)
      }
      if (touch) await activate(button('畫布多選'))
      await select(heading, true)
      await select(link, true)
      await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
      await actions.choose('選取連續圖層')
      await expect(bar.getByRole('status')).toHaveText('從「入口資訊」開始連選。請選擇終點。')
      if (info.project.name === 'chromium')
        await info.attach('canvas-layer-range-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await select(after)
      await expect(bar.getByRole('status')).toContainText('未被鎖定圖層隔開的終點')
      await expect(after).not.toHaveAttribute('data-sigil-batch-selected')
      if (touch) await activate(bar.getByRole('button', { name: '取消連選' }))
      else await page.keyboard.press('Escape')
      await expect(actions.trigger).toBeFocused()
      await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
      await actions.choose('選取連續圖層')
      await select(note)
      await expect(bar.getByRole('status')).toHaveText('已選 3 個元件')
      await expect(note).toHaveAttribute('data-sigil-batch-selected', '1')
      await expect(link).toHaveAttribute('data-sigil-batch-selected', '1')
      await expect(button('存檔')).toBeDisabled()
      await actions.choose('建立所選圖層副本')
      await expect(frame.getByRole('heading', { name: '入口資訊' })).toHaveCount(2)
      await expect(frame.getByText('拍攝前請先詢問', { exact: true })).toHaveCount(2)
      const copiedLink = frame.locator('a[href="#entrance-copy"]')
      await expect(copiedLink).toHaveText('查看入口')
      await expect(after).toHaveText('下一場活動')
      await tool('復原')
      await expect(copiedLink).toHaveCount(0)
      await tool('重做')
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(copiedLink).toHaveText('查看入口')
    })

    test('在畫布與圖層之間保留同一批選取，建立副本並儲存', async ({ page }, info) => {
      const key = 'canvas-multi-selection-' + (touch ? 'touch' : 'desktop')
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.click())
      const drawer = page.locator('[data-compact-panel="settings"]')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const heading = frame.locator('#entrance')
      const link = frame.getByRole('link', { name: '查看入口', exact: true })
      const bar = page.getByRole('group', { name: '畫布多選', exact: true })
      const toggle = button('畫布多選')
      const tapCanvas = async (locator: Locator) => {
        const box = (await locator.boundingBox())!
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      }
      if (touch) {
        const hit = (await toggle.boundingBox())!
        expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44)
        expect(hit.x + hit.width).toBeLessThanOrEqual(320)
        await toggle.tap()
        await expect(toggle).toHaveAttribute('aria-pressed', 'true')
        await expect(bar.getByRole('status')).toHaveText('點選畫布上的同層元件。')
        if (info.project.name === 'chromium')
          await info.attach('canvas-select-start', {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
        await tapCanvas(heading)
        await expect(bar.getByRole('status')).toHaveText('已選 1 個元件')
        await tapCanvas(heading)
        await expect(heading).not.toHaveAttribute('data-sigil-selected')
        await expect(bar.getByRole('status')).toHaveText('點選畫布上的同層元件。')
        await tapCanvas(heading)
        await tapCanvas(link)
        const outside = frame.getByText('下一場活動', { exact: true })
        await tapCanvas(outside)
        await expect(bar.getByRole('status')).toContainText('未被鎖定元件隔開')
        await expect(outside).not.toHaveAttribute('data-sigil-batch-selected')
        await tapCanvas(link)
        await expect(bar.getByRole('status')).toHaveText('已選 1 個元件')
        await tapCanvas(link)

        if (info.project.name === 'chromium') {
          const session = await page.context().newCDPSession(page)
          try {
            const box = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
            const x = Math.round(box.x + box.width / 2)
            const y = Math.round(box.y + box.height / 2)
            await session.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [{ x, y }],
            })
            for (const distance of [40, 90, 150])
              await session.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{ x, y: y - distance }],
              })
            await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
            const documentRoot = frame.locator('html')
            await expect
              .poll(() => documentRoot.evaluate((el) => el.ownerDocument.defaultView!.scrollY))
              .toBeGreaterThan(50)
            await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
            await documentRoot.evaluate((el) => el.ownerDocument.defaultView!.scrollTo(0, 0))
          } finally {
            await session.detach()
          }
        }
      } else {
        await expect(toggle).toBeHidden()
        const clickCanvas = async (locator: Locator, shift = false) => {
          const box = (await locator.boundingBox())!
          if (shift) await page.keyboard.down('Shift')
          try {
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
          } finally {
            if (shift) await page.keyboard.up('Shift')
          }
        }
        await clickCanvas(heading)
        await clickCanvas(link, true)
        await expect(tree.getByRole('treeitem', { selected: true })).toHaveCount(2)
      }
      await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      await expect(link).toHaveAttribute('data-sigil-batch-selected', '1')
      if (touch) {
        await expect(page.locator('.sigil-edit-selection')).toBeHidden()
        const box = (await bar.getByRole('button', { name: '圖層動作' }).boundingBox())!
        const clear = (await bar.getByRole('button', { name: '取消多選' }).boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(clear.x + clear.width).toBeLessThanOrEqual(320)
        expect(Math.abs(box.y - clear.y)).toBeLessThanOrEqual(1)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'canvas-group-mobile' : 'canvas-group-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      const actions = layerActions(page, activate, 'canvas')
      if (touch) await actions.trigger.tap()
      else await actions.trigger.press('ArrowDown')
      await expect(actions.menu).toBeVisible()
      await expect(actions.trigger).toHaveAttribute('aria-expanded', 'true')
      if (touch) {
        await expect(drawer).toHaveAttribute('data-open', 'false')
        const menu = (await actions.menu.boundingBox())!
        expect(menu.x).toBeGreaterThanOrEqual(0)
        expect(menu.x + menu.width).toBeLessThanOrEqual(320)
        expect(menu.y).toBeGreaterThanOrEqual(0)
        expect(menu.y + menu.height).toBeLessThanOrEqual(760)
      } else await expect(actions.item('移動所選')).toBeFocused()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'canvas-actions-mobile' : 'canvas-actions-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await page.keyboard.press('Escape')
      await expect(actions.menu).toBeHidden()
      await expect(actions.trigger).toBeFocused()
      await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
      await actions.choose('建立所選圖層副本')
      await expect(bar.getByRole('status')).toHaveText('已建立 2 個副本')
      await expect(actions.trigger).toBeFocused()
      const headingCopy = frame.locator('#entrance-copy')
      const linkCopy = frame.locator('a[href="#entrance-copy"]')
      await expect(headingCopy).toHaveAttribute('data-sigil-selected', '1')
      await expect(linkCopy).toHaveAttribute('data-sigil-batch-selected', '1')

      if (touch) {
        await expect(drawer).toHaveAttribute('data-open', 'false')
        await bar.getByRole('button', { name: '取消多選' }).tap()
        await expect(toggle).toBeFocused()
        await expect(toggle).toHaveAttribute('aria-pressed', 'false')
        await expect(bar).toBeHidden()
        await tapCanvas(headingCopy)
        await expect(headingCopy).toHaveAttribute('data-sigil-selected', '1')
        await toggle.tap()
        await expect(bar.getByRole('status')).toHaveText('已選 1 個元件')
        await button('預覽').tap()
        await expect(toggle).toBeHidden()
        await button('編輯').tap()
        await expect(toggle).toHaveAttribute('aria-pressed', 'false')
        await expect(bar).toBeHidden()
      }
      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await activate(save)
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(headingCopy).toHaveText('入口資訊')
      await expect(linkCopy).toHaveText('查看入口')
      await expect(bar).toBeHidden()
      await expect(linkCopy).not.toHaveAttribute('data-sigil-batch-selected', '1')
    })

    test('切到共同父層後可點卡片內容來複製整張卡', async ({ page }, info) => {
      const key = touch ? 'canvas-parent-selection-touch' : 'canvas-parent-selection-desktop'
      await seedEditorPage(page, key, nested)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const actions = layerActions(page, activate, 'canvas')
      const bar = page.getByRole('group', { name: '畫布多選', exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const pick = async (text: string, extend = true) => {
        const box = (await frame.getByText(text, { exact: true }).boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        if (touch) await page.touchscreen.tap(x, y)
        else {
          if (extend) await page.keyboard.down('Shift')
          try {
            await page.mouse.click(x, y)
          } finally {
            if (extend) await page.keyboard.up('Shift')
          }
        }
      }
      if (touch) await button('畫布多選').tap()
      await pick('報到時間', false)
      await pick('請帶入場券')
      await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
      await pick('活動地點')
      await expect(bar.getByRole('status')).toContainText('可從「圖層動作」選取父層')
      await expect(frame.locator('#venue')).not.toHaveAttribute('data-sigil-batch-selected')
      await activate(actions.trigger)
      const selectParent = actions.item('選取父層')
      if (touch) {
        expect((await selectParent.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        if (info.project.name === 'chromium')
          await info.attach('select-parent-action', {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
      }
      await activate(selectParent)
      await expect(bar.getByRole('status')).toHaveText('已選取父層「報到卡」')
      await expect(actions.trigger).toBeFocused()
      await expect(frame.locator('#check-in')).toHaveAttribute('data-sigil-selected', '1')
      await expect(frame.getByText('請帶入場券')).not.toHaveAttribute('data-sigil-batch-selected')

      await pick('主辦資訊')
      await expect(bar.getByRole('status')).toContainText('未被鎖定元件隔開')
      await expect(frame.locator('#venue')).not.toHaveAttribute('data-sigil-batch-selected')
      await pick('活動地點')
      await expect(frame.locator('#venue')).toHaveAttribute('data-sigil-batch-selected', '1')
      await expect(frame.getByText('活動地點')).not.toHaveAttribute('data-sigil-batch-selected')
      await pick('閉幕時間')
      await expect(frame.locator('#closing')).not.toHaveAttribute('data-sigil-batch-selected')
      await expect(bar.getByRole('status')).toContainText('未被鎖定元件隔開')
      await pick('活動地點')
      await expect(bar.getByRole('status')).toHaveText('已選 1 個元件')
      await pick('活動地點')
      await expect(bar.getByRole('status')).toHaveText('已選 2 個元件')
      if (touch && info.project.name === 'chromium')
        await info.attach('nested-canvas-selection', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })

      await activate(actions.trigger)
      await expect(actions.item('選取父層')).toHaveCount(0)
      await activate(actions.item('建立所選圖層副本'))
      await expect(frame.locator('#check-in-copy')).toHaveText('報到時間請帶入場券')
      await expect(frame.locator('#venue-copy')).toHaveText('活動地點主辦資訊')
      await expect(frame.locator('#staff-copy')).toHaveCount(0)
      await expect(frame.locator('#closing-copy')).toHaveCount(0)
      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await activate(save)
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(frame.locator('#check-in-copy')).toHaveText('報到時間請帶入場券')
      await expect(frame.locator('#venue-copy')).toHaveText('活動地點主辦資訊')
    })

    test('按文件順序預覽並一次命名兩張卡片', async ({ page }, info) => {
      const key = touch ? 'batch-names-touch' : 'batch-names-desktop'
      await seedEditorPage(page, key, nested)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const actions = layerActions(page, activate, touch ? 'canvas' : 'layers')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const model = frame.locator('#check-in')
      const mounted = (await model.elementHandle())!
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      if (touch) {
        const tap = async (name: string) => {
          const box = (await frame.getByText(name, { exact: true }).boundingBox())!
          await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        }
        await button('畫布多選').tap()
        await tap('活動地點')
        await actions.choose('選取父層')
        await tap('報到時間')
      } else {
        await activate(button('多選圖層'))
        await row('場地卡').press('Space')
        await row('報到卡').press('Space')
      }

      await actions.choose('批次命名')
      const dialog = page.getByRole('dialog', { name: '批次命名' })
      const prefix = dialog.getByRole('textbox', { name: '名稱前綴' })
      const start = dialog.getByRole('spinbutton', { name: '起始編號' })
      const apply = dialog.getByRole('button', { name: '套用名稱' })
      await expect(prefix).toBeFocused()
      await expect(apply).toBeDisabled()
      await prefix.fill('名'.repeat(167))
      await expect(prefix).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await prefix.fill('場次卡')
      await start.fill('1.5')
      await expect(start).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await start.fill('7')
      const preview = dialog.getByRole('list', { name: '名稱預覽' })
      await expect(preview.getByRole('listitem')).toHaveText([
        '報到卡 → 場次卡 7',
        '場地卡 → 場次卡 8',
      ])
      if (touch) {
        for (const control of [prefix, start, apply]) {
          await expect(control).toHaveCSS('min-height', '44px')
          const box = (await control.boundingBox())!
          expect(box.height).toBeGreaterThanOrEqual(44 - 0.001)
          expect(box.x + box.width).toBeLessThanOrEqual(320)
        }
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-names-mobile' : 'batch-names-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await activate(dialog.getByRole('button', { name: '取消' }))
      else await start.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(actions.trigger).toBeFocused()
      await expect(model).toHaveText('報到時間請帶入場券')

      await actions.choose('批次命名')
      await prefix.fill('場次卡')
      await start.fill('7')
      await activate(apply)
      await expect(dialog).toBeHidden()
      await expect(actions.trigger).toBeFocused()
      expect(await mounted.evaluate((el) => el.isConnected)).toBe(true)
      const feedback = touch
        ? page.getByRole('group', { name: '畫布多選' }).getByRole('status')
        : page.locator('.sigil-layer-batch').getByRole('status')
      await expect(feedback).toHaveText('已命名 2 個圖層')
      const drawer = page.locator('[data-compact-panel="settings"]')
      const openLayers = async () => {
        if (touch) await button('圖層／設定').tap()
      }
      const closeLayers = async () => {
        if (touch) await drawer.getByRole('button', { name: '關閉面板' }).tap()
      }
      await openLayers()
      await expect(row('場次卡 7')).toHaveAttribute('data-layer-id', 'check-in')
      await expect(row('場次卡 8')).toHaveAttribute('data-layer-id', 'venue')
      await expect(row('主辦卡')).toBeVisible()
      await closeLayers()
      if (!(await button('復原').isVisible())) await activate(button('更多工具'))
      await activate(button('復原'))
      await expect(button('復原')).toBeDisabled()
      expect(await mounted.evaluate((el) => el.isConnected)).toBe(true)
      if (!touch) await expect(row('場地卡')).toBeVisible()
      await activate(button('重做'))
      expect(await mounted.evaluate((el) => el.isConnected)).toBe(true)
      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await activate(save)
      expect((await saved).status()).toBe(200)
      await page.reload()
      await openLayers()
      await expect(row('場次卡 7')).toBeVisible()
      await expect(row('場次卡 8')).toBeVisible()
      await expect(row('主辦卡')).toBeVisible()
    })
  })
}
