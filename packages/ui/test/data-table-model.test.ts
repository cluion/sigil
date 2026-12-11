import { describe, expect, it } from 'vitest'
import { blockDataTable } from '@cluion/sigil-blocks'
import { createEngine, findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import {
  applyDataTable,
  canEditDataTable,
  dataTableHistoryPatch,
  previewDataTable,
  readDataTable,
} from '../src/data-table-model.js'
import { createCanvas } from '../src/canvas.js'

function fixture(modify?: (table: ComponentNode, wrapper: ComponentNode) => void) {
  const wrapper = blockDataTable({
    caption: '班別',
    headers: ['上午', '下午', '晚上'],
    rows: [
      ['A', 'B', 'C'],
      ['D', 'E', 'F'],
    ],
  })
  const table = wrapper.children![0]!
  const head = table.children![1]!.children![0]!
  const body = table.children![2]!
  const retained = body.children![1]!.children![2]!
  retained.attributes = { id: 'late-class', 'aria-describedby': 'notes' }
  retained.style = { color: 'maroon' }
  retained.responsiveStyles = { mobile: { color: 'blue' } }
  retained.className = 'night'
  modify?.(table, wrapper)
  const sibling: ComponentNode = { id: 'notes', type: 'text', content: '備註' }
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: [wrapper, sibling] } },
  })
  engine.select(retained.id)
  return {
    engine,
    table,
    wrapper,
    head,
    body,
    retained,
    sibling,
    read: () => readDataTable(engine.getTree(), table.id)!,
  }
}

