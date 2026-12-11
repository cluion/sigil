import { describe, it, expect, vi } from 'vitest'
import {
  createCommandRegistry,
  createEngine,
  createI18n,
  createTypeRegistry,
  type ComponentNode,
} from '@cluion/sigil-core'
import { createCanvas, type CanvasOptions } from '../src/canvas.js'
import { searchPageText } from '../src/page-text-search.js'
import { setMobileImageSource, removeMobileImageSource } from '../src/mobile-image-source.js'
import type { RichTextAdapter, RichTextEditContext } from '../src/index.js'

const doc = { version: 1 as const, root: { id: 'r', type: 'section', children: [] } }
const docWithText = {
  version: 1 as const,
  root: {
    id: 'r',
    type: 'section',
    children: [{ id: 't1', type: 'text', content: 'hello' }],
  },
}
const docWithRichText = {
  version: 1 as const,
  root: {
    id: 'r',
    type: 'section',
    children: [{ id: 'rt1', type: 'rich-text', content: '<p><strong>hello</strong></p>' }],
  },
}

function richTextHarness() {
  let value = '<p><em>next</em></p>'
  let context: RichTextEditContext | null = null
  const focus = vi.fn()
  const getValue = vi.fn(() => value)
  const destroy = vi.fn()
  const adapter: RichTextAdapter = {
    resolver: {
      supports: (node) => node.type === 'rich-text',
      read: (node) => node.content ?? '',
    },
    start: vi.fn((nextContext) => {
      context = nextContext
      return { focus, getValue, destroy }
    }),
  }
  return {
    adapter,
    focus,
    getValue,
    destroy,
    getContext: () => context,
    setValue: (next: string) => {
      value = next
    },
  }
}

function waitIframeLoad(iframe: HTMLIFrameElement): Promise<void> {
  return new Promise((resolve) => {
    if (iframe.contentDocument?.body?.childNodes.length) {
      resolve()
      return
    }
    iframe.addEventListener('load', () => resolve(), { once: true })
  })
}

function nextCanvasFrame(iframe: HTMLIFrameElement): Promise<void> {
  return new Promise((resolve) => iframe.contentWindow!.requestAnimationFrame(() => resolve()))
}

