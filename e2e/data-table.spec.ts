import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'

// Inspect scriptless comparison frames from their owning page.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const width of [1440, 320]) {
  const touch = width === 320
  test.describe(`SDK data table at ${width}px`, () => {
    test.use({ viewport: { width, height: touch ? 720 : 900 }, hasTouch: touch })
    test('reviews and fills only blank cells across a chosen row range', async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(`/fixtures/viewport-sdk.html?data-table&theme=${touch ? 'dark' : 'light'}`)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      await use(edit)
      const dialog = page.locator('[data-data-table-dialog]')
      const canvas = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rooms = canvas.locator('tbody td:nth-child(6)')
      const original = ['', 'Annex', '', '', '', 'Studio B', ' ', 'Annex', '']
      await use(dialog.getByRole('button', { name: 'Import data' }))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(
          [
            'Session\tTime\tSeats\tFee\tKit\tRoom',
            ...original.map((room, i) => `Session ${i + 1}\t10:00\t20\t100\tPaper\t${room}`),
          ].join('\n'),
        )
      await use(dialog.getByRole('button', { name: 'Import into draft' }))
      await use(dialog.getByRole('button', { name: 'Apply table' }))
      await expect(rooms).toHaveCount(9)
      const firstRoom = rooms.first()
      const id = (await firstRoom.getAttribute('data-sigil-id'))!
      await page.evaluate(
        (cellId) => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(cellId),
        id,
      )
      await use(edit)
      await dialog.locator('[data-data-table-header="5"]').focus()
      await use(dialog.getByRole('button', { name: 'Arrange rows & columns' }))
      const fill = dialog.getByRole('button', { name: 'Fill blanks…' })
      await use(fill)
      await expect(dialog.getByRole('heading', { name: 'Fill blank cells' })).toBeVisible()
      const text = dialog.getByRole('textbox', { name: 'Text to fill' })
      const start = dialog.getByRole('spinbutton', { name: 'First data row' })
      const end = dialog.getByRole('spinbutton', { name: 'Last data row' })
      const status = dialog.getByRole('status')
      const stage = dialog.getByRole('button', { name: 'Fill draft' })
      await expect(dialog.getByText('Column 6 · Room', { exact: true })).toBeVisible()
      await expect(stage).toBeDisabled()
      await text.press('Escape')
      await expect(fill).toBeFocused()
      await use(fill)
      await text.fill('Studio A')
      await expect(status).toHaveText('Cells to fill: 6.')
      await start.fill('10')
      await expect(start).toHaveAttribute('aria-invalid', 'true')
      await expect(stage).toBeDisabled()
      await start.fill('6')
      await end.fill('6')
      await expect(status).toContainText('no blank cells')
      await expect(stage).toBeDisabled()
      await end.fill('9')
      await expect(status).toHaveText('Cells to fill: 2.')
      await use(dialog.getByText('View matching rows', { exact: true }))
      await expect(dialog.getByText('7, 9', { exact: true })).toBeVisible()
      if (info.project.name === 'chromium') {
        await info.attach(`data-table-fill-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      const normalized = original.map((room) => room.trim())
      await expect(rooms).toHaveText(normalized)
      await use(stage)
      const filled = dialog.getByRole('textbox', { name: 'Row 7, column 6, Room' })
      await expect(filled).toHaveValue('Studio A')
      if (!touch) await expect(filled).toBeFocused()
      await expect(rooms).toHaveText(normalized)
      await use(dialog.getByRole('button', { name: 'Apply table' }))
      await expect(rooms).toHaveText(
        normalized.map((room, i) => (i === 6 || i === 8 ? 'Studio A' : room)),
      )
      await expect(firstRoom).toHaveAttribute('data-sigil-id', id)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(rooms).toHaveText(normalized)

      const beforeIds = await rooms.evaluateAll((cells) =>
        cells.map((cell) => cell.getAttribute('data-sigil-id')),
      )
      await use(edit)
      await dialog.locator('[data-data-table-header="5"]').focus()
      await use(dialog.getByRole('button', { name: 'Arrange rows & columns' }))
      await use(fill)
      const method = dialog.getByRole('combobox', { name: 'Fill method' })
      await method.selectOption('above')
      await expect(text).toBeHidden()
      await expect(status).toHaveText('Cells to fill: 5. Blank cells with no value above: 1.')
      await end.fill('1')
      await expect(status).toHaveText('Blank cells with no value above: 1.')
      await expect(stage).toBeDisabled()
      await end.fill('9')
      await start.fill('4')
      await expect(status).toHaveText('Cells to fill: 4.')
      await use(dialog.getByText('View matching rows', { exact: true }))
      const groups = dialog.getByRole('listitem')
      await expect(groups).toHaveCount(3)
      await expect(groups.nth(0)).toContainText('Rows 4–5')
      await expect(groups.nth(0)).toContainText('From row 2')
      await expect(groups.nth(0)).toContainText('Annex')
      await expect(groups.nth(1)).toContainText('Row 7')
      await expect(groups.nth(1)).toContainText('From row 6')
      await expect(groups.nth(1)).toContainText('Studio B')
      await expect(groups.nth(2)).toContainText('Row 9')
      await expect(groups.nth(2)).toContainText('From row 8')
      await expect(rooms).toHaveText(normalized)
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium') {
        await info.attach(`data-table-fill-down-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(stage)
      const firstFilled = dialog.getByRole('textbox', { name: 'Row 4, column 6, Room' })
      await expect(firstFilled).toHaveValue('Annex')
      if (!touch) await expect(firstFilled).toBeFocused()
      await expect(rooms).toHaveText(normalized)
      await use(dialog.getByRole('button', { name: 'Apply table' }))
      await expect(rooms).toHaveText([
        '',
        'Annex',
        '',
        'Annex',
        'Annex',
        'Studio B',
        'Studio B',
        'Annex',
        'Annex',
      ])
      expect(
        await rooms.evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-sigil-id'))),
      ).toEqual(beforeIds)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(rooms).toHaveText(normalized)
    })

    test('previews time and number sequences by row, then stages both in one undo step', async ({
      page,
    }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(`/fixtures/viewport-sdk.html?data-table&theme=${touch ? 'dark' : 'light'}`)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      await use(edit)
      const dialog = page.locator('[data-data-table-dialog]')
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const numbers = table.locator('tbody td:nth-child(1)')
      const times = table.locator('tbody td:nth-child(2)')
      const existingNumbers = Array.from({ length: 12 }, (_, i) =>
        i === 0 ? 'A-01' : i === 5 ? 'Reserved' : '',
      )
      const existingTimes = Array.from({ length: 12 }, (_, i) =>
        i === 0 ? '22:45' : i === 2 ? 'Break' : '',
      )
      await use(button('Import data'))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(
          [
            'Number\tTime\tSession',
            ...existingTimes.map((time, i) => `${existingNumbers[i]}\t${time}\tSession ${i + 1}`),
          ].join('\n'),
        )
      await use(button('Import into draft'))
      await use(button('Apply table'))
      await expect(times).toHaveText(existingTimes)
      const ids = await times.evaluateAll((cells) =>
        cells.map((cell) => cell.getAttribute('data-sigil-id')),
      )
      await use(edit)
      const openFill = async (column: number) => {
        await dialog.locator(`[data-data-table-header="${column}"]`).focus()
        await use(button('Arrange rows & columns'))
        await use(button('Fill blanks…'))
      }
      const method = dialog.getByRole('combobox', { name: 'Fill method' })
      const firstRow = dialog.getByRole('spinbutton', { name: 'First data row' })
      const lastRow = dialog.getByRole('spinbutton', { name: 'Last data row' })
      const stage = button('Fill draft')
      await openFill(1)
      await method.selectOption('time')
      await dialog.getByLabel('Starting time', { exact: true }).fill('23:30')
      await firstRow.fill('2')
      const interval = dialog.getByRole('spinbutton', { name: 'Interval (minutes)' })
      await interval.fill('0')
      await expect(interval).toHaveAttribute('aria-invalid', 'true')
      await expect(stage).toBeDisabled()
      await interval.fill('30')
      await expect(dialog.getByRole('status')).toHaveText('Cells to fill: 10.')
      await use(dialog.getByText('View values to fill', { exact: true }))
      const items = dialog.getByRole('listitem')
      await expect(items.first().locator('strong')).toHaveText('Row 2')
      await expect(items.first().locator('bdi')).toHaveText('23:30')
      await expect(items.nth(1).locator('strong')).toHaveText('Row 4')
      await expect(items.nth(1).locator('bdi')).toHaveText('00:30')
      await use(button('Next values'))
      await expect(items).toHaveCount(2)
      await expect(items.last().locator('strong')).toHaveText('Row 12')
      await expect(items.last().locator('bdi')).toHaveText('04:30')
      await use(button('Previous values'))
      await expect(items).toHaveCount(8)
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('time-sequence.png'),
          animations: 'disabled',
        })
      await use(stage)
      await expect(dialog.getByRole('textbox', { name: 'Row 2, column 2, Time' })).toHaveValue(
        '23:30',
      )
      await expect(times).toHaveText(existingTimes)
      await openFill(0)
      await method.selectOption('number')
      await dialog.getByRole('spinbutton', { name: 'Starting number' }).fill('20')
      await dialog.getByRole('spinbutton', { name: 'Step per row' }).fill('-2')
      await firstRow.fill('2')
      await lastRow.fill('8')
      await use(dialog.getByText('View values to fill', { exact: true }))
      await expect(items.last().locator('strong')).toHaveText('Row 8')
      await expect(items.last().locator('bdi')).toHaveText('8')
      await use(stage)
      await expect(dialog.getByRole('textbox', { name: 'Row 2, column 1, Number' })).toHaveValue(
        '20',
      )
      await expect(numbers).toHaveText(existingNumbers)
      await use(button('Apply table'))
      await expect(times).toHaveText([
        '22:45',
        '23:30',
        'Break',
        '00:30',
        '01:00',
        '01:30',
        '02:00',
        '02:30',
        '03:00',
        '03:30',
        '04:00',
        '04:30',
      ])
      await expect(numbers).toHaveText([
        'A-01',
        '20',
        '18',
        '16',
        '14',
        'Reserved',
        '10',
        '8',
        '',
        '',
        '',
        '',
      ])
      expect(
        await times.evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-sigil-id'))),
      ).toEqual(ids)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(times).toHaveText(existingTimes)
      await expect(numbers).toHaveText(existingNumbers)
    })

    test('moves between cells in the same column across table pages with Alt+Enter', async ({
      page,
    }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(`/fixtures/viewport-sdk.html?data-table&theme=${touch ? 'dark' : 'light'}`)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      const dialog = page.locator('[data-data-table-dialog]')
      const canvas = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rows = canvas.locator('tbody tr')
      await use(dialog.getByRole('button', { name: 'Import data' }))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(
          [
            'Time\tWorkshop\tRoom\tSeats\tKit\tStaff',
            ...Array.from({ length: 7 }, (_, i) => `10:00\tSession ${i + 1}\tA\t20\tPaper\tAlex`),
          ].join('\n'),
        )
      await use(dialog.getByRole('button', { name: 'Import into draft' }))
      const rowPage = dialog.getByRole('combobox', { name: 'Show rows' })
      const columnPage = dialog.getByRole('combobox', { name: 'Show columns' })
      await columnPage.selectOption('1')
      const hint = dialog.getByText('Move within a column:', { exact: false })
      await expect(hint).toBeVisible()
      const header = dialog.locator('[data-data-table-header="5"]')
      const first = dialog.getByRole('textbox', { name: 'Row 1, column 6, Staff' })
      const sixth = dialog.getByRole('textbox', { name: 'Row 6, column 6, Staff' })
      const seventh = dialog.getByRole('textbox', { name: 'Row 7, column 6, Staff' })
      await header.press('Alt+Enter')
      await expect(first).toBeFocused()
      await page.keyboard.press('Alt+Shift+Enter')
      await expect(header).toBeFocused()
      await sixth.fill('Mei')
      await sixth.press('End')
      await sixth.press('Enter')
      await page.keyboard.insertText('Door 2')
      await expect(sixth).toHaveValue('Mei\nDoor 2')

      await sixth.dispatchEvent('compositionstart')
      await sixth.dispatchEvent('keydown', { key: 'Enter', altKey: true, isComposing: true })
      await expect(sixth).toBeFocused()
      await sixth.dispatchEvent('compositionend')
      await page.keyboard.press('Alt+Enter')
      await expect(seventh).toBeFocused()
      await expect(seventh).toBeInViewport()
      await expect(rowPage).toHaveValue('1')
      await expect(columnPage).toHaveValue('1')
      await page.keyboard.press('Alt+Enter')
      await expect(seventh).toBeFocused()
      await expect(seventh).toHaveValue('Alex')
      if (info.project.name === 'chromium') {
        await info.attach(`table-column-keyboard-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

      await seventh.fill('Ari')
      await page.keyboard.press('Alt+Shift+Enter')
      await expect(sixth).toBeFocused()
      await expect(sixth).toHaveValue('Mei\nDoor 2')
      await expect(rowPage).toHaveValue('0')
      await expect(rows).toHaveCount(2)
      await page.keyboard.press('Control+Enter')
      await expect(dialog).toBeHidden()
      await expect(rows).toHaveCount(7)
      expect(await rows.nth(5).getByRole('cell').last().textContent()).toBe('Mei\nDoor 2')
      await expect(rows.nth(6).getByRole('cell').last()).toHaveText('Ari')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(rows).toHaveCount(2)
    })

    test('swaps a horizontal timetable and previews a rotated cell range before applying', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const grid = page.getByRole('dialog', { name: 'Edit data table' })
      const importData = grid.getByRole('button', { name: 'Import data' })
      const stage = grid.getByRole('button', { name: 'Import into draft' })
      const source = grid.getByRole('textbox', { name: 'Spreadsheet data' })
      const swap = grid.getByRole('checkbox', { name: 'Swap rows and columns' })
      const preview = grid.locator('[data-data-table-paste-preview] > table')
      async function toggleSwap() {
        if (touch) await grid.getByText('Swap rows and columns', { exact: true }).tap()
        else await swap.press('Space')
      }

      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      await use(importData)
      await grid.getByRole('combobox', { name: 'Data format' }).selectOption('csv')
      await source.fill('Time,10:30,13:00\nWorkshop,"Cut, fold","Print\non paper"\nRoom,Studio A,')
      await expect(preview.getByRole('columnheader')).toHaveText(['Time', '10:30', '13:00'])
      await toggleSwap()
      await expect(swap).toBeChecked()
      await expect(preview.getByRole('columnheader')).toHaveText(['Time', 'Workshop', 'Room'])
      await expect(preview.locator('tbody td')).toHaveText([
        '10:30',
        'Cut, fold',
        'Studio A',
        '13:00',
        'Print on paper',
        '',
      ])
      if (info.project.name === 'chromium') {
        await preview.scrollIntoViewIfNeeded()
        await info.attach(`transpose-import-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await grid.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await use(stage)
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Session', 'Room'])

      await use(importData)
      await expect(swap).not.toBeChecked()
      await use(grid.getByRole('button', { name: 'Update cells' }))
      await grid.getByRole('combobox', { name: 'Start at column' }).selectOption('1')
      await source.fill('Bookbinding\nAnnex')
      await expect(grid.getByRole('status').filter({ hasText: 'Destination:' })).toContainText(
        'rows 1–2, columns 2–2',
      )
      await toggleSwap()
      await expect(grid.getByRole('status').filter({ hasText: 'Destination:' })).toContainText(
        'rows 1–1, columns 2–3',
      )
      await expect(preview.locator('tbody td')).toHaveText(['Bookbinding', 'Annex'])
      await use(stage)
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Session', 'Room'])
      await use(grid.getByRole('button', { name: 'Apply table' }))
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Workshop', 'Room'])
      await expect(table.locator('tbody td')).toHaveText([
        '10:30',
        'Bookbinding',
        'Annex',
        '13:00',
        'Print on paper',
        '',
      ])
      expect(await table.locator('tbody td').nth(4).textContent()).toBe('Print\non paper')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Session', 'Room'])
    })

    test('sorts a timetable by room and time without splitting rows or committing the preview', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      const grid = page.getByRole('dialog', { name: 'Edit data table' })
      const apply = grid.getByRole('button', { name: 'Apply table' })
      await use(edit)
      await use(grid.getByRole('button', { name: 'Import data' }))
      await grid
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(
          [
            'Time\tSession\tRoom',
            '10:00\tA early\tRoom A',
            '09:00\tB early\tRoom B',
            '13:00\tA later\tRoom A',
            'TBD\tA pending\tRoom A',
            '\tNo room\t',
            '08:00\tB morning\tRoom B',
          ].join('\n'),
        )
      await use(grid.getByRole('button', { name: 'Import into draft' }))
      await use(apply)
      const session = page.frameLocator('.sigil-canvas-iframe').locator('tbody tr td:nth-child(2)')
      const original = ['A early', 'B early', 'A later', 'A pending', 'No room', 'B morning']
      await expect(session).toHaveText(original)
      const laterId = await session.nth(2).getAttribute('data-sigil-id')
      expect(laterId).toBeTruthy()

      await use(edit)
      await use(grid.getByRole('button', { name: 'Arrange rows & columns' }))
      await use(page.getByRole('button', { name: 'Sort by column…' }))
      const sort = page.locator('dialog[data-data-table-dialog]')
      await expect(sort).toHaveAccessibleName('Sort by column')
      await sort.getByRole('combobox', { name: 'Sort by column', exact: true }).selectOption('2')
      const second = sort.getByRole('combobox', { name: 'Then sort by', exact: true })
      await expect(second.locator('option[value="2"]')).toHaveCount(0)
      await second.selectOption('0')
      await sort.getByRole('combobox', { name: 'Second column value type' }).selectOption('time')
      await sort
        .getByRole('combobox', { name: 'Second column sort direction' })
        .selectOption('descending')
      await expect(sort.getByRole('status').filter({ hasText: 'rows will move' })).toHaveText(
        '6 rows will move · 1 blank row will stay at the end.',
      )
      const rows = sort.getByRole('list', { name: 'Sort preview' }).getByRole('listitem')
      await expect(rows).toHaveText([
        /Room A.*Originally row 3.*13:00/,
        /Room A.*Originally row 1.*10:00/,
        /Room A.*Originally row 4.*TBD/,
        /Room B.*Originally row 2.*09:00/,
        /Room B.*Originally row 6.*08:00/,
        /Blank.*Originally row 5.*Blank/,
      ])
      expect(await sort.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (touch && info.project.name === 'chromium')
        await info.attach('secondary-table-sort', {
          body: await page.screenshot(),
          contentType: 'image/png',
        })
      await use(sort.getByRole('button', { name: 'Sort draft' }))
      await expect(session).toHaveText(original)
      await use(apply)
      await expect(session).toHaveText([
        'A later',
        'A early',
        'A pending',
        'B early',
        'B morning',
        'No room',
      ])
      await expect(session.first()).toHaveAttribute('data-sigil-id', laterId!)
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      await expect(session).toHaveText(original)
    })

    test('reviews duplicate rows across pages while keeping chosen rows and their anchors', async ({
      page,
    }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(`/fixtures/viewport-sdk.html?data-table&theme=${touch ? 'dark' : 'light'}`)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      const dialog = page.locator('[data-data-table-dialog]')
      const apply = dialog.getByRole('button', { name: 'Apply table' })
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const sessions = table.locator('tbody td:nth-child(3)')
      const original = [
        'First A',
        'Referenced A',
        'Later A',
        'First B',
        ...Array.from({ length: 6 }, (_, index) => `Copy B ${index + 1}`),
        'Unassigned',
        'Later A',
      ]
      await use(edit)
      await use(dialog.getByRole('button', { name: 'Import data' }))
      await dialog.getByRole('textbox', { name: 'Spreadsheet data' }).fill(
        [
          'Room\tTime\tSession',
          ...original.map((session, row) => {
            const room = row === 10 ? '' : row > 2 && row < 10 ? 'Studio B' : 'Studio A'
            const time = row === 2 || row === 11 ? '10:00' : '09:00'
            return `${room}\t${time}\t${session}`
          }),
        ].join('\n'),
      )
      await use(dialog.getByRole('button', { name: 'Import into draft' }))
      await use(apply)
      await expect(sessions).toHaveText(original)
      const id = (await sessions.nth(1).getAttribute('data-sigil-id'))!
      await page.evaluate((cellId) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(cellId, { attributes: { id: 'referenced-session' } })
        engine.insert(engine.getTree().id, {
          id: 'duplicate-table-reference',
          type: 'text',
          tagName: 'a',
          attributes: { href: '#referenced-session' },
          content: 'Go to session',
        })
        engine.select(cellId)
      }, id)
      await use(edit)
      await use(dialog.getByRole('button', { name: 'Arrange rows & columns' }))
      const find = dialog.getByRole('button', { name: 'Find duplicate rows…' })
      await use(find)
      await expect(dialog).toHaveAccessibleName('Review duplicate rows')
      const main = dialog.getByRole('combobox', { name: 'Match columns' })
      await expect(dialog.getByRole('checkbox')).toHaveCount(1)
      await expect(
        dialog.getByRole('checkbox', { name: /^Remove row 12, keep row 3/ }),
      ).toBeChecked()
      if (!touch) {
        await main.press('Escape')
        await expect(find).toBeFocused()
        await use(find)
      }
      await main.selectOption('0')
      const second = dialog.getByRole('combobox', { name: 'Second match column' })
      await expect(second.locator('option[value="0"]')).toHaveCount(0)
      await second.selectOption('1')
      const keep = dialog.getByRole('combobox', { name: 'Row to keep' })
      const stage = dialog.getByRole('button', { name: 'Remove selected rows from draft' })
      await expect(dialog.getByRole('status').filter({ hasText: 'duplicate groups' })).toHaveText(
        '3 duplicate groups · 8 rows selected. Skipped 1 row with a blank match value.',
      )
      await expect(stage).toBeDisabled()
      await keep.selectOption('last')
      await expect(
        dialog.getByRole('checkbox', { name: /^Remove row 1, keep row 2/ }),
      ).toBeChecked()
      await expect(stage).toBeEnabled()
      await keep.selectOption('first')
      const linked = dialog.getByRole('listitem').filter({ hasText: 'Remove row 2, keep row 1' })
      await expect(dialog.getByRole('alert').filter({ hasText: 'would break' })).toBeVisible()
      const showReference = dialog.getByRole('button', { name: 'Show referenced row 2' })
      await use(dialog.getByRole('button', { name: 'Next duplicate rows' }))
      await expect(linked).toHaveCount(0)
      await use(showReference)
      await expect(linked.getByRole('checkbox')).toBeFocused()
      const differences = linked.locator('summary')
      await expect(differences).toHaveText('Review 1 differing column')
      if (touch) await differences.tap()
      else await differences.press('Enter')
      await expect(linked.getByText('Remove value · Referenced A', { exact: true })).toBeVisible()
      await expect(linked.getByText('Keep value · First A', { exact: true })).toBeVisible()
      if (touch) await linked.getByText('Remove row 2, keep row 1', { exact: true }).tap()
      else await linked.getByRole('checkbox').press('Space')
      await expect(stage).toBeEnabled()
      await expect(showReference).toBeHidden()
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium') {
        await info.attach(`duplicate-rows-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(dialog.getByRole('button', { name: 'Next duplicate rows' }))
      await expect(dialog.getByRole('checkbox')).toHaveCount(2)
      await expect(
        dialog.getByRole('checkbox', { name: /^Remove row 12, keep row 3/ }),
      ).toBeChecked()
      await use(dialog.getByRole('button', { name: 'Previous duplicate rows' }))
      await expect(linked.getByRole('checkbox')).not.toBeChecked()
      await use(stage)
      await expect(sessions).toHaveText(original)
      await use(apply)
      await expect(sessions).toHaveText([
        'First A',
        'Referenced A',
        'Later A',
        'First B',
        'Unassigned',
      ])
      await expect(sessions.nth(1)).toHaveAttribute('id', 'referenced-session')
      await expect(sessions.nth(1)).toHaveAttribute('data-sigil-id', id)
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      await expect(sessions).toHaveText(original)
    })

    test('inserts a timetable, edits a named cell, and keeps a host update during review', async ({
      page,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      const response = await page.goto('/fixtures/viewport-sdk.html?data-table')
      expect(response?.headers()['content-security-policy']).toContain("script-src 'self'")
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const library = page.locator('.sigil-sdk-block-library-toggle')
      if (touch) await use(library)
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      if (touch) await expect(library).toHaveAttribute('aria-expanded', 'false')
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Session', 'Room'])
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      await use(edit)
      const dlg = page.getByRole('dialog', { name: 'Edit data table' })
      const apply = dlg.getByRole('button', { name: 'Apply table' })
      const caption = dlg.getByRole('textbox', { name: 'Table caption' })
      await caption.fill('Saturday workshops')
      await use(dlg.getByRole('button', { name: 'Import data' }))
      await dlg
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill('Time\tWorkshop\tRoom\n10:00\t"Cut & fold\nwith paper"\tStudio A\n13:00\tLinocut\t')
      await use(dlg.getByRole('button', { name: 'Import into draft' }))
      await expect(
        dlg.locator('[data-data-table-row="0"][data-data-table-column="1"]'),
      ).toHaveValue('Cut & fold\nwith paper')
      const multiline = dlg.locator('[data-data-table-row="0"][data-data-table-column="1"]')
      expect(
        await multiline.evaluate((el) => el.scrollHeight - el.clientHeight),
      ).toBeLessThanOrEqual(1)
      await info.attach('data-table', { body: await page.screenshot(), contentType: 'image/png' })
      expect(await dlg.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await use(apply)
      await expect(table.locator('caption')).toHaveText('Saturday workshops')
      const cell = table.locator('tbody tr').last().locator('td').nth(1)
      const id = (await cell.getAttribute('data-sigil-id'))!
      await page.evaluate(
        (cellId) => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(cellId),
        id,
      )
      await use(edit)
      const source = dlg.locator('[data-data-table-row="1"][data-data-table-column="1"]')
      if (!touch) await expect(source).toBeFocused()
      await source.fill('My pending revision')
      await page.evaluate(
        (cellId) =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update(cellId, {
            content: 'Woodcut from host',
          }),
        id,
      )
      await expect(dlg.getByRole('button', { name: 'Load latest table' })).toBeVisible()
      await expect(source).toHaveValue('My pending revision')
      await expect(apply).toBeDisabled()
      await use(dlg.getByRole('button', { name: 'Load latest table' }))
      await expect(source).toHaveValue('Woodcut from host')
      await source.fill('Afternoon woodcut')
      await use(apply)
      await expect(cell).toHaveText('Afternoon woodcut')
      await expect(cell).toHaveAttribute('data-sigil-selected', '1')
      const after = await page.evaluate(async () => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const saved = await editor.save()
        const html = editor.toHTML()
        const undo = await editor.runCommand('undo')
        return { html, undo, stored: saved.root.id }
      })
      await expect(cell).toHaveText('Woodcut from host')
      expect(after.undo).toBe(true)
      expect(after.stored).toBe('agenda')
      await use(page.getByRole('button', { name: 'Preview', exact: true }))
      await use(page.getByRole('button', { name: 'Compare devices', exact: true }))
      const comparison = page.getByRole('dialog', { name: 'Compare devices' })
      const phone = comparison.locator('iframe').nth(1)
      await expect
        .poll(() =>
          phone.evaluate((frame: HTMLIFrameElement) => {
            const table = frame.contentDocument?.querySelector('[data-table-block] table')
            if (!table) return false
            const wrapper = table.parentElement!
            wrapper.scrollLeft = wrapper.scrollWidth
            const row = table.querySelector('tbody tr')!
            const left = row.firstElementChild!.getBoundingClientRect()
            const right = row.lastElementChild!.getBoundingClientRect()
            const viewport = wrapper.getBoundingClientRect()
            return (
              wrapper.scrollLeft > 0 &&
              left.left >= viewport.left - 1 &&
              left.right < right.left + 1 &&
              right.right <= viewport.right + 1
            )
          }),
        )
        .toBe(true)

      const reader = await page.context().newPage()
      try {
        await reader.setContent(after.html)
        const exported = reader.getByRole('table', { name: 'Saturday workshops' })
        await expect(exported.getByRole('columnheader')).toHaveText(['Time', 'Workshop', 'Room'])
        await expect(exported.locator('th[scope=col]')).toHaveCount(3)
        await expect(exported.locator('tbody tr').last().getByRole('cell')).toHaveText([
          '13:00',
          'Afternoon woodcut',
          '',
        ])
      } finally {
        await reader.close()
      }
      expect(errors).toEqual([])
    })

    test('reviews a partial spreadsheet paste before changing existing cells or appending rows', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rows = table.locator('tbody tr')
      const original = await rows.locator('td').allTextContents()
      const id = (await rows.nth(1).locator('td').nth(1).getAttribute('data-sigil-id'))!
      await page.evaluate(
        (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(id),
        id,
      )
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Edit data table' })
      const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
      const target = dialog.locator('[data-data-table-row="1"][data-data-table-column="1"]')
      const source = dialog.getByRole('textbox', { name: 'Spreadsheet data' })
      const text =
        'Special print class\t\n"Woodcut\nsecond session"\tSouth Studio\nExtra session\tLobby'
      const sheet = await page.context().newPage()
      try {
        await sheet.evaluate(() => document.body.append(document.createElement('textarea')))
        const range = sheet.getByRole('textbox')
        await range.fill(text)
        await range.press('ControlOrMeta+a')
        await range.press('ControlOrMeta+c')
      } finally {
        await sheet.close()
        await page.bringToFront()
      }
      if (touch) {
        await use(action('paste'))
        await use(dialog.getByRole('button', { name: 'Update cells', exact: true }))
        await source.press('ControlOrMeta+v')
      } else await target.press('ControlOrMeta+v')
      await expect(source).toHaveValue(text)
      await expect(
        dialog.getByRole('button', { name: 'Update cells', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(dialog.getByRole('spinbutton', { name: 'Start at row' })).toHaveValue('2')
      const column = dialog.getByRole('combobox', { name: 'Start at column' })
      await expect(column).toHaveValue('1')
      await column.selectOption('2')
      await expect(column).toHaveAttribute('aria-invalid', 'true')
      await expect(action('use-paste')).toBeDisabled()
      await column.selectOption('1')
      await expect(dialog.getByRole('status')).toContainText('Destination: rows 2–4, columns 2–3')
      await expect(dialog.getByRole('status')).toContainText(
        'Existing cells updated: 2. Cleared: 1. New rows: 2.',
      )
      const preview = dialog.locator('[data-data-table-paste-preview]')
      await expect(preview.getByRole('columnheader')).toHaveText(['Session', 'Room'])
      await expect(preview.getByRole('rowheader')).toHaveText(['Row 2', 'Row 3'])
      await expect(preview.getByText('Blank', { exact: true })).toBeVisible()
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await preview.scrollIntoViewIfNeeded()
      if (info.project.name === 'chromium')
        await info.attach('spreadsheet-range-preview', {
          contentType: 'image/png',
          body: await page.screenshot(),
        })
      await expect(rows.locator('td')).toHaveText(original)
      await use(action('use-paste'))
      await expect(target).toHaveValue('Special print class')
      await expect(rows.locator('td')).toHaveText(original)
      await use(action('apply'))
      await expect(rows.nth(1).locator('td')).toHaveText([original[3]!, 'Special print class', ''])
      await expect(rows.nth(1).locator('td').nth(1)).toHaveAttribute('data-sigil-id', id)
      await expect(rows.nth(2).locator('td')).toHaveText([
        '',
        'Woodcut second session',
        'South Studio',
      ])
      await expect(rows.nth(3).locator('td')).toHaveText(['', 'Extra session', 'Lobby'])
      await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Session', 'Room'])
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      await expect(rows.locator('td')).toHaveText(original)
    })

    test('moves the correct duplicate column across pages without losing cell identity', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      const dialog = page.locator('[data-data-table-dialog]')
      const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
      const order = (name: string) => dialog.locator(`[data-table-order-action="${name}"]`)
      const search = dialog.getByRole('searchbox')
      const entry = (index: number) => dialog.locator(`[data-table-order-index="${index}"]`)
      const columnHeaders = table.getByRole('columnheader')
      const cells = table.locator('tbody tr').first().locator('td')
      const initial = ['Time', 'Topic', 'Room', 'Seats', 'Level', 'Kit', 'Notes', 'Room']
      await use(edit)
      await use(action('paste'))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(
          [
            initial.join('\t'),
            '09:00\tWoodcut\tStudio A\t18\tOpen\tPaper\tBring an apron\tPrint Room',
            '11:00\tWoodcut\tStudio B\t12\tOpen\tInk\tBring a notebook\tWet Room',
          ].join('\n'),
        )
      await use(action('use-paste'))
      await use(action('apply'))
      await expect(columnHeaders).toHaveText(initial)
      const movedHeaderId = (await columnHeaders.last().getAttribute('data-sigil-id'))!
      const movedCellId = (await cells.last().getAttribute('data-sigil-id'))!
      await page.evaluate(
        ({ headerId, cellId }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(cellId, {
            attributes: { id: 'alternate-room', 'data-schedule-room': 'backup' },
          })
          engine.select(headerId)
        },
        { headerId: movedHeaderId, cellId: movedCellId },
      )
      await use(edit)
      await use(action('arrange'))
      await expect(order('columns')).toHaveAttribute('aria-pressed', 'true')
      await expect(entry(7)).toHaveAttribute('aria-pressed', 'true')
      await expect(entry(7)).toContainText('Print Room')
      await search.fill('room')
      await expect(dialog.locator('[data-table-order-index]')).toHaveCount(2)
      await expect(entry(2)).toContainText('Studio A')
      await use(order('move'))
      await search.fill('ROOM')
      await expect(dialog.locator('[data-table-order-index]')).toHaveCount(1)
      await use(entry(2))
      if (info.project.name === 'chromium') {
        await info.attach('move-table-column', {
          body: await page.screenshot(),
          contentType: 'image/png',
        })
      }
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      expect(Math.round((await order('move-before').boundingBox())!.height)).toBeGreaterThanOrEqual(
        44,
      )
      await use(order('move-before'))
      await expect(entry(2)).toHaveAttribute('aria-pressed', 'true')
      await expect(entry(2)).toContainText('Print Room')
      await use(order('insert-after'))
      const newHeader = dialog.locator('[data-data-table-header="3"]')
      await expect(newHeader).toBeFocused()
      await newHeader.fill('Assistant')
      await dialog.locator('[data-data-table-row="0"][data-data-table-column="3"]').fill('Ella')
      await newHeader.focus()
      await use(action('arrange'))
      await search.fill('notes')
      const notes = dialog.getByRole('button', { name: /Column 9 Notes/ })
      await use(notes)
      await use(order('remove'))
      await expect(order('keep')).toBeFocused()
      await use(order('keep'))
      await expect(notes).toHaveAttribute('aria-pressed', 'true')
      await use(order('remove'))
      await use(order('confirm-remove'))
      await expect(dialog.locator('.sigil-dt-arrange-status')).toContainText('Removed Column 9')
      await use(action('arrange-back'))
      await expect(columnHeaders).toHaveText(initial)
      await use(action('apply'))
      const revised = ['Time', 'Topic', 'Room', 'Assistant', 'Room', 'Seats', 'Level', 'Kit']
      await expect(columnHeaders).toHaveText(revised)
      await expect(columnHeaders.nth(2)).toHaveAttribute('data-sigil-id', movedHeaderId)
      await expect(cells.nth(2)).toHaveAttribute('data-sigil-id', movedCellId)
      await expect(cells.nth(2)).toHaveAttribute('id', 'alternate-room')
      await expect(cells.nth(2)).toHaveAttribute('data-schedule-room', 'backup')
      await expect(cells.nth(2)).toHaveText('Print Room')
      await expect(cells.nth(3)).toHaveText('Ella')
      await expect(columnHeaders.nth(2)).toHaveAttribute('data-sigil-selected', '1')
      const command = (name: 'undo' | 'redo') =>
        page.evaluate(
          (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
          name,
        )
      expect(await command('undo')).toBe(true)
      await expect(columnHeaders).toHaveText(initial)
      await expect(cells.last()).toHaveAttribute('data-sigil-id', movedCellId)
      expect(await command('redo')).toBe(true)
      await expect(columnHeaders).toHaveText(revised)
      await expect(cells.nth(2)).toHaveAttribute('id', 'alternate-room')
    })

    test('duplicates a row and column across draft pages, then applies both in one undo step', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rows = table.locator('tbody tr')
      const headers = table.getByRole('columnheader')
      const dialog = page.locator('[data-data-table-dialog]')
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      const action = (name: string) => dialog.locator(`[data-data-table-action="${name}"]`)
      const cell = (row: number, column: number) =>
        dialog.locator(`[data-data-table-row="${row}"][data-data-table-column="${column}"]`)
      const originalHeaders = ['Time', 'Session', 'Room', 'Seats', 'Notes']
      const sessionRows = Array.from({ length: 6 }, (_, n) =>
        [`${n + 10}:00`, `Studio ${n + 1}`, 'Room B', '18', 'Bring paper'].join('\t'),
      )
      sessionRows[5] = '15:00\tWoodcut\tRoom B\t18\t"Bring paper\nWear an apron"'
      await use(edit)
      await use(action('paste'))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill([originalHeaders.join('\t'), ...sessionRows].join('\n'))
      await use(action('use-paste'))
      await use(action('apply'))
      await expect(rows).toHaveCount(6)
      const source = rows.nth(5)
      const sourceId = (await source.getAttribute('data-sigil-id'))!

      await use(edit)
      await cell(5, 0).focus()
      await use(action('arrange'))
      const selected = dialog.locator('[data-table-order-index="5"]')
      await expect(selected).toHaveAttribute('aria-pressed', 'true')
      await expect(selected).toBeInViewport()
      const copyRow = dialog.getByRole('button', { name: 'Duplicate row', exact: true })
      await copyRow.scrollIntoViewIfNeeded()
      expect((await copyRow.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('duplicate-table-row-320.png') })
      await use(copyRow)
      await expect(cell(6, 0)).toBeFocused()
      await expect(cell(6, 4)).toHaveValue('Bring paper\nWear an apron')
      await cell(6, 0).fill('16:30')
      await use(action('arrange'))
      await use(dialog.getByRole('button', { name: 'Columns', exact: true }))
      await use(dialog.getByRole('button', { name: /Column 5 Notes/ }))
      await use(dialog.getByRole('button', { name: 'Duplicate column', exact: true }))
      const copyHeader = dialog.locator('[data-data-table-header="5"]')
      await expect(copyHeader).toBeFocused()
      await expect(copyHeader).toHaveValue('Notes')
      await expect(cell(6, 5)).toHaveValue('Bring paper\nWear an apron')
      await copyHeader.fill('Volunteer notes')
      await cell(6, 5).fill('Check attendance')
      await expect(headers).toHaveText(originalHeaders)
      await expect(rows).toHaveCount(6)
      expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
      await use(action('apply'))
      await expect(headers).toHaveText([...originalHeaders, 'Volunteer notes'])
      await expect(rows).toHaveCount(7)
      await expect(source).toHaveAttribute('data-sigil-id', sourceId)
      await expect(rows.last()).not.toHaveAttribute('data-sigil-id', sourceId)
      await expect(rows.last().getByRole('cell')).toHaveText([
        '16:30',
        'Woodcut',
        'Room B',
        '18',
        'Bring paper Wear an apron',
        'Check attendance',
      ])
      const command = (name: 'undo' | 'redo') =>
        page.evaluate(
          (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
          name,
        )
      expect(await command('undo')).toBe(true)
      await expect(headers).toHaveText(originalHeaders)
      await expect(rows).toHaveCount(6)
      expect(await command('redo')).toBe(true)
      await expect(rows.last().getByRole('cell').last()).toHaveText('Check attendance')
    })

    test('finds staged table cells across both page axes and focuses the exact cell', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rows = table.locator('tbody tr')
      const dialog = page.getByRole('dialog', { name: 'Edit data table', exact: true })
      const find = page.getByRole('dialog', { name: 'Find cells', exact: true })
      const command = dialog.getByRole('button', { name: 'Find cells', exact: true })
      const query = find.getByRole('searchbox', { name: 'Search cell contents', exact: true })
      const scope = find.getByRole('combobox', { name: 'Search column', exact: true })
      const results = find.getByRole('list', { name: 'Matching cells', exact: true })
      const cell = dialog.locator('[data-data-table-row="12"][data-data-table-column="6"]')
      const header = dialog.locator('[data-data-table-header="6"]')
      const sessions = Array.from({ length: 15 }, (_, i) =>
        [
          '10:00',
          `Workshop ${i + 1}`,
          'Room A',
          '20',
          'Open',
          'Paper',
          `"B１\nbriefing for group ${i + 1}"`,
        ].join('\t'),
      )
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      await use(dialog.getByRole('button', { name: 'Import data', exact: true }))
      const editor = page.locator('[data-data-table-dialog]')
      await editor
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(['Time\tSession\tRoom\tSeats\tLevel\tKit\tNotes', ...sessions].join('\n'))
      await use(editor.getByRole('button', { name: 'Import into draft', exact: true }))
      await expect(rows).toHaveCount(2)
      await use(command)
      await expect(query).toBeFocused()
      await query.fill('b1   briefing')
      await expect(results.getByRole('listitem')).toHaveCount(12)
      await expect(find.getByRole('status')).toHaveText('Showing 12 of 15 matching cells.')
      await scope.selectOption('3')
      await expect(find.getByRole('status')).toContainText('No matching cells.')
      await expect(results).toBeHidden()
      await scope.selectOption('6')
      await expect(results.getByRole('listitem')).toHaveCount(12)
      await expect(results.locator('mark').first()).toHaveText('B１ briefing')
      await query.press('ArrowDown')
      await expect(results.getByRole('button').first()).toBeFocused()
      await query.press('Escape')
      await expect(command).toBeFocused()
      await use(command)
      await expect(query).toHaveValue('b1   briefing')
      await expect(scope).toHaveValue('6')
      await use(find.getByRole('button', { name: 'Show more cells', exact: true }))
      const next = results.getByRole('button', { name: /Row 13 · Column 7 · Notes/ })
      await expect(next).toBeFocused()
      await expect(query).toBeInViewport()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('find-table-cell-320.png'),
          animations: 'disabled',
        })
      await use(next)
      await expect(cell).toBeFocused()
      await expect(cell).toHaveValue('B１\nbriefing for group 13')
      await cell.fill('Confirmed with group 13')
      await use(command)
      await expect(query).toHaveValue('b1   briefing')
      await expect(find.getByRole('status')).toHaveText('14 matching cells.')
      await expect(results.getByRole('button', { name: /Row 13 · Column 7 · Notes/ })).toHaveCount(
        0,
      )
      await query.fill('notes')
      await expect(results.getByRole('button', { name: /Column 7 header/ })).toBeVisible()
      await query.press('Enter')
      await expect(header).toBeFocused()
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await expect(rows).toHaveCount(2)
      await use(dialog.getByRole('button', { name: 'Apply table', exact: true }))
      await expect(rows).toHaveCount(15)
      await expect(rows.nth(12).getByRole('cell').last()).toHaveText('Confirmed with group 13')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      await expect(rows).toHaveCount(2)
    })

    test('steps through matching draft cells after editing and resuming across pages', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      await use(edit)
      const grid = page.getByRole('dialog', { name: 'Edit data table', exact: true })
      const dialog = page.locator('[data-data-table-dialog]')
      const find = page.getByRole('dialog', { name: 'Find cells', exact: true })
      const query = find.getByRole('searchbox', { name: 'Search cell contents' })
      const scope = find.getByRole('combobox', { name: 'Search column' })
      const previous = grid.getByRole('button', { name: 'Previous match', exact: true })
      const next = grid.getByRole('button', { name: 'Next match', exact: true })
      const heading = grid.locator('[data-data-table-header="6"]')
      const notes = (row: number) =>
        grid.getByRole('textbox', { name: `Row ${row}, column 7, Review notes`, exact: true })
      const sessions = Array.from({ length: 15 }, (_, index) =>
        [
          '10:00',
          `Workshop ${index + 1}`,
          index === 2 ? 'Review room' : 'Room A',
          '20',
          'Open',
          'Paper',
          [1, 6, 12].includes(index) ? 'Review supplies' : 'Bring paper',
        ].join('\t'),
      )
      await use(grid.getByRole('button', { name: 'Import data', exact: true }))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(['Time\tSession\tRoom\tSeats\tLevel\tKit\tReview notes', ...sessions].join('\n'))
      await use(dialog.getByRole('button', { name: 'Import into draft', exact: true }))
      await use(grid.getByRole('button', { name: 'Find cells', exact: true }))
      await query.fill('review')
      await scope.selectOption('6')
      await expect(find.getByRole('status')).toHaveText('4 matching cells.')
      await use(find.getByRole('button', { name: /Row 2 · Column 7/ }))
      await expect(notes(2)).toBeFocused()
      await use(previous)
      await expect(heading).toBeFocused()
      await use(next)
      await expect(notes(2)).toBeFocused()
      await notes(2).fill('Supplies checked')
      await use(next)
      await expect(notes(7)).toBeFocused()
      await use(previous)
      await expect(heading).toBeFocused()
      await use(next)
      await expect(notes(7)).toBeFocused()
      await use(grid.getByRole('button', { name: 'Keep for later', exact: true }))
      await expect(grid).toBeHidden()
      await use(edit)
      await expect(next).toBeVisible()
      await use(next)
      await expect(notes(13)).toBeFocused()
      await expect(next).toBeInViewport({ ratio: 1 })
      const bar = grid.getByRole('group', { name: 'Review matching cells' })
      const bounds = await bar.getByRole('button').evaluateAll((buttons) =>
        buttons.map((button) => {
          const { y, height } = button.getBoundingClientRect()
          return { y, height }
        }),
      )
      expect(bounds).toHaveLength(3)
      expect(new Set(bounds.map(({ y }) => y)).size).toBe(1)
      expect(Math.min(...bounds.map(({ height }) => height))).toBeGreaterThanOrEqual(44)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('step-matching-cells-320.png') })
      await use(next)
      await expect(heading).toBeFocused()
      await use(previous)
      await expect(notes(13)).toBeFocused()
      await notes(13).press('Escape')
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('review')
      await expect(scope).toHaveValue('6')
      await expect(find.getByRole('status')).toHaveText('3 matching cells.')
      await use(find.getByRole('button', { name: 'Back to table', exact: true }))
      const rows = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] tbody tr')
      await expect(rows).toHaveCount(2)
      await use(grid.getByRole('button', { name: 'Apply table', exact: true }))
      await expect(rows).toHaveCount(15)
      await expect(rows.nth(1).getByRole('cell').last()).toHaveText('Supplies checked')
    })

    test('reviews blank cells in the selected column and continues across draft pages', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      const grid = page.getByRole('dialog', { name: 'Edit data table', exact: true })
      const find = page.getByRole('dialog', { name: 'Find cells', exact: true })
      const rows = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-table-block] table tbody tr')
      const notes = (row: number) =>
        grid.getByRole('textbox', { name: `Row ${row}, column 7, Notes` })
      const sessions = Array.from({ length: 15 }, (_, index) =>
        [
          '10:00',
          `Workshop ${index + 1}`,
          index === 6 ? '' : 'Room A',
          '20',
          'Open',
          'Paper',
          [1, 6, 12, 14].includes(index) ? '' : 'Bring paper',
        ].join('\t'),
      )
      await use(grid.getByRole('button', { name: 'Import data' }))
      const dialog = page.locator('[data-data-table-dialog]')
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(['Time\tSession\tRoom\tSeats\tLevel\tKit\tNotes', ...sessions].join('\n'))
      await use(dialog.getByRole('button', { name: 'Import into draft' }))
      await use(grid.getByRole('button', { name: 'Find cells', exact: true }))
      const query = find.getByRole('searchbox', { name: 'Search cell contents' })
      const scope = find.getByRole('combobox', { name: 'Search column' })
      const blank = find.getByRole('checkbox', { name: 'Blank cells only' })
      const status = find.getByRole('status')
      const results = find.getByRole('list', { name: 'Matching cells' })
      const result = (row: number) =>
        results.getByRole('button', { name: `Row ${row} · Column 7 · Notes`, exact: true })
      const next = grid.getByRole('button', { name: 'Next blank cell' })
      const back = grid.getByRole('button', { name: 'Back to blank cells' })
      await query.fill('bring paper')
      await scope.selectOption('6')
      await expect(status).toHaveText('11 matching cells.')
      if (touch) await blank.tap()
      else await blank.press('Space')
      await expect(query).toBeHidden()
      await expect(find.getByRole('button', { name: 'Replace text' })).toBeHidden()
      await expect(status).toHaveText('4 blank cells.')
      await expect(results.getByRole('button')).toHaveText([
        /Row 2 · Column 7/,
        /Row 7 · Column 7/,
        /Row 13 · Column 7/,
        /Row 15 · Column 7/,
      ])
      await blank.press('ArrowDown')
      await expect(result(2)).toBeFocused()
      if (info.project.name === 'chromium')
        await info.attach(`data-table-blank-results-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(result(2))
      await expect(notes(2)).toBeFocused()
      await notes(2).fill('Bring scissors')
      await use(next)
      await expect(notes(7)).toBeFocused()
      await notes(7).fill('Pick up a kit')
      await use(next)
      await expect(notes(13)).toBeFocused()
      await expect(next).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await info.attach(`data-table-blank-review-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(back)
      await expect(blank).toBeFocused()
      await expect(scope).toHaveValue('6')
      await expect(status).toHaveText('2 blank cells.')
      await use(result(13))
      await notes(13).press('Escape')
      await expect(blank).toBeFocused()
      await use(result(13))
      await notes(13).fill('Bring safety glasses')
      await use(next)
      await expect(notes(15)).toBeFocused()
      await notes(15).fill('Use the north door')
      await use(next)
      await expect(blank).toBeFocused()
      await expect(status).toHaveText('No blank data cells in this range.')
      if (touch) await blank.tap()
      else await blank.press('Space')
      await expect(query).toBeEnabled()
      await expect(query).toHaveValue('bring paper')
      await expect(status).toHaveText('11 matching cells.')
      await expect(rows).toHaveCount(2)
      await use(find.getByRole('button', { name: 'Back to table' }))
      await use(grid.getByRole('button', { name: 'Apply table' }))
      await expect(rows).toHaveCount(15)
      await expect(rows.nth(6).getByRole('cell').nth(2)).toHaveText('')
      await expect(rows.nth(12).getByRole('cell').last()).toHaveText('Bring safety glasses')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(rows).toHaveCount(2)
    })

    test('resumes a suspended draft and its blank-cell review after reloading the tab', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table&workspace-session=timetable')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const edit = page.getByRole('button', { name: 'Edit data table', exact: true })
      await expect(edit).toBeVisible()
      const source = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return { children: engine.getTree().children, selected: engine.getSelection()! }
      })
      await use(edit)
      const dialog = page.locator('[data-data-table-dialog]')
      const grid = page.getByRole('dialog', { name: 'Edit data table', exact: true })
      const find = page.getByRole('dialog', { name: 'Find cells', exact: true })
      const rows = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-table-block] table tbody tr')
      const notes = grid.getByRole('textbox', { name: 'Row 7, column 6, Notes' })
      const entries = Array.from({ length: 8 }, (_, index) =>
        ['10:00', `Session ${index + 1}`, 'Room A', '20', 'Open', index < 6 ? 'Paper' : ''].join(
          '\t',
        ),
      )
      await use(grid.getByRole('button', { name: 'Import data' }))
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(['Time\tSession\tRoom\tSeats\tLevel\tNotes', ...entries].join('\n'))
      await use(dialog.getByRole('button', { name: 'Import into draft' }))
      await use(grid.getByRole('button', { name: 'Find cells', exact: true }))
      const blank = find.getByRole('checkbox', { name: 'Blank cells only' })
      const column = find.getByRole('combobox', { name: 'Search column' })
      const query = find.getByRole('searchbox', { name: 'Search cell contents' })
      await query.fill('paper')
      await column.selectOption('5')
      if (touch) await blank.tap()
      else await blank.press('Space')
      await use(find.getByRole('button', { name: 'Row 7 · Column 6 · Notes' }))
      await notes.fill('Bring scissors')
      await use(grid.getByRole('button', { name: 'Keep for later' }))
      await expect(grid).toBeHidden()
      await expect(rows).toHaveCount(2)

      await page.reload()
      await page.waitForFunction(() => '__sigil' in window)
      await page.evaluate(({ children, selected }) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
        engine.select(selected)
      }, source)
      await use(edit)
      const resumed = grid.getByText('Resumed your table draft.', { exact: true })
      await expect(resumed).toBeInViewport({ ratio: 1 })
      await expect(notes).toHaveValue('Bring scissors')
      if (!touch) await expect(notes).toBeFocused()
      expect(await grid.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium')
        await info.attach(`data-table-checkpoint-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(grid.getByRole('button', { name: 'Back to blank cells' }))
      await expect(blank).toBeChecked()
      await expect(column).toHaveValue('5')
      await expect(
        find.getByRole('list', { name: 'Matching cells' }).getByRole('button'),
      ).toHaveText([/Row 8 · Column 6 · Notes/])
      if (touch) await blank.tap()
      else await blank.press('Space')
      await expect(query).toHaveValue('paper')
      await expect(rows).toHaveCount(2)
      await use(find.getByRole('button', { name: 'Back to table' }))
      await use(grid.getByRole('button', { name: 'Apply table' }))
      await expect(rows).toHaveCount(8)
      await expect(rows.nth(6).getByRole('cell').last()).toHaveText('Bring scissors')
      await use(edit)
      await expect(grid).toBeVisible()
      await expect(resumed).toBeHidden()
    })

    test('reviews and stages replacements only for checked cells in the search column', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?data-table')
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      if (touch) await use(page.locator('.sigil-sdk-block-library-toggle'))
      await use(page.locator('button.sigil-block-item[data-block-id="data-table"]'))
      const table = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block] table')
      const rows = table.locator('tbody tr')
      const grid = page.getByRole('dialog', { name: 'Edit data table', exact: true })
      const find = page.getByRole('dialog', { name: 'Find cells', exact: true })
      const review = page.getByRole('dialog', { name: 'Preview replacements', exact: true })
      const preview = find.getByRole('button', { name: 'Preview replacements', exact: true })
      await use(page.getByRole('button', { name: 'Edit data table', exact: true }))
      await use(grid.getByRole('button', { name: 'Import data', exact: true }))
      const dialog = page.locator('[data-data-table-dialog]')
      const data = Array.from(
        { length: 14 },
        (_, index) => `Class ${index + 1}\tＢ１\tKeep Ｂ１ badge`,
      )
      await dialog
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill(['Session\tRoom\tNotes', ...data].join('\n'))
      await use(dialog.getByRole('button', { name: 'Import into draft', exact: true }))
      await use(grid.getByRole('button', { name: 'Find cells', exact: true }))
      await find.getByRole('searchbox').fill('b1')
      await find.getByRole('combobox', { name: 'Search column' }).selectOption('1')
      await use(find.getByRole('button', { name: 'Replace text', exact: true }))
      const replacement = find.getByRole('textbox', { name: 'Replace with', exact: true })
      await replacement.fill('Room East')
      await use(preview)
      await expect(review.getByRole('status')).toHaveText('14 of 14 cells selected.')
      await review.getByRole('button', { name: 'Back to search', exact: true }).press('Escape')
      await expect(preview).toBeFocused()
      await expect(replacement).toHaveValue('Room East')
      await use(preview)
      const stage = review.getByRole('button', { name: 'Replace selected', exact: true })
      await use(review.getByRole('button', { name: 'Clear selection', exact: true }))
      await expect(stage).toBeDisabled()
      const first = review.getByRole('checkbox', { name: 'Row 1 · Column 2 · Room', exact: true })
      if (touch) await first.tap()
      else await first.press('Space')
      await use(review.getByRole('button', { name: 'Show more cells', exact: true }))
      const later = review.getByRole('checkbox', { name: 'Row 13 · Column 2 · Room', exact: true })
      await expect(later).toBeFocused()
      if (touch) await later.tap()
      else await later.press('Space')
      await expect(review.getByRole('status')).toHaveText('2 of 14 cells selected.')
      const diff = review.getByRole('listitem').filter({
        has: page.getByRole('checkbox', { name: 'Row 13 · Column 2 · Room', exact: true }),
      })
      await expect(diff.getByText('Ｂ１', { exact: true })).toBeVisible()
      await expect(diff.getByText('Room East', { exact: true })).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('table-replacement-review-320.png'),
          animations: 'disabled',
        })
      await expect(rows).toHaveCount(2)
      await use(stage)
      await expect(find.getByRole('status')).toContainText('Updated 2 draft cells.')
      await expect(rows).toHaveCount(2)
      await use(find.getByRole('button', { name: 'Back to table', exact: true }))
      await use(grid.getByRole('button', { name: 'Apply table', exact: true }))
      await expect(rows).toHaveCount(14)
      await expect(rows.nth(0).getByRole('cell').nth(1)).toHaveText('Room East')
      await expect(rows.nth(1).getByRole('cell').nth(1)).toHaveText('Ｂ１')
      await expect(rows.nth(12).getByRole('cell').nth(1)).toHaveText('Room East')
      await expect(rows.nth(12).getByRole('cell').nth(2)).toHaveText('Keep Ｂ１ badge')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      await expect(rows).toHaveCount(2)
    })
  })
}

