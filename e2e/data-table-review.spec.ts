import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { blockDataTable } from '@cluion/sigil-blocks'
import { tableToolsButton, useDataTableTool } from './data-table-tools.js'

test('Studio 可從指令開啟表格，再定位、預覽及套用草稿', async ({ page }) => {
  await page.goto('/')
  const fixture = blockDataTable({ caption: '工作坊課表', headers: ['時間'], rows: [['09:00']] })
  await page.evaluate(async (node) => {
    const app = (window as unknown as { __sigil: SigilApp }).__sigil
    app.engine.update(app.engine.getTree().id, { children: [node] })
    app.engine.select(node.id)
    await app.runCommand('edit-data-table')
  }, fixture)
  const editor = page.locator('[data-data-table-dialog]')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const cell = editor.getByRole('textbox', { name: '第 1 列，第 1 欄，時間' })
  await editor.getByRole('button', { name: '前往儲存格', exact: true }).press('Enter')
  const address = editor.getByRole('textbox', { name: '試算表位置', exact: true })
  await address.fill('$A$2')
  await expect(editor.getByRole('status')).toHaveText('第 1 列，第 1 欄，時間')
  await address.press('Enter')
  await expect(cell).toBeFocused()
  await cell.fill('09:30')
  await page.keyboard.press('F6')
  await expect(editor.getByRole('button', { name: '套用表格' })).toBeFocused()
  await page.keyboard.press('F6')
  await expect(cell).toBeFocused()
  await editor.getByRole('button', { name: '預覽表格版面' }).press('Enter')
  await editor.getByRole('button', { name: /^平板 · / }).press('Enter')
  const preview = editor.locator('iframe')
  await expect
    .poll(() =>
      preview.evaluate((frame: HTMLIFrameElement) => ({
        width: frame.contentWindow?.innerWidth,
        time: frame.contentDocument?.querySelector('td')?.textContent,
      })),
    )
    .toEqual({ width: 768, time: '09:30' })
  await editor.getByRole('button', { name: '返回表格' }).press('Enter')
  await expect(cell).toBeFocused()
  await editor.getByRole('button', { name: '核對表格變更' }).press('Enter')
  await expect(editor.getByRole('heading', { name: '核對表格變更' })).toBeVisible()
  await expect(editor.locator('.sigil-dt-review-results dd')).toHaveText(['09:00', '09:30'])
  await expect(canvas.locator('td')).toHaveText('09:00')
  await editor.getByRole('button', { name: '套用表格' }).press('Enter')
  await expect(canvas.locator('td')).toHaveText('09:30')
})