describe('畫布行內編輯操作', () => {
  async function setup(children: ComponentNode[], options: CanvasOptions = {}) {
    const engine = createEngine({
      doc: { version: 1, root: { id: 'root', type: 'section', children } },
    })
    const host = document.createElement('div')
    const dock = document.createElement('div')
    const inspector = document.createElement('input')
    document.body.append(host, dock, inspector)
    const canvas = createCanvas(engine, host, { selectionToolbarContainer: dock, ...options })
    await waitIframeLoad(canvas.iframe)
    const frame = canvas.iframe.contentDocument!
    const element = (id: string) => frame.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const edit = dock.querySelector<HTMLButtonElement>('[aria-label="編輯文字"]')!
    const actions = dock.querySelector('.sigil-inline-edit-controls')!
    const done = actions.querySelector<HTMLButtonElement>('[data-finish-editing]')!
    const cancel = Array.from(actions.querySelectorAll('button')).find(
      (button) => button.textContent === '取消編輯',
    )!
    return {
      engine,
      canvas,
      element,
      frame,
      edit,
      editLeading: dock.querySelector<HTMLButtonElement>('[aria-label="編輯開頭文字"]')!,
      done,
      cancel,
      actions,
      inspector,
      cleanup() {
        canvas.destroy()
        host.remove()
        dock.remove()
        inspector.remove()
      },
    }
  }

  async function searchCanvas(children: ComponentNode[]) {
    const ui = await setup(children)
    const box = new DOMRect(12, 24, 38, 16)
    const geometry = vi
      .spyOn(Object.getPrototypeOf(ui.frame.createRange()), 'getClientRects')
      .mockReturnValue([box])
    for (const el of [ui.canvas.iframe, ui.canvas.iframe.parentElement!]) {
      Object.defineProperties(el, {
        clientWidth: { configurable: true, value: 400 },
        clientHeight: { configurable: true, value: 320 },
      })
    }
    return {
      ...ui,
      matches: (query: string) => searchPageText(ui.engine.getTree(), query),
      cleanup() {
        geometry.mockRestore()
        ui.cleanup()
      },
    }
  }

  it('edits only the selected occurrence in a mixed prefix, keeping its children mounted through cancel and commit', async () => {
    const ui = await searchCanvas([
      {
        id: 'copy',
        type: 'text',
        tagName: 'p',
        content: '🌲 春季 / 春季',
        children: [
          {
            id: 'booking',
            type: 'text',
            tagName: 'a',
            content: '春季場次',
            attributes: { href: '#events' },
          },
        ],
      },
    ])
    try {
      const [first, second] = ui.matches('春季')
      const link = ui.element('booking')
      expect(ui.canvas.canEditTextMatch?.({ ...second!, start: 1, end: 2 })).toBe(false)
      expect(ui.canvas.canEditTextMatch?.(second!)).toBe(true)
      expect(ui.engine.getSelection()).toBeNull()
      expect(ui.canvas.editTextMatch?.(second!)).toBe(true)
      const range = ui.frame.getSelection()!.getRangeAt(0)
      expect(range.startOffset).toBe(second!.start)
      expect(range.endOffset).toBe(second!.end)
      expect(range.toString()).toBe('春季')
      const input = ui.frame.activeElement as HTMLElement
      expect(input.parentElement).toBe(ui.element('copy'))
      input.textContent = '草稿'
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.actions.hasAttribute('hidden')).toBe(true)
      expect(document.activeElement?.closest('[role=toolbar]')).toBe(
        ui.edit.closest('[role=toolbar]'),
      )
      expect(ui.engine.canUndo()).toBe(false)
      expect(ui.element('copy').firstChild?.textContent).toBe(second!.content)
      expect(ui.element('booking')).toBe(link)
      expect(ui.canvas.editTextMatch?.(first!)).toBe(true)
      ;(ui.frame.activeElement as HTMLElement).textContent = '🌲 夏季 / 春季'
      ui.done.click()
      expect(document.activeElement?.closest('[role=toolbar]')).toBe(
        ui.edit.closest('[role=toolbar]'),
      )
      expect(ui.engine.getTree().children![0]!.content).toBe('🌲 夏季 / 春季')
      expect(ui.element('booking')).toBe(link)
      expect(ui.canvas.editTextMatch?.(second!)).toBe(false)
      ui.engine.undo()
      expect(ui.engine.getTree().children![0]!.content).toBe(second!.content)
      expect(ui.engine.canUndo()).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('protects the range against host redirection and lets authors retry a save when a host unlocks the draft', async () => {
    const ui = await searchCanvas([
      {
        id: 'group',
        type: 'section',
        children: [
          { id: 'title', type: 'text', content: 'Hello' },
          { id: 'button', type: 'button', tagName: 'button', content: 'Hello 🙂 Hello' },
        ],
      },
    ])
    try {
      const hit = ui.matches('Hello').at(-1)!
      const stop = ui.engine.subscribe((event) => {
        if (event.type === 'selection' && event.id === 'button') ui.engine.select('title')
      })
      expect(ui.canvas.editTextMatch?.(hit)).toBe(false)
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.engine.getSelection()).toBe('title')
      stop()
      expect(ui.canvas.editTextMatch?.(hit)).toBe(true)
      expect(ui.frame.getSelection()!.getRangeAt(0).startOffset).toBe(hit.start)
      const field = ui.frame.activeElement as HTMLElement
      field.textContent = 'Hello 🙂 again'
      ui.element('group').setAttribute('aria-readonly', 'true')
      expect(() => ui.canvas.commitEditing({ forSave: true })).toThrow('no longer editable')
      expect(ui.canvas.getEditingId()).toBe('button')
      expect(ui.engine.canUndo()).toBe(false)
      ui.element('group').removeAttribute('aria-readonly')
      ui.canvas.commitEditing({ forSave: true })
      expect(ui.element('button').localName).toBe('button')
      expect(ui.element('button').textContent).toBe('Hello 🙂 again')
      ui.engine.undo()
      ui.engine.update('group', { locked: true })
      expect(ui.canvas.canEditTextMatch?.(hit)).toBe(false)
      ui.engine.undo()
      ui.element('title').addEventListener(
        'focus',
        () => ui.engine.update('group', { locked: true }),
        { once: true },
      )
      const titleHit = ui.matches('Hello')[0]!
      expect(ui.canvas.editTextMatch?.(titleHit)).toBe(false)
      expect(ui.canvas.getEditingId()).toBeNull()
    } finally {
      ui.cleanup()
    }
  })

  it('returns from a found button only after applying its draft and keeps a refused or composing draft available', async () => {
    const ui = await searchCanvas([
      { id: 'action', type: 'button', tagName: 'button', content: 'Buy / Buy' },
    ])
    try {
      const match = ui.matches('Buy')[1]!
      const returned = vi.fn(() => {
        expect(ui.canvas.getEditingId()).toBeNull()
        expect(ui.element('action').localName).toBe('button')
        expect(ui.element('action').textContent).toBe('Buy / Book')
      })
      expect(ui.canvas.editTextMatch?.(match, returned)).toBe(true)
      const back = ui.actions.querySelector<HTMLButtonElement>('[data-back-to-results]')!
      const input = ui.frame.activeElement as HTMLElement
      input.textContent = 'Buy / Book'
      input.dispatchEvent(new Event('compositionstart'))
      expect(back.disabled).toBe(true)
      back.click()
      input.dispatchEvent(new Event('compositionend'))
      expect(back.disabled).toBe(false)
      ui.element('root').setAttribute('aria-readonly', 'true')
      back.click()
      expect(ui.actions.querySelector('[role=status]')?.textContent).toContain('草稿已保留')
      ui.element('root').removeAttribute('aria-readonly')
      const update = vi.spyOn(ui.engine, 'update').mockImplementationOnce(() => {})
      back.click()
      expect(update).toHaveBeenCalledOnce()
      expect(ui.canvas.getEditingId()).toBe('action')
      expect(input.isConnected && input.textContent).toBe('Buy / Book')
      expect(ui.engine.canUndo()).toBe(false)
      expect(returned).not.toHaveBeenCalled()
      update.mockRestore()
      const stop = ui.engine.subscribe((event) => {
        if (event.type === 'patch') back.click()
      })
      back.focus()
      back.click()
      back.click()
      stop()
      expect(returned).toHaveBeenCalledOnce()
      expect(returned).toHaveBeenCalledWith('action')
      ui.engine.undo()
      expect(ui.element('action').textContent).toBe('Buy / Buy')
      expect(ui.engine.canUndo()).toBe(false)

      expect(ui.canvas.editTextMatch?.(match, returned)).toBe(true)
      ui.cancel.click()
      ui.canvas.startEditing('action')
      expect(ui.actions.querySelector('[data-back-to-results]')).toBeNull()
      back.click()
      expect(ui.canvas.getEditingId()).toBe('action')
      expect(returned).toHaveBeenCalledOnce()
    } finally {
      ui.cleanup()
    }
  })

  it('carries the return action through text formatting and its undo without creating a no-op history entry', async () => {
    const ui = await searchCanvas([{ id: 'p', type: 'text', tagName: 'p', content: 'One Two' }])
    try {
      const returned = vi.fn()
      expect(ui.canvas.editTextMatch?.(ui.matches('Two')[0]!, returned)).toBe(true)
      ui.actions.querySelector<HTMLButtonElement>('[data-inline-mark=strong]')!.click()
      expect(ui.element('p').querySelector('strong')?.textContent).toBe('Two')
      expect(ui.actions.querySelector('[data-back-to-results]')).not.toBeNull()
      const field = ui.frame.activeElement as HTMLElement
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
      expect(ui.element('p').querySelector('strong')).toBeNull()
      expect(ui.frame.getSelection()!.toString()).toBe('Two')
      ui.actions.querySelector<HTMLButtonElement>('[data-back-to-results]')!.click()
      expect(returned).toHaveBeenCalledOnce()
      expect(returned).toHaveBeenCalledWith('p')
      expect(ui.engine.canUndo()).toBe(false)
      expect(ui.engine.canRedo()).toBe(true)

      expect(ui.canvas.editTextMatch?.(ui.matches('Two')[0]!, returned)).toBe(true)
      ui.actions.querySelector<HTMLButtonElement>('[data-inline-mark=strong]')!.click()
      const formatted = ui.element('p').querySelector('strong')!.dataset.sigilId!
      expect(formatted).not.toBe('p')
      ui.actions.querySelector<HTMLButtonElement>('[data-back-to-results]')!.click()
      expect(returned).toHaveBeenLastCalledWith(formatted)
    } finally {
      ui.cleanup()
    }
  })

  it('returns the ID of the list item being edited after a split', async () => {
    const ui = await searchCanvas([
      {
        id: 'list',
        type: 'section',
        tagName: 'ul',
        children: [{ id: 'item', type: 'text', tagName: 'li', content: 'Early Late' }],
      },
    ])
    try {
      const returned = vi.fn()
      expect(ui.canvas.editTextMatch?.(ui.matches('Late')[0]!, returned)).toBe(true)
      chooseText(ui.element('item'), 6, 6)
      ui.element('item').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      )
      const next = ui.engine.getTree().children![0]!.children![1]!
      expect(ui.canvas.getEditingId()).toBe(next.id)
      expect(next.content).toBe('Late')
      ui.actions.querySelector<HTMLButtonElement>('[data-back-to-results]')!.click()
      expect(returned).toHaveBeenCalledExactlyOnceWith(next.id)
      ui.engine.undo()
      expect(ui.element('item').textContent).toBe('Early Late')
      expect(ui.engine.canUndo()).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('alternates F2 from the found text or its dock while ignoring repeats, IME, modifiers and ordinary editing', async () => {
    const ui = await searchCanvas([{ id: 'p', type: 'text', content: 'Draft' }])
    const returned = vi.fn()
    function f2(target: Element, options: KeyboardEventInit = {}) {
      const event = new KeyboardEvent('keydown', {
        key: 'F2',
        cancelable: true,
        bubbles: true,
        ...options,
      })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    try {
      const match = ui.matches('Draft')[0]!
      expect(ui.canvas.editTextMatch?.(match, returned)).toBe(true)
      const back = ui.actions.querySelector<HTMLButtonElement>('[data-back-to-results]')!
      expect(back.getAttribute('aria-keyshortcuts')).toBe('F2')
      expect(back.title).toBe('返回搜尋結果 (F2)')
      const input = ui.frame.activeElement!
      expect(f2(input, { repeat: true })).toBe(true)
      expect(f2(input, { isComposing: true })).toBe(false)
      expect(f2(input, { keyCode: 229 })).toBe(false)
      expect(f2(ui.done, { keyCode: 229 })).toBe(false)
      for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
        expect(f2(input, { [modifier]: true })).toBe(false)
        expect(f2(ui.done, { [modifier]: true })).toBe(false)
      }
      input.dispatchEvent(new Event('compositionstart'))
      expect(f2(ui.done)).toBe(false)
      expect(f2(input)).toBe(false)
      input.dispatchEvent(new Event('compositionend'))
      ui.done.focus()
      expect(f2(ui.done, { repeat: true })).toBe(true)
      expect(returned).not.toHaveBeenCalled()
      expect(f2(ui.done)).toBe(true)
      expect(returned).toHaveBeenCalledOnce()
      expect(ui.canvas.editTextMatch?.(match, returned)).toBe(true)
      expect(f2(ui.frame.activeElement!)).toBe(true)
      expect(returned).toHaveBeenCalledTimes(2)
      ui.canvas.startEditing('p')
      expect(f2(ui.frame.activeElement!)).toBe(false)
      expect(f2(ui.done)).toBe(false)
      expect(ui.canvas.getEditingId()).toBe('p')
    } finally {
      ui.cleanup()
    }
  })

  it('respects a host that leaves the editor while a search edit is applied', async () => {
    const ui = await searchCanvas([{ id: 'p', type: 'text', content: 'Draft' }])
    try {
      const returned = vi.fn()
      expect(ui.canvas.editTextMatch?.(ui.matches('Draft')[0]!, returned)).toBe(true)
      ;(ui.frame.activeElement as HTMLElement).textContent = 'Final'
      const stop = ui.engine.subscribe((event) => {
        if (event.type === 'patch') ui.canvas.setMode('preview')
      })
      ui.actions.querySelector<HTMLButtonElement>('[data-back-to-results]')!.click()
      stop()
      expect(ui.element('p').textContent).toBe('Final')
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(returned).not.toHaveBeenCalled()
    } finally {
      ui.cleanup()
    }
  })

  it('keeps a draft in its own prefix while an independent child is inserted into the same component', async () => {
    const ui = await searchCanvas([
      {
        id: 'paragraph',
        type: 'text',
        content: '門票快售完',
        children: [
          {
            id: 'details',
            type: 'text',
            tagName: 'a',
            attributes: { href: '#terms' },
            content: '說明',
          },
        ],
      },
    ])
    try {
      expect(ui.canvas.editTextMatch?.(ui.matches('快售完')[0]!)).toBe(true)
      const input = ui.frame.activeElement as HTMLElement
      const link = ui.element('details')
      input.textContent = '門票已售完'
      ui.engine.insert('paragraph', { id: 'new', type: 'text', tagName: 'em', content: '候補' }, 0)
      expect(ui.frame.activeElement).toBe(input)
      expect(ui.canvas.getEditingId()).toBe('paragraph')
      ui.done.click()
      expect(ui.element('paragraph').textContent).toBe('門票已售完候補說明')
      expect(ui.element('details')).toBe(link)
      ui.engine.undo()
      expect(ui.element('paragraph').textContent).toBe('門票快售完候補說明')
    } finally {
      ui.cleanup()
    }
  })

  function chooseText(el: HTMLElement, start: number, end: number) {
    const frame = el.ownerDocument
    const selection = frame.getSelection()!
    const range = frame.createRange()
    range.setStart(el.firstChild!, start)
    range.setEnd(el.firstChild!, end)
    selection.removeAllRanges()
    selection.addRange(range)
    frame.dispatchEvent(new Event('selectionchange'))
  }

  function linkShortcut(el: HTMLElement) {
    const key = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      cancelable: true,
      bubbles: true,
    })
    el.dispatchEvent(key)
    return key.defaultPrevented
  }

  it('restores the draft range on cancel without a save, then links only the chosen UTF-16 range', async () => {
    const ui = await setup([{ id: 'p', type: 'text', tagName: 'p', content: 'original' }])
    try {
      ui.canvas.startEditing('p')
      const el = ui.element('p')
      el.textContent = '去🌳公園！'
      chooseText(el, 1, 5)
      expect(linkShortcut(el)).toBe(true)
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')!
      el.dispatchEvent(new Event('blur'))
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(ui.canvas.getEditingId()).toBe('p')
      expect(() => ui.canvas.commitEditing({ forSave: true })).toThrow()
      expect(ui.engine.getTree().children![0]!.content).toBe('original')
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(ui.frame.activeElement).toBe(el)
      const restored = ui.frame.getSelection()!.getRangeAt(0)
      expect([restored.startOffset, restored.endOffset]).toEqual([1, 5])
      expect(el.textContent).toBe('去🌳公園！')
      expect(ui.engine.canUndo()).toBe(false)

      const linkButton = ui.actions.querySelector<HTMLButtonElement>('[data-inline-link]')!
      ui.done.focus()
      ui.frame.getSelection()!.removeAllRanges()
      ui.frame.dispatchEvent(new Event('selectionchange'))
      linkButton.focus()
      linkButton.click()
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(ui.canvas.getEditingId()).toBe('p')
      const form = document.querySelector<HTMLFormElement>('dialog[open] form')!
      const href = form.querySelector<HTMLInputElement>('input:not([type=checkbox])')!
      href.value = '/park'
      href.dispatchEvent(new Event('input', { bubbles: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      const id = ui.engine.getSelection()!
      expect(ui.element(id).localName).toBe('a')
      expect(ui.element(id).textContent).toBe('🌳公園')
      expect(ui.element(id).getAttribute('href')).toBe('/park')
      expect(ui.element('p').textContent).toBe('去🌳公園！')
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(document.activeElement).toBe(ui.edit)
      ui.edit.click()
      expect(ui.canvas.getEditingId()).toBe(id)
      ui.canvas.commitEditing()
      ui.engine.undo()
      expect(ui.engine.getTree().children![0]).toMatchObject({ id: 'p', content: '去🌳公園！' })
      expect(ui.element('p').querySelector('a')).toBeNull()
    } finally {
      ui.cleanup()
    }
  })

  it.each([
    ['formatItalic', 'em'],
    ['formatUnderline', 'u'],
  ])(
    'applies native %s only for an active selection outside IME composition',
    async (inputType, tag) => {
      const ui = await setup([{ id: 'p', type: 'text', tagName: 'p', content: '報到時間' }])
      try {
        ui.canvas.startEditing('p')
        const el = ui.element('p')
        const format = () =>
          el.dispatchEvent(new InputEvent('beforeinput', { inputType, cancelable: true }))
        chooseText(el, 0, 2)
        el.dispatchEvent(new Event('compositionstart'))
        expect(format()).toBe(false)
        el.dispatchEvent(new Event('compositionend'))
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, repeat: true }))
        expect(ui.engine.canUndo()).toBe(false)
        chooseText(el, 1, 1)
        expect(format()).toBe(false)
        expect(ui.engine.canUndo()).toBe(false)
        chooseText(el, 0, 2)
        expect(format()).toBe(false)
        expect(ui.element('p').querySelector(tag)?.textContent).toBe('報到')
        expect(ui.engine.getTree().children![0]!.children![0]!.tagName).toBe(tag)
      } finally {
        ui.cleanup()
      }
    },
  )

  it('gates link creation on a live range in the editable leaf and closes on external ownership changes', async () => {
    const ui = await setup([
      { id: 'p', type: 'text', tagName: 'p', content: 'text' },
      { id: 'other', type: 'text', content: 'sibling' },
    ])
    try {
      ui.canvas.startEditing('p')
      const el = ui.element('p')
      chooseText(el, 1, 1)
      expect(linkShortcut(el)).toBe(false)
      chooseText(ui.element('other'), 0, 1)
      expect(linkShortcut(el)).toBe(false)
      chooseText(el, 1, 3)
      el.dispatchEvent(new Event('compositionstart'))
      expect(linkShortcut(el)).toBe(false)
      el.dispatchEvent(new Event('compositionend'))
      expect(linkShortcut(el)).toBe(true)
      const oldDialog = document.querySelector<HTMLDialogElement>('dialog[open]')!
      ui.engine.update('p', { content: 'remote' })
      expect(oldDialog.isConnected).toBe(false)
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.element('p').textContent).toBe('remote')
      expect(ui.element('p').querySelector('a')).toBeNull()
      expect(ui.element('other').textContent).toBe('sibling')
    } finally {
      ui.cleanup()
    }
  })

  it('offers links for literal newlines and keeps pasted markup and native line breaks intact', async () => {
    const ui = await setup([{ id: 'p', type: 'text', content: 'stored' }])
    try {
      ui.canvas.startEditing('p')
      const el = ui.element('p')
      el.textContent = 'first\nline'
      chooseText(el, 3, 8)
      expect(linkShortcut(el)).toBe(true)
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')!
      expect(dialog.querySelector('dd')!.textContent).toBe('st\nli')
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
      for (const tag of ['strong', 'em', 'a', 'span', 'br', 'div']) {
        const pasted = ui.frame.createElement(tag)
        if (tag !== 'br') pasted.textContent = 'source'
        if (tag === 'a') pasted.setAttribute('href', '/original')
        if (tag === 'span') pasted.style.fontWeight = 'bold'
        el.replaceChildren('before ', pasted, ' after')
        chooseText(el, 1, 3)
        expect(ui.actions.querySelector('[data-inline-link]'), tag).toBeNull()
        expect(linkShortcut(el), tag).toBe(false)
        expect(el.contains(pasted), tag).toBe(true)
        expect(ui.engine.getTree().children![0]!.content, tag).toBe('stored')
      }
    } finally {
      ui.cleanup()
    }
  })

  it('retains authored quote line breaks while dropping the browser caret placeholder', async () => {
    const ui = await setup([
      {
        id: 'quote',
        type: 'section',
        tagName: 'blockquote',
        children: [{ id: 'quotation-text', type: 'text', tagName: 'p', content: 'Initial' }],
      },
    ])
    try {
      ui.canvas.startEditing('quotation-text')
      const surface = ui.element('quotation-text')
      expect(surface.getAttribute('aria-multiline')).toBe('true')
      surface.replaceChildren('First\n\nSecond\n', ui.frame.createElement('br'))
      ui.canvas.commitEditing()
      expect(ui.engine.getTree().children![0]!.children![0]!.content).toBe('First\n\nSecond\n')
      expect(ui.element('quotation-text').hasAttribute('aria-multiline')).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('preserves the ordinary text draft when switching to preview from the link dialog', async () => {
    const ui = await setup([{ id: 'p', type: 'text', tagName: 'p', content: 'before' }])
    try {
      ui.canvas.startEditing('p')
      const el = ui.element('p')
      el.textContent = 'after typing'
      chooseText(el, 0, 5)
      expect(linkShortcut(el)).toBe(true)
      ui.canvas.setMode('preview')
      expect(document.querySelector('dialog[open]')).toBeNull()
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.engine.getTree().children![0]!.content).toBe('after typing')
      expect(ui.element('p').querySelector('a')).toBeNull()
    } finally {
      ui.cleanup()
    }
  })

  it('respects a host selection change while the draft is checkpointed for undo', async () => {
    const ui = await setup([
      { id: 'p', type: 'text', content: 'stored' },
      { id: 'other', type: 'text', content: 'other' },
    ])
    try {
      ui.canvas.startEditing('p')
      const el = ui.element('p')
      el.textContent = 'draft'
      chooseText(el, 1, 4)
      expect(linkShortcut(el)).toBe(true)
      const stop = ui.engine.subscribe((ev) => {
        if (ev.type === 'patch' && ev.patch.type === 'update' && ev.patch.id === 'p') {
          expect(() => ui.canvas.commitEditing({ forSave: true })).toThrow()
          ui.engine.select('other')
        }
      })
      const form = document.querySelector<HTMLFormElement>('dialog[open] form')!
      form.querySelector<HTMLInputElement>('input[type=text]')!.value = '/draft'
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      stop()
      expect(ui.engine.getSelection()).toBe('other')
      expect(ui.element('p').textContent).toBe('draft')
      expect(ui.element('p').querySelector('a')).toBeNull()
      expect(ui.element('other').textContent).toBe('other')
      expect(document.querySelector('dialog[open]')).toBeNull()
    } finally {
      ui.cleanup()
    }
  })

  it('handles input-only virtual keyboard and paste events without a keydown or clipboard event', async () => {
    const ui = await setup([
      {
        id: 'steps',
        type: 'section',
        tagName: 'ol',
        children: [{ id: 'one', type: 'text', tagName: 'li', content: 'AB' }],
      },
    ])
    const beforeInput = (inputType: string, data: string | null = null) => {
      const item = ui.element(ui.canvas.getEditingId()!)
      const event = new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType,
        data,
      })
      item.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }
    const contents = () => ui.engine.getTree().children![0]!.children!.map((n) => n.content)
    try {
      ui.canvas.startEditing('one')
      const range = ui.frame.createRange()
      range.setStart(ui.element('one').firstChild!, 1)
      range.collapse(true)
      ui.frame.getSelection()!.removeAllRanges()
      ui.frame.getSelection()!.addRange(range)
      beforeInput('insertParagraph')
      expect(contents()).toEqual(['A', 'B'])
      beforeInput('insertFromPaste', '<二>\r\n三')
      expect(contents()).toEqual(['A', '<二>', '三B'])
      beforeInput('historyUndo')
      expect(contents()).toEqual(['A', 'B'])
      beforeInput('historyRedo')
      expect(contents()).toEqual(['A', '<二>', '三B'])
      expect(ui.frame.activeElement).toBe(ui.element(ui.canvas.getEditingId()!))
    } finally {
      ui.cleanup()
    }
  })

  function joinFixture() {
    return setup([
      {
        id: 'steps',
        type: 'section',
        tagName: 'ol',
        children: [
          { id: 'left', type: 'text', tagName: 'li', content: 'take ' },
          { id: 'right', type: 'text', tagName: 'li', content: 'a ticket' },
        ],
      },
      { id: 'other', type: 'text', content: 'Notes' },
    ])
  }

  it('handles virtual keyboard deletion only on a collapsed list boundary and restores the caret', async () => {
    const ui = await joinFixture()
    const contents = () => ui.engine.getTree().children![0]!.children!.map((n) => n.content)
    const input = (type: string) => {
      const event = new InputEvent('beforeinput', {
        inputType: type,
        bubbles: true,
        cancelable: true,
      })
      ui.element(ui.canvas.getEditingId()!).dispatchEvent(event)
      return event.defaultPrevented
    }
    try {
      ui.canvas.startEditing('right')
      expect(input('deleteContentBackward')).toBe(false)
      ui.frame.getSelection()!.collapse(ui.element('right').firstChild!, 0)
      expect(input('deleteContentBackward')).toBe(true)
      expect(contents()).toEqual(['take a ticket'])
      expect(ui.canvas.getEditingId()).toBe('left')
      expect(ui.frame.getSelection()!.focusOffset).toBe(5)
      expect(input('historyUndo')).toBe(true)
      expect(contents()).toEqual(['take ', 'a ticket'])
      expect(ui.canvas.getEditingId()).toBe('right')
      ui.canvas.commitEditing()
      ui.canvas.startEditing('left')
      ui.frame.getSelection()!.collapse(ui.element('left').firstChild!, 5)
      expect(input('deleteContentForward')).toBe(true)
      expect(contents()).toEqual(['take a ticket'])
      expect(ui.frame.getSelection()!.focusOffset).toBe(5)
    } finally {
      ui.cleanup()
    }
  })

  it('keeps the draft and replacement neighbor when the host inserts a different row before the merge', async () => {
    const ui = await joinFixture()
    try {
      ui.canvas.startEditing('right')
      ui.element('right').textContent = 'two tickets'
      const stop = ui.engine.subscribe((event) => {
        if (event.type === 'patch' && event.patch.type === 'update' && event.patch.id === 'right') {
          ui.engine.insert(
            'steps',
            { id: 'incoming', type: 'text', tagName: 'li', content: 'changed' },
            1,
          )
        }
      })
      ui.actions.querySelector<HTMLButtonElement>('[data-join-previous]')!.click()
      stop()
      expect(ui.engine.getTree().children![0]!.children!.map((item) => item.content)).toEqual([
        'take ',
        'changed',
        'two tickets',
      ])
      expect(ui.canvas.getEditingId()).toBe('right')
      expect(ui.frame.activeElement).toBe(ui.element('right'))
    } finally {
      ui.cleanup()
    }
  })

  it('leaves a separate host edit intact when undo is pressed in a freshly merged item', async () => {
    const ui = await joinFixture()
    try {
      ui.canvas.startEditing('right')
      const stop = ui.engine.subscribe((event) => {
        if (event.type === 'tree' && event.listChanges)
          ui.engine.update('other', { content: 'host update' })
      })
      ui.actions.querySelector<HTMLButtonElement>('[data-join-previous]')!.click()
      stop()
      expect(ui.canvas.getEditingId()).toBe('left')
      const undo = new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
      ui.element('left').dispatchEvent(undo)
      expect(undo.defaultPrevented).toBe(false)
      expect(ui.element('other').textContent).toBe('host update')
    } finally {
      ui.cleanup()
    }
  })

  it('preserves the stored row when a host locks the list during inline editing', async () => {
    const ui = await setup([
      {
        id: 'steps',
        type: 'section',
        tagName: 'ul',
        children: [{ id: 'one', type: 'text', tagName: 'li', content: '原步驟' }],
      },
    ])
    try {
      ui.canvas.startEditing('one')
      ui.element('one').textContent = '草稿'
      ui.engine.update('steps', { locked: true })
      ui.canvas.commitEditing()
      expect(ui.element('one').textContent).toBe('原步驟')
      expect(ui.engine.getTree().children![0]!.children![0]!.content).toBe('原步驟')
      ui.canvas.startEditing('one')
      expect(ui.canvas.getEditingId()).toBeNull()
    } finally {
      ui.cleanup()
    }
  })

  it('從抽屜選取根容器後可直接開啟排序，預覽模式會丟棄未套用的順序', async () => {
    const ui = await setup([
      { id: 'date', type: 'text', content: '時間' },
      { id: 'venue', type: 'text', content: '地點' },
    ])
    try {
      const host = ui.canvas.iframe.parentElement!
      host.setAttribute('inert', '')
      ui.engine.select('root')
      expect(ui.canvas.canReorderChildren?.()).toBe(false)
      ui.canvas.reorderChildren?.()
      expect(document.querySelector('.sigil-reorder-dialog')).toBeNull()
      host.removeAttribute('inert')
      const button = document.querySelector<HTMLButtonElement>('[aria-label="排列子元件"]')!
      expect(button.hidden).toBe(false)
      expect(ui.canvas.canReorderChildren?.()).toBe(true)
      button.click()
      const dialog = document.querySelector<HTMLDialogElement>('.sigil-reorder-dialog')!
      dialog.querySelector<HTMLButtonElement>('[data-caption="later"]')!.click()
      ui.canvas.setMode('preview')
      expect(dialog.isConnected).toBe(false)
      expect(ui.engine.getTree().children?.map((node) => node.id)).toEqual(['date', 'venue'])
      expect(ui.engine.canUndo()).toBe(false)
      expect(ui.canvas.canReorderChildren?.()).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('複製完成時回報新舊 ID，定位新元件，並保留宿主渲染的富文字子樹', async () => {
    const copied = vi.fn()
    const moved = vi.fn()
    const ui = await setup(
      [
        { id: 'source', type: 'text', content: '原卡片' },
        {
          id: 'owned',
          type: 'section',
          children: [{ id: 'detail', type: 'text', content: '註記' }],
        },
        { id: 'dest', type: 'section' },
      ],
      {
        onComponentCopied: copied,
        onComponentMoved: moved,
        rendererOptions: {
          richTextResolver: { supports: (node) => node.id === 'owned', read: () => '' },
        },
      },
    )
    try {
      ui.engine.select('detail')
      expect(ui.canvas.canMoveSelection?.()).toBe(false)
      ui.canvas.copySelectionTo?.()
      expect(document.querySelector('.sigil-move-dialog')).toBeNull()
      ui.engine.select('source')
      ui.canvas.copySelectionTo?.()
      const dialog = document.querySelector<HTMLDialogElement>('.sigil-move-dialog')!
      const destination = dialog.querySelector<HTMLSelectElement>('.sigil-move-destination')!
      expect([...destination.options].map((option) => option.value)).toEqual(['root', 'dest'])
      destination.value = 'dest'
      destination.dispatchEvent(new Event('change'))
      dialog.querySelector<HTMLButtonElement>('.sigil-move-confirm')!.click()
      const id = ui.engine.getSelection()!
      expect(id).not.toBe('source')
      expect(copied).toHaveBeenCalledExactlyOnceWith(id, 'source')
      expect(moved).not.toHaveBeenCalled()
      expect(ui.element('dest').firstElementChild).toBe(ui.element(id))
      expect(ui.element(id).getAttribute('data-sigil-selected')).toBe('1')
    } finally {
      ui.cleanup()
    }
  })

  it('組成容器時保留原畫布元素，選取並通知宿主；預覽和行內編輯會關閉選擇器', async () => {
    const grouped = vi.fn()
    const ui = await setup(
      [
        { id: 'title', type: 'text', tagName: 'h2', content: '活動' },
        { id: 'button', type: 'button', content: '報名' },
      ],
      { onComponentsGrouped: grouped },
    )
    try {
      const button = ui.element('button')
      const title = ui.element('title')
      ui.engine.select('title')
      expect(ui.canvas.canGroupSelection?.()).toBe(true)
      ui.canvas.groupSelection?.()
      const dialog = document.querySelector<HTMLDialogElement>('.sigil-group-dialog')!
      const end = dialog.querySelector<HTMLSelectElement>('.sigil-group-end')!
      end.value = 'button'
      end.dispatchEvent(new Event('change'))
      dialog.querySelector<HTMLButtonElement>('.sigil-group-confirm')!.click()
      const group = ui.engine.getSelection()!
      expect(grouped).toHaveBeenCalledExactlyOnceWith(group)
      expect(ui.element(group).children).toHaveLength(2)
      expect(ui.element(group).firstElementChild).toBe(title)
      expect(ui.element(group).lastElementChild).toBe(button)
      expect(ui.element(group).getAttribute('data-sigil-selected')).toBe('1')
      ui.engine.select('title')
      ui.canvas.groupSelection?.()
      ui.canvas.startEditing('title')
      expect(document.querySelector('.sigil-group-dialog')).toBeNull()
      expect(ui.canvas.canGroupSelection?.()).toBe(false)
      ui.canvas.cancelEditing()
      ui.canvas.groupSelection?.()
      ui.canvas.setMode('preview')
      expect(ui.canvas.canGroupSelection?.()).toBe(false)
      expect(document.querySelector('.sigil-group-dialog')).toBeNull()
    } finally {
      ui.cleanup()
    }
  })

  it('解除容器後定位原子元件，保留最新文字、畫布元素與宿主選取通知', async () => {
    const ungrouped = vi.fn()
    const ui = await setup(
      [
        {
          id: 'card',
          type: 'section',
          tagName: 'div',
          children: [
            { id: 'title', type: 'text', content: '活動', attributes: { id: 'info' } },
            { id: 'cta', type: 'button', tagName: 'a', attributes: { href: '#info' } },
          ],
        },
        { id: 'out', type: 'text' },
      ],
      { onComponentsUngrouped: ungrouped },
    )
    try {
      ui.engine.update('title', { content: '冬季活動' })
      const title = ui.element('title'),
        cta = ui.element('cta'),
        outside = ui.element('out')
      ui.engine.select('card')
      expect(ui.canvas.canUngroupSelection?.()).toBe(true)
      ui.canvas.ungroupSelection?.()
      const dialog = document.querySelector<HTMLDialogElement>('.sigil-ungroup-dialog')!
      const confirm = Array.from(dialog.querySelectorAll('button')).find(
        (button) => button.textContent === '解除容器',
      )!
      confirm.click()
      expect(ungrouped).toHaveBeenCalledExactlyOnceWith('title', 'card')
      expect(ui.engine.getSelection()).toBe('title')
      expect(ui.element('title')).toBe(title)
      expect(ui.element('cta')).toBe(cta)
      expect(ui.element('out')).toBe(outside)
      expect(ui.element('card')).toBeNull()
      expect(ui.element('title').parentElement?.dataset.sigilId).toBe('root')
      expect(title.textContent).toBe('冬季活動')
      expect(cta.getAttribute('href')).toBe('#info')
      ui.engine.undo()
      expect(ui.engine.getSelection()).toBe('card')
      ui.canvas.ungroupSelection?.()
      ui.canvas.setMode('preview')
      expect(document.querySelector('.sigil-ungroup-dialog')).toBeNull()
      expect(ui.canvas.canUngroupSelection?.()).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('外部組成容器時保留範圍外的草稿，並在原生按鈕被包入前寫回暫存文字', async () => {
    const ui = await setup([
      { id: 'title', type: 'text', tagName: 'h2', content: '標題' },
      { id: 'cta', type: 'button', content: '報名' },
    ])
    try {
      ui.canvas.startEditing('cta')
      const field = ui.frame.querySelector<HTMLElement>('[contenteditable="true"]')!
      field.textContent = '預約名額'
      ui.engine.wrapChildren!('root', ['title'], { id: 'header', type: 'section', tagName: 'div' })
      expect(field.isConnected).toBe(true)
      expect(ui.canvas.getEditingId()).toBe('cta')
      ui.engine.wrapChildren!('root', ['cta'], { id: 'footer', type: 'section', tagName: 'div' })
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.element('footer').firstElementChild).toBe(ui.element('cta'))
      expect(ui.element('cta').textContent).toBe('預約名額')
      expect(ui.engine.getTree().children?.[1]?.children?.[0]?.content).toBe('預約名額')
    } finally {
      ui.cleanup()
    }
  })

  it('批次更新開頭文字與巢狀連結，保留連結元素、屬性及其他元件的行內草稿', async () => {
    const ui = await setup([
      {
        id: 'para',
        type: 'text',
        tagName: 'p',
        content: '現在',
        children: [
          {
            id: 'link',
            type: 'text',
            tagName: 'a',
            attributes: { href: '#signup' },
            content: '報名',
          },
        ],
      },
      { id: 'other', type: 'button', content: '回首頁' },
    ])
    try {
      const para = ui.element('para')
      const link = ui.element('link')
      ui.canvas.startEditing('other')
      const draft = ui.element('other')
      draft.textContent = '尚未套用'
      ui.engine.updateTextContents(
        new Map([
          ['para', '今天'],
          ['link', '登記'],
        ]),
      )
      expect(ui.element('para')).toBe(para)
      expect(ui.element('link')).toBe(link)
      expect(para.textContent).toBe('今天登記')
      expect(link.getAttribute('href')).toBe('#signup')
      expect(ui.element('other')).toBe(draft)
      expect(ui.canvas.getEditingId()).toBe('other')
      expect(draft.textContent).toBe('尚未套用')
      ui.engine.updateTextContents(
        new Map([
          ['other', '返回'],
          ['link', '註冊'],
        ]),
      )
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.element('other').localName).toBe('button')
      expect(ui.element('other').textContent).toBe('返回')
      expect(para.textContent).toBe('今天註冊')
    } finally {
      ui.cleanup()
    }
  })

  it('在單行 textbox 內修改按鈕文字，完成一次可復原，還原原生按鈕及屬性', async () => {
    const attrs = {
      type: 'button',
      'aria-label': '報名活動',
      enterkeyhint: 'go',
      role: 'button',
      contenteditable: 'false',
    }
    const ui = await setup([
      { id: 'cta', type: 'button', name: '報名', content: '報名', attributes: attrs },
    ])
    try {
      const original = ui.element('cta')
      ui.engine.select('cta')
      ui.edit.click()
      const surface = ui.element('cta')
      expect(surface.localName).toBe('span')
      expect(surface.dataset.sigilSelected).toBe('1')
      expect(surface.getAttribute('role')).toBe('textbox')
      expect(surface.getAttribute('aria-label')).toBe('報名活動')
      expect(surface.getAttribute('aria-multiline')).toBe('false')
      expect(surface.getAttribute('enterkeyhint')).toBe('done')
      surface.textContent = '登記 2'
      ui.done.click()
      expect(ui.element('cta')).toBe(original)
      expect(ui.element('cta').textContent).toBe('登記 2')
      for (const [key, value] of Object.entries(attrs))
        expect(original.getAttribute(key)).toBe(value)
      expect(document.activeElement).toBe(ui.edit)
      ui.engine.undo()
      expect(ui.element('cta').textContent).toBe('報名')
      expect(ui.engine.canUndo()).toBe(false)
      ui.edit.click()
      ui.done.click()
      expect(ui.element('cta').localName).toBe('button')
      expect(ui.engine.canUndo()).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('在原生按鈕前插入與排序時保留輸入焦點，完成後每一步都能個別復原', async () => {
    const ui = await setup([
      { id: 'cta', type: 'button', content: '舊文字' },
      { id: 'next', type: 'section' },
    ])
    try {
      ui.canvas.startEditing('cta')
      const draft = ui.element('cta')
      draft.textContent = '進行中'
      ui.engine.insert('root', { id: 'new', type: 'text', content: '新' }, 0)
      ui.engine.move('next', 'root', 1)
      expect(ui.frame.activeElement).toBe(draft)
      expect(ui.canvas.getEditingId()).toBe('cta')
      expect(ui.element('cta')).toBe(draft)
      const order = () =>
        Array.from(ui.element('root').children).map((el) => (el as HTMLElement).dataset.sigilId)
      expect(order()).toEqual(['new', 'next', 'cta'])
      ui.done.click()
      expect(ui.element('cta').textContent).toBe('進行中')
      ui.engine.undo()
      expect(ui.element('cta').textContent).toBe('舊文字')
      expect(order()).toEqual(['new', 'next', 'cta'])
      ui.engine.undo()
      expect(order()).toEqual(['new', 'cta', 'next'])
      ui.engine.undo()
      expect(order()).toEqual(['cta', 'next'])
      expect(ui.engine.canUndo()).toBe(false)
    } finally {
      ui.cleanup()
    }
  })

  it('帶 href 的葉連結可編輯，取消與失焦各自保留目標、屬性和焦點', async () => {
    const attrs = { href: '/report', target: '_blank', role: 'link', 'aria-multiline': 'true' }
    const ui = await setup([
      {
        id: 'link',
        type: 'section',
        tagName: 'a',
        name: '活動連結',
        content: '閱讀',
        attributes: attrs,
      },
    ])
    try {
      ui.engine.select('link')
      ui.edit.click()
      const input = ui.element('link')
      expect(input.getAttribute('aria-label')).toBe('活動連結')
      input.textContent = '草稿'
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      )
      expect(document.activeElement).toBe(ui.done)
      input.dispatchEvent(new Event('blur'))
      ui.cancel.focus()
      await new Promise((r) => setTimeout(r, 5))
      expect(ui.canvas.getEditingId()).toBe('link')
      ui.cancel.click()
      expect(document.activeElement).toBe(ui.edit)
      expect(ui.engine.canUndo()).toBe(false)
      expect(ui.element('link').textContent).toBe('閱讀')
      expect(ui.element('link').hasAttribute('aria-label')).toBe(false)
      for (const [key, value] of Object.entries(attrs))
        expect(ui.element('link').getAttribute(key)).toBe(value)
      ui.edit.click()
      ui.element('link').textContent = '新活動'
      ui.inspector.focus()
      ui.element('link').dispatchEvent(new Event('blur'))
      await vi.waitFor(() => expect(ui.canvas.getEditingId()).toBeNull())
      expect(ui.engine.getTree().children?.[0]?.content).toBe('新活動')
      expect(document.activeElement).toBe(ui.inspector)
    } finally {
      ui.cleanup()
    }
  })

  it('組字期間保留草稿並暫停完成及取消，再選其他元件會保留新的選取', async () => {
    const ui = await setup([
      { id: 'label', type: 'text', content: '舊' },
      { id: 'other', type: 'section' },
    ])
    try {
      ui.engine.select('label')
      ui.edit.click()
      const input = ui.element('label')
      input.dispatchEvent(new Event('compositionstart'))
      input.textContent = '新'
      expect(ui.done.disabled).toBe(true)
      expect(ui.cancel.disabled).toBe(true)
      ui.cancel.click()
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(ui.canvas.getEditingId()).toBe('label')
      expect(() => ui.canvas.commitEditing({ forSave: true })).toThrow()
      input.dispatchEvent(new Event('compositionend'))
      expect(ui.done.disabled).toBe(false)
      ui.engine.select('other')
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.engine.getSelection()).toBe('other')
      expect(ui.engine.getTree().children?.[0]?.content).toBe('新')
    } finally {
      ui.cleanup()
    }
  })

  it('overlay 上快速點選兩個不同元件只切換選取，連點同一元件才開始編輯', async () => {
    const ui = await setup([
      { id: 'first', type: 'text', content: '一' },
      { id: 'second', type: 'text', content: '二' },
    ])
    try {
      const overlay =
        ui.canvas.iframe.parentElement!.querySelector<HTMLElement>('.sigil-canvas-overlay')!
      const hit = vi.spyOn(ui.frame, 'elementFromPoint')
      function click(id: string, detail: number) {
        hit.mockReturnValue(ui.element(id))
        overlay.dispatchEvent(new MouseEvent('click', { detail }))
      }
      click('first', 1)
      click('second', 2)
      overlay.dispatchEvent(new MouseEvent('dblclick', { detail: 2 }))
      expect(ui.engine.getSelection()).toBe('second')
      expect(ui.canvas.getEditingId()).toBeNull()
      click('second', 1)
      click('second', 2)
      overlay.dispatchEvent(new MouseEvent('dblclick', { detail: 2 }))
      expect(ui.canvas.getEditingId()).toBe('second')
    } finally {
      ui.cleanup()
    }
  })

  it('不得覆寫子元件、宿主管理內容或 registry 對應的 void 標籤', async () => {
    const children: ComponentNode[] = [
      { id: 'mixed', type: 'button', children: [{ id: 'child', type: 'text', content: '保留' }] },
      { id: 'managed', type: 'button', shortcode: { name: 'cta', props: {} } },
      { id: 'void', type: 'text' },
      { id: 'rich', type: 'button' },
      { id: 'leaf', type: 'button', content: '原文' },
    ]
    const ui = await setup(children, {
      rendererOptions: {
        registry: createTypeRegistry({ text: { tagName: 'input' } }),
        richTextResolver: { supports: (node) => node.id === 'rich', read: () => '<b>Rich</b>' },
      },
    })
    try {
      for (const id of ['mixed', 'managed', 'void', 'rich']) {
        ui.engine.select(id)
        expect(ui.edit.hidden).toBe(true)
        expect(ui.editLeading.hidden).toBe(true)
        ui.canvas.startEditing(id)
        expect(ui.canvas.getEditingId()).toBeNull()
      }
      ui.canvas.startEditing('leaf')
      ui.element('leaf').textContent = '草稿'
      ui.engine.insert('leaf', { id: 'inserted', type: 'section', content: '新子元件' })
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.element('leaf').contains(ui.element('inserted'))).toBe(true)
      expect(ui.engine.getTree().children?.at(-1)?.content).toBe('原文')
    } finally {
      ui.cleanup()
    }
  })

  it('混合文字、按鈕與連結可開啟開頭文字欄位，雙擊仍編輯命中的子元件', async () => {
    const onEditLeadingText = vi.fn()
    const nodes: ComponentNode[] = [
      { id: 'text', type: 'text', content: '開頭' },
      { id: 'button', type: 'button' },
      { id: 'anchor', type: 'custom', tagName: 'A' },
    ].map((node) => ({
      ...node,
      children: [{ id: node.id + '-child', type: 'text', content: '孩子' }],
    }))
    const ui = await setup(nodes, { onEditLeadingText, onEditLink: vi.fn() })
    const action = ui.editLeading
    try {
      for (const node of nodes) {
        ui.engine.select(node.id)
        expect(ui.edit.hidden).toBe(true)
        expect(action.hidden).toBe(false)
        expect(action.hasAttribute('data-primary-action')).toBe(true)
        action.click()
        expect(onEditLeadingText).toHaveBeenLastCalledWith(node.id, action)
        expect(ui.canvas.getEditingId()).toBeNull()
      }
      const host = ui.canvas.iframe.parentElement!
      const overlay = host.querySelector<HTMLElement>('.sigil-canvas-overlay')!
      const hit = vi.spyOn(ui.frame, 'elementFromPoint').mockReturnValue(ui.element('text'))
      overlay.dispatchEvent(new MouseEvent('dblclick'))
      expect(ui.canvas.getEditingId()).toBeNull()
      hit.mockReturnValue(ui.element('text-child'))
      overlay.dispatchEvent(new MouseEvent('dblclick'))
      expect(ui.canvas.getEditingId()).toBe('text-child')
      ui.canvas.cancelEditing()
      expect(onEditLeadingText).toHaveBeenCalledTimes(3)
      expect(ui.engine.getTree().children).toEqual(nodes)
    } finally {
      ui.cleanup()
    }
  })

  it('開頭文字入口依子元件與鎖定即時更新，並略過 shortcode、原生空標籤與富文字', async () => {
    const onEditLeadingText = vi.fn()
    const managed: ComponentNode[] = [
      { id: 'short', type: 'text', shortcode: { name: 'managed', props: {} } },
      { id: 'image', type: 'button', tagName: 'IMG' },
      { id: 'rich', type: 'rich-text' },
      { id: 'rendered', type: 'button' },
      { id: 'container', type: 'section' },
    ]
    const ui = await setup(
      [
        { id: 'line', type: 'text' },
        ...managed.map((node) => ({
          ...node,
          children: [{ id: node.id + '-child', type: 'text' }],
        })),
      ],
      {
        onEditLeadingText,
        richText: richTextHarness().adapter,
        rendererOptions: {
          richTextResolver: {
            supports: (node) => node.id === 'rendered',
            read: () => '由宿主管理',
          },
        },
      },
    )
    const action = ui.editLeading
    try {
      for (const node of managed) {
        ui.engine.select(node.id)
        expect(action.hidden).toBe(true)
        action.click()
      }
      ui.engine.select('line')
      expect(action.hidden).toBe(true)
      ui.engine.insert('line', { id: 'child', type: 'text' })
      expect(action.hidden).toBe(false)
      ui.engine.update('line', { locked: true })
      expect(action.disabled).toBe(true)
      action.click()
      ui.engine.update('line', { locked: false })
      expect(action.disabled).toBe(false)
      ui.engine.remove('child')
      expect(action.hidden).toBe(true)
      expect(ui.edit.hidden).toBe(false)
      expect(onEditLeadingText).not.toHaveBeenCalled()
    } finally {
      ui.cleanup()
    }
  })

  it('富文字明確完成或 adapter 請求讀取失敗，保留 session 直到重試', async () => {
    const rich = richTextHarness()
    const onEditingError = vi.fn()
    const ui = await setup(docWithRichText.root.children, {
      richText: rich.adapter,
      onEditingError,
    })
    try {
      ui.engine.select('rt1')
      ui.edit.click()
      rich.getValue.mockImplementationOnce(() => {
        throw Error('adapter read')
      })
      rich.getContext()!.requestCommit()
      expect(ui.canvas.getEditingId()).toBe('rt1')
      expect(ui.actions.querySelector('[role=status]')?.textContent).toContain('草稿已保留')
      expect(rich.destroy).not.toHaveBeenCalled()
      expect(onEditingError).toHaveBeenCalledOnce()
      ui.done.click()
      expect(ui.canvas.getEditingId()).toBeNull()
      expect(ui.engine.getTree().children?.[0]?.content).toBe('<p><em>next</em></p>')
      expect(document.activeElement).toBe(ui.edit)
      expect(rich.destroy).toHaveBeenCalledOnce()
    } finally {
      ui.cleanup()
    }
  })
})

describe('createCanvas — preview mode', () => {
  it('keeps ordered document styles in the iframe across edits, undo, mode changes and reload', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: { id: 'cover', type: 'image', className: 'workshop' },
        meta: { language: 'ar', direction: 'rtl' },
        stylesheets: [
          { id: 'theme', rules: '.workshop { object-fit: contain }' },
          { id: 'cover-layout', rules: '.workshop { object-fit: cover }' },
        ],
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const snapshot = vi.spyOn(engine, 'toJSON')
    const canvas = createCanvas(engine, host)
    const selector = 'style[data-sigil-document-style]'
    const sheets = (doc: Document) => Array.from(doc.head.querySelectorAll(selector))
    try {
      await waitIframeLoad(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      expect(frame.documentElement.lang).toBe('ar')
      expect(frame.documentElement.dir).toBe('rtl')
      const photo = () => frame.querySelector<HTMLImageElement>('[data-sigil-id=cover]')!
      const fit = () => frame.defaultView!.getComputedStyle(photo()).objectFit
      const initial = sheets(frame)
      expect(initial.map((style) => style.getAttribute('data-sigil-document-style'))).toEqual([
        'theme',
        'cover-layout',
      ])
      expect(fit()).toBe('cover')
      snapshot.mockClear()
      engine.update('cover', { style: { 'object-fit': 'fill' } })
      expect(fit()).toBe('fill')
      engine.undo()
      expect(fit()).toBe('cover')
      canvas.setDevice('mobile')
      canvas.setMode('preview')
      canvas.setMode('edit')
      canvas.iframe.dispatchEvent(new Event('load'))
      expect(sheets(frame)).toHaveLength(2)
      expect(sheets(frame)[0]).toBe(initial[0])
      expect(sheets(frame)[1]).toBe(initial[1])
      expect(fit()).toBe('cover')
      expect(snapshot).not.toHaveBeenCalled()
      expect(sheets(document)).toHaveLength(0)

      const loaded = new Promise((resolve) =>
        canvas.iframe.addEventListener('load', resolve, { once: true }),
      )
      canvas.iframe.srcdoc = '<!doctype html><html lang="en"><head></head><body></body></html>'
      await loaded
      const reloaded = canvas.iframe.contentDocument!
      expect(reloaded).not.toBe(frame)
      expect(reloaded.documentElement.lang).toBe('ar')
      expect(reloaded.documentElement.dir).toBe('rtl')
      expect(sheets(reloaded)).toHaveLength(2)
      expect(sheets(reloaded)[0]).not.toBe(initial[0])
      expect(
        reloaded.defaultView!.getComputedStyle(reloaded.querySelector('[data-sigil-id=cover]')!)
          .objectFit,
      ).toBe('cover')
      canvas.destroy()
      expect(sheets(reloaded)).toHaveLength(0)
    } finally {
      if (canvas.iframe.isConnected) canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it('從比較返回精確寬度；隱藏或選取中途被移除的元件會留在原預覽', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    const modes: string[] = []
    const canvas = createCanvas(engine, host, { onModeChange: (mode) => modes.push(mode) })
    try {
      await waitIframeLoad(canvas.iframe)
      canvas.setMode('preview')
      canvas.setViewportWidth(600)
      engine.update('r', { hiddenOn: ['mobile'] })
      expect(canvas.editComparedComponent('t1', 'mobile')).toBe(false)
      expect(canvas.editComparedComponent('t1', 'tablet', 480)).toBe(false)
      expect(canvas.editComparedComponent('t1', 'desktop', 7681)).toBe(false)
      expect(canvas.editComparedComponent('t1', 'desktop', 1024, undefined, 0)).toBe(false)
      expect(canvas.getViewportWidth()).toBe(600)
      expect(engine.getSelection()).toBeNull()
      const history = engine.getHistory()
      expect(canvas.editComparedComponent('t1', 'desktop')).toBe(true)
      expect(canvas.getViewportWidth()).toBe(1024)
      expect(engine.getHistory()).toEqual(history)
      expect(modes).toEqual(['preview', 'edit'])

      const text = canvas.iframe.contentDocument!.querySelector<HTMLElement>('[data-sigil-id=t1]')!
      canvas.startEditing('t1')
      text.dispatchEvent(new Event('compositionstart', { bubbles: true }))
      text.textContent = '尚在選字'
      expect(canvas.editComparedComponent('r', 'tablet')).toBe(false)
      expect(canvas.getEditingId()).toBe('t1')
      expect(canvas.getViewportWidth()).toBe(1024)
      expect(engine.getTree().children?.[0]?.content).toBe('hello')
      text.dispatchEvent(new Event('compositionend', { bubbles: true }))
      expect(canvas.editComparedComponent('r', 'tablet')).toBe(false)
      canvas.commitEditing({ forSave: true })
      const revised = engine.getHistory()
      expect(canvas.editComparedComponent('r', 'tablet')).toBe(true)
      expect(engine.getSelection()).toBe('r')
      expect(canvas.getViewportWidth()).toBe(768)
      expect(modes).toEqual(['preview', 'edit'])
      expect(engine.getHistory()).toEqual(revised)

      canvas.setMode('preview')
      engine.select(null)
      const unsubscribe = engine.subscribe((event) => {
        if (event.type === 'selection' && event.id === 't1') engine.remove('t1')
      })
      expect(canvas.editComparedComponent('t1', 'tablet')).toBe(false)
      unsubscribe()
      expect(canvas.getViewportWidth()).toBe(768)
      expect(modes.at(-1)).toBe('preview')
    } finally {
      canvas.destroy()
      host.remove()
    }
  })

  it('比較編輯使用指定高度，切回預覽會接續畫布原有的預覽高度', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    const canvas = createCanvas(engine, host)
    try {
      await waitIframeLoad(canvas.iframe)
      canvas.setMode('preview')
      canvas.previewSize!.set(390, 844)
      expect(canvas.editComparedComponent('t1', 'mobile', 390, undefined, 420)).toBe(true)
      expect(canvas.previewSize!.readHeight()).toBe(420)
      expect(canvas.iframe.style.height).toBe('420px')
      canvas.setMode('preview')
      expect(canvas.previewSize!.readHeight()).toBe(844)
      canvas.setMode('edit')
      expect(canvas.previewSize!.readHeight()).toBeUndefined()
    } finally {
      canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it('挑選只在預覽中生效，未確認前維持引擎選取，重載畫布會取消', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const engine = createEngine({ doc: docWithText })
    const changes = vi.fn()
    const picked = vi.fn()
    const canvas = createCanvas(engine, host, {
      onPreviewPickingChange: changes,
      onPreviewPick: picked,
    })
    try {
      await waitIframeLoad(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      const target = frame.querySelector('[data-sigil-id="t1"]')!
      const hit = frame.createElement('em')
      target.append(hit)
      Object.defineProperty(frame, 'elementFromPoint', { value: () => hit })
      const overlay = host.querySelector<HTMLElement>('.sigil-canvas-overlay')!
      engine.select('r')
      canvas.setPreviewPicking(true)
      expect(changes).not.toHaveBeenCalled()
      canvas.setMode('preview')
      canvas.setPreviewPicking(true)
      canvas.setPreviewPicking(true)
      expect(document.activeElement).toBe(overlay)
      expect(canvas.iframe.getAttribute('aria-hidden')).toBe('true')
      const toggle = host.querySelector<HTMLButtonElement>('.sigil-canvas-mode-btn')!
      expect(toggle.hasAttribute('aria-keyshortcuts')).toBe(false)
      const field = frame.createElement('input')
      target.append(field)
      field.focus()
      expect(document.activeElement).toBe(overlay)
      overlay.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse' }))
      expect(target.hasAttribute('data-sigil-preview-candidate')).toBe(true)
      expect(engine.getSelection()).toBe('r')
      expect(engine.canUndo()).toBe(false)
      engine.update('t1', { hidden: true })
      expect(target.hasAttribute('data-sigil-preview-candidate')).toBe(false)
      overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(picked).not.toHaveBeenCalled()
      canvas.iframe.dispatchEvent(new Event('load'))
      expect(canvas.getPreviewPicking()).toBe(false)
      expect(canvas.iframe.hasAttribute('aria-hidden')).toBe(false)
      expect(toggle.getAttribute('aria-keyshortcuts')).toBe('Escape')
      expect(changes.mock.calls).toEqual([[true], [false]])
      expect(engine.getSelection()).toBe('r')
      canvas.iframe.tabIndex = -1
      canvas.iframe.setAttribute('aria-hidden', 'false')
      canvas.setPreviewPicking(true)
      canvas.setPreviewPicking(false)
      expect(canvas.iframe.getAttribute('tabindex')).toBe('-1')
      expect(canvas.iframe.getAttribute('aria-hidden')).toBe('false')
    } finally {
      canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it.each([false, true])(
    '確認時先選取再返回編輯，監聽者刪除命中元件時不開啟舊設定 (%s)',
    async (remove) => {
      const host = document.createElement('div')
      document.body.append(host)
      const engine = createEngine({ doc: docWithText })
      const steps: string[] = []
      const canvas = createCanvas(engine, host, {
        onModeChange(mode) {
          steps.push(mode + '/' + engine.getSelection())
        },
        onPreviewPick(id) {
          steps.push('picked/' + id)
        },
      })
      const stop = engine.subscribe((event) => {
        if (remove && event.type === 'selection' && event.id === 't1') engine.remove('t1')
      })
      try {
        await waitIframeLoad(canvas.iframe)
        const frame = canvas.iframe.contentDocument!
        const target = frame.querySelector('[data-sigil-id="t1"]')!
        Object.defineProperty(frame, 'elementFromPoint', { value: () => target })
        const overlay = host.querySelector<HTMLElement>('.sigil-canvas-overlay')!
        canvas.setMode('preview')
        const tree = engine.getTree()
        canvas.setPreviewPicking(true)
        overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        if (remove) {
          expect(canvas.getPreviewPicking()).toBe(true)
          expect(engine.getSelection()).toBe(null)
          expect(steps).toEqual(['preview/null'])
        } else {
          expect(canvas.getPreviewPicking()).toBe(false)
          expect(engine.getTree()).toBe(tree)
          expect(engine.canUndo()).toBe(false)
          expect(steps).toEqual(['preview/null', 'edit/t1', 'picked/t1'])
        }
      } finally {
        stop()
        canvas.destroy()
        host.remove()
        engine.destroy()
      }
    },
  )

  it('applies the current locale when a loading iframe receives its head', async () => {
    const engine = createEngine({ doc })
    const host = document.createElement('div')
    document.body.append(host)
    const i18n = createI18n({ zh: {}, en: { 'canvas.empty_container': 'Drop components here' } })
    const canvas = createCanvas(engine, host, { i18n })
    try {
      await waitIframeLoad(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      frame.head.remove()
      expect(frame.head).toBeNull()
      i18n.setLocale('en')
      frame.documentElement.prepend(frame.createElement('head'))
      canvas.iframe.dispatchEvent(new Event('load'))
      expect(frame.head.textContent).toContain('content:"Drop components here"')
      expect(frame.querySelectorAll('[data-sigil-canvas-chrome]')).toHaveLength(1)
    } finally {
      canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it('runtime locale 切換更新 chrome 與空容器提示並保留狀態', async () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const i18n = createI18n({
      zh: {},
      en: {
        'canvas.title': 'Canvas',
        'canvas.edit': 'Edit mode',
        'canvas.preview': 'Preview mode',
        'canvas.empty_container': 'Drop components here',
      },
    })
    const canvas = createCanvas(engine, container, { i18n })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))
    const toggle = container.querySelector('.sigil-canvas-mode-btn') as HTMLButtonElement

    expect(canvas.iframe.title).toBe('編輯畫布')
    expect(toggle.textContent).toBe('預覽')
    canvas.setMode('preview')
    canvas.setDevice('tablet')
    const tree = engine.getTree()

    i18n.setLocale('en')

    expect(canvas.iframe.title).toBe('Canvas')
    expect(toggle.textContent).toBe('Edit mode')
    expect(toggle.getAttribute('aria-keyshortcuts')).toBe('Escape')
    expect(canvas.getDevice()).toBe('tablet')
    expect(engine.getTree()).toBe(tree)
    expect(canvas.iframe.contentDocument?.head.textContent).not.toContain('Drop components here')
    canvas.setMode('edit')
    expect(canvas.iframe.contentDocument?.head.textContent).toContain(
      'content:"Drop components here"',
    )

    canvas.destroy()
    i18n.setLocale('zh')
    expect(toggle.textContent).toBe('Preview mode')
    expect(toggle.hasAttribute('aria-keyshortcuts')).toBe(false)
    container.remove()
  })

  it('預設 edit:iframe pointerEvents none', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe } = createCanvas(engine, container)
    expect(iframe.style.pointerEvents).toBe('none')
  })

  it('setMode preview:iframe pointerEvents auto', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe, setMode } = createCanvas(engine, container)
    setMode('preview')
    expect(iframe.style.pointerEvents).toBe('auto')
  })

  it('setMode preview → edit:回到 none', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe, setMode } = createCanvas(engine, container)
    setMode('preview')
    setMode('edit')
    expect(iframe.style.pointerEvents).toBe('none')
  })

  it('宿主收到工具列與 API 的實際模式變更時，畫布已套用新模式', () => {
    const container = document.createElement('div')
    const changes: string[] = []
    const canvas = createCanvas(createEngine({ doc }), container, {
      onModeChange(mode) {
        changes.push(`${mode}/${canvas.iframe.style.pointerEvents}`)
      },
    })
    const toggle = container.querySelector<HTMLButtonElement>('.sigil-canvas-mode-btn')!
    canvas.setMode('edit')
    toggle.click()
    canvas.setMode('preview')
    canvas.setMode('edit')
    expect(changes).toEqual(['preview/auto', 'edit/none'])
    canvas.destroy()
  })

  it('預覽連結的 Escape 會先復原宿主版面，再顯示原本的選取元件', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    const changes: string[] = []
    const canvas = createCanvas(engine, host, { onModeChange: (mode) => changes.push(mode) })
    try {
      await waitIframeLoad(canvas.iframe)
      await nextCanvasFrame(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      const paragraph = frame.querySelector('[data-sigil-id="t1"]')!
      const link = frame.createElement('a')
      link.href = '#target'
      frame.body.append(link)
      for (const el of [canvas.iframe.parentElement!, canvas.iframe])
        Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
      Object.defineProperty(frame.scrollingElement ?? frame.documentElement, 'scrollHeight', {
        value: 1200,
      })
      const bounds = vi.spyOn(paragraph, 'getBoundingClientRect')
      bounds.mockReturnValue(new DOMRect(12, 48, 90, 40))
      const scroll = vi.spyOn(canvas.iframe.contentWindow!, 'scrollBy').mockImplementation(() => {
        expect(changes.at(-1)).toBe('edit')
      })
      engine.select('t1')
      canvas.setMode('preview')
      expect(scroll).not.toHaveBeenCalled()
      bounds.mockReturnValue(new DOMRect(12, 600, 90, 40))
      link.focus()
      const escape = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
      link.dispatchEvent(escape)
      expect(escape.defaultPrevented).toBe(true)
      expect(changes).toEqual(['preview', 'edit'])
      expect(engine.getSelection()).toBe('t1')
      await nextCanvasFrame(canvas.iframe)
      expect(canvas.iframe.contentDocument).toBe(frame)
      expect(frame.querySelector('[data-sigil-id="t1"]')).toBe(paragraph)
      expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 552)
      expect(document.activeElement).toBe(host.querySelector('.sigil-canvas-mode-btn'))
      expect(engine.canUndo()).toBe(false)
      bounds.mockReturnValue(new DOMRect(12, -130, 90, 160))
      canvas.setMode('preview')
      canvas.setMode('edit')
      await nextCanvasFrame(canvas.iframe)
      expect(scroll).toHaveBeenCalledTimes(1)
    } finally {
      canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it('只定位進入預覽後被版面重排移出視口的選取元件', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    let top = 48
    const canvas = createCanvas(engine, host, {
      onModeChange(mode) {
        top = mode === 'preview' ? 600 : 48
      },
    })
    try {
      await waitIframeLoad(canvas.iframe)
      await nextCanvasFrame(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      const win = frame.defaultView!
      const paragraph = frame.querySelector('[data-sigil-id="t1"]')!
      for (const el of [canvas.iframe.parentElement!, canvas.iframe])
        Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
      Object.defineProperty(frame.scrollingElement ?? frame.documentElement, 'scrollHeight', {
        value: 1200,
      })
      let scrollY = 0
      vi.spyOn(win, 'scrollY', 'get').mockImplementation(() => scrollY)
      vi.spyOn(paragraph, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(12, top - scrollY, 90, 40),
      )
      const scroll = vi
        .spyOn(win, 'scrollBy')
        .mockImplementation((options: number | ScrollToOptions, y?: number) => {
          scrollY += typeof options === 'object' ? (options.top ?? 0) : (y ?? 0)
        })
      engine.select('t1')
      canvas.setMode('preview')
      await nextCanvasFrame(canvas.iframe)
      await nextCanvasFrame(canvas.iframe)
      expect(canvas.iframe.contentDocument).toBe(frame)
      expect(frame.querySelector('[data-sigil-id="t1"]')).toBe(paragraph)
      expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 552)
      expect(paragraph.getBoundingClientRect().top).toBe(48)
      canvas.setMode('edit')
      scroll.mockClear()
      scrollY = 0
      top = 600
      canvas.setMode('preview')
      await nextCanvasFrame(canvas.iframe)
      expect(scroll).not.toHaveBeenCalled()
      canvas.setMode('edit')
      canvas.setMode('preview')
      paragraph.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
      await nextCanvasFrame(canvas.iframe)
      expect(scroll).not.toHaveBeenCalled()
    } finally {
      canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it('彈出選單、組字與元件接管的 Escape 均維持預覽，只處理所屬畫布的按鍵', async () => {
    const host = document.createElement('div')
    const other = document.createElement('button')
    document.body.append(host, other)
    const changes = vi.fn()
    const canvas = createCanvas(createEngine({ doc }), host, { onModeChange: changes })
    try {
      await waitIframeLoad(canvas.iframe)
      canvas.setMode('preview')
      changes.mockClear()
      const frame = canvas.iframe.contentDocument!
      const summary = frame.createElement('summary')
      frame.body.append(summary)
      const escape = (target: Element, init?: KeyboardEventInit) => {
        const event = new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
          ...init,
        })
        target.dispatchEvent(event)
        return event.defaultPrevented
      }
      expect(escape(other)).toBe(false)
      expect(escape(summary, { isComposing: true })).toBe(false)
      expect(escape(summary, { altKey: true })).toBe(false)
      summary.addEventListener('keydown', (event) => event.preventDefault(), { once: true })
      expect(escape(summary)).toBe(true)
      const embedded = frame.createElement('div')
      embedded.className = 'sigil-sdk'
      frame.body.append(embedded)
      embedded.append(summary)
      expect(escape(summary)).toBe(false)
      const menu = frame.createElement('div')
      menu.setAttribute('role', 'menu')
      frame.body.append(menu)
      menu.append(summary)
      expect(escape(summary)).toBe(false)
      expect(changes).not.toHaveBeenCalled()
      frame.body.append(summary)
      expect(escape(summary)).toBe(true)
      expect(changes).toHaveBeenCalledExactlyOnceWith('edit')
    } finally {
      canvas.destroy()
      host.remove()
      other.remove()
    }
  })

  it('每次進入預覽都從巢狀問答的文件設定開始，讀者開闔不改動文件', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'closed',
          type: 'container',
          tagName: 'details',
          children: [
            { id: 'question', type: 'text', tagName: 'summary', content: '外層問題' },
            {
              id: 'open',
              type: 'container',
              tagName: 'details',
              attributes: { open: '' },
              children: [
                { id: 'nested-question', type: 'text', tagName: 'summary', content: '內層問題' },
                { id: 'answer', type: 'text', content: '內層答案' },
              ],
            },
          ],
        },
      },
    })
    const container = document.createElement('div')
    document.body.append(container)
    const dirty = vi.fn()
    const canvas = createCanvas(engine, container, { onEditingDirtyChange: dirty })
    try {
      await waitIframeLoad(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      const closed = frame.querySelector('details[data-sigil-id="closed"]')!
      const open = frame.querySelector('details[data-sigil-id="open"]')!
      const unmanaged = frame.createElement('details')
      open.append(unmanaged)
      const tree = engine.getTree()

      canvas.startEditing('answer')
      expect(canvas.getEditingId()).toBe('answer')
      canvas.setMode('preview')
      expect(closed.hasAttribute('open')).toBe(false)
      expect(open.hasAttribute('open')).toBe(true)
      closed.setAttribute('open', '')
      open.removeAttribute('open')
      unmanaged.setAttribute('open', '')
      canvas.setMode('preview')
      expect(closed.hasAttribute('open')).toBe(true)
      expect(open.hasAttribute('open')).toBe(false)

      canvas.setMode('edit')
      canvas.setMode('preview')
      expect(closed.hasAttribute('open')).toBe(false)
      expect(open.hasAttribute('open')).toBe(true)
      expect(unmanaged.hasAttribute('open')).toBe(true)
      expect(engine.getTree()).toBe(tree)
      expect(engine.canUndo()).toBe(false)
      expect(dirty).not.toHaveBeenCalled()
    } finally {
      canvas.destroy()
      container.remove()
    }
  })
})

describe('createCanvas — section navigation focus', () => {
  it.each([
    { moveFocus: false, outcome: 'moves focus from the canvas to the toolbar' },
    { moveFocus: true, outcome: 'keeps focus on the next command' },
  ])('$outcome when revealing an offscreen heading', async ({ moveFocus }) => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [{ id: 'heading', type: 'text', tagName: 'h2', content: 'Workshop' }],
        },
      },
    })
    const host = document.createElement('div')
    const commandEntry = document.createElement('button')
    document.body.append(commandEntry, host)
    const canvas = createCanvas(engine, host)
    try {
      await waitIframeLoad(canvas.iframe)
      await nextCanvasFrame(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      const win = frame.defaultView!
      const heading = frame.querySelector('[data-sigil-id="heading"]')!
      const overlay = host.querySelector('.sigil-canvas-overlay')!
      const toolbar = host.querySelector('.sigil-selection-toolbar')!
      for (const el of [canvas.iframe.parentElement!, canvas.iframe])
        Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
      Object.defineProperty(frame.scrollingElement ?? frame.documentElement, 'scrollHeight', {
        value: 1200,
      })
      let scrollY = 0
      vi.spyOn(win, 'scrollY', 'get').mockImplementation(() => scrollY)
      vi.spyOn(win, 'scrollBy').mockImplementation(
        (options: number | ScrollToOptions, y?: number) => {
          scrollY += typeof options === 'object' ? (options.top ?? 0) : (y ?? 0)
        },
      )
      vi.spyOn(heading, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(12, 600 - scrollY, 90, 40),
      )
      engine.select('heading')
      canvas.revealSelectedHeading!('heading', true)
      expect(document.activeElement).toBe(overlay)
      if (moveFocus) commandEntry.focus()
      await nextCanvasFrame(canvas.iframe)
      await nextCanvasFrame(canvas.iframe)
      expect(heading.getBoundingClientRect().top).toBe(48)
      expect(document.activeElement).toBe(moveFocus ? commandEntry : toolbar)
    } finally {
      canvas.destroy()
      host.remove()
      commandEntry.remove()
      engine.destroy()
    }
  })
})

