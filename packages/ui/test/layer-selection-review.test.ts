import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openLayerSelectionReview } from '../src/layer-selection-review.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})

function setup() {
  const members: ComponentNode[] = Array.from({ length: 42 }, (_, index) => ({
    id: `card-${index + 1}`,
    type: 'section',
    name: 'Session card',
    children: [
      {
        id: `heading-${index + 1}`,
        type: 'text',
        tagName: 'h2',
        content: `Printing slot ${index + 1}`,
      },
    ],
  }))
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: members } },
  })
  engine.select('card-1')
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const onClose = vi.fn()
  const close = openLayerSelectionReview({
    engine,
    anchor: 'card-1',
    members: engine.getTree().children!,
    trigger,
    i18n: createI18n({ zh: {}, en: {} }, 'en'),
    onClose,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-review')!
  const search = dialog.querySelector<HTMLInputElement>('input[type="search"]')!
  const checks = () => [...dialog.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  const button = (text: string) =>
    [...dialog.querySelectorAll('button')].find((node) => node.textContent === text)!
  function query(value: string) {
    search.value = value
    search.dispatchEvent(new Event('input'))
  }
  return { engine, trigger, dialog, search, button, checks, query, onClose, close }
}

describe('reviewing a batch selection', () => {
  it('finds a card beyond the rendered page by excerpt and keeps exclusions across queries', () => {
    const { engine, trigger, dialog, search, button, checks, query, onClose } = setup()
    const before = engine.getTree()
    expect(document.activeElement).toBe(search)
    expect(checks()).toHaveLength(40)
    button('Show more selected layers').click()
    expect(checks()).toHaveLength(42)
    expect(document.activeElement).toBe(checks()[40])
    query('printing slot 42')
    expect(checks()).toHaveLength(1)
    expect(dialog.querySelector('mark')?.textContent).toBe('Printing')
    checks()[0]!.click()
    query('printing slot 41')
    expect(checks()[0]!.checked).toBe(true)
    query('printing slot 42')
    expect(checks()[0]!.checked).toBe(false)
    expect(onClose).not.toHaveBeenCalled()
    button('Apply selection').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(
      before.children!.slice(0, 41).map((node) => node.id),
    )
    expect(engine.getTree()).toBe(before)
    expect(document.activeElement).toBe(trigger)
  })

  it('discards the draft and disables applying once the host changes the selected document', () => {
    const { engine, dialog, button, checks, query, onClose } = setup()
    query('printing slot 42')
    checks()[0]!.click()
    engine.update('card-42', { locked: true })
    expect(button('Apply selection').disabled).toBe(true)
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe(
      'The page or selection changed. Close and review again.',
    )
    button('Cancel').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(engine.getSelection()).toBe('card-1')
  })
})
