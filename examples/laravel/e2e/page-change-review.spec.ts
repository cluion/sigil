import { expect, test, type Dialog, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '社區網印工作坊'
const original = '請到一樓服務台報到。'
const revised = '雨天請改至二樓報到。'
const doc: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'activity-title', type: 'text', tagName: 'h1', content: title },
      {
        id: 'notice',
        type: 'text',
        tagName: 'p',
        name: '集合公告',
        content: original,
        style: { padding: '12px' },
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 修改清單' : '桌面修改清單', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })

    test('從修改清單還原內容並撤回，存檔後以新版本作參照', async ({ page }, info) => {
      const key = touch ? 'change-review-touch' : 'change-review-keyboard'
      await seedEditorPage(page, key, doc)
      const press = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const row = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="notice"]')
      const title = '檢查未儲存的修改'
      const review = page.getByRole('dialog', { name: title, exact: true })
      const search = review.getByRole('searchbox', { name: '搜尋變更' })
      const kind = review.getByRole('combobox', { name: '變更類型' })
      const entry = review.getByRole('button', { name: '集合公告 · 修改', exact: true })
      const status = review.getByRole('status')

      async function tool(name: string) {
        if (!(await button(name).isVisible())) await press(button('更多工具'))
        await press(button(name))
      }
      async function fromHistory() {
        await tool('編輯歷程')
        const history = page.getByRole('dialog', { name: '編輯歷程', exact: true })
        await press(history.getByRole('button', { name: title, exact: true }))
        await expect(history).toBeHidden()
        await expect(search).toBeFocused()
      }
      await row.scrollIntoViewIfNeeded()
      const rect = (await row.boundingBox())!
      const x = rect.x + 16
      const y = rect.y + rect.height / 2
      if (touch) {
        await page.touchscreen.tap(x, y)
        await button('編輯 集合公告').tap()
        const panel = page.locator('[data-compact-panel="settings"]')
        await panel.getByRole('textbox', { name: '內容', exact: true }).fill(revised)
        await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
        const confirm = (dialog: Dialog) => void dialog.accept()
        page.on('dialog', confirm)
        try {
          await page.reload()
        } finally {
          page.off('dialog', confirm)
        }
        const draft = page.getByRole('dialog', { name: '找到未儲存的草稿', exact: true })
        await draft.getByRole('button', { name: '繼續編輯草稿', exact: true }).tap()
        await expect(row).toHaveText(revised)
      } else {
        await page.mouse.dblclick(x, y)
        await expect(row).toHaveAttribute('contenteditable', 'true')
        await row.fill(revised)
      }

      await fromHistory()
      await expect(status).toHaveText('顯示 1 筆，共 1 筆變更。')
      await kind.selectOption('added')
      await expect(status).toHaveText('找不到相符的變更。')
      await kind.selectOption('edited')
      await search.fill('雨天')
      await expect(entry).toBeVisible()
      if (info.project.name === 'chromium' && !touch)
        await info.attach('change-review-list', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await press(entry)
      await expect(review.getByRole('heading', { name: '集合公告', exact: true })).toBeFocused()
      await expect(review.getByText('參照版本', { exact: true })).toBeVisible()
      await expect(review.getByText('目前草稿', { exact: true })).toBeVisible()
      await expect(review.getByText(original, { exact: true })).toBeVisible()
      await expect(review.getByText(revised, { exact: true })).toBeVisible()
      const reveal = review.getByRole('button', { name: '在畫布定位', exact: true })
      await expect(reveal).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'change-review-mobile' : 'change-review-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await press(review.getByRole('button', { name: '返回修改清單', exact: true }))
      await expect(search).toHaveValue('雨天')
      await expect(entry).toBeFocused()
      await press(entry)
      await press(reveal)
      await expect(review).toBeHidden()
      await expect(row).toHaveAttribute('data-sigil-selected', '1')
      expect((await (await page.request.get('/sigil/pages/' + key)).json()).doc).toEqual(doc)

      await fromHistory()
      await press(entry)
      const content = review.getByRole('checkbox', { name: '還原「內容」', exact: true })
      const restore = review.getByRole('button', { name: /^還原所選欄位/ })
      await expect(restore).toBeDisabled()
      if (touch) await content.tap()
      else await content.press('Space')
      await expect(restore).toHaveText('還原所選欄位（1）')
      await expect(restore).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'restore-fields-mobile' : 'restore-fields-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await press(restore)
      await expect(status).toContainText('已還原 1 個欄位。')
      await expect(search).toBeFocused()
      await expect(row).toHaveText(original)
      await press(review.getByRole('button', { name: '關閉', exact: true }))
      await tool('復原')
      await expect(row).toHaveText(revised)

      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await expect(page.locator('#page-status')).toHaveText('頁面已儲存。')
      await fromHistory()
      await expect(status).toHaveText('目前草稿與參照版本相同。')
      await press(review.getByRole('button', { name: '關閉', exact: true }))
    })
  })
}
