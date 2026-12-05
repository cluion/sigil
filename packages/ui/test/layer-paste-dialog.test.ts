import { expect, it, vi } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { openLayerPasteDialog } from '../src/layer-paste-dialog.js'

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
    const confirm = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!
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