for (const touch of [false, true]) {
  test.describe(touch ? 'SDK 320 px' : 'SDK 鍵盤', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 720 : 900 },
      hasTouch: touch,
    })

    test('review and selectively restore table edits before applying the whole draft', async ({
      page,
    }, info) => {
      await page.goto(`/fixtures/viewport-sdk.html?data-table&theme=${touch ? 'dark' : 'light'}`)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      await use(edit)
      const editor = page.locator('[data-data-table-dialog]')
      const button = (name: string) => editor.getByRole('button', { name, exact: true })
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rooms = table.locator('tbody td:nth-child(2)')
      const before = Array.from({ length: 8 }, (_, index) => `Room ${index + 1}`)
      await useDataTableTool(editor, button('Import data'), use)
      await editor
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(
          [
            'Session\tRoom\tSeats',
            ...before.map((room, index) => `Session ${index + 1}\t${room}\t20`),
          ].join('\n'),
        )
      await use(button('Import into draft'))
      await use(button('Apply table'))
      await expect(rooms).toHaveText(before)
      const originalCaption = await table.locator('caption').textContent()
      await use(edit)
      const review = button('Review table changes')
      await useDataTableTool(editor, review, use)
      await expect(editor.getByText('No changes in this view.')).toBeVisible()
      const back = button('Back to table')
      if (touch) await use(back)
      else await page.keyboard.press('Escape')
      await expect(touch ? tableToolsButton(editor) : review).toBeFocused()

      await editor.getByRole('textbox', { name: 'Table caption' }).fill('Workshop schedule')
      await editor.locator('[data-data-table-header="1"]').fill('Venue')
      await editor.getByRole('textbox', { name: 'Row 1, column 2, Venue' }).fill('Main studio')
      await editor.getByRole('combobox', { name: 'Show rows' }).selectOption('1')
      const annex = editor.getByRole('textbox', { name: 'Row 8, column 2, Venue' })
      await annex.fill('Annex')
      await annex.focus()
      await use(button('Arrange rows & columns'))
      await use(button('Duplicate row'))
      await expect(editor.getByRole('textbox', { name: 'Row 9, column 2, Venue' })).toHaveValue(
        'Annex',
      )
      await use(button('Remove last column'))
      await use(button('Remove from draft'))
      await useDataTableTool(editor, review, use)
      const filter = editor.getByRole('combobox', { name: 'Change type' })
      const list = editor.locator('.sigil-dt-review-results')
      const item = (text: string) => list.getByRole('listitem').filter({ hasText: text })
      await expect(filter).toBeFocused()
      await expect(editor.getByRole('status')).toHaveText('Text (4) · Rows (1) · Columns (1)')
      await filter.selectOption('row')
      await expect(item('Row added')).toContainText('Row 9')
      await expect(
        item('Row added').getByRole('button', { name: 'Open in draft · Row 9' }),
      ).toBeVisible()
      await filter.selectOption('column')
      await expect(item('Column removed')).toContainText('Seats')
      await expect(item('Column removed')).toContainText('Column 3')
      await filter.selectOption('text')
      await expect(item('Row 1, column 2').locator('dd')).toHaveText(['Room 1', 'Main studio'])
      await expect(item('Row 8, column 2').locator('dd')).toHaveText(['Room 8', 'Annex'])
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('table-review-320.png'),
          animations: 'disabled',
        })
      await use(item('Row 1, column 2').getByRole('button', { name: /^Restore original/ }))
      await expect(item('Row 1, column 2')).toHaveCount(0)
      await expect(editor.getByRole('status')).toContainText('Restored the original value.')
      await expect(rooms).toHaveText(before)
      await use(item('Row 8, column 2').getByRole('button', { name: /^Open in draft/ }))
      await expect(annex).toBeFocused()
      await expect(annex).toHaveValue('Annex')
      await useDataTableTool(editor, review, use)
      await expect(filter).toHaveValue('text')
      expect(await editor.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
      await use(button('Apply table'))
      await expect(editor).toBeHidden()
      await expect(rooms).toHaveText([...before.slice(0, 7), 'Annex', 'Annex'])
      await expect(table.locator('th')).toHaveText(['Session', 'Venue'])
      await expect(table.locator('caption')).toHaveText('Workshop schedule')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(rooms).toHaveText(before)
      await expect(table.locator('th')).toHaveText(['Session', 'Room', 'Seats'])
      await expect(table.locator('caption')).toHaveText(originalCaption ?? '')

      await use(edit)
      const blankHeader = editor.locator('[data-data-table-header="1"]')
      await blankHeader.fill('')
      await useDataTableTool(editor, review, use)
      await use(button('Apply table'))
      await expect(blankHeader).toBeFocused()
      await expect(blankHeader).toHaveAttribute('aria-invalid', 'true')
      await expect(editor.getByRole('alert')).toHaveText('Column 2 needs a header.')
      await blankHeader.fill('Room')
      await editor.getByRole('textbox', { name: 'Table caption' }).fill('Old draft')
      await useDataTableTool(editor, review, use)
      const captionId = await table.locator('caption').getAttribute('data-sigil-id')
      await page.evaluate((id) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(id!, { content: 'Changed by host' })
      }, captionId)
      await expect(list).toBeHidden()
      await expect(button('Apply table')).toBeDisabled()
      await expect(editor.getByRole('alert')).toContainText('The table changed.')
      await use(button('Load latest table'))
      await expect(editor.getByRole('textbox', { name: 'Table caption' })).toHaveValue(
        'Changed by host',
      )
    })
  })
}
