import { pathToFileURL } from 'node:url'
import { blockDataTable } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { expect, test, type Locator } from '@playwright/test'
import { seedEditorPage } from './support/editor-page.js'

const caption = '工房費用與場次'
const sessions = [
  ['11:00', '拓印', '1,200.50'],
  ['9:05', '書封', '20.10'],
  ['13:00', '紙雕', '2.10'],
  ['取消', '志工', '待公布'],
  ['9:05', '速寫', '2.2'],
  ['7:59', '場佈', ''],
  ['15:00', '黏土', '20.10'],
  ['10:12', '繪畫', '−3.5'],
  ['12:15', '刺繡', '1,000'],
] as const
const names = sessions.map((row) => row[1])
const ordered = [7, 2, 4, 1, 6, 8, 0, 3, 5].map((index) => names[index]!)

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 資料表排序' : '桌面鍵盤資料表排序', () => {
    const viewport = touch ? { width: 320, height: 700 } : { width: 1440, height: 900 }
    test.use({ viewport, hasTouch: touch, colorScheme: touch ? 'dark' : 'light' })

    test('核對時間與費用排序，寫入草稿後以一次操作套用、復原及儲存', async ({
      page,
      browser,
    }, info) => {
      const key = 'table-sort-' + (touch ? 'touch' : 'desktop')
      const block = blockDataTable({ caption, headers: ['時間', '課程', '費用'], rows: sessions })
      const anchor = block.children![0]!.children!.at(-1)!.children![0]!
      anchor.attributes = { id: 'printmaking' }
      const doc: SigilDoc = {
        version: 1,
        meta: { title: '夏日工房' },
        root: {
          id: 'programme',
          type: 'section',
          children: [{ id: 'title', type: 'text', tagName: 'h1', content: '夏日工房' }, block],
        },
      }
      await seedEditorPage(page, key, doc)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const table = canvas.getByRole('table', { name: caption })
      const courseNames = table.locator('tbody tr td:nth-child(2)')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      async function tool(name: string) {
        const control = page.getByRole('button', { name, exact: true })
        if (!(await control.isVisible()))
          await use(page.getByRole('button', { name: '更多工具', exact: true }))
        await use(control)
      }
      const first = table.locator('tbody td').first()
      await first.scrollIntoViewIfNeeded()
      const hit = (await first.boundingBox())!
      const y = hit.y + hit.height / 2
      if (touch) await page.touchscreen.tap(hit.x + 8, y)
      else await page.mouse.click(hit.x + 8, y)
      await expect(first).toHaveAttribute('data-sigil-selected', '1')
      await use(page.locator('button[data-edit-data-table]'))
      const dialog = page.locator('[data-data-table-dialog]')
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      await use(button('調整列與欄'))
      const search = dialog.getByRole('searchbox')
      await search.fill('拓印')
      const openSort = button('依欄排序…')
      await use(openSort)
      const column = dialog.getByRole('combobox', { name: '排序欄位' })
      const type = dialog.getByRole('combobox', { name: '資料類型' })
      const direction = dialog.getByRole('combobox', { name: '排序方向' })
      const preview = dialog.getByRole('list', { name: '排序預覽' }).getByRole('listitem')
      await expect(column).toBeFocused()
      await type.selectOption({ label: '時間' })
      await direction.selectOption({ label: '遞減' })
      await expect(preview.first()).toContainText('15:00')
      await expect(preview.nth(1)).toContainText('13:00')
      await expect(dialog.getByRole('status')).toContainText('1 列無法辨識')
      if (touch) await use(button('返回'))
      else await page.keyboard.press('Escape')
      await expect(openSort).toBeFocused()
      await expect(search).toHaveValue('拓印')
      await expect(courseNames).toHaveText(names)

      await use(openSort)
      await column.selectOption({ label: '第 3 欄 · 費用' })
      await type.selectOption({ label: '數字' })
      await expect(preview.locator('strong')).toHaveText([
        '−3.5',
        '2.10',
        '2.2',
        '20.10',
        '20.10',
        '1,000',
      ])
      await expect(preview.nth(3)).toContainText('書封')
      await expect(preview.nth(4)).toContainText('黏土')
      await expect(dialog.getByRole('status')).toContainText('1 列空白 · 1 列無法辨識')
      const stage = button('排序至草稿')
      await expect(stage).toBeInViewport()
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'table-sort-mobile' : 'table-sort-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('下個預覽'))
      await expect(preview.locator('strong')).toHaveText(['1,200.50', '待公布', '空白'])
      await use(stage)
      const movedCell = dialog.locator('[data-data-table-row="6"][data-data-table-column="2"]')
      await expect(movedCell).toHaveValue('1,200.50')
      await expect(courseNames).toHaveText(names)
      await use(button('套用表格'))
      await expect(courseNames).toHaveText(ordered)
      await expect(table.locator('tbody tr').nth(6)).toHaveAttribute('data-sigil-id', anchor.id)
      await tool('復原')
      await expect(courseNames).toHaveText(names)
      await tool('重做')
      await expect(courseNames).toHaveText(ordered)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(courseNames).toHaveText(ordered)

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const path = info.outputPath('sorted-programme.html')
      await (await download).saveAs(path)
      const offline = await browser.newContext({ viewport, javaScriptEnabled: false })
      try {
        await offline.route(/^https?:/, (request) => request.abort())
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        await offline.setOffline(true)
        const printed = reader.getByRole('table', { name: caption })
        await expect(printed.locator('tbody tr td:nth-child(2)')).toHaveText(ordered)
        await expect(printed.locator('tr#printmaking td').last()).toHaveText('1,200.50')
      } finally {
        await offline.close()
      }
    })
  })
}
