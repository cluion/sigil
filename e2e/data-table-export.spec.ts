import { readFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import { readRangePaste, readTablePaste } from '../packages/ui/src/data-table-dialog-paste.js'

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
      await use(action('copy-data'))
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
      await expect(action('copy-data')).toBeFocused()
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
  })
}