describe('createCanvas — preview fragment navigation', () => {
  async function harness(publicPageUrl?: string) {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const canvas = createCanvas(engine, container, { publicPageUrl })
    await waitIframeLoad(canvas.iframe)
    canvas.setMode('preview')
    const frame = canvas.iframe.contentDocument!
    const win = frame.defaultView!
    // Happy DOM activates links during bubbling, before the document listener runs.
    vi.spyOn(win, 'open').mockReturnValue(null)
    const link = frame.createElement('a')
    link.setAttribute('href', '#event-info')
    const label = frame.createElement('span')
    label.textContent = 'Details'
    link.appendChild(label)
    const destination = frame.createElement('a')
    destination.id = 'event-info'
    frame.body.append(link, destination)
    for (const viewport of [canvas.iframe.parentElement!, canvas.iframe])
      Object.defineProperties(viewport, {
        clientWidth: { value: 400 },
        clientHeight: { value: 320 },
      })
    const root = frame.scrollingElement ?? frame.documentElement
    Object.defineProperty(root, 'scrollHeight', { value: 1200 })
    let scrollY = 0
    vi.spyOn(win, 'scrollY', 'get').mockImplementation(() => scrollY)
    const top = (options?: ScrollToOptions | number, y = 0) =>
      typeof options === 'object' ? (options.top ?? 0) : y
    const scroll = vi.spyOn(win, 'scrollBy').mockImplementation((options, y) => {
      scrollY += top(options, y)
    })
    const scrollTop = vi.spyOn(win, 'scrollTo').mockImplementation((options, y) => {
      scrollY = top(options, y)
    })
    function place(target: Element, y: number, height = 24) {
      const bounds = () => new DOMRect(12, y - scrollY, height ? 90 : 0, height)
      vi.spyOn(target, 'getBoundingClientRect').mockImplementation(bounds)
      vi.spyOn(target, 'getClientRects').mockImplementation(
        () => [bounds()] as unknown as DOMRectList,
      )
    }
    place(destination, 240, 0)
    return {
      canvas,
      frame,
      link,
      destination,
      notice: container.querySelector<HTMLElement>('.sigil-preview-link-notice')!,
      scroll,
      scrollTop,
      place,
      click(init?: MouseEventInit) {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init })
        label.dispatchEvent(event)
        return event
      },
      destroy() {
        canvas.destroy()
        container.remove()
      },
    }
  }

  it.each([
    { attribute: 'id', detail: 1, target: '_self' },
    { attribute: 'name', detail: 0, target: '_self' },
    { attribute: 'id', detail: 0, target: '_blank' },
  ])(
    'scrolls to decoded $attribute on pointer or keyboard activation',
    async ({ attribute, detail, target }) => {
      const h = await harness()
      h.destination.removeAttribute('id')
      h.destination.setAttribute(attribute, '活動資訊')
      h.link.setAttribute('href', `#${encodeURIComponent('活動資訊')}`)
      h.link.setAttribute('target', target)

      expect(h.click({ detail }).defaultPrevented).toBe(true)
      expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, 240)
      expect(h.scrollTop).not.toHaveBeenCalled()
      h.destroy()
    },
  )

  it('empty fragments scroll to the frame top and missing targets never navigate the host', async () => {
    const h = await harness()
    h.link.setAttribute('href', '#')
    expect(h.click().defaultPrevented).toBe(true)
    expect(h.scrollTop).toHaveBeenCalledExactlyOnceWith(0, 0)
    h.link.setAttribute('href', '#missing')
    expect(h.click().defaultPrevented).toBe(true)
    expect(h.scroll).not.toHaveBeenCalled()
    expect(h.scrollTop).toHaveBeenCalledOnce()
    h.destroy()
  })

  it('malformed encoding falls back to the literal id without throwing', async () => {
    const h = await harness()
    h.destination.id = 'bad%escape'
    h.link.setAttribute('href', '#bad%escape')
    expect(h.click().defaultPrevented).toBe(true)
    expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, 240)
    h.destroy()
  })

  it('reveals linked content in closed disclosures, keeping links to their summary collapsed', async () => {
    const h = await harness()
    const group = h.frame.createElement('details')
    const question = h.frame.createElement('details')
    const summary = h.frame.createElement('summary')
    const answer = h.frame.createElement('button')
    summary.id = 'question'
    answer.id = 'answer'
    h.frame.body.append(group)
    group.append(question)
    question.append(summary, answer)
    h.place(summary, 480)
    h.place(answer, 560)
    h.link.setAttribute('href', '#question')
    h.click()
    expect(group.open).toBe(true)
    expect(question.open).toBe(false)
    expect(h.frame.defaultView!.scrollY).toBe(480)
    h.link.setAttribute('href', '#answer')
    h.click()
    expect(question.open).toBe(true)
    expect(h.frame.activeElement).toBe(answer)
    expect(h.frame.defaultView!.scrollY).toBe(560)
    h.destroy()
  })

  it('preview prefers a literal anchor and recognizes the page top after lookup', async () => {
    const h = await harness()
    const literal = h.frame.createElement('section')
    literal.id = 'a%2Fb'
    h.destination.id = 'a/b'
    h.frame.body.append(literal)
    h.place(literal, 480)
    h.link.setAttribute('href', '#a%2Fb:~:text=example')
    h.click()
    expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, 480)
    h.link.setAttribute('href', '#Top')
    h.click()
    expect(h.scrollTop).toHaveBeenCalledExactlyOnceWith(0, 0)
    literal.id = 'Top'
    h.click()
    expect(h.scroll).toHaveBeenNthCalledWith(2, 0, 480)
    expect(h.scrollTop).toHaveBeenCalledOnce()
    h.destroy()
  })

  const untouched: {
    name: string
    mode?: 'edit'
    target?: string
    download?: boolean
    event?: MouseEventInit
  }[] = [
    { name: 'edit mode', mode: 'edit' },
    { name: 'named frame', target: 'another-frame' },
    { name: 'download', download: true },
    { name: 'middle button', event: { button: 1 } },
    { name: 'control modifier', event: { ctrlKey: true } },
    { name: 'command modifier', event: { metaKey: true } },
    { name: 'shift modifier', event: { shiftKey: true } },
    { name: 'alt modifier', event: { altKey: true } },
  ]
  it.each(untouched)('leaves $name activation untouched', async (scenario) => {
    const h = await harness()
    if (scenario.mode) h.canvas.setMode(scenario.mode)
    if (scenario.target) h.link.setAttribute('target', scenario.target)
    if (scenario.download) h.link.setAttribute('download', '')
    expect(h.click(scenario.event).defaultPrevented).toBe(false)
    expect(h.scroll).not.toHaveBeenCalled()
    expect(h.scrollTop).not.toHaveBeenCalled()
    h.destroy()
  })

  it.each([
    { href: 'https://example.test/#event-info', published: 'https://example.test/#event-info' },
    {
      href: '/another-page#event-info',
      base: 'https://example.test/workshop',
      published: 'https://example.test/another-page#event-info',
    },
    { href: '/another-page#event-info' },
    { href: 'https://example.test/', target: '_blank', published: 'https://example.test/' },
  ])(
    'reviews the cross-page destination $href before opening it',
    async ({ href, base, target, published }) => {
      const h = await harness(base)
      try {
        h.link.setAttribute('href', href)
        if (target) h.link.setAttribute('target', target)
        expect(h.click().defaultPrevented).toBe(true)
        expect(h.notice.hidden).toBe(false)
        expect(h.notice.hasAttribute('data-address')).toBe(true)
        expect(
          h.notice.querySelector('.sigil-preview-link-details bdi:last-of-type')?.textContent,
        ).toBe(published ?? href)
        const open = h.notice.querySelector('a')!
        expect(open.hidden).toBe(!published)
        expect(open.getAttribute('href')).toBe(published ?? null)
        expect(open.target).toBe('_blank')
        expect(h.scroll).not.toHaveBeenCalled()
        expect(h.scrollTop).not.toHaveBeenCalled()
      } finally {
        h.destroy()
      }
    },
  )

  it('respects an already handled event', async () => {
    const h = await harness()
    h.link.addEventListener('click', (event) => event.preventDefault())
    expect(h.click().defaultPrevented).toBe(true)
    expect(h.scroll).not.toHaveBeenCalled()
    expect(h.scrollTop).not.toHaveBeenCalled()
    h.destroy()
  })

  it('releases document and load listeners when destroyed', async () => {
    const h = await harness()
    const removeDocumentListener = vi.spyOn(h.frame, 'removeEventListener')
    const removeFrameListener = vi.spyOn(h.canvas.iframe, 'removeEventListener')
    const addDocumentListener = vi.spyOn(h.frame, 'addEventListener')
    h.destroy()

    expect(removeDocumentListener).toHaveBeenCalledWith('click', expect.any(Function))
    expect(removeFrameListener).toHaveBeenCalledWith('load', expect.any(Function))
    h.canvas.iframe.dispatchEvent(new Event('load'))
    expect(addDocumentListener).not.toHaveBeenCalled()
    expect(h.click().defaultPrevented).toBe(false)
    expect(h.scroll).not.toHaveBeenCalled()
  })
})

