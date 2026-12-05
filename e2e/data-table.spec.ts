import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'

// Inspect scriptless comparison frames from their owning page.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const width of [1440, 320]) {
  const touch = width === 320
  test.describe(`SDK data table at ${width}px`, () => {
    test.use({ viewport: { width, height: touch ? 720 : 900 }, hasTouch: touch })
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
      await use(dlg.getByRole('button', { name: 'Paste spreadsheet' }))
      await dlg
        .getByRole('textbox', { name: 'Spreadsheet data' })
        .fill('Time\tWorkshop\tRoom\n10:00\t"Cut & fold\nwith paper"\tStudio A\n13:00\tLinocut\t')
      await use(dlg.getByRole('button', { name: 'Use pasted data' }))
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
