import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { blockDataTable } from '@cluion/sigil-blocks'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { expect, test, type Locator } from '@playwright/test'
import { readTablePaste } from '../../../packages/ui/src/data-table-dialog-paste.js'
import { seedEditorPage } from './support/editor-page.js'

const viewport = { width: 320, height: 700 }
test.use({ viewport, hasTouch: true, colorScheme: 'dark' })

test('用手機更新部分價目表，保留列欄及儲存格屬性，存檔重開後離線閱讀', async ({
  page,
  browser,
}, info) => {
  const key = 'table-range-price-list'
  const block = blockDataTable({
    caption: '工房材料價目表',
    headers: ['品項', '價格', '備註'],
    rows: [
      ['木板', '120', '可借用'],
      ['油墨', '80', '暫停供應'],
      ['宣紙', '60', '10 張'],
    ],
  })
  const tableNode = block.children![0]!
  const rows = tableNode.children!.at(-1)!.children!
  const price = rows[1]!.children![1]!
  price.attributes = { id: 'ink-price', 'data-currency': 'TWD' }
  const initial = ['木板', '120', '可借用', '油墨', '80', '暫停供應', '宣紙', '60', '10 張']
  const revised = ['木板', '120', '可借用', '油墨', '95', '', '宣紙', '75', '15 張']
  await seedEditorPage(page, key, {
    version: 1,
    meta: { title: '工房材料' },
    root: { id: 'page', type: 'section', tagName: 'main', children: [block] },
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const table = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('table', { name: '工房材料價目表' })
  const cells = table.locator('tbody td')
  const first = cells.first()
  const tap = (button: Locator) => button.tap()
  const openEditor = async () => {
    await first.scrollIntoViewIfNeeded()
    const bounds = (await first.boundingBox())!
    await page.touchscreen.tap(bounds.x + 8, bounds.y + bounds.height / 2)
    await expect(first).toHaveAttribute('data-sigil-selected', '1')
    await tap(page.locator('[data-edit-data-table]'))
  }
  await openEditor()
  const dialog = page.locator('[data-data-table-dialog]')
  await expect(dialog).toHaveAccessibleName('編輯資料表格')
  const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
  await tap(action('paste'))
  await tap(dialog.getByRole('button', { name: '更新指定儲存格', exact: true }))
  await dialog.getByRole('spinbutton', { name: '起始資料列' }).fill('2')
  await dialog.getByRole('combobox', { name: '起始欄位' }).selectOption('1')
  await dialog.getByRole('textbox', { name: '試算表資料' }).fill('95\t\n75\t15 張')
  await expect(dialog.getByRole('status')).toContainText('修改 4 格（其中 1 格清空），新增 0 列。')
  await expect(dialog.locator('[data-data-table-paste-preview]')).toContainText('空白')
  await tap(action('use-paste'))
  await expect(cells).toHaveText(initial)
  await tap(action('apply'))
  await expect(cells).toHaveText(revised)
  const tool = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true })
    if (!(await button.isVisible()))
      await tap(page.getByRole('button', { name: '更多工具', exact: true }))
    await tap(button)
  }
  await tool('復原')
  await expect(cells).toHaveText(initial)
  await tool('重做')
  await expect(cells).toHaveText(revised)
  const response = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  await tool('存檔')
  expect((await response).status()).toBe(200)
  const stored = (await page.request
    .get('/sigil/pages/' + key)
    .then((result) => result.json())) as { doc: SigilDoc; revision: number }
  expect(stored.revision).toBe(2)
  expect(findNode(stored.doc.root, price.id)).toEqual({ ...price, content: '95' })
  expect(findNode(stored.doc.root, rows[0]!.id)).toEqual(rows[0])
  await page.reload()
  await expect(cells).toHaveText(revised)

  await openEditor()
  await tap(action('copy-data'))
  await expect(dialog).toHaveAccessibleName('輸出試算表資料')
  const spreadsheetDownload = page.waitForEvent('download')
  await tap(action('download-tsv'))
  const tsv = await spreadsheetDownload
  expect(tsv.suggestedFilename()).toBe('sigil-工房材料價目表.tsv')
  const tsvPath = info.outputPath('price-list.tsv')
  await tsv.saveAs(tsvPath)
  expect(readTablePaste(await readFile(tsvPath, 'utf8'))).toEqual({
    ok: true,
    headers: ['品項', '價格', '備註'],
    rows: [
      ['木板', '120', '可借用'],
      ['油墨', '95', ''],
      ['宣紙', '75', '15 張'],
    ],
  })
  await tap(action('copy-back'))
  await tap(action('cancel'))
  await expect(cells).toHaveText(revised)

  await tool('匯出')
  const download = page.waitForEvent('download')
  await tap(
    page
      .getByRole('dialog', { name: '匯出 HTML' })
      .getByRole('button', { name: '下載 .html', exact: true }),
  )
  const path = info.outputPath('updated-price-list.html')
  await (await download).saveAs(path)
  const offline = await browser.newContext({ viewport, javaScriptEnabled: false })
  const requests: string[] = []
  try {
    await offline.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const reader = await offline.newPage()
    await reader.goto(pathToFileURL(path).href)
    await offline.setOffline(true)
    const exported = reader.getByRole('table', { name: '工房材料價目表' })
    await expect(exported.locator('th[scope=col]')).toHaveText(['品項', '價格', '備註'])
    await expect(exported.locator('tbody td')).toHaveText(revised)
    await expect(exported.locator('#ink-price')).toHaveAttribute('data-currency', 'TWD')
  } finally {
    await offline.close()
  }
  expect(requests).toEqual([])
  expect(errors).toEqual([])
})
