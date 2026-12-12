import { expect, it, vi } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { openLayerPasteDialog } from '../src/layer-paste-dialog.js'
import { openMoveDialog } from '../src/move-dialog.js'

it('reviews duplicate anchors on pasted links and leaves locked references intact', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'first', type: 'text', attributes: { id: 'old' } },
          { id: 'second', type: 'text', attributes: { id: 'old' } },
          { id: 'replacement', type: 'text', attributes: { id: 'arrival' }, content: '報到處' },
          { id: 'outside', type: 'text', tagName: 'a', attributes: { href: '#external' } },
        ],
      },
    },
  })
  const trigger = document.body.appendChild(document.createElement('button'))
  const validatePaste = vi.fn()
  const close = openLayerPasteDialog({
    engine,
    trigger,
    snapshot: {
      anchorIndex: 0,
      nodes: [
        {
          id: 'copied',
          type: 'section',
          children: [
            { id: 'replace', type: 'text', tagName: 'a', attributes: { href: '#old' } },
            {
              id: 'locked',
              type: 'section',
              locked: true,
              children: [
                { id: 'keep', type: 'text', tagName: 'a', attributes: { href: '#locked-target' } },
              ],
            },
          ],
        },
      ],
    },
    onClose: vi.fn(),
    validatePaste,
    linkPages: { list: () => [{ url: '/workshop', title: '工作坊' }] },
  })
  try {
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-paste')!
    const report = dialog.querySelector<HTMLDetailsElement>('.sigil-layer-paste-links')!
    report.open = true
    expect(report.textContent).toContain('目的頁有重複錨點')
    expect(report.querySelector('select[data-link-fragment="locked-target"]')).toBeNull()
    expect(report.querySelector('button[data-link-fragment="locked-target"]')).toBeNull()
    expect(report.querySelector('button[data-link-fragment="old"]')?.textContent).toBe(
      '選擇其他頁面',
    )
    expect(report.textContent).not.toContain('#external')
    const target = report.querySelector<HTMLSelectElement>('select[data-link-fragment="old"]')!
    target.value = 'replacement'
    target.dispatchEvent(new Event('change'))
    dialog.querySelector<HTMLButtonElement>('.sigil-layer-paste-confirm')!.click()

    const children = engine.getTree().children!
    const copy = children.at(-1)!
    expect(copy.children?.[0]?.attributes?.href).toBe('#arrival')
    expect(copy.children?.[1]?.children?.[0]?.attributes?.href).toBe('#locked-target')
    expect(children[3]?.attributes?.href).toBe('#external')
    expect(validatePaste).toHaveBeenCalledExactlyOnceWith(engine.toJSON())
  } finally {
    close()
    trigger.remove()
    engine.destroy()
  }
})

it('closes the page catalog on destination edits and ignores its pending result', async () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [{ id: 'intro', type: 'text', content: '報到資訊' }],
      },
    },
  })
  const trigger = document.body.appendChild(document.createElement('button'))
  let request: AbortSignal | undefined
  let complete: (() => void) | undefined
  const close = openLayerPasteDialog({
    engine,
    trigger,
    snapshot: {
      anchorIndex: 0,
      nodes: [{ id: 'copy', type: 'text', tagName: 'a', attributes: { href: '#arrival' } }],
    },
    initialPlacement: { targetId: 'page', placement: { edge: 'end' } },
    linkPages: {
      list(signal) {
        request = signal
        return new Promise((resolve) => {
          complete = () => resolve([{ url: '/other', title: '另一活動' }])
        })
      },
    },
    onClose: vi.fn(),
  })
  try {
    const report = document.querySelector<HTMLDetailsElement>('.sigil-layer-paste-links')!
    report.open = true
    report.querySelector<HTMLButtonElement>('button[data-link-fragment="arrival"]')!.click()
    expect(document.querySelector('.sigil-page-link-picker')).not.toBeNull()
    engine.update('intro', { attributes: { id: 'arrival' } })
    expect(request?.aborted).toBe(true)
    expect(document.querySelector('.sigil-page-link-picker')).toBeNull()
    complete!()
    await Promise.resolve()
    expect(report.hidden).toBe(true)
    document.querySelector<HTMLButtonElement>('.sigil-layer-paste-confirm')!.click()
    expect(engine.getTree().children?.at(-1)?.attributes?.href).toBe('#arrival')
  } finally {
    close()
    trigger.remove()
    engine.destroy()
  }
})

