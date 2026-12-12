import { afterEach, describe, expect, it, vi } from 'vitest'
import { blockDataTable } from '@cluion/sigil-blocks'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { openDataTableDialog, type DataTableDialogOptions } from '../src/data-table-dialog.js'
import {
  matchPasteColumns,
  planKeyedPaste,
  readRangePaste,
  readTablePaste,
  useCellPaste,
} from '../src/data-table-dialog-paste.js'

const clean: Array<() => void> = []
afterEach(() => {
  for (const fn of clean.splice(0)) fn()
})
function setup(
  count = 3,
  width = 3,
  selected?: [number, number],
  options: Partial<DataTableDialogOptions> = {},
) {
  const headers = Array.from({ length: width }, (_, i) => 'Header ' + (i + 1))
  const rows = Array.from({ length: count }, (_, r) => headers.map((_, c) => r + '/' + c))
  const block = blockDataTable({ caption: 'Weekend guide', headers, rows })
  const table = block.children![0]!,
    body = table.children!.at(-1)!
  const id = selected ? body.children![selected[0]]!.children![selected[1]]!.id : block.id
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [block, { id: 'elsewhere', type: 'text', content: 'Elsewhere' }],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(id)
  const mount = document.createElement('div'),
    trigger = document.createElement('button')
  document.body.append(mount)
  mount.append(trigger)
  trigger.focus()
  const order: string[] = []
  const onApplied = vi.fn(() => order.push('applied')),
    onClose = vi.fn(() => order.push('closed'))
  const dialogOptions = {
    engine,
    mount,
    trigger,
    nodeId: id,
    i18n: createI18n({ en: {}, zh: {} }, 'en'),
    onApplied,
    onClose,
    ...options,
  }
  const handle = openDataTableDialog(dialogOptions)
  const handles = [handle]
  const dlg = mount.querySelector('dialog')!
  const field = (sel: string) => dlg.querySelector<HTMLTextAreaElement>(sel)!
  const action = (name: string) =>
    dlg.querySelector<HTMLButtonElement>('[data-data-table-action="' + name + '"]')!
  const arrange = (name: string) =>
    dlg.querySelector<HTMLButtonElement>(`[data-table-order-action="${name}"]`)!
  const cell = (r: number, c: number) =>
    field('[data-data-table-row="' + r + '"][data-data-table-column="' + c + '"]')
  const header = (c: number) => field('[data-data-table-header="' + c + '"]')
  const edit = (input: HTMLTextAreaElement, text: string) => {
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const values = () =>
    findNode(engine.getTree(), table.id)!
      .children!.at(-1)!
      .children!.map((row) => row.children!.map((cell) => cell.content ?? ''))
  clean.push(() => {
    for (const opened of handles) opened.close()
    mount.remove()
    engine.destroy()
  })
  return {
    engine,
    dlg,
    trigger,
    table,
    block,
    body,
    field,
    action,
    arrange,
    cell,
    header,
    edit,
    values,
    onApplied,
    onClose,
    order,
    handle,
    reopen() {
      handles.push(openDataTableDialog(dialogOptions))
      return mount.querySelector('dialog')!
    },
    id,
  }
}

describe('spreadsheet clipboard data', () => {
  it('updates unique matching rows in place and leaves their identifiers as entered', () => {
    const draft = {
      caption: 'Stock',
      headers: [{ text: 'SKU' }, { text: 'Price' }, { text: 'Notes' }],
      rows: [
        { id: 'a', cells: [' A-01 ', '10', 'Open'] },
        { id: 'b', cells: ['B-01', '22', 'Unchanged'] },
        { id: 'c', cells: ['C-01', '15', 'Local stock'] },
        { id: 'd', cells: ['D-01', '18', ''] },
        { id: 'e', cells: ['D-01 ', '19', ''] },
      ],
    }
    const rows = [
      ['35', 'C-01', ''],
      ['12', 'A-01  ', 'Reserved'],
      ['24', 'B-01', ''],
      ['33', 'B-01', ''],
      ['24', 'D-01', ''],
      ['57', 'a-01', ''],
      ['67', ' ', ''],
    ]
    const plan = planKeyedPaste(draft, rows, 0, [1, 0, 2], true)
    expect(plan.ok).toBe(true)
    if (!plan.ok || !plan.plan) throw new Error('Expected matched rows')
    expect(plan.matches.map((entry) => ('row' in entry ? entry.row : entry.reason))).toEqual([
      2,
      0,
      'duplicateSourceKey',
      'duplicateSourceKey',
      'duplicateDestinationKey',
      'missingKey',
      'emptyKey',
    ])
    expect(plan.plan).toMatchObject({
      origin: { row: 2, column: 1 },
      destinationRows: [2, 0],
      changed: 3,
      addedRows: 0,
    })
    const updated = useCellPaste(draft, plan.plan)
    expect(updated.rows).toEqual([
      { id: 'a', cells: [' A-01 ', '12', 'Reserved'] },
      draft.rows[1],
      { id: 'c', cells: ['C-01', '35', 'Local stock'] },
      draft.rows[3],
      draft.rows[4],
    ])
    expect(updated.rows[1]).toBe(draft.rows[1])
    expect(draft.rows[2]?.cells[1]).toBe('15')
    expect(planKeyedPaste(draft, rows, 0, [1, null, 2], true)).toMatchObject({
      ok: false,
      reason: 'keyNotMapped',
    })
    expect(planKeyedPaste(draft, rows, 0, [null, 0, null], true)).toMatchObject({
      ok: false,
      reason: 'noKeyUpdates',
    })
    expect(planKeyedPaste(draft, [['15', 'C-01', '']], 0, [1, 0, 2], true)).toMatchObject({
      ok: true,
      matched: 1,
      plan: undefined,
    })
  })

  it('preserves embedded newlines, escaped quotes, whitespace, empty final cells and literal markup', () => {
    expect(
      readTablePaste(
        '\uFEFFTime\tNote\tRoom\r\n"09:00"\t"Paper\r\n""cloth""\t<badge>"\t\r\n \t \t\r\n',
      ),
    ).toEqual({
      ok: true,
      headers: ['Time', 'Note', 'Room'],
      rows: [
        ['09:00', 'Paper\n"cloth"\t<badge>', ''],
        [' ', ' ', ''],
      ],
    })
  })
  it('reports the physical line of a malformed record and the first unnamed heading', () => {
    expect(readTablePaste('A\tB\n"two\nlines"\t2\ntoo few')).toEqual({
      ok: false,
      error: { reason: 'width', line: 4, expected: 2, actual: 1 },
    })
    expect(readTablePaste('A\tB\nvalid\t"missing')).toEqual({
      ok: false,
      error: { reason: 'quotes', line: 2 },
    })
    expect(readTablePaste('A\t \nx\ty')).toEqual({
      ok: false,
      error: { reason: 'header', column: 2 },
    })
  })
  it('reads cell ranges without interpreting the first row as headers', () => {
    expect(readRangePaste('\t"line one\r\nline two"\r\n<em>literal</em>\t\r\n')).toEqual({
      ok: true,
      rows: [
        ['', 'line one\nline two'],
        ['<em>literal</em>', ''],
      ],
    })
    expect(readRangePaste('A\nB')).toEqual({ ok: true, rows: [['A'], ['B']] })
    expect(readRangePaste('A\tB\nx')).toEqual({
      ok: false,
      error: { reason: 'width', line: 2, expected: 2, actual: 1 },
    })
  })
  it('swaps source rows and columns after parsing quotes and validates the rotated headers', () => {
    const source = 'Time\t10:00\t\nNote\t"Paper\nfolds"\t"<tag>"'
    const expected = [
      ['10:00', 'Paper\nfolds'],
      ['', '<tag>'],
    ]
    expect(readRangePaste(source, 'tsv', true)).toEqual({
      ok: true,
      rows: [['Time', 'Note'], ...expected],
    })
    expect(readTablePaste(source, 'tsv', true)).toEqual({
      ok: true,
      headers: ['Time', 'Note'],
      rows: expected,
    })
    expect(readTablePaste('Time,10:00\n,Studio A', 'csv', true)).toEqual({
      ok: false,
      error: { reason: 'header', column: 2 },
    })
    expect(readTablePaste('Time\nNote', 'tsv', true)).toEqual({
      ok: false,
      error: { reason: 'body' },
    })
    expect(readRangePaste('Time,10:00\nNote', 'csv', true)).toEqual({
      ok: false,
      error: { reason: 'width', line: 2, expected: 2, actual: 1 },
    })
  })
})

describe('editing a data table', () => {
  it('keeps the host value when a fill preview becomes stale before staging', () => {
    const x = setup(3, 3, [0, 0])
    x.edit(x.cell(0, 0), '')
    x.header(0).focus()
    x.action('arrange').click()
    x.arrange('fill').click()
    x.edit(x.field('.sigil-dt-fill textarea'), 'Studio A')
    expect(x.action('fill-draft').disabled).toBe(false)
    x.engine.update(x.id, { content: 'Studio B' })
    expect(x.action('fill-draft').disabled).toBe(true)
    x.action('fill-draft').click()
    expect(x.dlg.querySelector('[role=alert]')?.textContent).toContain('The table changed')
    x.action('reload').click()
    expect(x.cell(0, 0).value).toBe('Studio B')
    expect(x.values()[0]?.[0]).toBe('Studio B')
  })

  it('blocks a previewed sort if the host changes the table, then shows the latest rows on reload', () => {
    const x = setup(3, 3, [0, 0])
    x.action('arrange').click()
    x.arrange('sort').click()
    expect(x.action('sort-draft').disabled).toBe(true)
    const direction = x.dlg.querySelectorAll<HTMLSelectElement>('section.sigil-dt-sort select')[2]!
    direction.value = 'descending'
    direction.dispatchEvent(new Event('change', { bubbles: true }))
    expect(x.action('sort-draft').disabled).toBe(false)
    x.engine.update(x.id, { content: 'Changed by host' })
    const updated = x.engine.getTree()
    expect(x.action('sort-draft').disabled).toBe(true)
    expect(x.dlg.querySelector('[role=alert]')?.textContent).toContain('The table changed')
    x.action('sort-draft').click()
    expect(x.engine.getTree()).toBe(updated)
    x.action('reload').click()
    expect(x.cell(0, 0).value).toBe('Changed by host')
    expect(x.cell(2, 0).value).toBe('2/0')
  })

  it('exports the selected draft range with a manual fallback when the clipboard rejects', async () => {
    const writer = vi
      .spyOn(window.navigator.clipboard, 'writeText')
      .mockRejectedValue(new Error('Blocked'))
    clean.push(() => writer.mockRestore())
    const x = setup(3, 3, [1, 1])
    const original = x.engine.getTree()
    x.edit(x.cell(1, 1), 'Edited in the draft')
    x.action('copy-data').click()
    x.dlg.querySelector<HTMLButtonElement>('[data-table-copy-scope="range"]')!.click()
    const lastRow = x.dlg.querySelector<HTMLInputElement>('[data-table-copy-bound="lastRow"]')!
    expect(lastRow.value).toBe('2')
    lastRow.value = '1'
    lastRow.dispatchEvent(new Event('input', { bubbles: true }))
    expect(lastRow.getAttribute('aria-invalid')).toBe('true')
    expect(x.action('copy-tsv').disabled).toBe(true)
    expect(x.action('download-tsv').disabled).toBe(true)
    lastRow.value = '3'
    lastRow.dispatchEvent(new Event('input', { bubbles: true }))
    x.action('copy-tsv').click()
    const output = x.field('[data-table-copy-output]')
    await vi.waitFor(() => expect(document.activeElement).toBe(output))
    expect(writer).toHaveBeenCalledWith('Edited in the draft\r\n2/1')
    expect(output.selectionEnd - output.selectionStart).toBe(output.value.length)
    expect(x.engine.getTree()).toBe(original)
    x.dlg.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(x.action('copy-data'))
    expect(x.cell(1, 1).value).toBe('Edited in the draft')
  })

  it('can copy a stale draft before reloading the document', async () => {
    const writer = vi.spyOn(window.navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    clean.push(() => writer.mockRestore())
    const x = setup(2, 2)
    x.edit(x.cell(0, 0), 'Local draft')
    x.engine.update(x.body.children![0]!.children![0]!.id, { content: 'Host revision' })
    expect(x.action('apply').disabled).toBe(true)
    expect(x.action('copy-data').disabled).toBe(false)
    x.action('copy-data').click()
    x.action('copy-tsv').click()
    await vi.waitFor(() =>
      expect(x.dlg.querySelector('[data-data-table-copy]')?.textContent).toContain('Copied.'),
    )
    expect(writer).toHaveBeenCalledWith('Header 1\tHeader 2\r\nLocal draft\t0/1\r\n1/0\t1/1')
    expect(x.values()[0]?.[0]).toBe('Host revision')
  })
  it('recovers a suspended draft for copying when its source changed while closed', async () => {
    const writer = vi.spyOn(window.navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    clean.push(() => writer.mockRestore())
    const x = setup(2, 2, [0, 0])
    x.edit(x.cell(0, 0), 'Suspended draft')
    x.action('suspend').click()
    expect(x.dlg.isConnected).toBe(false)
    expect(x.values()[0]?.[0]).toBe('0/0')

    x.engine.update(x.id, { content: 'Updated by host' })
    const dialog = x.reopen()
    const action = (name: string) =>
      dialog.querySelector<HTMLButtonElement>(`[data-data-table-action="${name}"]`)!
    const cell = dialog.querySelector<HTMLTextAreaElement>(
      '[data-data-table-row="0"][data-data-table-column="0"]',
    )!
    expect(cell.value).toBe('Suspended draft')
    expect(action('apply').disabled).toBe(true)
    x.engine.update('elsewhere', { content: 'Unrelated edit' })
    expect(action('apply').disabled).toBe(true)
    action('copy-data').click()
    action('copy-tsv').click()
    await vi.waitFor(() =>
      expect(writer).toHaveBeenCalledWith('Header 1\tHeader 2\r\nSuspended draft\t0/1\r\n1/0\t1/1'),
    )
    action('reload').click()
    expect(action('apply').disabled).toBe(false)
    expect(dialog.querySelector<HTMLTextAreaElement>('[data-data-table-row="0"]')?.value).toBe(
      'Updated by host',
    )
    expect(x.values()[0]?.[0]).toBe('Updated by host')
  })
  it('keeps editing open when the browser cannot save a checkpoint', () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError')
    })
    clean.push(() => storage.mockRestore())
    const x = setup(2, 2, undefined, { workspaceSessionStorageKey: 'table-checkpoint-test' })
    x.edit(x.cell(0, 0), 'Keep this input')
    x.action('suspend').click()
    expect(x.dlg.open).toBe(true)
    expect(x.cell(0, 0).value).toBe('Keep this input')
    expect(x.dlg.querySelector('[role=alert]')?.textContent).toContain(
      'Could not keep the table draft',
    )
    expect(x.action('copy-data').disabled).toBe(false)
    expect(x.values()[0]?.[0]).toBe('0/0')
  })
  it('previews ranged changes past the visible pages and keeps existing cell IDs', () => {
    const x = setup(7, 7, [5, 4])
    const original = x.engine.getTree()
    const retained = x.body.children![5]!.children![4]!
    const untouched = x.body.children![5]!.children![3]!
    x.action('paste').click()
    x.dlg.querySelector<HTMLButtonElement>('[data-table-paste-mode="range"]')!.click()
    const source = x.field('[data-data-table-paste]')
    const row = x.dlg.querySelector<HTMLInputElement>('[data-table-paste-row]')!
    const column = x.dlg.querySelector<HTMLSelectElement>('[data-table-paste-column]')!
    expect(row.value).toBe('6')
    expect(column.value).toBe('4')
    x.edit(source, 'Studio A\t\n"Studio B\nwest"\t09:30\nStudio C\t11:00')
    expect(x.dlg.querySelector('[role=status]')?.textContent).toContain(
      'Existing cells updated: 4. Cleared: 1. New rows: 1.',
    )
    expect(
      x.dlg.querySelector('[data-data-table-paste-preview] tbody tr:first-child em')?.textContent,
    ).toBe('Blank')
    expect(x.engine.getTree()).toBe(original)
    x.action('use-paste').click()
    expect(document.activeElement).toBe(x.cell(5, 4))
    expect(x.cell(5, 4).value).toBe('Studio A')
    expect(x.engine.getTree()).toBe(original)
    x.action('apply').click()
    expect(x.values()[5]).toEqual(['5/0', '5/1', '5/2', '5/3', 'Studio A', '', '5/6'])
    expect(x.values()[6]?.slice(4, 6)).toEqual(['Studio B\nwest', '09:30'])
    expect(x.values()[7]).toEqual(['', '', '', '', 'Studio C', '11:00', ''])
    expect(findNode(x.engine.getTree(), retained.id)?.content).toBe('Studio A')
    expect(findNode(x.engine.getTree(), untouched.id)).toBe(untouched)
    x.engine.undo()
    expect(x.engine.getTree()).toBe(original)
  })
  it('automatically maps only unique normalized headers', () => {
    const draft = {
      caption: '',
      headers: ['Time', 'Session', 'Room', ' Ｒｏｏｍ ', 'Guide'].map((text) => ({ text })),
      rows: [],
    }
    expect(
      matchPasteColumns([' TIME ', 'Session', 'room', 'Ｓｅｓｓｉｏｎ', 'Other', 'guide'], draft),
    ).toEqual([0, null, null, null, null, 4])
  })
  it('blocks a range outside the right edge and restores the pasted-from field with Escape', () => {
    const x = setup(3, 3, [1, 2])
    const clipboard = new DataTransfer()
    clipboard.setData('text/plain', 'Room A\tRoom B')
    const paste = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: clipboard,
    })
    x.cell(1, 2).dispatchEvent(paste)
    expect(paste.defaultPrevented).toBe(true)
    const column = x.dlg.querySelector<HTMLSelectElement>('[data-table-paste-column]')!
    expect(column.getAttribute('aria-invalid')).toBe('true')
    expect(x.action('use-paste').disabled).toBe(true)
    const row = x.dlg.querySelector<HTMLInputElement>('[data-table-paste-row]')!
    row.value = '0'
    row.dispatchEvent(new Event('input', { bubbles: true }))
    expect(row.getAttribute('aria-invalid')).toBe('true')
    expect(x.action('use-paste').disabled).toBe(true)
    x.dlg.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(x.cell(1, 2).value).toBe('1/2')
    expect(document.activeElement).toBe(x.cell(1, 2))
    expect(x.engine.canUndo()).toBe(false)
  })
  it('retains a draft across paste, fixes malformed rows, reviews imported values, and commits once', () => {
    const x = setup()
    const root = x.engine.getTree()
    x.edit(x.field('[data-data-table-caption]'), 'Afternoon programme')
    x.action('paste').click()
    const source = x.field('[data-data-table-paste]')
    x.edit(source, 'Time\tWorkshop\n09:00')
    expect(x.action('use-paste').disabled).toBe(true)
    expect(x.dlg.querySelector('[role=status]')!.textContent).toContain('Line 2')
    x.action('locate').click()
    expect(document.activeElement).toBe(source)
    expect(source.value.slice(source.selectionStart, source.selectionEnd)).toBe('09:00')
    x.edit(source, 'Time\tWorkshop\n09:00\t"<strong>Paper</strong>\nprint"\n13:00\t')
    expect(x.dlg.querySelector('[data-data-table-paste-preview] strong')).toBeNull()
    expect(
      x.dlg.querySelector('[data-data-table-paste-preview] td:nth-child(2)')?.textContent,
    ).toBe('<strong>Paper</strong>\nprint')
    x.action('back').click()
    expect(x.cell(0, 0).value).toBe('0/0')
    x.action('paste').click()
    x.action('use-paste').click()
    expect(x.header(0)).toBe(document.activeElement)
    expect(x.field('[data-data-table-caption]').value).toBe('Afternoon programme')
    expect(x.cell(1, 1).value).toBe('')
    expect(x.engine.getTree()).toBe(root)
    x.edit(x.cell(1, 1), 'Ink')
    x.action('apply').click()
    expect(x.order).toEqual(['closed', 'applied'])
    expect(document.activeElement).toBe(x.trigger)
    expect(x.values()).toEqual([
      ['09:00', '<strong>Paper</strong>\nprint'],
      ['13:00', 'Ink'],
    ])
    expect(findNode(x.engine.getTree(), x.table.id)!.children![0]!.content).toBe(
      'Afternoon programme',
    )
    x.engine.undo()
    expect(x.engine.getTree()).toBe(root)
  })
  it('opens on a selected cell beyond the first pages and retains drafts while changing pages', () => {
    const x = setup(9, 9, [8, 8])
    expect(document.activeElement).toBe(x.cell(8, 8))
    x.edit(x.cell(8, 8), 'Backstage')
    const pick = (axis: string, value: string) => {
      const sel = x.dlg.querySelector<HTMLSelectElement>('[data-data-table-page="' + axis + '"]')!
      sel.value = value
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    }
    pick('row', '0')
    pick('column', '0')
    expect(x.cell(8, 8)).toBeNull()
    x.edit(x.header(0), 'Hour')
    expect(x.cell(0, 0).getAttribute('aria-label')).toContain('Hour')
    pick('column', '1')
    pick('row', '1')
    expect(x.cell(8, 8).value).toBe('Backstage')
    x.cell(8, 8).dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(x.engine.getSelection()).toBe(x.id)
    expect(x.values()[8]?.[8]).toBe('Backstage')
  })
  it('stages additions and requires deliberate removal; Escape discards without history', () => {
    const x = setup(1, 1)
    const root = x.engine.getTree()
    expect(x.action('remove-column').disabled).toBe(true)
    x.action('add-row').click()
    expect(document.activeElement).toBe(x.cell(1, 0))
    x.action('add-column').click()
    expect(document.activeElement).toBe(x.header(1))
    x.action('apply').click()
    expect(x.dlg.querySelector('[role=alert]')?.textContent).toContain('2')
    x.edit(x.header(1), 'Tools')
    x.edit(x.cell(1, 1), 'Scissors')
    x.action('remove-column').click()
    x.action('keep').click()
    expect(x.cell(1, 1).value).toBe('Scissors')
    x.action('remove-row').click()
    x.action('confirm-remove').click()
    expect(x.cell(1, 1)).toBeNull()
    x.dlg.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(x.engine.getTree()).toBe(root)
    expect(x.engine.canUndo()).toBe(false)
    expect(x.onApplied).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(x.trigger)
  })
  it('keeps a partially selected cell draft while the host changes language', () => {
    const i18n = createI18n({ en: {}, zh: {} }, 'en')
    const x = setup(3, 3, [1, 1], { i18n })
    const old = x.cell(1, 1)
    x.edit(old, 'Afternoon')
    old.setSelectionRange(2, 5)
    i18n.setLocale('zh')
    const current = x.cell(1, 1)
    expect(document.activeElement).toBe(current)
    expect(current.value.slice(current.selectionStart, current.selectionEnd)).toBe('ter')
    expect(current.getAttribute('aria-label')).toContain('第 2 列')
    expect(x.values()[1]?.[1]).toBe('1/1')
  })
  it('opens on the current field and returns to the same moved cell across grid pages', () => {
    const x = setup(9, 7, [8, 6])
    const original = x.engine.getTree()
    x.action('arrange').click()
    const search = x.dlg.querySelector<HTMLInputElement>('[data-table-order-search]')!
    const entry = (index: number) =>
      x.dlg.querySelector<HTMLButtonElement>(`[data-table-order-index="${index}"]`)
    expect(entry(8)?.getAttribute('aria-pressed')).toBe('true')
    x.arrange('move').click()
    search.value = '1/6 1/0'
    search.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(entry(8)).toBeNull()
    expect(entry(1)?.textContent).toContain('1/6')
    entry(1)?.click()
    x.arrange('move-before').click()
    expect(entry(1)?.getAttribute('aria-pressed')).toBe('true')
    x.arrange('edit').click()
    expect(document.activeElement).toBe(x.cell(1, 6))
    expect(x.cell(1, 6).value).toBe('8/6')
    expect(x.engine.getTree()).toBe(original)
    x.action('apply').click()
    expect(x.engine.getSelection()).toBe(x.id)
    expect(x.values()[1]?.[6]).toBe('8/6')
    x.engine.undo()
    expect(x.engine.getTree()).toBe(original)
  })
  it('preserves a filtered search and handles Escape within the arrangement before closing', () => {
    const i18n = createI18n({ en: {}, zh: {} }, 'en')
    const x = setup(8, 4, undefined, { i18n })
    const original = x.engine.getTree()
    x.action('arrange').click()
    const search = x.dlg.querySelector<HTMLInputElement>('[data-table-order-search]')!
    search.focus()
    search.value = '７/１'
    search.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(x.dlg.querySelector('[data-table-order-index="7"]')?.textContent).toContain('7/1')
    i18n.setLocale('zh')
    expect(document.activeElement).toBe(search)
    expect(search.value).toBe('７/１')
    expect(search.parentElement?.textContent).toContain('搜尋儲存格內容')
    x.arrange('move').click()
    const key = (value: string, other: KeyboardEventInit = {}) =>
      x.dlg.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, ...other }))
    key('Escape', { isComposing: true })
    expect(x.arrange('move-after').hidden).toBe(false)
    key('Escape')
    expect(search.value).toBe('７/１')
    expect(document.activeElement).toBe(x.arrange('move'))
    key('Enter', { ctrlKey: true })
    expect(x.dlg.isConnected).toBe(true)
    key('Escape')
    expect(x.action('apply').hidden).toBe(false)
    key('Escape')
    expect(x.engine.getTree()).toBe(original)
    expect(x.dlg.isConnected).toBe(false)
    expect(document.activeElement).toBe(x.trigger)
  })
  it('blocks a pending removal when the host edits the table and reloads the newest shape', () => {
    const x = setup(3, 3)
    x.action('arrange').click()
    x.arrange('remove').click()
    expect(document.activeElement).toBe(x.arrange('keep'))
    x.engine.update(x.body.children![0]!.children![0]!.id, { content: 'Host revision' })
    expect(x.arrange('confirm-remove').disabled).toBe(true)
    expect(x.action('reload').hidden).toBe(false)
    x.action('reload').click()
    expect(x.cell(0, 0).value).toBe('Host revision')
    expect(x.action('arrange').hidden).toBe(false)
    expect(x.values()).toHaveLength(3)
  })
  it('keeps the draft on a host rejection or stale table and explicitly reloads the current version', () => {
    const x = setup(2, 2, undefined, { validateDocument: () => 'There is not enough storage.' })
    x.edit(x.cell(0, 0), 'New value')
    x.action('apply').click()
    expect(x.dlg.querySelector('[role=alert]')!.textContent).toBe('There is not enough storage.')
    x.engine.update(x.body.children![0]!.children![0]!.id, { content: 'Updated elsewhere' })
    expect(x.action('apply').disabled).toBe(true)
    expect(x.cell(0, 0).value).toBe('New value')
    expect(x.dlg.querySelector('[role=alert]')!.textContent).toContain('table changed')
    x.action('reload').click()
    expect(x.cell(0, 0).value).toBe('Updated elsewhere')
    x.engine.select('elsewhere')
    expect(x.action('apply').disabled).toBe(true)
    expect(x.action('reload').disabled).toBe(true)
  })
  it('does not write when the host closes the session during validation', () => {
    const x = setup(2, 2, undefined, {
      validateDocument: () => {
        x.handle.close()
        return undefined
      },
    })
    const root = x.engine.getTree()
    x.edit(x.cell(0, 0), 'Updated')
    x.action('apply').click()
    expect(x.engine.getTree()).toBe(root)
    expect(x.engine.canUndo()).toBe(false)
    expect(x.onClose).toHaveBeenCalledExactlyOnceWith('dismiss')
    expect(x.onApplied).not.toHaveBeenCalled()
  })
  it('protects IME input from Escape and Ctrl+Enter and refuses a detached host', () => {
    const x = setup()
    x.edit(x.cell(0, 0), '晚場')
    x.cell(0, 0).dispatchEvent(new Event('compositionstart', { bubbles: true }))
    for (const key of ['Enter', 'Escape']) {
      x.cell(0, 0).dispatchEvent(
        new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }),
      )
    }
    expect(x.dlg.open).toBe(true)
    x.cell(0, 0).dispatchEvent(new Event('compositionend', { bubbles: true }))
    x.dlg.parentElement!.remove()
    x.action('apply').click()
    expect(x.values()[0]?.[0]).toBe('0/0')
  })
})