describe('createCanvas — 觸控捲動', () => {
  function setup() {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const canvas = createCanvas(engine, container)
    const overlay = container.querySelector<HTMLElement>('.sigil-canvas-overlay')!
    vi.spyOn(canvas.iframe, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 350, 600))
    const win = canvas.iframe.contentWindow!
    let scrollY = 0
    vi.spyOn(win, 'scrollY', 'get').mockImplementation(() => scrollY)
    const scroll = vi
      .spyOn(win, 'scrollBy')
      .mockImplementation((options?: ScrollToOptions | number) => {
        if (typeof options === 'object')
          scrollY = Math.max(0, Math.min(400, scrollY + (options.top ?? 0)))
      })
    function touch(type: string, points: Array<[number, number]>): Event {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'touches', {
        value: points.map(([x, y], id) => ({ identifier: id, clientX: x, clientY: y })),
      })
      overlay.dispatchEvent(event)
      return event
    }
    function destroy() {
      canvas.destroy()
      engine.destroy()
      container.remove()
    }
    return { win, scroll, touch, destroy }
  }

  it('允許輕點，單指拖動會捲動畫布，碰到外緣的新手勢可捲動宿主', () => {
    const { win, scroll, touch, destroy } = setup()
    try {
      touch('touchstart', [[60, 480]])
      expect(touch('touchmove', [[62, 479]]).defaultPrevented).toBe(false)
      expect(scroll).not.toHaveBeenCalled()
      expect(touch('touchmove', [[60, 380]]).defaultPrevented).toBe(true)
      expect(win.scrollY).toBe(100)
      expect(touch('touchmove', [[60, 50]]).defaultPrevented).toBe(true)
      expect(win.scrollY).toBe(400)
      touch('touchend', [])
      touch('touchstart', [[60, 480]])
      expect(touch('touchmove', [[60, 350]]).defaultPrevented).toBe(false)
      expect(win.scrollY).toBe(400)
    } finally {
      destroy()
    }
  })

  it('跳過畫布外、多指及已取消的手勢', () => {
    const { scroll, touch, destroy } = setup()
    try {
      touch('touchstart', [[5, 100]])
      expect(touch('touchmove', [[50, 60]]).defaultPrevented).toBe(false)
      touch('touchstart', [[60, 180]])
      expect(
        touch('touchmove', [
          [60, 130],
          [120, 150],
        ]).defaultPrevented,
      ).toBe(false)
      expect(touch('touchmove', [[60, 100]]).defaultPrevented).toBe(false)
      touch('touchstart', [[60, 250]])
      touch('touchcancel', [])
      expect(touch('touchmove', [[60, 120]]).defaultPrevented).toBe(false)
      expect(scroll).not.toHaveBeenCalled()
    } finally {
      destroy()
    }
  })
})

