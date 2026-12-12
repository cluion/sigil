import { expect, test, type Locator } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '四季工作坊'
const workshop: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: title },
      {
        id: 'morning',
        type: 'section',
        name: '早場工作坊',
        children: [
          { id: 'morning-title', type: 'text', tagName: 'h2', content: '早場安排' },
          { id: 'morning-intro', type: 'text', tagName: 'p', content: '報名後即可入場' },
          {
            id: 'registration',
            type: 'section',
            name: '報到區',
            children: [
              { id: 'note', type: 'text', tagName: 'p', content: '開放報名與現場報名' },
              {
                id: 'link',
                type: 'text',
                tagName: 'a',
                content: '線上報名',
                attributes: { href: '#morning-times' },
              },
              {
                id: 'schedule',
                type: 'text',
                tagName: 'p',
                content: '活動時間 09:00',
                attributes: { id: 'morning-times' },
              },
            ],
          },
        ],
      },
      {
        id: 'afternoon',
        type: 'section',
        name: '午場工作坊',
        children: [
          { id: 'afternoon-title', type: 'text', tagName: 'h2', content: '午場安排' },
          { id: 'afternoon-intro', type: 'text', tagName: 'p', content: '報名後即可入場' },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 容器範圍' : '桌面容器範圍', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('在畫布校稿可跳到下一處，保留原範圍並略過鎖定文字', async ({ page }, info) => {
      const key = `proofread-next-${touch ? 'touch' : 'keyboard'}-${info.repeatEachIndex}`
      const doc = structuredClone(workshop)
      findNode(doc.root, 'registration')!.children!.splice(1, 0, {
        id: 'locked-note',
        type: 'text',
        tagName: 'p',
        content: '報名資料已鎖定',
        locked: true,
      })
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await act(button('更多工具'))
        await act(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      const dialog = page.getByRole('dialog', { name: '尋找與取代' })
      const scope = dialog.getByRole('combobox', { name: '搜尋範圍' })
      const query = dialog.getByRole('searchbox', { name: '尋找文字' })
      const replacement = dialog.getByRole('textbox', { name: '取代為' })
      const next = button('下一處')
      async function nextMatch() {
        if (touch) await next.tap()
        else await page.keyboard.press('Shift+F2')
      }
      async function expectMatch(id: string, start: number) {
        await expect(dialog).toBeHidden()
        await expect(node(id)).toHaveAttribute('contenteditable', /^(true|plaintext-only)$/)
        await expect
          .poll(() =>
            node(id).evaluate((el) => {
              const selection = el.ownerDocument.getSelection()
              if (!selection?.rangeCount || !el.contains(selection.anchorNode)) return null
              return { start: selection.getRangeAt(0).startOffset, text: selection.toString() }
            }),
          )
          .toEqual({ start, text: '報名' })
      }
      const note = node('note')
      await note.scrollIntoViewIfNeeded()
      const { x, y, width, height } = (await note.boundingBox())!
      if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
      else await page.mouse.click(x + width / 2, y + height / 2)
      await tool('尋找與取代')
      await query.fill('報名')
      await replacement.fill('預約')
      await scope.selectOption({ label: '早場工作坊 › 報到區' })
      await act(button('在畫布編輯'))
      await expectMatch('note', 2)
      await expect(next).toHaveAttribute('aria-keyshortcuts', 'Shift+F2')
      if (touch) {
        await expect(next).toBeInViewport({ ratio: 1 })
        const box = (await next.boundingBox())!
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'proofread-next-mobile' : 'proofread-next-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await nextMatch()
      await expectMatch('note', 7)
      await page.keyboard.insertText('加開報名席')
      await nextMatch()
      await expectMatch('link', 2)
      await expect(note).toHaveText('開放報名與現場加開報名席')
      await page.keyboard.insertText('預約')
      await nextMatch()
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('status')).toContainText('後面沒有可在畫布編輯的結果')
      await expect(scope).toHaveValue('registration')
      await expect(query).toHaveValue('報名')
      await expect(replacement).toHaveValue('預約')
      await act(button('取消'))
      await tool('復原')
      await expect(note).toHaveText('開放報名與現場加開報名席')
      await expect(node('link')).toHaveText('線上報名')
      await tool('重做')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(note).toHaveText('開放報名與現場加開報名席')
      await expect(node('link')).toHaveText('線上預約')
      await expect(node('link')).toHaveAttribute('href', '#morning-times')
      await expect(node('locked-note')).toHaveText('報名資料已鎖定')
      await expect(node('afternoon-intro')).toHaveText('報名後即可入場')
    })

    test('切換搜尋範圍後只更新指定容器，復原與存檔皆保留其他區段', async ({ page }, info) => {
      const key = `scope-text-${touch ? 'touch' : 'keyboard'}-${info.repeatEachIndex}`
      await seedEditorPage(page, key, workshop)
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tool = async (name: string) => {
        const control = page.getByRole('button', { name, exact: true })
        if (touch && !(await control.isVisible()))
          await act(page.getByRole('button', { name: '更多工具', exact: true }))
        await act(control)
      }
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      await node('note').scrollIntoViewIfNeeded()
      const { x, y, width, height } = (await node('note').boundingBox())!
      if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
      else await page.mouse.click(x + width / 2, y + height / 2)
      await expect(node('note')).toHaveAttribute('data-sigil-selected', '1')
      await tool('尋找與取代')

      const dialog = page.getByRole('dialog', { name: '尋找與取代' })
      const action = (name: string) => dialog.getByRole('button', { name, exact: true })
      const scope = dialog.getByRole('combobox', { name: '搜尋範圍' })
      const query = dialog.getByRole('searchbox', { name: '尋找文字' })
      const draft = dialog.getByRole('textbox', { name: '取代為' })
      const status = dialog.getByRole('status')
      await query.fill('報名')
      await draft.fill('預約')
      await expect(scope).toHaveValue('')
      await expect(status).toContainText('找到 5 處')
      await scope.selectOption({ label: '早場工作坊' })
      await expect(status).toContainText('找到 4 處')
      await act(action('全部取代'))
      await expect(action('確認取代 4 處')).toBeVisible()

      await scope.selectOption({ label: '早場工作坊 › 報到區' })
      await expect(action('確認取代 4 處')).toBeHidden()
      await expect(query).toHaveValue('報名')
      await expect(draft).toHaveValue('預約')
      await expect(status).toContainText('找到 3 處')
      await act(action('全部取代'))
      const confirm = action('確認取代 3 處')
      await expect(confirm).toBeInViewport()
      await expect(scope).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'scope-mobile' : 'scope-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await act(confirm)
      await expect(status).toContainText('已取代 3 處')
      await expect(scope).toHaveValue('registration')
      await act(action('取消'))

      async function check(updated: boolean) {
        const word = updated ? '預約' : '報名'
        await expect(node('note')).toHaveText(`開放${word}與現場${word}`)
        await expect(node('link')).toHaveText(`線上${word}`)
        await expect(node('link')).toHaveAttribute('href', '#morning-times')
        await expect(node('morning-intro')).toHaveText('報名後即可入場')
        await expect(node('afternoon-intro')).toHaveText('報名後即可入場')
      }
      await check(true)
      await tool('復原')
      await check(false)
      await tool('重做')
      await check(true)
      const save = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await save).status()).toBe(200)
      await page.reload()
      await check(true)
    })
  })
}
