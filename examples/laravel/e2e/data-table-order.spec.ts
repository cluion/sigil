import { pathToFileURL } from 'node:url'
import { blockDataTable } from '@cluion/sigil-blocks'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { expect, test, type Locator } from '@playwright/test'
import { seedEditorPage } from './support/editor-page.js'

const sessions = [
  ['09:00', '紙雕', '東側 1 室'],
  ['09:30', '印刷入門', '南館'],
  ['10:00', '雙色拓印', '北館'],
  ['11:00', '製本', '展覽室'],
  ['12:00', '戶外速寫', '中庭'],
  ['13:00', '成果交流', '大廳'],
  ['13:30', '紙雕', '西側 2 室'],
  ['15:00', '閉幕分享', '小劇場'],
] as const

for (const touch of [false, true]) {
  test.describe(touch ? '手機調整課程' : '鍵盤調整課程', () => {
    const viewport = { width: touch ? 320 : 1440, height: touch ? 700 : 900 }
    test.use({ viewport, hasTouch: touch, colorScheme: touch ? 'dark' : 'light' })

    test('找到同名場次，插入並搬移指定資料列，再儲存與離線閱讀', async ({
      page,
      browser,
    }, info) => {
      const key = 'table-order-' + (touch ? 'touch' : 'keyboard')
      const block = blockDataTable({
        caption: '工房課程表',
        headers: ['時間', '課程', '教室'],
        rows: sessions,
      })
      const originalRows = block.children![0]!.children!.at(-1)!.children!
      const relocated = originalRows[6]!
      relocated.attributes = { id: 'pm-paper', 'data-session': 'west' }
      relocated.children![1]!.attributes = { 'data-course': 'paper' }
      const originalOrder = sessions.map((session) => session[0])
      const newOrder = ['09:00', '13:30', '10:15', '09:30', '10:00', '11:00', '13:00', '15:00']
      const doc: SigilDoc = {
        version: 1,
        meta: { title: '週末工房' },
        root: {
          id: 'programme',
          type: 'section',
          tagName: 'main',
          children: [
            { id: 'event-title', type: 'text', tagName: 'h1', content: '週末工房' },
            block,
          ],
        },
      }
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await seedEditorPage(page, key, doc)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const table = canvas.getByRole('table', { name: '工房課程表' })
      const rows = table.locator('tbody tr')
      const dialog = page.locator('[data-data-table-dialog]')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
      const order = (name: string) => dialog.locator(`[data-table-order-action="${name}"]`)
      const entry = (index: number) => dialog.locator(`[data-table-order-index="${index}"]`)
      const cell = (row: number, column: number) =>
        dialog.locator(`[data-data-table-row="${row}"][data-data-table-column="${column}"]`)
      const search = dialog.getByRole('searchbox')
      const tool = async (name: string) => {
        const button = page.getByRole('button', { name, exact: true })
        if (!(await button.isVisible()))
          await use(page.getByRole('button', { name: '更多工具', exact: true }))
        await use(button)
      }
      const first = rows.first().locator('td').first()
      await first.scrollIntoViewIfNeeded()
      const bounds = (await first.boundingBox())!
      if (touch) await page.touchscreen.tap(bounds.x + 8, bounds.y + bounds.height / 2)
      else await page.mouse.click(bounds.x + 8, bounds.y + bounds.height / 2)
      await expect(first).toHaveAttribute('data-sigil-selected', '1')
      if (touch) await use(page.locator('button[data-edit-data-table]'))
      else {
        await tool('搜尋指令')
        const command = page.locator('.sigil-command-palette').getByRole('combobox')
        await command.fill('編輯資料表格')
        await expect(page.locator('[data-command-id=edit-data-table]')).toBeVisible()
        await command.press('Enter')
      }
      await use(action('arrange'))
      await expect(order('rows')).toHaveAttribute('aria-pressed', 'true')
      await use(order('next'))
      await expect(entry(6)).toBeVisible()
      await search.fill('紙雕')
      await expect(dialog.locator('[data-table-order-index]')).toHaveCount(2)
      await expect(entry(0)).toContainText('09:00')
      await expect(entry(6)).toContainText('西側 2 室')
      await use(entry(6))
      await expect(entry(6)).toHaveAttribute('aria-pressed', 'true')
      if (info.project.name === 'chromium') {
        await info.attach(`table-order-${touch ? 'mobile' : 'desktop'}`, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await search.fill('紙雕 西側 ２')
      await expect(dialog.locator('[data-table-order-index]')).toHaveCount(1)
      await use(order('move'))
      await search.fill('印刷入門')
      await use(entry(1))
      await use(order('move-before'))
      await expect(entry(1)).toHaveAttribute('aria-pressed', 'true')
      await expect(entry(1)).toContainText('13:30')
      await use(order('insert-after'))
      await expect(cell(2, 0)).toBeFocused()
      await cell(2, 0).fill('10:15')
      await cell(2, 1).fill('臨時加開導覽')
      await cell(2, 2).fill('工房入口')
      await use(action('arrange'))
      await search.fill('戶外速寫')
      await expect(entry(6)).toContainText('12:00')
      await use(entry(6))
      await use(order('remove'))
      await expect(order('keep')).toBeFocused()
      await use(order('confirm-remove'))
      await expect(dialog.locator('.sigil-dt-arrange-status')).toContainText('已從草稿移除資料列 7')
      await use(action('arrange-back'))
      await expect(rows.locator('td:first-child')).toHaveText(originalOrder)
      const apply = action('apply')
      expect(Math.round((await apply.boundingBox())!.height)).toBeGreaterThanOrEqual(44)
      expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
      await use(apply)
      await expect(rows.locator('td:first-child')).toHaveText(newOrder)
      await expect(rows.nth(1)).toHaveAttribute('data-sigil-id', relocated.id)
      await expect(rows.nth(1)).toHaveAttribute('data-session', 'west')
      await tool('復原')
      await expect(rows.locator('td:first-child')).toHaveText(originalOrder)
      await tool('重做')
      await expect(rows.locator('td:first-child')).toHaveText(newOrder)
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc; revision: number }
      expect(saved.revision).toBe(2)
      expect(findNode(saved.doc.root, relocated.id)).toEqual(relocated)
      expect(findNode(saved.doc.root, originalRows[4]!.id)).toBeNull()
      await page.reload()
      await expect(rows.locator('td:first-child')).toHaveText(newOrder)
      await expect(rows.nth(2).locator('td')).toHaveText(['10:15', '臨時加開導覽', '工房入口'])
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const path = info.outputPath('table-order-handout.html')
      await (await downloading).saveAs(path)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('table-order-handout', { contentType: 'text/html', path })
      const offline = await browser.newContext({
        viewport,
        javaScriptEnabled: false,
      })
      const networkRequests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          networkRequests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        await offline.setOffline(true)
        const handout = reader.getByRole('table', { name: '工房課程表' })
        await expect(handout.locator('th[scope=col]')).toHaveText(['時間', '課程', '教室'])
        await expect(handout.locator('tbody tr td:first-child')).toHaveText(newOrder)
        await expect(handout.locator('tr#pm-paper td[data-course=paper]')).toHaveText('紙雕')
      } finally {
        await offline.close()
      }
      expect(networkRequests).toEqual([])
      expect(errors).toEqual([])
    })
  })
}