describe('createCanvas — 右鍵選單', () => {
  it('回報命中節點並同步選取', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onContextMenu = vi.fn()
    const canvas = createCanvas(engine, container, { onContextMenu })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))
    const target = canvas.iframe.contentDocument?.querySelector('[data-sigil-id="t1"]') as Element
    vi.spyOn(canvas.iframe.contentDocument!, 'elementFromPoint').mockReturnValue(target)
    const overlay = container.querySelector('.sigil-canvas-overlay') as HTMLElement
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 12,
      clientY: 16,
    })

    overlay.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(engine.getSelection()).toBe('t1')
    expect(onContextMenu).toHaveBeenCalledWith('t1', 12, 16)
    canvas.destroy()
    container.remove()
  })

  it('右鍵空白會清除既有選取', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onContextMenu = vi.fn()
    const canvas = createCanvas(engine, container, { onContextMenu })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))
    vi.spyOn(canvas.iframe.contentDocument!, 'elementFromPoint').mockReturnValue(null)
    engine.select('t1')
    const overlay = container.querySelector('.sigil-canvas-overlay') as HTMLElement

    overlay.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 24 }),
    )

    expect(engine.getSelection()).toBeNull()
    expect(onContextMenu).toHaveBeenCalledWith(null, 20, 24)
    canvas.destroy()
    container.remove()
  })
})