it('requires a fresh placement after the reviewed insertion anchor is removed', () => {
  const children: ComponentNode[] = [
    { id: 'first', type: 'text', content: '開場資訊' },
    { id: 'anchor', type: 'text', content: '原參照元件' },
    { id: 'last', type: 'text', content: '會場資訊' },
  ]
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children } },
  })
  const nodes: ComponentNode[] = [
    { id: 'copy-a', type: 'text', content: '交通資訊' },
    { id: 'copy-b', type: 'text', content: '報到方式' },
  ]
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const onClose = vi.fn()
  const close = openLayerPasteDialog({
    engine,
    trigger,
    snapshot: { nodes, anchorIndex: 1 },
    onClose,
  })
  try {
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-paste')!
    const preview = dialog.querySelector<HTMLElement>('.sigil-move-placement-preview')!
    const confirm = dialog.querySelector<HTMLButtonElement>('.sigil-layer-paste-confirm')!
    const position = dialog.querySelector<HTMLSelectElement>('select[id$="-position"]')!
    const anchor = dialog.querySelector<HTMLSelectElement>('select[id$="-anchor"]')!
    const choose = (control: HTMLSelectElement, value: string) => {
      control.value = value
      control.dispatchEvent(new Event('change'))
    }
    expect(preview.querySelector('[data-placement="previous"]')?.textContent).toBe('會場資訊')
    choose(position, 'start')
    expect(preview.querySelector('[data-placement="next"]')?.textContent).toBe('開場資訊')
    choose(position, 'before')
    choose(anchor, 'anchor')
    expect(confirm.disabled).toBe(false)
    expect(preview.querySelector('[data-placement="next"]')?.textContent).toBe('原參照元件')

    engine.remove('anchor')
    expect(anchor.value).toBe('')
    expect(confirm.disabled).toBe(true)
    expect(preview.hidden).toBe(true)
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain('參照元件已移出')
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(engine.getTree().children?.map(({ id }) => id)).toEqual(['first', 'last'])
    expect(onClose).not.toHaveBeenCalled()

    choose(position, 'after')
    choose(anchor, 'first')
    expect(preview.querySelector('[data-placement="previous"]')?.textContent).toBe('開場資訊')
    expect(preview.querySelector('[data-placement="next"]')?.textContent).toBe('會場資訊')
    confirm.click()
    const current = engine.getTree().children!
    expect(current.map(({ content }) => content)).toEqual([
      '開場資訊',
      '交通資訊',
      '報到方式',
      '會場資訊',
    ])
    expect(onClose).toHaveBeenCalledExactlyOnceWith({
      selectedId: current[2]!.id,
      placedIds: [current[1]!.id, current[2]!.id],
    })
    engine.undo()
    expect(engine.getTree().children?.map(({ id }) => id)).toEqual(['first', 'last'])
  } finally {
    close()
    trigger.remove()
    engine.destroy()
  }
})

it('advances between search results and placement without submitting until explicit confirmation', async () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'workshop',
            type: 'section',
            children: [{ id: 'welcome', type: 'text', content: '開場' }],
          },
        ],
      },
    },
  })
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const onClose = vi.fn()
  const close = openLayerPasteDialog({
    engine,
    trigger,
    snapshot: { nodes: [{ id: 'copy', type: 'text', content: '交通資訊' }], anchorIndex: 0 },
    onClose,
  })
  const key = (target: HTMLElement, value: string, options: KeyboardEventInit = {}) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...options }),
    )
  const query = (input: HTMLInputElement, value: string) => {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  try {
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-paste')!
    const search = dialog.querySelector<HTMLInputElement>('input[id$="-query"]')!
    const position = dialog.querySelector<HTMLSelectElement>('select[id$="-position"]')!
    const destination = dialog.querySelector<HTMLSelectElement>('select[id$="-destination"]')!
    const anchorSearch = dialog.querySelector<HTMLInputElement>('input[id$="-anchor-query"]')!
    const confirm = dialog.querySelector<HTMLButtonElement>('.sigil-layer-paste-confirm')!
    const original = engine.getTree()

    expect(confirm.disabled).toBe(false)
    expect(
      dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true })),
    ).toBe(false)
    expect(engine.getTree()).toBe(original)
    search.dispatchEvent(new CompositionEvent('compositionstart'))
    query(search, 'workshop')
    confirm.click()
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(destination.value).toBe('page')
    expect(engine.getTree()).toBe(original)
    expect(dialog.isConnected).toBe(true)
    search.dispatchEvent(new CompositionEvent('compositionend'))
    expect(destination.value).toBe('workshop')
    key(search, 'Enter')
    expect(document.activeElement).toBe(search)
    await new Promise<void>((resolve) => setTimeout(resolve, 0))

    key(search, 'ArrowDown')
    expect(document.activeElement).toBe(destination)
    search.focus()
    key(search, 'Enter')
    expect(document.activeElement).toBe(position)
    position.value = 'before'
    position.dispatchEvent(new Event('change'))
    anchorSearch.focus()
    query(anchorSearch, '找不到')
    key(anchorSearch, 'Enter')
    expect(document.activeElement).toBe(anchorSearch)
    query(anchorSearch, '開場')
    key(anchorSearch, 'Enter')
    expect(document.activeElement).toBe(confirm)
    expect(key(confirm, 'Enter', { repeat: true })).toBe(false)
    expect(engine.getTree()).toBe(original)
    expect(onClose).not.toHaveBeenCalled()

    confirm.click()
    expect(engine.getTree().children?.[0]?.children?.map(({ content }) => content)).toEqual([
      '交通資訊',
      '開場',
    ])
    expect(onClose).toHaveBeenCalledOnce()
  } finally {
    close()
    trigger.remove()
    engine.destroy()
  }
})

