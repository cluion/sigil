import { createEngine } from '@cluion/sigil-core'
import { expect, it, vi } from 'vitest'
import { createCanvas } from '../src/canvas.js'

it('只在套用時寫入裝置內距，切換裝置、預覽、選取及祖先鎖定會關閉草稿', async () => {
  const host = document.createElement('div')
  const dock = document.createElement('div')
  document.body.append(host, dock)
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'card',
            type: 'section',
            style: { padding: '12px' },
            children: [{ id: 'title', type: 'text', content: '工作坊' }],
          },
        ],
      },
    },
  })
  const canvas = createCanvas(engine, host, { selectionToolbarContainer: dock })
  const form = () => dock.querySelector<HTMLFormElement>('.sigil-padding-controls')
  const value = () => form()!.querySelector<HTMLInputElement>('[data-padding-value]')!
  const trigger = dock.querySelector<HTMLButtonElement>('[aria-label="調整內距"]')!
  function edit(px: number) {
    expect(canvas.canAdjustPadding?.()).toBe(true)
    trigger.click()
    expect(form()).toBeTruthy()
    value().value = String(px)
    value().dispatchEvent(new Event('input', { bubbles: true }))
  }
  try {
    engine.select('card')
    await vi.waitFor(() => expect(canvas.canAdjustPadding?.()).toBe(true))
    const initial = engine.getTree()
    edit(28)
    expect(engine.getTree()).toBe(initial)
    canvas.setDevice('mobile')
    expect(form()).toBeNull()
    expect(engine.canUndo()).toBe(false)
    edit(28)
    canvas.setMode('preview')
    expect(form()).toBeNull()
    expect(canvas.canAdjustPadding?.()).toBe(false)
    canvas.setMode('edit')
    edit(28)
    engine.select('title')
    expect(form()).toBeNull()
    expect(canvas.canAdjustPadding?.()).toBe(false)
    engine.select('card')
    edit(28)
    engine.update('page', { locked: true })
    expect(form()).toBeNull()
    expect(canvas.canAdjustPadding?.()).toBe(false)
    engine.undo()
    edit(28)
    form()!.requestSubmit()
    expect(form()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(engine.toJSON().root.children?.[0]).toMatchObject({
      style: { padding: '12px' },
      responsiveStyles: { mobile: { 'padding-top': '28px' } },
    })
    engine.undo()
    expect(engine.toJSON().root).toEqual(initial)
  } finally {
    canvas.destroy()
    engine.destroy()
    host.remove()
    dock.remove()
  }
})