describe('createCanvas — device', () => {
  it('預設 desktop:width 100%', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe } = createCanvas(engine, container)
    expect(iframe.style.width).toBe('100%')
  })

  it('iframe 有 title(無障礙名稱)', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe } = createCanvas(engine, container)
    expect(iframe.title).toBeTruthy()
  })

  it('setDevice tablet:width 768px', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe, setDevice } = createCanvas(engine, container)
    setDevice('tablet')
    expect(iframe.style.width).toBe('768px')
  })

  it('setDevice mobile:width 375px', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const { iframe, setDevice } = createCanvas(engine, container)
    setDevice('mobile')
    expect(iframe.style.width).toBe('375px')
  })

  it('getDevice／subscribeDevice 回報目前裝置', () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    const canvas = createCanvas(engine, container)
    const values: string[] = []
    const unsubscribe = canvas.subscribeDevice((device) => values.push(device))
    canvas.setDevice('tablet')
    canvas.setDevice('mobile')
    unsubscribe()
    canvas.setDevice('desktop')
    expect(canvas.getDevice()).toBe('desktop')
    expect(values).toEqual(['desktop', 'tablet', 'mobile'])
    canvas.destroy()
  })

  it('uses the export breakpoints for exact widths and returns to the same device preset', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    const canvas = createCanvas(engine, host)
    try {
      await waitIframeLoad(canvas.iframe)
      engine.select('t1')
      const tree = engine.getTree()
      const frame = canvas.iframe.contentDocument!
      const element = frame.querySelector('[data-sigil-id="t1"]')!
      const widths: (number | null)[] = []
      const unsubscribe = canvas.subscribeViewportWidth((width) => widths.push(width))
      for (const [width, device] of [
        [1, 'mobile'],
        [480, 'mobile'],
        [481, 'tablet'],
        [768, 'tablet'],
        [769, 'desktop'],
        [7680, 'desktop'],
      ] as const) {
        canvas.setViewportWidth(width)
        expect(canvas.getDevice()).toBe(device)
        expect(canvas.getViewportWidth()).toBe(width)
        expect(canvas.iframe.style.width).toBe(width + 'px')
      }
      canvas.setViewportWidth(7680)
      canvas.setMode('preview')
      canvas.setMode('edit')
      expect(canvas.getViewportWidth()).toBe(7680)
      canvas.setDevice('desktop')
      expect(canvas.getViewportWidth()).toBeNull()
      expect(canvas.iframe.style.width).toBe('100%')
      unsubscribe()
      canvas.setViewportWidth(320)
      expect(widths).toEqual([null, 1, 480, 481, 768, 769, 7680, null])
      expect(engine.getTree()).toBe(tree)
      expect(engine.canUndo()).toBe(false)
      expect(engine.getSelection()).toBe('t1')
      expect(frame.querySelector('[data-sigil-id="t1"]')).toBe(element)
    } finally {
      canvas.destroy()
      host.remove()
    }
  })

  it('rejects invalid widths before touching the current viewport or inline draft', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    const canvas = createCanvas(engine, host)
    try {
      await waitIframeLoad(canvas.iframe)
      canvas.setViewportWidth(600)
      canvas.startEditing('t1')
      const element = canvas.iframe.contentDocument!.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      )!
      element.textContent = 'draft'
      for (const width of [0, -1, 7681, 0.5, NaN, Infinity]) {
        expect(() => canvas.setViewportWidth(width)).toThrow(RangeError)
      }
      expect(canvas.getViewportWidth()).toBe(600)
      expect(canvas.getEditingId()).toBe('t1')
      expect(element.textContent).toBe('draft')
      expect(engine.canUndo()).toBe(false)
    } finally {
      canvas.destroy()
      host.remove()
    }
  })

  it('handles horizontal arrow keys on the custom scrollport without consuming input shortcuts', () => {
    const engine = createEngine({ doc })
    const host = document.createElement('div')
    const canvas = createCanvas(engine, host)
    const viewport = canvas.iframe.parentElement!
    const input = document.createElement('input')
    viewport.append(input)
    Object.defineProperties(viewport, { clientWidth: { value: 320 }, scrollWidth: { value: 1282 } })
    const key = (target: HTMLElement, name: string, options: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key: name,
        bubbles: true,
        cancelable: true,
        ...options,
      })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    try {
      canvas.setViewportWidth(1280)
      expect(key(viewport, 'ArrowRight')).toBe(true)
      expect(viewport.scrollLeft).toBeGreaterThan(0)
      const after = viewport.scrollLeft
      expect(key(input, 'ArrowLeft')).toBe(false)
      expect(key(viewport, 'ArrowLeft', { ctrlKey: true })).toBe(false)
      expect(key(input, 'ArrowLeft', { shiftKey: true })).toBe(false)
      expect(key(viewport, 'ArrowDown')).toBe(false)
      expect(viewport.scrollLeft).toBe(after)
      expect(key(viewport, 'ArrowLeft', { shiftKey: true })).toBe(true)
      expect(viewport.scrollLeft).toBe(0)
      canvas.setDevice('desktop')
      expect(key(viewport, 'ArrowRight')).toBe(false)
      expect(viewport.scrollLeft).toBe(0)
    } finally {
      canvas.destroy()
    }
  })

  it('切換裝置會套用對應 responsive style', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          style: { color: 'red' },
          responsiveStyles: {
            tablet: { color: 'blue' },
            mobile: { color: 'green' },
          },
        },
      },
    })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const canvas = createCanvas(engine, container)
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))
    const root = canvas.iframe.contentDocument?.querySelector('[data-sigil-id="r"]') as HTMLElement
    expect(root.style.color).toBe('red')
    canvas.setDevice('tablet')
    expect(root.style.color).toBe('blue')
    canvas.setDevice('mobile')
    expect(root.style.color).toBe('green')
    canvas.destroy()
    container.remove()
  })
})