test('keeps the selected time or caption pinned as the author scrolls a narrow table', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?data-table')
  await page.locator('button.sigil-block-item[data-block-id="data-table"]').click()
  const wrapper = page.frameLocator('.sigil-canvas-iframe').locator('[data-table-block="v1"]')
  const wrapperId = (await wrapper.getAttribute('data-sigil-id'))!
  await page.evaluate((id) => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.update(id, { style: { width: '272px' } })
  }, wrapperId)
  for (const selector of ['tbody td:first-child', 'caption', 'tbody td:nth-child(2)']) {
    const target = wrapper.locator(selector).first()
    const id = (await target.getAttribute('data-sigil-id'))!
    await page.evaluate(
      (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(id),
      id,
    )
    await expect(target).toHaveAttribute('data-sigil-selected', '1')
    if (selector.endsWith('(2)')) {
      await expect(target).toHaveCSS('position', 'relative')
      continue
    }
    await expect(target).toHaveCSS('position', 'sticky')
    const location = await target.evaluate((el) => {
      const wrapper = el.closest<HTMLElement>('[data-table-block="v1"]')!
      wrapper.scrollLeft = wrapper.scrollWidth
      return {
        scroll: wrapper.scrollLeft,
        start: el.getBoundingClientRect().left - wrapper.getBoundingClientRect().left,
      }
    })
    expect(location.scroll).toBeGreaterThan(0)
    expect(Math.abs(location.start)).toBeLessThan(12)
  }
})
