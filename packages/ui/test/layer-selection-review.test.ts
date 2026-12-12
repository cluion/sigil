import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openLayerSelectionReview } from '../src/layer-selection-review.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})

function setup(reviewHeadings = false) {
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
  const cards = engine.getTree().children!
  const headings = cards.map((card) => card.children![0]!)
  const close = openLayerSelectionReview({
    engine,
    ...(reviewHeadings
      ? {
          members: headings,
          matches: {
            paths: new Map(headings.map(({ id }) => [id, 'Page › Session card'])),
            parentIds: new Map(headings.map(({ id }, index) => [id, cards[index]!.id])),
            initialFilter: 'kept' as const,
            isCurrent: () => true,
            getPreview: () => ({ device: 'desktop' as const }),
          },
        }
      : { anchor: 'card-1', members: cards }),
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
  const checks = () => [...dialog.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]')]
  const button = (text: string) =>
    [...dialog.querySelectorAll('button')].find((node) => node.textContent === text)!
  function query(value: string) {
    search.value = value
    search.dispatchEvent(new Event('input'))
  }
  return { engine, trigger, dialog, search, button, checks, query, onClose, close }
}

describe('reviewing a batch selection', () => {
  it('keeps container identity across pages and returns keyboard focus after drilling down', () => {
    const { button, checks, dialog, query, onClose } = setup(true)
    button('By container').click()
    expect(checks()).toHaveLength(40)
    button('Show more containers').click()
    expect(document.activeElement).toBe(checks()[40])
    const last = () => dialog.querySelector<HTMLElement>('[data-review-container="card-42"]')!
    last().querySelector('button')!.click()
    expect(checks()).toHaveLength(1)
    expect(checks()[0]!.closest('li')?.textContent).toContain('Printing slot 42')
    checks()[0]!.click()
    dialog.querySelector<HTMLButtonElement>('[data-review-parent]')!.click()
    expect(checks()).toHaveLength(42)
    expect(document.activeElement).toBe(last().querySelector('button'))
    query('heading-42')
    expect(checks()).toHaveLength(1)
    expect(last().querySelector('strong')?.textContent).toBe('Page › Session card · 42')
    expect(checks()[0]!.checked).toBe(false)
    button('Use selection').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(
      Array.from({ length: 41 }, (_, i) => 'heading-' + (i + 1)),
    )
  })

  it('discards the entire grouped draft when the underlying tree changes', () => {
    const { button, checks, engine, onClose } = setup(true)
    button('By container').click()
    checks()[0]!.click()
    expect(button('Use selection').disabled).toBe(false)
    engine.update('card-1', { locked: true })
    expect(checks().every((check) => check.disabled)).toBe(true)
    expect(button('By container').disabled).toBe(true)
    expect(button('Use selection').disabled).toBe(true)
    expect(document.activeElement).toBe(button('Cancel'))
    button('Cancel').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(undefined)
  })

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

  it('combines selection status and query, then restores exclusions with a usable focus target', () => {
    const { button, checks, dialog, engine, onClose, query } = setup()
    const before = engine.getTree()
    for (const slot of [41, 42]) {
      query(`printing slot ${slot}`)
      checks()[0]!.click()
    }
    query('')
    button('Kept (40)').click()
    expect(checks()).toHaveLength(40)
    expect(checks().every((check) => check.checked)).toBe(true)
    const excluded = button('Excluded (2)')
    excluded.click()
    expect(excluded.getAttribute('aria-pressed')).toBe('true')
    expect(checks()).toHaveLength(2)
    expect(checks().every((check) => !check.checked)).toBe(true)
    query('slot 33')
    expect(button('Excluded (0)')).toBe(excluded)
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain(
      'No excluded layers match.',
    )
    query('')
    checks()[0]!.focus()
    checks()[0]!.click()
    expect(checks()).toHaveLength(1)
    expect(document.activeElement).toBe(checks()[0])
    checks()[0]!.click()
    expect(checks()).toHaveLength(0)
    expect(document.activeElement).toBe(excluded)
    expect(button('Kept (42)')).toBeDefined()
    expect(button('Apply selection').disabled).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
    expect(engine.getTree()).toBe(before)
  })

  it('replaces the draft with the full query scope and restores the previous selection', () => {
    const { button, checks, engine, onClose, query } = setup()
    const before = engine.getTree()
    query('printing slot 41')
    checks()[0]!.click()
    query('printing slot 42')
    const only = button('Select these 1 only')
    only.click()
    expect(only.hidden).toBe(true)
    const restore = button('Restore selection')
    expect(document.activeElement).toBe(restore)
    expect(button('Kept (1)')).toBeDefined()

    query('')
    button('Excluded (41)').click()
    expect(checks()).toHaveLength(40)
    restore.click()
    expect(restore.hidden).toBe(true)
    expect(checks()).toHaveLength(1)
    expect(checks()[0]!.getAttribute('aria-describedby')).toBeTruthy()
    expect(checks()[0]!.closest('li')?.textContent).toContain('Printing slot 41')

    button('Undo').click()
    expect(restore.hidden).toBe(false)
    expect(button('Excluded (41)').getAttribute('aria-pressed')).toBe('true')
    expect(checks()).toHaveLength(40)
    button('Redo').click()
    expect(restore.hidden).toBe(true)
    expect(checks()).toHaveLength(1)

    query('printing slot 42')
    button('All (1)').click()
    button('Select these 1 only').click()
    expect(engine.getTree()).toBe(before)
    expect(onClose).not.toHaveBeenCalled()
    button('Apply selection').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(['card-42'])
    expect(engine.getTree()).toBe(before)
  })

  it('undoes a filtered batch as one action and replaces redo after a new change', () => {
    const { button, dialog, checks, engine, onClose, query, search } = setup()
    const before = engine.getTree()
    query('card-4')
    const batch = dialog.querySelector<HTMLInputElement>(
      '.sigil-layer-review-filter-selection input',
    )!
    batch.click()
    expect(checks()).toHaveLength(4)
    expect(checks().every((check) => !check.checked)).toBe(true)
    const textUndo = new KeyboardEvent('keydown', {
      key: 'z',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    expect(search.dispatchEvent(textUndo)).toBe(true)
    expect(checks().every((check) => !check.checked)).toBe(true)

    query('')
    const excluded = button('Excluded (4)')
    excluded.click()
    checks()[2]!.focus()
    checks()[2]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    )
    expect(checks()).toHaveLength(0)
    expect(document.activeElement).toBe(excluded)
    expect(button('Apply selection').disabled).toBe(true)
    button('Redo').click()
    expect(checks()).toHaveLength(4)
    button('Undo').click()
    button('All (42)').click()
    query('printing slot 42')
    checks()[0]!.click()
    expect(button('Redo').disabled).toBe(true)
    button('Apply selection').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(
      before.children!.slice(0, 41).map(({ id }) => id),
    )
    expect(engine.getTree()).toBe(before)
  })
})