describe('createCanvas — selection chrome', () => {
  it('從沒有 slot 的 shortcode 移出子項時補回畫布，移回時再次隱藏', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            {
              id: 'host',
              type: 'shortcode',
              shortcode: { name: 'custom', props: {} },
              children: [{ id: 'child', type: 'text', content: '正文' }],
            },
          ],
        },
      },
    })
    const mount = document.createElement('div')
    document.body.append(mount)
    const canvas = createCanvas(engine, mount)
    try {
      await waitIframeLoad(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      expect(frame.querySelector('[data-sigil-id="child"]')).toBeNull()
      engine.move('child', 'r', 0)
      expect(frame.querySelector('[data-sigil-id="r"] > :first-child')?.textContent).toBe('正文')
      engine.move('child', 'host')
      expect(frame.querySelector('[data-sigil-id="child"]')).toBeNull()
      engine.undo()
      expect(frame.querySelector('[data-sigil-id="r"] > :first-child')?.textContent).toBe('正文')
    } finally {
      canvas.destroy()
      mount.remove()
    }
  })

  it('預覽與卸載會關閉移動對話框並保留原狀', async () => {
    const engine = createEngine({ doc: docWithText })
    const mount = document.createElement('div')
    document.body.append(mount)
    const canvas = createCanvas(engine, mount)
    try {
      await waitIframeLoad(canvas.iframe)
      engine.select('t1')
      expect(canvas.canMoveSelection?.()).toBe(true)
      canvas.moveSelection?.()
      expect(document.querySelector('.sigil-move-dialog[open]')).toBeTruthy()
      canvas.setMode('preview')
      expect(document.querySelector('.sigil-move-dialog')).toBeNull()
      expect(canvas.canMoveSelection?.()).toBe(false)
      canvas.moveSelection?.()
      expect(document.querySelector('.sigil-move-dialog')).toBeNull()
      canvas.setMode('edit')
      canvas.moveSelection?.()
      expect(document.querySelector('.sigil-move-dialog[open]')).toBeTruthy()
    } finally {
      canvas.destroy()
      mount.remove()
    }
    expect(document.querySelector('.sigil-move-dialog')).toBeNull()
    expect(engine.canUndo()).toBe(false)
  })

  it('文字排版捷徑會交付選取來源，鎖定的文字與預覽不會觸發編輯', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const edit = vi.fn()
    const canvas = createCanvas(engine, container, { onEditTypography: edit })
    try {
      await waitIframeLoad(canvas.iframe)
      const button = container.querySelector<HTMLButtonElement>('[aria-label="調整文字排版"]')!
      engine.select('r')
      expect(button.hidden).toBe(true)
      engine.select('t1')
      expect(button.hidden).toBe(false)
      button.click()
      expect(edit).toHaveBeenCalledExactlyOnceWith('t1', button)
      expect(engine.canUndo()).toBe(false)
      engine.update('t1', { locked: true })
      expect(button.disabled).toBe(true)
      button.click()
      engine.update('t1', { locked: false })
      canvas.setMode('preview')
      button.click()
      expect(edit).toHaveBeenCalledOnce()
    } finally {
      canvas.destroy()
      container.remove()
      engine.destroy()
    }
  })

  it('提供下方插入操作、工具列方向鍵與可供還原焦點的按鈕，預覽或卸載會關閉選擇器', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const close = vi.fn()
    const open = vi.fn(() => close)
    const canvas = createCanvas(engine, container, { onInsertAfter: open })
    try {
      await waitIframeLoad(canvas.iframe)
      const toolbar = container.querySelector<HTMLElement>('[role="toolbar"]')!
      const button = toolbar.querySelector<HTMLButtonElement>('[aria-label="在下方新增區塊"]')!
      const parent = toolbar.querySelector<HTMLButtonElement>('[aria-label="選取父層"]')!
      engine.select('r')
      expect(button.hidden).toBe(true)
      engine.select('t1')
      expect(button.hidden).toBe(false)
      expect(button.textContent).toBe('在下方新增區塊')
      parent.focus()
      parent.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
      expect(document.activeElement).toBe(button)
      button.click()
      expect(open).toHaveBeenCalledExactlyOnceWith('t1', button)
      canvas.setMode('preview')
      expect(close).toHaveBeenCalledOnce()
      button.click()
      expect(open).toHaveBeenCalledOnce()
      canvas.setMode('edit')
      engine.update('r', { locked: true })
      expect(button.disabled).toBe(true)
      engine.update('r', { locked: false })
      engine.update('t1', { locked: true })
      expect(button.disabled).toBe(false)
      button.click()
      expect(open).toHaveBeenCalledTimes(2)
    } finally {
      canvas.destroy()
      container.remove()
    }
    expect(close).toHaveBeenCalledTimes(2)
  })

  it('顯示單一可選插入位置入口，可從根容器進入並保留原觸發按鈕；預覽、鎖定及過期狀態不可進入', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const legacy = vi.fn(),
      close = vi.fn(),
      open = vi.fn<NonNullable<CanvasOptions['onInsertBlock']>>(() => close)
    const i18n = createI18n({ zh: {}, en: { 'canvas.insert_block': 'Add block here' } }, 'zh')
    const canvas = createCanvas(engine, container, {
      onInsertAfter: legacy,
      onInsertBlock: open,
      i18n,
    })
    try {
      await waitIframeLoad(canvas.iframe)
      engine.select('r')
      const button = container.querySelector<HTMLButtonElement>('[aria-label="在此新增區塊"]')!
      expect(button.hidden).toBe(false)
      expect(container.querySelector('[aria-label="在下方新增區塊"]')).toBeNull()
      expect(container.querySelector('[data-canvas-insert]')).toBeNull()
      button.click()
      expect(open).toHaveBeenCalledExactlyOnceWith('r', button)
      engine.select('t1')
      i18n.setLocale('en')
      expect(button.textContent).toBe('Add block here')
      container.setAttribute('inert', '')
      button.click()
      expect(open).toHaveBeenCalledOnce()
      container.removeAttribute('inert')
      engine.update('r', { locked: true })
      expect(button.hidden || button.disabled).toBe(true)
      button.click()
      expect(open).toHaveBeenCalledOnce()
      engine.update('r', { locked: false })
      open.mockImplementation(() => {
        canvas.setMode('preview')
        return close
      })
      button.click()
      expect(open).toHaveBeenCalledTimes(2)
      expect(close).toHaveBeenCalledTimes(2)
      expect(legacy).not.toHaveBeenCalled()
      expect(engine.getTree().children).toEqual(docWithText.root.children)
    } finally {
      canvas.destroy()
      container.remove()
      engine.destroy()
    }
    expect(close).toHaveBeenCalledTimes(2)
  })

  it('從插入線選取目標時重新檢查文件，切換預覽時關閉剛開啟的區塊庫', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    document.body.append(host)
    const close = vi.fn()
    const open = vi.fn<NonNullable<CanvasOptions['onInsertAt']>>(() => {
      canvas.setMode('preview')
      return close
    })
    const canvas = createCanvas(engine, host, { onInsertAt: open })
    try {
      await waitIframeLoad(canvas.iframe)
      await nextCanvasFrame(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      for (const el of [canvas.iframe.parentElement!, canvas.iframe]) {
        Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
      }
      const overlay = host.querySelector('.sigil-canvas-overlay')!
      const button = host.querySelector<HTMLButtonElement>('[data-canvas-insert]')!
      async function hoverBefore() {
        const text = frame.querySelector('[data-sigil-id="t1"]')!
        vi.spyOn(text, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 40, 160, 36))
        vi.spyOn(frame, 'elementFromPoint').mockReturnValue(text)
        overlay.dispatchEvent(new PointerEvent('pointermove', { clientX: 32, clientY: 41 }))
        await vi.waitFor(() => {
          expect(button.hidden).toBe(false)
          expect(button.dataset.position).toBe('before')
        })
      }

      await hoverBefore()
      const stop = engine.subscribe((event) => {
        if (event.type === 'selection' && event.id === 't1') engine.update('r', { locked: true })
      })
      button.click()
      expect(open).not.toHaveBeenCalled()
      expect(engine.getSelection()).toBe('t1')
      expect(engine.getTree().locked).toBe(true)
      await vi.waitFor(() => expect(button.hidden).toBe(true))
      stop()
      engine.update('r', { locked: false })
      await hoverBefore()
      button.click()
      expect(open).toHaveBeenCalledExactlyOnceWith('t1', button, 'before')
      expect(close).toHaveBeenCalledOnce()
      expect(button.hidden).toBe(true)
    } finally {
      canvas.destroy()
      host.remove()
      engine.destroy()
    }
  })

  it('不提供在宿主富文字 resolver 管理的根容器內插入的入口', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const open = vi.fn()
    const canvas = createCanvas(engine, container, {
      onInsertBlock: open,
      rendererOptions: { richTextResolver: { supports: (n) => n.id === 'r', read: () => '' } },
    })
    try {
      await waitIframeLoad(canvas.iframe)
      engine.select('r')
      const button = container.querySelector<HTMLButtonElement>('[aria-label="在此新增區塊"]')!
      expect(button.hidden).toBe(true)
      button.click()
      expect(open).not.toHaveBeenCalled()
    } finally {
      canvas.destroy()
      container.remove()
      engine.destroy()
    }
  })

  it('只在要求顯示視口外的選取元件時捲動畫布', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const canvas = createCanvas(engine, container)
    try {
      await waitIframeLoad(canvas.iframe)
      const title = canvas.iframe.contentDocument!.querySelector('[data-sigil-id="t1"]')!
      const bounds = vi.spyOn(title, 'getBoundingClientRect')
      const scroll = vi.spyOn(canvas.iframe.contentWindow!, 'scrollBy').mockImplementation(() => {})
      for (const el of [canvas.iframe.parentElement!, canvas.iframe])
        Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
      Object.defineProperty(
        title.ownerDocument.scrollingElement ?? title.ownerDocument.documentElement,
        'scrollHeight',
        { value: 1200 },
      )
      bounds.mockReturnValue(new DOMRect(12, 600, 90, 40))
      engine.select('t1')
      expect(scroll).not.toHaveBeenCalled()
      expect(
        container.querySelector<HTMLButtonElement>('[aria-label="在下方新增區塊"]')!.hidden,
      ).toBe(true)
      canvas.revealSelection!()
      expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 552)
      bounds.mockReturnValue(new DOMRect(12, 48, 90, 40))
      canvas.revealSelection!()
      expect(scroll).toHaveBeenCalledOnce()
    } finally {
      canvas.destroy()
      container.remove()
    }
  })

  it('獨立畫布採用宿主提供的命令條件，編輯或離開視口時隱藏工具列', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const duplicate = vi.fn()
    const canDuplicate = vi.fn(() => false)
    const registry = createCommandRegistry([
      { id: 'duplicate', run: duplicate, when: canDuplicate },
    ])
    const canvas = createCanvas(engine, container, {
      selectionCommands: {
        registry,
        context: () => ({
          engine,
          getDoc: () => engine.toJSON(),
          clipboard: { get: () => null, set: () => {} },
        }),
      },
    })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))
    const frame = canvas.iframe.contentDocument!
    const title = frame.querySelector('[data-sigil-id="t1"]')!
    const bounds = vi
      .spyOn(title, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(25, 60, 90, 20))
    for (const el of [canvas.iframe.parentElement!, canvas.iframe]) {
      Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
    }
    const toolbar = container.querySelector<HTMLElement>('[role="toolbar"]')!
    const button = toolbar.querySelector<HTMLButtonElement>('[aria-label="複製元件"]')!
    const paint = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    engine.select('t1')
    await paint()
    expect(toolbar.hidden).toBe(false)
    expect(button.disabled).toBe(true)
    button.click()
    expect(duplicate).not.toHaveBeenCalled()
    canDuplicate.mockReturnValue(true)
    engine.select('t1')
    button.click()
    expect(duplicate).toHaveBeenCalledOnce()
    bounds.mockReturnValue(new DOMRect(25, -90, 90, 20))
    frame.dispatchEvent(new Event('scroll'))
    await paint()
    expect(toolbar.hidden).toBe(true)
    bounds.mockReturnValue(new DOMRect(25, 60, 90, 20))
    frame.dispatchEvent(new Event('scroll'))
    await paint()
    expect(toolbar.hidden).toBe(false)
    canvas.startEditing('t1')
    expect(toolbar.hidden).toBe(true)
    canvas.commitEditing()
    await paint()
    expect(toolbar.hidden).toBe(false)
    canvas.setMode('preview')
    expect(toolbar.hidden).toBe(true)
    canvas.destroy()
    expect(toolbar.isConnected).toBe(false)
    container.remove()
  })

  it('mounts docked actions in the host slot and removes only its own controls on teardown', async () => {
    const engine = createEngine({ doc: docWithText })
    const host = document.createElement('div')
    const slot = document.createElement('aside')
    const existing = document.createElement('span')
    slot.append(existing)
    document.body.append(host, slot)
    const canvas = createCanvas(engine, host, { selectionToolbarContainer: slot })
    try {
      await waitIframeLoad(canvas.iframe)
      const bar = slot.querySelector<HTMLElement>('[role="toolbar"]')!
      expect(host.querySelector('[role="toolbar"]')).toBeNull()
      expect(bar.hidden).toBe(true)
      engine.select('t1')
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      expect(bar.hidden).toBe(false)
      bar.focus()
      bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
      expect(document.activeElement?.getAttribute('aria-label')).toBe('刪除元件')
      canvas.startEditing('t1')
      expect(bar.hidden).toBe(true)
      canvas.cancelEditing()
      canvas.setMode('preview')
      expect(bar.hidden).toBe(true)
      expect(engine.canUndo()).toBe(false)
    } finally {
      canvas.destroy()
      expect(Array.from(slot.children)).toEqual([existing])
      slot.remove()
      host.remove()
      engine.destroy()
    }
  })

  it('在畫布標記選取文字，重新命名後更新工具列名稱', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    // 給 srcdoc 一點時間 mount
    await new Promise((r) => setTimeout(r, 30))
    engine.select('t1')
    await new Promise((r) => setTimeout(r, 0))
    const d = iframe.contentDocument
    const el = d?.querySelector('[data-sigil-id="t1"]')
    expect(el?.getAttribute('data-sigil-selected')).toBe('1')
    const badge = container.querySelector('[data-sigil-type-badge]') as HTMLElement
    expect(badge).toBeTruthy()
    expect(badge.textContent).toBe('hello')
    engine.update('t1', { name: '標題' })
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => requestAnimationFrame(() => r(undefined)))
    expect(badge.textContent).toBe('標題')
    destroy()
    container.remove()
  })

  it('選取 image 顯示名稱，工具列位於文件之外', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            {
              id: 'img1',
              type: 'image',
              tagName: 'img',
              attributes: { src: 'https://example.com/a.png', alt: '版畫封面' },
            },
          ],
        },
      },
    })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))
    engine.select('img1')
    await new Promise((r) => setTimeout(r, 0))
    const d = iframe.contentDocument
    const el = d?.querySelector('[data-sigil-id="img1"]')
    expect(el?.tagName.toLowerCase()).toBe('img')
    expect(el?.getAttribute('data-sigil-selected')).toBe('1')
    const badge = container.querySelector('[data-sigil-type-badge]') as HTMLElement
    expect(badge.textContent).toBe('版畫封面')
    expect(container.querySelector<HTMLButtonElement>('[aria-label="更換圖片"]')!.hidden).toBe(true)
    destroy()
    container.remove()
  })

  it('雙擊圖片與畫布按鈕共用換圖操作，鎖定或預覽時不得操作', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: { id: 'root', type: 'section', children: [{ id: 'photo', type: 'image' }] },
      },
    })
    const container = document.createElement('div')
    document.body.append(container)
    const close = vi.fn()
    const open = vi.fn(() => close)
    const canvas = createCanvas(engine, container, { onReplaceImage: open })
    try {
      const frame = canvas.iframe
      await waitIframeLoad(frame)
      await vi.waitFor(() => expect(frame.contentDocument?.querySelector('img')).toBeTruthy())
      const doc = frame.contentDocument!
      vi.spyOn(doc, 'elementFromPoint').mockReturnValue(doc.querySelector('img'))
      const overlay = container.querySelector<HTMLElement>('.sigil-canvas-overlay')!
      const button = container.querySelector<HTMLButtonElement>('[aria-label="更換圖片"]')!
      overlay.dispatchEvent(new MouseEvent('dblclick'))
      expect(engine.getSelection()).toBe('photo')
      expect(open).toHaveBeenCalledExactlyOnceWith('photo', button)
      engine.update('photo', { locked: true })
      expect(close).toHaveBeenCalledOnce()
      expect(button.disabled).toBe(true)
      overlay.dispatchEvent(new MouseEvent('dblclick'))
      expect(open).toHaveBeenCalledTimes(1)

      engine.update('photo', { locked: false })
      button.click()
      expect(open).toHaveBeenCalledTimes(2)
      canvas.setMode('preview')
      expect(close).toHaveBeenCalledTimes(2)
      overlay.dispatchEvent(new MouseEvent('dblclick'))
      button.click()
      expect(open).toHaveBeenCalledTimes(2)
      canvas.setMode('edit')
      engine.select('root')
      expect(button.hidden).toBe(true)
    } finally {
      canvas.destroy()
      container.remove()
    }
  })

  it.each([true, false])(
    '依當前畫布裝置與圖片來源路由換圖，支援獨立手機回呼 %s',
    async (supportsMobile) => {
      const engine = createEngine({
        doc: {
          version: 1,
          root: { id: 'page', type: 'section', children: [{ id: 'photo', type: 'image' }] },
        },
      })
      const phone = 'data:image/png;base64,YWJj'
      setMobileImageSource(engine, 'photo', phone)
      const source = engine.getTree().children![0]!.children![0]!
      const closeDefault = vi.fn(),
        closeMobile = vi.fn()
      const replace = vi.fn(() => closeDefault),
        replaceMobile = vi.fn(() => closeMobile)
      const host = document.createElement('div')
      document.body.append(host)
      const i18n = createI18n({
        zh: { 'canvas.replace_image': '更換圖片', 'image.mobile_change': '更換手機圖片' },
        en: {
          'canvas.replace_image': 'Replace image',
          'image.mobile_change': 'Change mobile image',
        },
      })
      const canvas = createCanvas(engine, host, {
        i18n,
        onReplaceImage: replace,
        ...(supportsMobile && { onReplaceMobileImage: replaceMobile }),
      })
      try {
        await waitIframeLoad(canvas.iframe)
        const doc = canvas.iframe.contentDocument!
        await vi.waitFor(() => expect(doc.querySelector('img')).toBeTruthy())
        vi.spyOn(doc, 'elementFromPoint').mockReturnValue(doc.querySelector('img'))
        const overlay = host.querySelector<HTMLElement>('.sigil-canvas-overlay')!
        const button = host.querySelector<HTMLButtonElement>('[data-image-action="replace"]')!
        const activate = () => overlay.dispatchEvent(new MouseEvent('dblclick'))
        activate()
        expect(replace).toHaveBeenCalledExactlyOnceWith('photo', button)
        canvas.setDevice('mobile')
        expect(button.getAttribute('aria-label')).toBe(supportsMobile ? '更換手機圖片' : '更換圖片')
        i18n.setLocale('en')
        expect(button.title).toBe(supportsMobile ? 'Change mobile image' : 'Replace image')
        button.click()
        if (!supportsMobile) {
          expect(replace).toHaveBeenCalledTimes(2)
          expect(replaceMobile).not.toHaveBeenCalled()
          return
        }
        expect(closeDefault).toHaveBeenCalledOnce()
        expect(replaceMobile).toHaveBeenCalledExactlyOnceWith('photo', button)
        engine.update(source.id, { locked: true })
        expect(closeMobile).toHaveBeenCalledOnce()
        expect(button.disabled).toBe(true)
        activate()
        expect(replaceMobile).toHaveBeenCalledTimes(1)
        expect(replace).toHaveBeenCalledTimes(1)
        engine.update(source.id, { locked: false })
        activate()
        expect(replaceMobile).toHaveBeenCalledTimes(2)
        canvas.setDevice('tablet')
        expect(closeMobile).toHaveBeenCalledTimes(2)
        expect(button.getAttribute('aria-label')).toBe('Replace image')
        canvas.setDevice('mobile')
        activate()
        expect(replaceMobile).toHaveBeenCalledTimes(3)
        removeMobileImageSource(engine, 'photo')
        expect(closeMobile).toHaveBeenCalledTimes(3)
        expect(button.getAttribute('aria-label')).toBe('Replace image')
        activate()
        expect(replace).toHaveBeenCalledTimes(2)
        engine.select('page')
        expect(button.hidden).toBe(true)
      } finally {
        canvas.destroy()
        host.remove()
      }
    },
  )

  it('由宿主接管的圖片雙擊後開啟富文字編輯，非 img 元件不顯示換圖按鈕', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            { id: 'managed', type: 'image' },
            { id: 'custom', type: 'image', tagName: 'div' },
          ],
        },
      },
    })
    const container = document.createElement('div')
    document.body.append(container)
    const { adapter, focus } = richTextHarness()
    adapter.resolver.supports = (node) => node.id === 'managed'
    const onReplaceImage = vi.fn()
    const canvas = createCanvas(engine, container, { richText: adapter, onReplaceImage })
    try {
      await waitIframeLoad(canvas.iframe)
      const doc = canvas.iframe.contentDocument!
      await vi.waitFor(() => expect(doc.querySelector('[data-sigil-id="managed"]')).toBeTruthy())
      const hit = vi.spyOn(doc, 'elementFromPoint')
      const overlay = container.querySelector<HTMLElement>('.sigil-canvas-overlay')!
      const button = container.querySelector<HTMLButtonElement>('[aria-label="更換圖片"]')!
      for (const id of ['custom', 'managed']) {
        engine.select(id)
        expect(button.hidden).toBe(true)
        hit.mockReturnValue(doc.querySelector('[data-sigil-id="' + id + '"]'))
        overlay.dispatchEvent(new MouseEvent('dblclick'))
      }
      expect(focus).toHaveBeenCalledOnce()
      expect(canvas.getEditingId()).toBe('managed')
      expect(onReplaceImage).not.toHaveBeenCalled()
    } finally {
      canvas.destroy()
      container.remove()
    }
  })

  it('取消選取清除標記與 badge', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))
    engine.select('t1')
    engine.select(null)
    await new Promise((r) => setTimeout(r, 0))
    const d = iframe.contentDocument
    expect(d?.querySelector('[data-sigil-selected]')).toBeNull()
    expect(container.querySelector<HTMLElement>('[role="toolbar"]')?.hidden).toBe(true)
    destroy()
    container.remove()
  })

  it('inject 含 hover／selected 樣式', async () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))
    const css = iframe.contentDocument?.head.querySelector('style')?.textContent ?? ''
    expect(css).toContain('data-sigil-selected')
    expect(css).toContain('data-sigil-hover')
    expect(css).not.toContain('::after')
    destroy()
    container.remove()
  })
})

