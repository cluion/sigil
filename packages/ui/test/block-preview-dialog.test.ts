import { createI18n, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openBlockPreviewDialog } from '../src/block-preview-dialog.js'
import { createBlockPreviewFrame } from '../src/block-preview-frame.js'

vi.mock(import('../src/block-preview-frame.js'), async (importOriginal) => ({
  ...(await importOriginal()),
  createBlockPreviewFrame: vi.fn(),
}))

const frame = { setDevice: vi.fn(), setNode: vi.fn(), destroy: vi.fn() }
const cleanups: Array<() => void> = []
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(createBlockPreviewFrame).mockImplementation((mount) => {
    const iframe = mount.ownerDocument.createElement('iframe')
    mount.append(iframe)
    return {
      ...frame,
      viewport: iframe,
      getViewportWidth: () => 320,
      fitViewport: vi.fn(),
      setReadingLink: vi.fn(),
      readAnchor: () => undefined,
      followAnchor: () => false,
      readPosition: () => undefined,
      restorePosition: vi.fn(),
      destroy() {
        frame.destroy()
        iframe.remove()
      },
    }
  })
})
afterEach(() => {
  for (const close of cleanups.splice(0)) close()
})
type Options = Parameters<typeof openBlockPreviewDialog>[0]
const sample: ComponentNode = {
  id: 'card',
  type: 'section',
  children: [{ id: 'txt', type: 'text', content: 'Spring' }],
}
function mountPreview(change: Partial<Options> = {}) {
  const mount = document.createElement('main')
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const preview = vi.fn(() => sample),
    onInsert = vi.fn(() => true),
    onClose = vi.fn()
  const handle = openBlockPreviewDialog({
    mount,
    trigger,
    block: { id: 'card', label: '<b>春季課程</b>', category: '課程', preview },
    onInsert,
    onClose,
    ...change,
  })
  cleanups.push(() => {
    handle.close()
    mount.remove()
  })
  const dialog = mount.querySelector('dialog')!
  function button(name: string) {
    return [...dialog.querySelectorAll('button')].find((btn) => btn.textContent === name)!
  }
  return { mount, trigger, preview, onInsert, onClose, handle, dialog, button }
}
describe('block preview dialog', () => {
  it('filters live catalog choices without loading samples and restores focus when dismissed', () => {
    const i18n = createI18n({ zh: {}, en: {} }, 'zh')
    const block = { id: 'current', label: 'Hero', preview: vi.fn(() => sample) }
    const stale = { id: 'removed', label: 'Deleted', preview: vi.fn(() => sample) }
    const next = {
      id: 'other',
      label: '<b>Agenda</b>',
      keywords: ['timeline'],
      preview: vi.fn(() => sample),
    }
    const removed = new Set<string>()
    const h = mountPreview({
      i18n,
      block,
      browse: { results: [block, stale, next], sameNames: false },
      isCurrent: (id) => !removed.has(id),
    })
    const jump = h.button('1 / 3')
    jump.click()
    const chooser = h.dialog.querySelector('dialog')!
    expect(chooser.querySelector('b')).toBeNull()
    expect(chooser.textContent).toContain('<b>Agenda</b>')
    const search = chooser.querySelector('input')!
    search.value = 'timeline'
    search.dispatchEvent(new InputEvent('input', { bubbles: true }))
    i18n.setLocale('en')
    expect(chooser.querySelector('h3')?.textContent).toBe('Switch preview block')
    expect(chooser.querySelectorAll('[data-block-id]')).toHaveLength(1)
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
    )
    expect(chooser.open).toBe(true)
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(jump)
    expect(h.onClose).not.toHaveBeenCalled()
    h.button('Compare blocks').click()
    removed.add('removed')
    h.handle.refreshPlacement?.()
    expect(h.dialog.querySelector('[data-block-id="removed"]')).toBeNull()
    expect(stale.preview).not.toHaveBeenCalled()
    expect(next.preview).not.toHaveBeenCalled()
    expect(block.preview).toHaveBeenCalledOnce()
    h.dialog.querySelector<HTMLButtonElement>('[data-block-id="other"]')!.click()
    expect(next.preview).toHaveBeenCalledOnce()
    expect(h.dialog.querySelectorAll('iframe')).toHaveLength(2)
    expect(h.onInsert).not.toHaveBeenCalled()
    jump.click()
    h.dialog.querySelector<HTMLButtonElement>('[data-block-id="other"]')!.click()
    expect(h.dialog.querySelectorAll('iframe')).toHaveLength(1)
    expect(h.button('Compare blocks').getAttribute('aria-pressed')).toBe('false')
    jump.click()
    h.handle.close()
    expect(h.mount.querySelector('dialog')).toBeNull()
    expect(h.onClose).toHaveBeenCalledOnce()
  })

  it('keeps duplicate labels stable and returns to navigation if all comparisons disappear', () => {
    const block = { id: 'spring', label: '海報', preview: () => sample }
    const summer = { ...block, id: 'summer' }
    const fall = { ...block, id: 'fall' }
    let available = true
    const h = mountPreview({
      block,
      browse: { results: [block, summer, fall], sameNames: false },
      isCurrent: (id) => id === block.id || available,
    })
    const jump = h.button('1 / 3')
    h.button('對照區塊').click()
    const search = h.dialog.querySelector<HTMLInputElement>('dialog input')!
    search.value = 'fall'
    search.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(h.dialog.querySelector('[data-block-id="fall"]')?.textContent).toContain('海報 · 3')
    available = false
    h.handle.refreshPlacement?.()
    expect(h.dialog.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(jump)
    expect(h.dialog.querySelector('.sigil-block-preview-label strong')?.textContent).toBe(
      '海報 · 1',
    )
    expect(block.label).toBe('海報')
    expect(h.onInsert).not.toHaveBeenCalled()
  })

  it('keeps edited copy on both sides when block factories generate fresh node IDs', () => {
    let serial = 0
    const hero = {
      id: 'hero',
      label: '主視覺',
      editableCopy: true,
      preview: () => ({
        ...sample,
        children: [{ id: 'text-' + ++serial, type: 'text', content: 'Spring' }],
      }),
    }
    const other = { id: 'other', label: '活動流程', preview: () => sample }
    const h = mountPreview({ block: hero, browse: { results: [hero, other], sameNames: false } })
    h.button('編輯插入文案').click()
    const field = h.dialog.querySelector('textarea')!
    field.value = 'Autumn'
    field.dispatchEvent(new InputEvent('input', { bubbles: true }))
    h.button('1 / 2').click()
    h.dialog.querySelector<HTMLButtonElement>('[data-block-id="other"]')!.click()
    h.button('對照區塊').click()
    expect(h.dialog.querySelector('dialog')).toBeNull()
    expect(vi.mocked(createBlockPreviewFrame).mock.calls.at(-1)![1].children?.[0]?.content).toBe(
      'Autumn',
    )
    h.button('選用此區塊').click()
    expect(h.dialog.querySelector('textarea')?.value).toBe('Autumn')
    expect(h.onInsert).not.toHaveBeenCalled()
    h.button('插入區塊').click()
    expect(h.onInsert).toHaveBeenCalledWith(
      hero.id,
      undefined,
      expect.objectContaining({
        children: [expect.objectContaining({ content: 'Autumn' })],
      }),
    )
  })

  it('keeps copy edits per template and only submits the editable text of the selected sample', () => {
    const template: ComponentNode = {
      ...sample,
      children: [
        ...sample.children!,
        { id: 'locked', type: 'text', content: 'Protected', locked: true },
        { id: 'dynamic', type: 'shortcode', content: 'Dynamic' },
        { id: 'hosted', type: 'text', content: '<em>Hosted text</em>' },
      ],
    }
    const first = { id: 'first', label: 'Spring', preview: () => template, editableCopy: true }
    const second = {
      id: 'second',
      label: 'Summer',
      preview: () => sample,
      editableCopy: true,
    }
    const h = mountPreview({
      block: first,
      browse: { results: [first, second], sameNames: false },
      richText: { supports: (node) => node.id === 'hosted' },
    })
    h.button('編輯插入文案').click()
    expect(h.dialog.querySelectorAll('textarea')).toHaveLength(1)
    const edit = (value: string) => {
      const field = h.dialog.querySelector('textarea')!
      field.value = value
      field.dispatchEvent(new InputEvent('input', { bubbles: true }))
    }
    edit('Spring <2026>')
    h.dialog.querySelector<HTMLButtonElement>('[aria-label="下一個結果"]')!.click()
    expect(h.dialog.querySelector('textarea')?.value).toBe('Spring')
    edit('Summer 2026')
    h.dialog.querySelector<HTMLButtonElement>('[aria-label="上一個結果"]')!.click()
    expect(h.dialog.querySelector('textarea')?.value).toBe('Spring <2026>')
    expect(h.onInsert).not.toHaveBeenCalled()
    h.button('插入區塊').click()
    expect(h.onInsert).toHaveBeenCalledWith(first.id, undefined, {
      ...template,
      children: [
        { ...template.children![0], content: 'Spring <2026>' },
        ...template.children!.slice(1),
      ],
    })
    expect(template.children![0]?.content).toBe('Spring')
  })

  it('changes the comparison candidate, skips a replaced version and inserts the chosen one', () => {
    const original = {
      id: 'original',
      label: '版畫課程',
      preview: vi.fn(() => sample),
      description: () => '上午',
    }
    const first = {
      id: 'first',
      label: original.label,
      preview: vi.fn(() => sample),
      description: () => '下午',
    }
    const second = {
      id: 'second',
      label: original.label,
      preview: vi.fn(() => sample),
      description: () => '晚上',
    }
    const stale = new Set<string>()
    const h = mountPreview({
      block: original,
      browse: { results: [original, first, second], sameNames: true },
      isCurrent: (id) => !stale.has(id),
    })
    h.button('對照版本').click()
    expect(h.dialog.querySelectorAll('iframe')).toHaveLength(2)
    expect(first.preview).toHaveBeenCalledOnce()
    expect(second.preview).not.toHaveBeenCalled()
    const comparison = h.dialog.querySelector<HTMLSelectElement>(
      '.sigil-block-preview-panes select',
    )!
    comparison.value = second.id
    comparison.dispatchEvent(new Event('change', { bubbles: true }))
    expect(second.preview).toHaveBeenCalledOnce()
    expect(h.onInsert).not.toHaveBeenCalled()
    stale.add(second.id)
    h.handle.refreshPlacement?.()
    expect(h.dialog.querySelectorAll('iframe')).toHaveLength(2)
    expect(first.preview).toHaveBeenCalledTimes(2)
    h.button('選用這份').click()
    expect(h.dialog.querySelectorAll('iframe')).toHaveLength(1)
    expect(h.onInsert).not.toHaveBeenCalled()
    h.button('插入區塊').click()
    expect(h.onInsert).toHaveBeenCalledWith(first.id, undefined)
  })

  it('browses matching previews without inserting, skips replaced definitions and keeps placement', () => {
    const block = { id: 'card', label: '春季課程', preview: vi.fn(() => sample) }
    const stale = { id: 'stale', label: '已移除', preview: vi.fn(() => sample) }
    const chosen = { id: 'summer', label: '夏季課程', preview: vi.fn(() => sample) }
    const h = mountPreview({
      block,
      browse: { results: [block, stale, chosen], sameNames: false },
      isCurrent: (id) => id !== stale.id,
      placement: { position: 'after', read: () => ({ positions: ['first', 'after'] }) },
    })
    const next = h.dialog.querySelector<HTMLButtonElement>('[aria-label="下一個結果"]')!
    const previous = h.dialog.querySelector<HTMLButtonElement>('[aria-label="上一個結果"]')!
    expect(previous.getAttribute('aria-disabled')).toBe('true')
    h.button('手機').click()
    const position = h.dialog.querySelector('select')!
    position.value = 'first'
    position.dispatchEvent(new Event('change', { bubbles: true }))
    next.click()
    expect(stale.preview).not.toHaveBeenCalled()
    expect(chosen.preview).toHaveBeenCalledOnce()
    expect(h.onInsert).not.toHaveBeenCalled()
    expect(h.dialog.querySelector('.sigil-block-preview-label strong')?.textContent).toBe(
      chosen.label,
    )
    expect(next.getAttribute('aria-disabled')).toBe('true')
    expect(h.dialog.querySelector('[role=note]')?.textContent).toBe('2 / 2')
    expect(h.button('手機').getAttribute('aria-pressed')).toBe('true')
    expect(position.value).toBe('first')
    h.button('插入區塊').click()
    expect(h.onInsert).toHaveBeenCalledWith(chosen.id, 'first')
  })

  it('only previews after opening, switches the existing frame, and cancels back to the trigger', () => {
    const h = mountPreview()
    expect(h.dialog.open).toBe(true)
    expect(h.dialog.querySelector('h2')?.textContent).toBe('區塊預覽')
    expect(h.dialog.querySelector('.sigil-block-preview-label')?.textContent).toBe(
      '<b>春季課程</b>課程',
    )
    expect(h.dialog.querySelector('b')).toBeNull()
    expect(createBlockPreviewFrame).toHaveBeenCalledWith(
      h.dialog.querySelector('.sigil-block-preview-frame-host'),
      sample,
      expect.objectContaining({ device: 'desktop' }),
    )
    expect(document.activeElement).toBe(h.button('桌面'))
    h.button('手機').click()
    h.button('手機').click()
    expect(h.button('手機').getAttribute('aria-pressed')).toBe('true')
    expect(h.button('桌面').getAttribute('aria-pressed')).toBe('false')
    h.button('桌面').click()
    expect(frame.setDevice.mock.calls).toEqual([
      ['mobile', undefined],
      ['desktop', undefined],
    ])
    h.dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true }),
    )
    h.handle.close()
    expect(h.preview).toHaveBeenCalledOnce()
    expect(createBlockPreviewFrame).toHaveBeenCalledOnce()
    expect(frame.destroy).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalledOnce()
    expect(h.onInsert).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(h.trigger)
  })
  it('reacts to locale and keeps tab focus within the modal', () => {
    const i18n = createI18n({ zh: {}, en: { 'block_preview.insert': 'Add to campaign' } }, 'zh')
    const h = mountPreview({ i18n })
    h.button('手機').click()
    i18n.setLocale('en')
    expect(h.dialog.querySelector('h2')?.textContent).toBe('Block preview')
    expect(h.button('Mobile').getAttribute('aria-pressed')).toBe('true')
    h.button('Add to campaign').focus()
    h.dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(h.button('Desktop'))
    h.dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(h.button('Add to campaign'))
    expect(h.preview).toHaveBeenCalledOnce()
  })

  it('describes the chosen placement on the confirmation button in the current language', () => {
    const i18n = createI18n({ zh: {}, en: {} }, 'zh')
    const h = mountPreview({
      i18n,
      placement: {
        position: 'last',
        read: () => ({
          positions: ['first', 'last'],
          caption:
            i18n.getLocale() === 'zh' ? '插入「資訊卡」的結尾' : 'Insert at the end of Info card',
        }),
      },
    })
    const detail = document.getElementById(h.button('插入區塊').getAttribute('aria-describedby')!)!
    expect(detail.hidden).toBe(false)
    expect(detail.textContent).toBe('插入「資訊卡」的結尾')
    i18n.setLocale('en')
    expect(detail.textContent).toBe('Insert at the end of Info card')
    expect(h.button('Insert block').getAttribute('aria-describedby')).toBe(detail.id)
  })
  it('opens at the mobile breakpoint inside a narrow embed, then preserves the chosen device on resize', () => {
    const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    bounds.mockReturnValue(new DOMRect(100, 0, 320, 568))
    try {
      const h = mountPreview()
      expect(h.button('手機').getAttribute('aria-pressed')).toBe('true')
      expect(document.activeElement).toBe(h.button('手機'))
      expect(createBlockPreviewFrame).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        sample,
        expect.objectContaining({ device: 'mobile' }),
      )
      h.button('桌面').click()
      window.dispatchEvent(new Event('resize'))
      expect(h.button('桌面').getAttribute('aria-pressed')).toBe('true')
      expect(h.preview).toHaveBeenCalledOnce()
    } finally {
      bounds.mockRestore()
    }
  })
  it('performs a single explicit insert even if host listeners re-enter, then gives focus ownership to the host', () => {
    const h = mountPreview()
    const insert = h.button('插入區塊')
    const explicitFocus = vi.spyOn(h.trigger, 'focus')
    h.onInsert.mockImplementation(() => {
      insert.click()
      return true
    })
    insert.click()
    expect(h.onInsert).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalledOnce()
    expect(h.dialog.isConnected).toBe(false)
    expect(explicitFocus).not.toHaveBeenCalled()
  })
  it.each(['returned false', 'threw'])(
    'retains a failed insertion (%s) without silently retrying another location',
    (kind) => {
      const h = mountPreview()
      h.onInsert.mockImplementation(() => {
        if (kind === 'threw') throw Error('private store')
        return false
      })
      const insert = h.button('插入區塊')
      insert.click()
      expect(h.dialog.open).toBe(true)
      expect(
        h.dialog.querySelector('.sigil-block-preview-message[role=status]')?.textContent,
      ).toContain('重新選擇插入位置')
      expect(insert.disabled).toBe(true)
      expect(document.activeElement).toBe(h.button('關閉'))
      insert.click()
      expect(h.onInsert).toHaveBeenCalledOnce()
    },
  )
  it('shows an unavailable preview and does not call insert when the preview factory fails', () => {
    const preview = vi.fn(() => {
      throw Error('private data')
    })
    const h = mountPreview({ block: { id: 'bad', label: 'Bad', preview } })
    expect(h.dialog.open).toBe(true)
    expect(h.dialog.querySelector('.sigil-block-preview-message[role=status]')?.textContent).toBe(
      '無法顯示此區塊的預覽。',
    )
    expect(h.button('插入區塊').disabled).toBe(true)
    expect(document.activeElement).toBe(h.button('關閉'))
    expect(preview).toHaveBeenCalledOnce()
    expect(createBlockPreviewFrame).not.toHaveBeenCalled()
    h.button('插入區塊').click()
    expect(h.onInsert).not.toHaveBeenCalled()
  })
  it('keeps an empty component insertable and tears down a removed host', async () => {
    const preview = vi.fn(() => ({ id: 'empty', type: 'section' }))
    const h = mountPreview({ block: { id: 'empty', label: '空白容器', preview } })
    expect(h.button('插入區塊').disabled).toBe(false)
    h.mount.remove()
    h.button('插入區塊').click()
    expect(h.onInsert).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(h.onClose).toHaveBeenCalledOnce())
    expect(frame.destroy).toHaveBeenCalledOnce()
  })
  it('skips the preview factory for hidden or detached hosts', () => {
    const mount = document.createElement('div'),
      trigger = document.createElement('button'),
      preview = vi.fn(() => sample)
    const opts = {
      mount,
      trigger,
      block: { id: 'x', label: 'x', preview },
      onInsert: vi.fn(),
      onClose: vi.fn(),
    }
    openBlockPreviewDialog(opts).close()
    document.body.append(mount)
    mount.hidden = true
    try {
      openBlockPreviewDialog(opts).close()
    } finally {
      mount.remove()
    }
    expect(preview).not.toHaveBeenCalled()
    expect(opts.onClose).toHaveBeenCalledTimes(2)
  })
})