describe('native data table model', () => {
  it('updates wrapper scrolling and table content as one guarded revision', () => {
    const { engine, wrapper, retained, read } = fixture()
    const before = engine.getTree()
    const state = read()
    const draft = { ...state.draft, caption: '長課表', scrollHeight: '360' as const }
    const preview = previewDataTable(before, state, draft, {})!
    expect(findNode(preview, wrapper.id)?.attributes).toEqual({
      ...wrapper.attributes,
      'data-table-scroll-height': '360',
    })
    expect(engine.getTree()).toBe(before)

    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
    expect(read().draft).toMatchObject({ caption: '長課表', scrollHeight: '360' })
    expect(engine.getSelection()).toBe(retained.id)
    const after = engine.getTree()
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(dataTableHistoryPatch(engine, after, before)?.id).toBe(wrapper.id)
    engine.redo()

    const enabled = read()
    engine.update(wrapper.id, { attributes: { title: '課程' } })
    expect(applyDataTable(engine, enabled, { ...enabled.draft, scrollHeight: null })).toEqual({
      status: 'stale',
    })
    const latest = read()
    expect(applyDataTable(engine, latest, { ...latest.draft, scrollHeight: null })).toEqual({
      status: 'applied',
    })
    expect(read().scrollWrapper?.attributes).toEqual({ ...wrapper.attributes, title: '課程' })
  })

  it('preserves authored styles and changes a column minimum width in one table revision', () => {
    const { engine, head, retained, read } = fixture((table) => {
      const header = table.children![1]!.children![0]!.children![1]!
      header.style = { ...header.style, 'min-width': '12rem' }
      header.responsiveStyles = { mobile: { 'min-width': '96px' } }
    })
    const columnId = head.children![1]!.id
    const state = read()
    expect(state.draft.headers[1]?.minWidth).toBe('12rem')
    const revised = structuredClone(state.draft)
    revised.headers[1]!.minWidth = '280px'
    const before = engine.getTree()
    expect(
      applyDataTable(engine, state, revised, { acceptsStyleDeclaration: () => false }),
    ).toEqual({ status: 'invalid' })
    expect(engine.getTree()).toBe(before)
    expect(applyDataTable(engine, state, revised)).toEqual({ status: 'applied' })
    expect(findNode(engine.getTree(), columnId)?.style?.['min-width']).toBe('280px')
    expect(findNode(engine.getTree(), columnId)?.responsiveStyles?.mobile?.['min-width']).toBe(
      '96px',
    )
    expect(engine.getSelection()).toBe(retained.id)
    engine.undo()
    expect(read().draft.headers[1]?.minWidth).toBe('12rem')
  })

  it.each(['text', 'structure'])(
    'keeps an unrelated open FAQ and its focus mounted through a %s table edit, undo and redo',
    async (kind) => {
      const { engine, retained, read } = fixture()
      engine.insert('page', {
        id: 'faq',
        type: 'section',
        tagName: 'details',
        children: [
          {
            id: 'question',
            type: 'text',
            tagName: 'summary',
            content: 'Where do I register?',
            attributes: { tabindex: '0' },
          },
        ],
      })
      const host = document.createElement('div')
      document.body.append(host)
      const canvas = createCanvas(engine, host)
      try {
        if (!canvas.iframe.contentDocument?.querySelector('[data-sigil-id]'))
          await new Promise<void>((resolve) =>
            canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
          )
        const frame = canvas.iframe.contentDocument!,
          cell = frame.getElementById('late-class')!
        const faq = frame.querySelector('details')!,
          focused = frame.querySelector('summary')!
        faq.open = true
        focused.focus()
        function check(value: string) {
          const current = frame.getElementById('late-class')!
          if (kind === 'text') expect(current).toBe(cell)
          expect(current.textContent).toBe(value)
          expect(frame.querySelector('details')).toBe(faq)
          expect(faq.open).toBe(true)
          expect(frame.activeElement).toBe(focused)
          expect(engine.getSelection()).toBe(retained.id)
        }
        const state = read(),
          draft = structuredClone(state.draft)
        draft.rows[1]!.cells[2] = '5pm'
        if (kind === 'structure') draft.rows.push({ cells: ['G', 'H', 'I'] })
        expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
        check('5pm')
        engine.undo()
        check('F')
        engine.redo()
        check('5pm')
      } finally {
        canvas.destroy()
        engine.destroy()
        host.remove()
      }
    },
  )
  it('opens from the wrapper, table, caption, heading, row or ordinary cell, including unmarked older tables', () => {
    const { engine, table, wrapper, retained, sibling, head, body } = fixture((_t, w) => {
      delete w.attributes
    })
    for (const node of [
      wrapper,
      table,
      table.children![0]!,
      head,
      head.children![1]!,
      body,
      retained,
    ]) {
      expect(readDataTable(engine.getTree(), node.id)?.table).toBe(table)
      expect(canEditDataTable(engine.getTree(), node.id)).toBe(true)
    }
    expect(canEditDataTable(engine.getTree(), sibling.id)).toBe(false)
    expect(readDataTable(engine.getTree(), retained.id)?.draft.rows[1]).toEqual({
      id: body.children![1]!.id,
      cells: ['D', 'E', 'F'],
    })
  })
  it('keeps native row-header semantics on the first column while moving styled cells with anchors', () => {
    const { engine, body, retained, read } = fixture((table) => {
      for (const row of table.children![2]!.children!) {
        const first = row.children![0]!
        first.tagName = 'th'
        first.attributes = { SCOPE: 'ROW' }
      }
    })
    const state = read()
    const formerHeader = body.children![1]!.children![0]!
    const before = engine.toJSON()
    expect(state.draft.rowHeaders).toBe(true)
    expect(canEditDataTable(engine.getTree(), formerHeader.id)).toBe(true)

    const { caption, headers, rows } = state.draft
    const moved = {
      caption,
      headers: [headers[2]!, ...headers.slice(0, 2)],
      rows: [
        ...rows.map((row) => ({ ...row, cells: [row.cells[2]!, ...row.cells.slice(0, 2)] })),
        { cells: ['G', 'H', 'I'] },
      ],
    }
    expect(applyDataTable(engine, state, moved)).toEqual({ status: 'applied' })
    expect(read().draft.rowHeaders).toBe(true)
    expect(engine.getSelection()).toBe(retained.id)
    expect(findNode(engine.getTree(), retained.id)).toEqual({
      ...retained,
      tagName: 'th',
      attributes: { ...retained.attributes, scope: 'row' },
    })
    expect(findNode(engine.getTree(), formerHeader.id)).toMatchObject({
      tagName: 'td',
      attributes: {},
    })
    expect(Object.keys(findNode(engine.getTree(), formerHeader.id)!.attributes!)).toEqual([])
    expect(findNode(engine.getTree(), body.id)!.children!.at(-1)!.children![0]).toMatchObject({
      tagName: 'th',
      attributes: { scope: 'row' },
      content: 'G',
    })
    engine.undo()
    expect(engine.toJSON()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
  })
  it('preserves explicitly assigned cell roles when a row-header edit would conflict', () => {
    const { engine, read } = fixture((table) => {
      table.children![2]!.children![0]!.children![0]!.attributes = { role: 'gridcell' }
    })
    const state = read()
    const baseline = engine.getTree()
    expect(applyDataTable(engine, state, { ...state.draft, rowHeaders: true })).toEqual({
      status: 'cell-role',
    })
    expect(engine.getTree()).toBe(baseline)
    const draft = structuredClone(state.draft)
    draft.rows[0]!.cells[0] = 'Opening'
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
  })
  it('replays only the exact reviewed shape edit and never a mixed batch or a newly managed table', () => {
    const { engine, read, retained, sibling } = fixture()
    const before = engine.getTree(),
      state = read(),
      draft = structuredClone(state.draft)
    draft.rows.push({ cells: ['x', 'y', 'z'] })
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
    const after = engine.getTree()
    expect(dataTableHistoryPatch(engine, before, after)?.id).toBe(state.tableId)
    expect(
      dataTableHistoryPatch(engine, before, after, { supports: (n) => n.id === retained.id }),
    ).toBeUndefined()
    const other = createEngine({ doc: engine.toJSON() })
    expect(dataTableHistoryPatch(other, before, after)).toBeUndefined()
    engine.undo()
    expect(dataTableHistoryPatch(engine, after, before)?.id).toBe(state.tableId)
    engine.batch(() => {
      applyDataTable(engine, state, draft)
      engine.update(sibling.id, { content: 'another change' })
    })
    expect(dataTableHistoryPatch(engine, before, engine.getTree())).toBeUndefined()
  })
  it('moves style, anchors and component IDs with their row and column and applies everything as one edit', () => {
    const { engine, retained, table, sibling, body, read } = fixture()
    const stored = engine.toJSON()
    const state = read()
    const [first, , third] = state.draft.headers
    const draft = {
      caption: '新時程',
      headers: [third!, first!, { text: '備註' }],
      rows: [
        { id: state.draft.rows[1]!.id, cells: ['F edited', 'D', 'After dark'] },
        { cells: ['', 'G', '新增'] },
      ],
    }
    const newDocs: SigilDoc[] = []
    expect(
      applyDataTable(engine, state, draft, {
        validateDocument(doc) {
          newDocs.push(structuredClone(doc))
          findNode(doc.root, retained.id)!.content = 'validator copy'
          return undefined
        },
      }),
    ).toEqual({ status: 'applied' })
    expect(engine.toJSON()).toEqual(newDocs[0])
    expect(findNode(engine.getTree(), sibling.id)).toBe(sibling)
    expect(engine.getSelection()).toBe(retained.id)
    const actualBody = findNode(engine.getTree(), body.id)!
    expect(actualBody.children![0]!.children![0]).toEqual({ ...retained, content: 'F edited' })
    expect(actualBody.children![1]!.children![0]).toMatchObject({
      style: retained.style,
      responsiveStyles: retained.responsiveStyles,
      className: 'night',
    })
    expect(actualBody.children![1]!.children![0]!.attributes).toBeUndefined()
    const after = engine.toJSON()
    engine.undo()
    expect(engine.toJSON()).toEqual(stored)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.toJSON()).toEqual(after)
    expect(read().tableId).toBe(table.id)
  })
  it('edits just the text without replacing the rendered table and allows unrelated document edits', () => {
    const { engine, read, retained, sibling } = fixture()
    const state = read()
    expect(applyDataTable(engine, state, state.draft)).toEqual({ status: 'unchanged' })
    const draft = structuredClone(state.draft)
    draft.caption = 'Workshop <&>'
    draft.rows[1]!.cells[2] = '改時間'
    engine.update(sibling.id, { content: '外部更新' })
    const events: string[] = []
    engine.subscribe((e) => {
      if (e.type === 'tree' && e.textChanges) events.push(...e.textChanges.patches.map((p) => p.id))
    })
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
    expect(events).toEqual([state.table.children![0]!.id, retained.id])
    expect(engine.getSelection()).toBe(retained.id)
    engine.undo()
    expect(read().draft).toEqual(state.draft)
    expect(findNode(engine.getTree(), sibling.id)?.content).toBe('外部更新')
  })
  it('protects a cell referenced after a row removal was staged', () => {
    const { engine, read, retained } = fixture()
    const state = read()
    const draft = { ...state.draft, rows: state.draft.rows.slice(0, 1) }
    engine.insert('page', {
      id: 'reference',
      type: 'text',
      tagName: 'a',
      content: 'Go to session',
      attributes: { href: '#late-class' },
    })
    const before = engine.getTree()
    const history = engine.getHistory()
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'referenced' })
    expect(engine.getTree()).toBe(before)
    expect(engine.getHistory()).toEqual(history)

    engine.remove('reference')
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
    expect(findNode(engine.getTree(), retained.id)).toBeNull()
    engine.undo()
    expect(findNode(engine.getTree(), retained.id)).toBe(retained)
    engine.destroy()
  })
  it('rejects unsupported native shapes, managed or locked children and locked ancestors', () => {
    for (const modify of [
      (table: ComponentNode) => {
        table.children![2]!.children![0]!.children![0]!.attributes = { ROWSPAN: '2' }
      },
      (table: ComponentNode) => {
        table.children![1]!.children![0]!.children![0]!.attributes = { scope: 'row' }
      },
      (table: ComponentNode) => {
        table.children![2]!.children![0]!.children![0]!.children = [
          { id: 'inline', type: 'text', tagName: 'b', content: 'formatted' },
        ]
      },
      (table: ComponentNode) => {
        table.children![2]!.children![0]!.locked = true
      },
      (table: ComponentNode) => {
        table.children![2]!.children![0]!.children![0]!.attributes = { is: 'schedule-slot' }
      },
      (table: ComponentNode) => {
        table.children![2]!.children![0]!.children!.pop()
      },
      (table: ComponentNode) => {
        table.children!.push({ id: 'extra', type: 'section', tagName: 'tfoot' })
      },
      (_t: ComponentNode, w: ComponentNode) => {
        w.locked = true
      },
    ]) {
      const { engine, wrapper, table } = fixture(modify)
      expect(canEditDataTable(engine.getTree(), wrapper.id)).toBe(false)
      expect(readDataTable(engine.getTree(), table.id)).toBeNull()
    }
    const { engine, wrapper, retained } = fixture()
    let managed = false
    const options = {
      richText: { supports: (n: ComponentNode) => managed && n.id === retained.id },
    }
    expect(canEditDataTable(engine.getTree(), wrapper.id)).toBe(true)
    expect(canEditDataTable(engine.getTree(), wrapper.id, options)).toBe(true)
    managed = true
    expect(readDataTable(engine.getTree(), wrapper.id, options)).toBeNull()
    expect(canEditDataTable(engine.getTree(), wrapper.id, options)).toBe(false)
    engine.update(wrapper.id, { locked: true })
    expect(canEditDataTable(engine.getTree(), retained.id)).toBe(false)
  })
  it('does not report an applied revision when an engine listener supersedes its changed cell', () => {
    const { engine, retained, read } = fixture()
    const state = read(),
      draft = structuredClone(state.draft)
    draft.rows[1]!.cells[2] = '下午五點'
    const unsubscribe = engine.subscribe((event) => {
      if (event.type !== 'tree' || !event.textChanges) return
      unsubscribe()
      engine.update(retained.id, { content: '宿主剛重新載入' })
    })
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'stale' })
    expect(findNode(engine.getTree(), retained.id)?.content).toBe('宿主剛重新載入')
  })
  it('rejects malformed drafts, repeated or foreign identities, and host validation without writing', () => {
    const { engine, read, retained } = fixture()
    const state = read(),
      old = engine.toJSON(),
      copy = () => structuredClone(state.draft)
    const bad = [copy(), copy(), copy(), copy()]
    bad[0]!.rows[0]!.cells.pop()
    bad[1]!.headers[1]!.id = bad[1]!.headers[0]!.id
    bad[2]!.rows[0]!.id = retained.id
    bad[3]!.headers[2]!.text = ' '
    for (const draft of bad)
      expect(applyDataTable(engine, state, draft)).toEqual({ status: 'invalid' })
    const draft = copy()
    draft.rows.push({ cells: ['', '', ''] })
    expect(applyDataTable(engine, state, draft, { validateDocument: () => '容量已滿' })).toEqual({
      status: 'rejected',
      message: '容量已滿',
    })
    expect(engine.toJSON()).toEqual(old)
    expect(engine.canUndo()).toBe(false)
    engine.update(retained.id, { content: '對方已儲存' })
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'stale' })
    expect(findNode(engine.getTree(), retained.id)?.content).toBe('對方已儲存')
  })
  it('can create an absent caption and returns selection to the table if its original row is removed', () => {
    const { engine, read, table } = fixture((t) => {
      t.children!.shift()
    })
    const state = read(),
      draft = structuredClone(state.draft)
    draft.caption = 'New caption'
    draft.rows.pop()
    expect(applyDataTable(engine, state, draft)).toEqual({ status: 'applied' })
    expect(engine.getSelection()).toBe(table.id)
    expect(read().table.children![0]).toMatchObject({ tagName: 'caption', content: 'New caption' })
    const doc = engine.toJSON()
    const next = read()
    const draft2 = { ...next.draft, caption: 'last draft' }
    expect(
      applyDataTable(engine, next, draft2, {
        validateDocument() {
          engine.select('notes')
          return undefined
        },
      }),
    ).toEqual({ status: 'stale' })
    expect(engine.toJSON()).toEqual(doc)
  })
})