describe('createCanvas — inline 文字編輯', () => {
  it('locked content cannot be edited and locking an active node discards its draft', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const dirty = vi.fn()
    const canvas = createCanvas(engine, container, { onEditingDirtyChange: dirty })
    try {
      await waitIframeLoad(canvas.iframe)
      canvas.startEditing('t1')
      const frame = canvas.iframe.contentDocument!
      const title = frame.querySelector<HTMLElement>('[data-sigil-id="t1"]')!
      title.textContent = 'temporary'
      title.dispatchEvent(new Event('input', { bubbles: true }))
      expect(dirty).toHaveBeenLastCalledWith(true)
      engine.update('t1', { locked: true })
      expect(dirty).toHaveBeenLastCalledWith(false)
      canvas.startEditing('t1')
      expect(canvas.getEditingId()).toBeNull()
      expect(frame.querySelector('[data-sigil-id="t1"]')?.textContent).toBe('hello')
      expect(engine.getTree().children?.[0]?.content).toBe('hello')
    } finally {
      canvas.destroy()
      container.remove()
    }
  })

  it('startEditing text 節點 → contenteditable + iframe pointerEvents auto', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, startEditing, getEditingId, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))

    startEditing('t1')
    await new Promise((r) => setTimeout(r, 0))

    expect(getEditingId()).toBe('t1')
    const el = iframe.contentDocument?.querySelector('[data-sigil-id="t1"]') as HTMLElement
    expect(el.getAttribute('contenteditable')).toBe('true')
    // 進入編輯：iframe 開放 pointer、overlay 隱藏
    expect(iframe.style.pointerEvents).toBe('auto')
    destroy()
    container.remove()
  })

  it('改標題格式時保留輸入中的文字與選取，預覽跟著復原、重做', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.append(container)
    const canvas = createCanvas(engine, container)
    try {
      await waitIframeLoad(canvas.iframe)
      const frame = canvas.iframe.contentDocument!
      const title = () => frame.querySelector<HTMLElement>('[data-sigil-id="t1"]')!
      canvas.startEditing('t1')
      title().textContent = '春季講座'
      engine.update('t1', { tagName: 'h2' })
      expect(canvas.getEditingId()).toBeNull()
      expect(engine.getSelection()).toBe('t1')
      expect(title().tagName).toBe('H2')
      expect(title().textContent).toBe('春季講座')
      expect(title().getAttribute('contenteditable')).toBeNull()
      expect(title().getAttribute('data-sigil-selected')).toBe('1')
      expect(engine.getTree().children?.[0]?.content).toBe('春季講座')
      canvas.setMode('preview')
      engine.update('t1', { tagName: 'h3' })
      expect(title().tagName).toBe('H3')
      engine.undo()
      expect(title().tagName).toBe('H2')
      engine.redo()
      expect(title().tagName).toBe('H3')
      expect(container.querySelector<HTMLElement>('[role="toolbar"]')?.hidden).toBe(true)
      engine.update('t1', { locked: true })
      engine.update('t1', { tagName: 'p' })
      expect(title().tagName).toBe('H3')
    } finally {
      canvas.destroy()
      container.remove()
    }
  })

  it('commitEditing → 寫回 content', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, startEditing, commitEditing, getEditingId, destroy } = createCanvas(
      engine,
      container,
    )
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))

    startEditing('t1')
    await new Promise((r) => setTimeout(r, 0))
    // 模擬使用者改字（直接改 DOM，因 blur 才寫回）
    const el = iframe.contentDocument?.querySelector('[data-sigil-id="t1"]') as HTMLElement
    el.textContent = 'world'
    commitEditing()
    await new Promise((r) => setTimeout(r, 0))

    expect(getEditingId()).toBeNull()
    expect(engine.getTree().children?.[0]?.content).toBe('world')
    // 退出後 contenteditable 移除、pointer 復原
    expect(el.getAttribute('contenteditable')).toBeNull()
    expect(iframe.style.pointerEvents).toBe('none')
    destroy()
    container.remove()
  })

  it('cancelEditing → 不寫回', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, startEditing, cancelEditing, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))

    startEditing('t1')
    await new Promise((r) => setTimeout(r, 0))
    const el = iframe.contentDocument?.querySelector('[data-sigil-id="t1"]') as HTMLElement
    el.textContent = 'changed'
    cancelEditing()
    await new Promise((r) => setTimeout(r, 0))

    expect(engine.getTree().children?.[0]?.content).toBe('hello')
    expect(iframe.contentDocument?.querySelector('[data-sigil-id="t1"]')?.textContent).toBe('hello')
    destroy()
    container.remove()
  })

  it('組字時保留選字鍵；一般 Enter 提交，Escape 還原畫布與模型', async () => {
    const engine = createEngine({ doc: docWithText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const canvas = createCanvas(engine, container)
    await waitIframeLoad(canvas.iframe)
    const frame = canvas.iframe.contentDocument!
    const title = () => frame.querySelector<HTMLElement>('[data-sigil-id="t1"]')!
    canvas.startEditing('t1')
    title().textContent = '春季'
    for (const options of [
      { key: 'Enter', isComposing: true },
      { key: 'Escape', isComposing: true },
      { key: 'Enter', keyCode: 229 },
    ]) {
      const key = new KeyboardEvent('keydown', { ...options, bubbles: true, cancelable: true })
      expect(title().dispatchEvent(key)).toBe(true)
      expect(canvas.getEditingId()).toBe('t1')
      expect(engine.getTree().children?.[0]?.content).toBe('hello')
    }
    title().textContent = '春季活動'
    title().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getTree().children?.[0]?.content).toBe('春季活動')
    canvas.startEditing('t1')
    title().textContent = '未送出的文字'
    title().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(canvas.getEditingId()).toBeNull()
    expect(title().textContent).toBe('春季活動')
    expect(engine.getTree().children?.[0]?.content).toBe('春季活動')
    engine.undo()
    expect(title().textContent).toBe('hello')
    canvas.destroy()
    container.remove()
  })

  it('startEditing 非 text/button 節點 → 無反應', async () => {
    const engine = createEngine({ doc })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const { iframe, startEditing, getEditingId, destroy } = createCanvas(engine, container)
    await waitIframeLoad(iframe)
    await new Promise((r) => setTimeout(r, 30))

    startEditing('r') // root section
    expect(getEditingId()).toBeNull()
    destroy()
    container.remove()
  })
})

describe('createCanvas — 富文字編輯 session', () => {
  it('啟動 adapter 並以單次 update commit，可 undo／redo', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const harness = richTextHarness()
    const canvas = createCanvas(engine, container, { richText: harness.adapter })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    canvas.startEditing('rt1')
    const context = harness.getContext()
    const element = canvas.iframe.contentDocument?.querySelector(
      '[data-sigil-id="rt1"]',
    ) as HTMLElement
    expect(context?.node.id).toBe('rt1')
    expect(context?.element).toBe(element)
    expect(context?.document).toBe(canvas.iframe.contentDocument)
    expect(context?.value).toBe('<p><strong>hello</strong></p>')
    expect(harness.focus).toHaveBeenCalledOnce()
    expect(element.getAttribute('contenteditable')).toBeNull()
    expect(canvas.iframe.style.pointerEvents).toBe('auto')

    const restoreFocus = vi.spyOn(element, 'focus')
    canvas.commitEditing()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><em>next</em></p>')
    expect(harness.getValue).toHaveBeenCalledOnce()
    expect(harness.destroy).toHaveBeenCalledOnce()
    expect(canvas.getEditingId()).toBeNull()
    expect(canvas.iframe.style.pointerEvents).toBe('none')
    expect(restoreFocus).toHaveBeenCalledOnce()
    expect(canvas.iframe.contentDocument?.activeElement).toBe(element)
    expect(element.getAttribute('tabindex')).toBe('-1')

    engine.undo()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><strong>hello</strong></p>')
    engine.redo()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><em>next</em></p>')
    canvas.destroy()
    container.remove()
  })

  it('adapter 可請求 commit 或 cancel', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const harness = richTextHarness()
    const canvas = createCanvas(engine, container, { richText: harness.adapter })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    canvas.startEditing('rt1')
    harness.getContext()?.requestCancel()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><strong>hello</strong></p>')
    expect(harness.getValue).not.toHaveBeenCalled()

    canvas.startEditing('rt1')
    harness.getContext()?.requestCommit()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><em>next</em></p>')
    expect(harness.destroy).toHaveBeenCalledTimes(2)
    canvas.destroy()
    container.remove()
  })

  it('Escape 與 destroy 取消且不寫回', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const harness = richTextHarness()
    const canvas = createCanvas(engine, container, { richText: harness.adapter })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    canvas.startEditing('rt1')
    const element = canvas.iframe.contentDocument?.querySelector(
      '[data-sigil-id="rt1"]',
    ) as HTMLElement
    element.textContent = '尚在選字'
    for (const options of [{ isComposing: true }, { keyCode: 229 }]) {
      const candidateKey = new KeyboardEvent('keydown', {
        key: 'Escape',
        ...options,
        bubbles: true,
        cancelable: true,
      })
      expect(element.dispatchEvent(candidateKey)).toBe(true)
      expect(canvas.getEditingId()).toBe('rt1')
      expect(harness.destroy).not.toHaveBeenCalled()
    }
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><strong>hello</strong></p>')
    expect(canvas.iframe.contentDocument?.activeElement?.getAttribute('data-sigil-id')).toBe('rt1')
    expect(canvas.iframe.contentDocument?.activeElement?.textContent).toBe(
      '<p><strong>hello</strong></p>',
    )

    canvas.startEditing('rt1')
    canvas.destroy()
    expect(engine.getTree().children?.[0]?.content).toBe('<p><strong>hello</strong></p>')
    expect(harness.destroy).toHaveBeenCalledTimes(2)
    container.remove()
  })

  it('模式與裝置切換前 commit', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const harness = richTextHarness()
    const canvas = createCanvas(engine, container, { richText: harness.adapter })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    canvas.startEditing('rt1')
    canvas.setMode('preview')
    expect(engine.getTree().children?.[0]?.content).toBe('<p><em>next</em></p>')
    expect(canvas.iframe.style.pointerEvents).toBe('auto')

    canvas.setMode('edit')
    harness.setValue('<p>mobile</p>')
    canvas.startEditing('rt1')
    canvas.setDevice('mobile')
    expect(engine.getTree().children?.[0]?.content).toBe('<p>mobile</p>')
    expect(canvas.getDevice()).toBe('mobile')
    expect(harness.destroy).toHaveBeenCalledTimes(2)
    canvas.destroy()
    container.remove()
  })

  it('節點移除或外部 content patch 時取消 session', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const harness = richTextHarness()
    const canvas = createCanvas(engine, container, { richText: harness.adapter })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    canvas.startEditing('rt1')
    engine.update('rt1', { content: '<p>external</p>' })
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getTree().children?.[0]?.content).toBe('<p>external</p>')

    canvas.startEditing('rt1')
    engine.remove('rt1')
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getTree().children).toEqual([])
    expect(harness.destroy).toHaveBeenCalledTimes(2)
    canvas.destroy()
    container.remove()
  })

  it('protects rich drafts from normalization and read failures, then retries in one undo step', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.append(container)
    const harness = richTextHarness()
    const normalized = '<p>normalized</p>'
    harness.setValue(normalized)
    const dirty = vi.fn()
    const canvas = createCanvas(engine, container, {
      richText: harness.adapter,
      onEditingDirtyChange: dirty,
    })
    try {
      await waitIframeLoad(canvas.iframe)
      canvas.startEditing('rt1')
      canvas.commitEditing({ forSave: true })
      expect(engine.canUndo()).toBe(false)
      canvas.startEditing('rt1')
      const element = harness.getContext()!.element
      const next = '<p><em>草稿</em></p>'
      harness.setValue(next)
      element.append(element.ownerDocument.createElement('em'))
      await vi.waitFor(() => expect(dirty).toHaveBeenLastCalledWith(true))
      expect(engine.canUndo()).toBe(false)
      const error = new Error('Editor snapshot unavailable')
      harness.getValue.mockImplementationOnce(() => {
        throw error
      })
      expect(() => canvas.commitEditing({ forSave: true })).toThrow(error)
      expect(canvas.getEditingId()).toBe('rt1')
      expect(harness.destroy).toHaveBeenCalledTimes(1)
      expect(engine.canUndo()).toBe(false)
      element.dispatchEvent(new Event('compositionstart', { bubbles: true }))
      expect(() => canvas.commitEditing({ forSave: true })).toThrow()
      const escape = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
      expect(element.dispatchEvent(escape)).toBe(true)
      element.dispatchEvent(new Event('compositionend', { bubbles: true }))
      canvas.commitEditing({ forSave: true })
      expect(dirty).toHaveBeenLastCalledWith(false)
      expect(engine.getTree().children?.[0]?.content).toBe(next)
      engine.undo()
      expect(engine.toJSON()).toEqual(docWithRichText)
      expect(engine.canUndo()).toBe(false)
    } finally {
      canvas.destroy()
      container.remove()
    }
  })

  it('start／focus／getValue／destroy 例外會復原畫布並回報', async () => {
    const engine = createEngine({ doc: docWithRichText })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const errors: unknown[] = []
    const startError = new Error('start failed')
    const startAdapter: RichTextAdapter = {
      resolver: {
        supports: (node) => node.type === 'rich-text',
        read: (node) => node.content ?? '',
      },
      start: () => {
        throw startError
      },
    }
    const canvas = createCanvas(engine, container, {
      richText: startAdapter,
      onEditingError: (error) => errors.push(error),
    })
    await waitIframeLoad(canvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    canvas.startEditing('rt1')
    expect(errors).toEqual([startError])
    expect(canvas.getEditingId()).toBeNull()
    expect(canvas.iframe.style.pointerEvents).toBe('none')
    canvas.destroy()
    container.remove()

    const focusEngine = createEngine({ doc: docWithRichText })
    const focusContainer = document.createElement('div')
    document.body.appendChild(focusContainer)
    const focusError = new Error('focus failed')
    const focusDestroy = vi.fn()
    const focusCanvas = createCanvas(focusEngine, focusContainer, {
      richText: {
        resolver: startAdapter.resolver,
        start: () => ({
          focus: () => {
            throw focusError
          },
          getValue: () => '<p>unused</p>',
          destroy: focusDestroy,
        }),
      },
      onEditingError: (error) => errors.push(error),
    })
    await waitIframeLoad(focusCanvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    focusCanvas.startEditing('rt1')
    expect(errors).toEqual([startError, focusError])
    expect(focusDestroy).toHaveBeenCalledOnce()
    expect(focusCanvas.getEditingId()).toBeNull()
    expect(focusCanvas.iframe.style.pointerEvents).toBe('none')
    focusCanvas.destroy()
    focusContainer.remove()

    const nextEngine = createEngine({ doc: docWithRichText })
    const nextContainer = document.createElement('div')
    document.body.appendChild(nextContainer)
    const getValueError = new Error('getValue failed')
    const destroyError = new Error('destroy failed')
    const destroy = vi.fn(() => {
      throw destroyError
    })
    const nextCanvas = createCanvas(nextEngine, nextContainer, {
      richText: {
        resolver: startAdapter.resolver,
        start: () => ({
          focus: () => {},
          getValue: () => {
            throw getValueError
          },
          destroy,
        }),
      },
      onEditingError: (error) => errors.push(error),
    })
    await waitIframeLoad(nextCanvas.iframe)
    await new Promise((resolve) => setTimeout(resolve, 30))

    nextCanvas.startEditing('rt1')
    nextCanvas.commitEditing()
    expect(errors).toEqual([startError, focusError, getValueError, destroyError])
    expect(destroy).toHaveBeenCalledOnce()
    expect(nextEngine.getTree().children?.[0]?.content).toBe('<p><strong>hello</strong></p>')
    expect(nextCanvas.getEditingId()).toBeNull()
    nextCanvas.destroy()
    nextContainer.remove()
  })
})