it('reuses the last move destination for paste and clears the old insertion anchor', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'source', type: 'text', content: '交通資訊' },
          { id: 'previous-anchor', type: 'text', content: '頁面參照' },
          { id: 'workshop', type: 'section', name: '展區' },
        ],
      },
    },
  })
  const trigger = document.createElement('button')
  document.body.append(trigger)
  engine.select('source')
  const closeMove = openMoveDialog({ engine, trigger, id: 'source' })
  const choose = (select: HTMLSelectElement, value: string) => {
    select.value = value
    select.dispatchEvent(new Event('change'))
  }
  const snapshot = { nodes: [{ id: 'copy', type: 'text', content: '報到方式' }], anchorIndex: 0 }
  let closePaste = () => {}
  try {
    const move = document.querySelector<HTMLDialogElement>('.sigil-move-dialog')!
    choose(move.querySelector<HTMLSelectElement>('.sigil-move-destination')!, 'workshop')
    move.querySelector<HTMLButtonElement>('.sigil-move-confirm')!.click()
    const moved = engine.getTree()
    closePaste = openLayerPasteDialog({
      engine,
      trigger,
      snapshot,
      initialPlacement: {
        targetId: 'page',
        placement: { edge: 'after', anchorId: 'previous-anchor' },
      },
      onClose: vi.fn(),
    })
    const paste = document.querySelector<HTMLDialogElement>('.sigil-layer-paste')!
    const last = paste.querySelector<HTMLButtonElement>('.sigil-transfer-last-destination')!
    const search = paste.querySelector<HTMLInputElement>('input[id$="-query"]')!
    const anchorQuery = paste.querySelector<HTMLInputElement>('input[id$="-anchor-query"]')!
    const destination = paste.querySelector<HTMLSelectElement>('select[id$="-destination"]')!
    const position = paste.querySelector<HTMLSelectElement>('select[id$="-position"]')!
    const anchor = paste.querySelector<HTMLSelectElement>('select[id$="-anchor"]')!
    const confirm = paste.querySelector<HTMLButtonElement>('.sigil-layer-paste-confirm')!
    expect(anchor.value).toBe('previous-anchor')
    search.value = '頁面'
    search.dispatchEvent(new Event('input'))
    anchorQuery.value = '頁面參照'
    anchorQuery.dispatchEvent(new Event('input'))
    expect(anchor.value).toBe('previous-anchor')
    expect(last.textContent).toBe('上次目的地 · 頁面 › 展區')
    last.click()
    expect(search.value).toBe('')
    expect(destination.value).toBe('workshop')
    expect(position.value).toBe('after')
    expect(anchor.value).toBe('')
    expect(anchorQuery.value).toBe('')
    expect(confirm.disabled).toBe(true)
    expect(document.activeElement).toBe(position)
    expect(engine.getTree()).toBe(moved)
    choose(position, 'end')
    confirm.click()
    expect(
      engine
        .getTree()
        .children?.find(({ id }) => id === 'workshop')
        ?.children?.map(({ content }) => content),
    ).toEqual(['交通資訊', '報到方式'])
    engine.undo()
    expect(engine.getTree()).toBe(moved)
  } finally {
    closePaste()
    closeMove()
    trigger.remove()
    engine.destroy()
  }
})
