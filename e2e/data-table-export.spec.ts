import { readFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { readRangePaste, readTablePaste } from '../packages/ui/src/data-table-dialog-paste.js'
import { tableToolsButton, useDataTableTool } from './data-table-tools.js'

for (const touch of [false, true]) {
  test.describe(touch ? 'Export a table at 320px' : 'Export a table with the keyboard', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 720 : 900 },
      hasTouch: touch,
    })

    test('downloads a selected range and copies its original text back into the draft', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const firstRoom = table.locator('tbody tr').first().locator('td').nth(2)
      const originalRoom = await firstRoom.textContent()
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      const dialog = page.locator('[data-data-table-dialog]')
      const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
      const cell = (row: number, column: number) =>
        dialog.locator(`[data-data-table-row="${row}"][data-data-table-column="${column}"]`)
      const workshop = '紙雕\t"東側"\n二樓'
      await cell(0, 1).fill(workshop)
      await cell(1, 1).fill('=1+2')
      await useDataTableTool(dialog, action('copy-data'), use)
      await expect(dialog).toHaveAccessibleName('Export spreadsheet data')
      if (!touch) {
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('button', { name: 'Whole table' })).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('button', { name: 'Cell range' })).toBeFocused()
        await page.keyboard.press('Enter')
      } else await use(dialog.getByRole('button', { name: 'Cell range' }))
      const from = dialog.getByRole('spinbutton', { name: 'From row' })
      const to = dialog.getByRole('spinbutton', { name: 'To row' })
      await expect(from).toHaveValue('2')
      await expect(dialog.getByRole('combobox', { name: 'From column' })).toHaveValue('1')
      await from.fill('2')
      await to.fill('1')
      await expect(action('download-tsv')).toBeDisabled()
      await from.fill('1')
      await to.fill('2')
      const headers = dialog.getByRole('checkbox', { name: 'Include column headers' })
      await expect(headers).not.toBeChecked()
      await headers.check()
      const preview = dialog.locator('[data-table-copy-preview]')
      await expect(preview.getByRole('columnheader')).toHaveText(['Session'])
      await expect(dialog.getByText(/leading apostrophe/)).toContainText('apostrophe: 1.')
      await expect(firstRoom).toHaveText(originalRoom!)
      expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
      expect(Math.round((await action('copy-tsv').boundingBox())!.height)).toBeGreaterThanOrEqual(
        44,
      )
      if (info.project.name === 'chromium')
        await info.attach('export-range-preview', {
          contentType: 'image/png',
          body: await page.screenshot(),
        })

      const download = page.waitForEvent('download')
      await use(action('download-tsv'))
      const downloaded = await download
      expect(downloaded.suggestedFilename()).toBe('sigil-Workshop timetable.tsv')
      const path = info.outputPath('workshop-range.tsv')
      await downloaded.saveAs(path)
      const file = await readFile(path, 'utf8')
      expect(file.charCodeAt(0)).toBe(0xfeff)
      expect(readTablePaste(file)).toEqual({
        ok: true,
        headers: ['Session'],
        rows: [[workshop], ["'=1+2"]],
      })
      if (info.project.name === 'chromium' && !touch)
        await info.attach('spreadsheet-range', { contentType: 'text/tab-separated-values', path })

      await to.fill('1')
      await headers.uncheck()
      if (touch)
        await page.evaluate(() => {
          if (!navigator.clipboard) return
          Object.defineProperty(navigator.clipboard, 'writeText', {
            value: () =>
              Promise.reject(new DOMException('Blocked for this test', 'NotAllowedError')),
          })
        })
      await use(action('copy-tsv'))
      const feedback = dialog.locator('[id$="-copy-message"]')
      await expect(feedback).toBeVisible()
      const manual = dialog.getByRole('textbox', { name: 'Spreadsheet text' })
      if (touch || (await manual.isVisible())) {
        await expect(manual).toBeFocused()
        expect(
          await manual.evaluate(
            (input: HTMLTextAreaElement) => input.selectionEnd - input.selectionStart,
          ),
        ).toBe((await manual.inputValue()).length)
        await manual.press('ControlOrMeta+c')
      } else await expect(feedback).toContainText('Copied.')
      await use(action('copy-back'))
      await expect(touch ? tableToolsButton(dialog) : action('copy-data')).toBeFocused()
      await cell(0, 2).press('ControlOrMeta+v')
      const source = dialog.getByRole('textbox', { name: 'Spreadsheet data' })
      await expect(source).toBeVisible()
      expect(readRangePaste(await source.inputValue())).toEqual({ ok: true, rows: [[workshop]] })
      await expect(dialog.getByRole('spinbutton', { name: 'Start at row' })).toHaveValue('1')
      await expect(dialog.getByRole('combobox', { name: 'Start at column' })).toHaveValue('2')
      await use(action('use-paste'))
      await expect(cell(0, 2)).toHaveValue(workshop)
      await expect(firstRoom).toHaveText(originalRoom!)
      await use(action('apply'))
      await expect(firstRoom).toHaveText(workshop)
    })

    test('imports a CSV and a TSV file into the draft and downloads the edited CSV', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const headers = table.getByRole('columnheader')
      await expect(headers).toHaveText(['Time', 'Session', 'Room'])
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      const dialog = page.locator('[data-data-table-dialog]')
      const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
      const file = dialog.locator('input[type="file"]')
      const source = dialog.getByRole('textbox', { name: 'Spreadsheet data' })
      const format = dialog.getByRole('combobox', { name: 'Data format' })
      const preview = dialog.locator('[data-data-table-paste-preview]')

      await useDataTableTool(dialog, action('paste'), use)
      await page.evaluate(() => {
        const state = window as Window & { releaseSpreadsheetFile?: () => Promise<void> }
        const read = File.prototype.arrayBuffer
        File.prototype.arrayBuffer = function () {
          return new Promise<ArrayBuffer>((resolve) => {
            state.releaseSpreadsheetFile = async () => {
              File.prototype.arrayBuffer = read
              delete state.releaseSpreadsheetFile
              resolve(await read.call(this))
            }
          })
        }
      })
      await file.setInputFiles({
        name: 'delayed.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('Session,Notes\nOld session,Old notes'),
      })
      await expect(dialog.getByText('Reading file…')).toBeVisible()
      await expect(action('use-paste')).toBeDisabled()
      await source.fill('Time\tNotes\n10:00\tExisting input')
      await page.evaluate(async () => {
        await (
          window as unknown as { releaseSpreadsheetFile: () => Promise<void> }
        ).releaseSpreadsheetFile()
      })
      await expect(source).toHaveValue('Time\tNotes\n10:00\tExisting input')
      await expect(format).toHaveValue('tsv')
      await file.setInputFiles({
        name: 'broken.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from([0xc3, 0x28]),
      })
      await expect(dialog.getByText(/encoding could not be read/)).toBeVisible()
      await expect(source).toHaveValue('Time\tNotes\n10:00\tExisting input')
      await expect(action('use-paste')).toBeDisabled()
      await file.setInputFiles({
        name: 'empty.tsv',
        mimeType: 'text/tab-separated-values',
        buffer: Buffer.alloc(0),
      })
      await expect(dialog.getByText('The file is empty.')).toBeVisible()
      await expect(source).toHaveValue('Time\tNotes\n10:00\tExisting input')
      await expect(action('use-paste')).toBeDisabled()
      await file.setInputFiles({
        name: 'unclosed.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('Session,Notes\n"Unclosed quote'),
      })
      await expect(dialog.getByText('Check the quotation marks on line 2.')).toBeVisible()
      await expect(action('use-paste')).toBeDisabled()

      await file.setInputFiles({
        name: 'Workshops.CSV',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          '\uFEFFSession,Notes\r\n"木刻,上午","第一行\r\n第二行"\r\n=1+2,"備註 ""引用"""',
        ),
      })
      await expect(format).toHaveValue('csv')
      await expect(dialog.getByText('Loaded Workshops.CSV')).toBeVisible()
      await expect(preview.getByRole('columnheader')).toHaveText(['Session', 'Notes'])
      await expect(preview.getByRole('cell').first()).toHaveText('木刻,上午')
      await expect(preview.getByRole('cell').nth(1)).toHaveText('第一行\n第二行', {
        useInnerText: true,
      })
      await expect(headers).toHaveText(['Time', 'Session', 'Room'])
      if (info.project.name === 'chromium') {
        await preview.scrollIntoViewIfNeeded()
        await info.attach(touch ? 'csv-import-320' : 'csv-import-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }

      await use(action('use-paste'))
      await expect(headers).toHaveText(['Time', 'Session', 'Room'])
      await useDataTableTool(dialog, action('paste'), use)
      await use(dialog.getByRole('button', { name: 'Update cells', exact: true }))
      await dialog.getByRole('spinbutton', { name: 'Start at row' }).fill('2')
      await dialog.getByRole('combobox', { name: 'Start at column' }).selectOption('1')
      await file.setInputFiles({
        name: 'Notes.tsv',
        mimeType: 'text/tab-separated-values',
        buffer: Buffer.from('\uFEFF"新版備註"\r\n"追加說明"', 'utf16le'),
      })
      await expect(format).toHaveValue('tsv')
      await expect(preview.locator('tbody').getByRole('cell')).toHaveText(['新版備註', '追加說明'])
      await use(action('use-paste'))
      await useDataTableTool(dialog, action('copy-data'), use)
      const download = page.waitForEvent('download')
      await use(action('download-csv'))
      const exported = await download
      expect(exported.suggestedFilename()).toBe('sigil-Workshop timetable.csv')
      const path = info.outputPath('workshop.csv')
      await exported.saveAs(path)
      const csv = await readFile(path, 'utf8')
      expect(csv.charCodeAt(0)).toBe(0xfeff)
      expect(readTablePaste(csv, 'csv')).toEqual({
        ok: true,
        headers: ['Session', 'Notes'],
        rows: [
          ['木刻,上午', '第一行\n第二行'],
          ["'=1+2", '新版備註'],
          ['', '追加說明'],
        ],
      })
      await use(action('copy-back'))
      await expect(headers).toHaveText(['Time', 'Session', 'Room'])
      await use(action('apply'))
      await expect(headers).toHaveText(['Session', 'Notes'])
      await expect(table.locator('tbody tr')).toHaveCount(3)
      await expect(table.locator('tbody tr').nth(1).locator('td')).toHaveText(['=1+2', '新版備註'])
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
      })
      await expect(headers).toHaveText(['Time', 'Session', 'Room'])
    })
  })
}
