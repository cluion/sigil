import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const pageTitle = '工作坊報到手冊'
const selectedText: SigilDoc = {
  version: 1,
  meta: { title: pageTitle },
  root: {
    id: 'page',
    type: 'section',
    name: pageTitle,
    style: { padding: '20px' },
    children: [
      { id: 'heading', type: 'text', tagName: 'h1', content: pageTitle },
      {
        id: 'copy',
        type: 'text',
        tagName: 'p',
        name: '早午晚安排',
        content: '早場預約、午場預約、晚場預約',
      },
      {
        id: 'locked',
        type: 'text',
        tagName: 'p',
        name: '已發布須知',
        content: '須提前預約',
        locked: true,
      },
      ...Array.from({ length: 31 }, (_, i): ComponentNode => ({
        id: `session-${i}`,
        type: 'text',
        tagName: 'p',
        content: `第 ${i + 1} 場請預約`,
      })),
      {
        id: 'register',
        type: 'text',
        tagName: 'a',
        name: '候補報名',
        content: '預約候補名額',
        attributes: { href: '#register-details' },
      },
      {
        id: 'details',
        type: 'text',
        tagName: 'h2',
        content: '候補說明',
        attributes: { id: 'register-details' },
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 勾選取代' : '桌面鍵盤勾選取代', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('跨頁只取代勾選的位置，保留同段未選文字與連結', async ({ page, browser }, info) => {
      const key = `replace-selected-${touch ? 'touch' : 'keyboard'}-${info.repeatEachIndex}`
      await seedEditorPage(page, key, selectedText)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      await tool('尋找與取代')
      const dialog = page.getByRole('dialog', { name: '尋找與取代' })
      const results = dialog.getByRole('listbox', { name: '搜尋結果' })
      const action = (name: string) => dialog.getByRole('button', { name, exact: true })
      const firstMatches = results.getByRole('option', { name: /早午晚安排/ })
      const locked = results.getByRole('option', { name: /已發布須知/ })
      const last = results.getByRole('option', { name: /候補報名/ })
      const status = dialog.getByRole('status')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('預約')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('線上排隊')
      await use(action('勾選多處'))
      await expect(results).toHaveAttribute('aria-multiselectable', 'true')
      await expect(results).toBeFocused()
      if (touch) {
        await firstMatches.first().tap()
        await firstMatches.nth(2).tap()
        await locked.tap({ force: true })
      } else {
        await results.press('Space')
        await results.press('ArrowDown')
        await results.press('ArrowDown')
        await results.press('Space')
        await results.press('ArrowDown')
        await results.press('Space')
      }
      await expect(locked).toHaveAttribute('aria-disabled', 'true')
      await expect(locked).toHaveAttribute('aria-selected', 'false')
      await expect(firstMatches.nth(1)).toHaveAttribute('aria-selected', 'false')
      await expect(status).toContainText('已勾選 2 處')
      if (touch) {
        await use(action('下一批結果'))
        await last.tap()
      } else {
        await results.press('End')
        await results.press('Space')
      }
      await expect(last).toHaveAttribute('aria-selected', 'true')
      await expect(status).toContainText('已勾選 3 處')
      if (touch) await use(action('上一批結果'))
      else await results.press('Home')
      await expect(firstMatches.first()).toHaveAttribute('aria-selected', 'true')
      await expect(firstMatches.nth(2)).toHaveAttribute('aria-selected', 'true')
      if (info.project.name === 'chromium') {
        await firstMatches.first().scrollIntoViewIfNeeded()
        await info.attach(touch ? 'selected-text-mobile' : 'selected-text-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      const confirm = action('確認取代所選 3 處')
      await use(action('取代所選'))
      await expect(confirm).toBeInViewport()
      const preview = dialog.getByRole('list', { name: '取代預覽' })
      await expect(preview.getByRole('listitem')).toHaveCount(3)
      const copyChanges = preview
        .getByRole('listitem')
        .filter({ hasText: '早午晚安排' })
        .locator('.sigil-page-text-after .sigil-page-text-context')
      await expect(copyChanges).toHaveText([
        '早場線上排隊、午場預約、晚場線上排隊',
        '早場線上排隊、午場預約、晚場線上排隊',
      ])
      await expect(preview.getByText('已發布須知')).toHaveCount(0)
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'selected-preview-mobile' : 'selected-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await expect(node('copy')).toHaveText('早場預約、午場預約、晚場預約')
      if (touch) await use(action('返回'))
      else await page.keyboard.press('Escape')
      await expect(action('取代所選')).toBeFocused()
      await expect(status).toContainText('已勾選 3 處')
      await use(action('取代所選'))
      await use(confirm)
      await expect(status).toContainText('已取代 3 處')
      await use(action('取消'))

      async function check(replaced: boolean) {
        const term = replaced ? '線上排隊' : '預約'
        await expect(node('copy')).toHaveText(`早場${term}、午場預約、晚場${term}`)
        await expect(node('register')).toHaveText(term + '候補名額')
        await expect(node('register')).toHaveAttribute('href', '#register-details')
        await expect(node('session-30')).toHaveText('第 31 場請預約')
        await expect(node('locked')).toHaveText('須提前預約')
      }
      await check(true)
      await tool('復原')
      await check(false)
      await expect(button('復原')).toBeDisabled()
      await tool('重做')
      await check(true)
      const save = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await save).status()).toBe(200)
      await page.reload()
      await check(true)
      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const path = info.outputPath('selected-text.html')
      await (await download).saveAs(path)
      const offline = await browser.newContext({ javaScriptEnabled: false, hasTouch: touch })
      try {
        await offline.route(/^https?:/, (route) => route.abort())
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        await offline.setOffline(true)
        await expect(reader.getByText('早場線上排隊、午場預約、晚場線上排隊')).toBeVisible()
        await use(reader.getByRole('link', { name: '線上排隊候補名額', exact: true }))
        await expect(reader.locator(':target')).toHaveText('候補說明')
      } finally {
        await offline.close()
      }
    })
  })
}
