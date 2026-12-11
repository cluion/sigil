import { describe, it, expect, vi } from 'vitest'
import { createEngine, createI18n, type Engine } from '@cluion/sigil-core'
import { createLayersPanel } from '../src/layers.js'
import { applyInlineTextLink, captureInlineTextLink } from '../src/inline-text-link.js'

function renameInput(row: HTMLElement): HTMLInputElement {
  return row.querySelector<HTMLInputElement>('.sigil-layer-rename-form input')!
}
function typeName(row: HTMLElement, value: string) {
  const input = renameInput(row)
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
function commitName(row: HTMLElement, value: string) {
  typeName(row, value)
  row.querySelector<HTMLButtonElement>('.sigil-layer-rename-apply')!.click()
}

describe('createLayersPanel', () => {
  it('selects matching sibling kinds from the toolbar, limited by the current lock boundaries', () => {
    const link = (id: string) => ({
      id,
      type: 'text',
      tagName: 'a',
      content: id,
      attributes: { href: '#agenda' },
    })
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            link('main-link'),
            { id: 'note', type: 'text', tagName: 'p', content: 'Main link' },
            link('waitlist'),
            { id: 'fence', type: 'text', locked: true },
            link('after'),
          ],
        },
      },
    })
    const root = engine.getTree()
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount, { searchable: true, headingOutline: true })
    const selection = panel.canvasSelection!
    const row = (id: string) =>
      mount.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)!
    const chosen = () =>
      Array.from(
        mount.querySelectorAll<HTMLElement>('[role=treeitem][aria-selected=true]'),
        (item) => item.dataset.layerId,
      )
    try {
      expect(selection.canSelectKind?.('main-link')).toBe(true)
      expect(selection.canSelectKind?.('after')).toBe(false)
      expect(selection.canSelectKind?.('note')).toBe(false)
      expect(selection.selectKind?.('main-link')).toBe(true)
      expect(chosen()).toEqual(['main-link', 'waitlist'])
      expect(engine.getSelection()).toBe('main-link')
      expect(engine.getTree()).toBe(root)
      expect(engine.canUndo()).toBe(false)
      row('note').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      expect(chosen()).toEqual(['main-link', 'note', 'waitlist'])
      mount.querySelector<HTMLButtonElement>('.sigil-layer-batch-actions')!.click()
      const same = document.querySelector<HTMLButtonElement>('[data-menu-item-id="select-kind"]')!
      expect(same.textContent).toContain('選取同類圖層 · 連結')
      same.click()
      expect(chosen()).toEqual(['main-link', 'waitlist'])
      engine.update('note', { locked: true })
      expect(selection.canSelectKind?.('main-link')).toBe(false)
      expect(selection.selectKind?.('main-link')).toBe(false)
      expect(chosen()).toEqual(['main-link'])
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })

  it('prunes the range and honors a new locked sibling before extending again', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: ['a', 'fence', 'b', 'c'].map((id) => ({ id, type: 'text', content: id })),
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount, { searchable: true, headingOutline: true })
    const row = (id: string) =>
      mount.querySelector<HTMLElement>(`[role="treeitem"][data-layer-id="${id}"]`)!
    const chosen = () =>
      Array.from(
        mount.querySelectorAll<HTMLElement>('[role="treeitem"][aria-selected="true"]'),
        (item) => item.dataset.layerId,
      )
    try {
      row('a').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', shiftKey: true, bubbles: true }),
      )
      expect(chosen()).toEqual(['a', 'fence', 'b', 'c'])
      engine.update('fence', { locked: true })
      expect(chosen()).toEqual(['a'])
      row('a').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
      )
      expect(chosen()).toEqual(['a'])
      expect(mount.querySelector('.sigil-layer-batch [role="status"]')?.textContent).toContain(
        '已到可連選',
      )
      expect(engine.getHistory().entries).toHaveLength(2)
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })

  it('shows an inherited visibility block and requires a fresh review after a lock changes', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          hiddenOn: ['desktop'],
          children: [
            { id: 'a', type: 'text', content: '開場' },
            { id: 'b', type: 'text', content: '入場', hidden: true },
          ],
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount, { searchable: true, headingOutline: true })
    try {
      mount.querySelector<HTMLButtonElement>('[data-layer-batch-toggle]')!.click()
      for (const id of ['a', 'b'])
        mount
          .querySelector(`[role="treeitem"][data-layer-id="${id}"]`)!
          .dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      mount.querySelector<HTMLButtonElement>('.sigil-layer-batch-actions')!.click()
      document
        .querySelector<HTMLButtonElement>('.sigil-context-menu [data-menu-item-id="visibility"]')!
        .click()
      const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-visibility-dialog')!
      const desktop = dialog.querySelector<HTMLSelectElement>('select[id$="-desktop"]')!
      const apply = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!
      desktop.value = 'show'
      desktop.dispatchEvent(new Event('change'))
      expect(dialog.querySelector('[data-blocked]')?.textContent).toContain('其中 2 個仍受上層')
      expect(apply.disabled).toBe(false)
      engine.update('b', { locked: true })
      expect(apply.disabled).toBe(true)
      expect(dialog.querySelector('[role="status"]')?.textContent).toContain('重新檢查')
      apply.click()
      expect(engine.getTree().children?.[1]?.hidden).toBe(true)
      expect(engine.getHistory().entries).toHaveLength(2)
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })

  it('requires a new deletion review when the document changes with confirmation open', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'a', type: 'text', content: '早場' },
            { id: 'b', type: 'text', content: '晚場' },
            { id: 'c', type: 'text', content: '交通' },
          ],
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount, { searchable: true, headingOutline: true })
    const button = (selector: string) => mount.querySelector<HTMLButtonElement>(selector)!
    try {
      button('[data-layer-batch-toggle]').click()
      for (const id of ['a', 'b'])
        mount
          .querySelector('[role="treeitem"][data-layer-id="' + id + '"]')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      button('.sigil-layer-batch-actions').click()
      document
        .querySelector<HTMLButtonElement>('.sigil-context-menu [data-menu-item-id="delete"]')!
        .click()
      const dialog = document.querySelector('dialog.sigil-layer-remove')!
      const confirm = dialog.querySelector<HTMLButtonElement>('.sigil-layer-remove-confirm')!
      expect(confirm.disabled).toBe(false)
      engine.update('c', { attributes: { 'aria-labelledby': 'early' } })
      expect(dialog.querySelector('[role="status"]')?.textContent).toContain('請關閉後重新檢查')
      expect(confirm.disabled).toBe(true)
      confirm.click()
      expect(engine.getTree().children?.map((node) => node.id)).toEqual(['a', 'b', 'c'])
      expect(engine.getHistory().entries).toHaveLength(2)
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })

  it('finds a device-hidden layer by its description and clears the same row on undo', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'a', type: 'section', name: '報名' },
            { id: 'b', type: 'section', name: '報名' },
          ],
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount, { searchable: true })
    try {
      const row = mount.querySelector<HTMLElement>('[role=treeitem][data-layer-id="a"]')!
      const input = mount.querySelector<HTMLInputElement>('input[type=search]')!
      engine.update('a', { hiddenOn: ['mobile', 'tablet'] })
      expect(document.getElementById(row.getAttribute('aria-describedby')!)?.textContent).toBe(
        '隱藏於平板、手機',
      )
      expect(row.getAttribute('aria-label')).toBe('報名')
      input.value = '手機 隱藏 報名'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      expect(mount.querySelectorAll('[data-layer-result]')).toHaveLength(1)
      mount.querySelector<HTMLButtonElement>('[data-layer-result="a"]')!.click()
      expect(engine.getSelection()).toBe('a')
      engine.undo()
      expect(mount.querySelector('[role=treeitem][data-layer-id="a"]')).toBe(row)
      expect(row.hasAttribute('aria-describedby')).toBe(false)
      expect(row.textContent).not.toContain('手機')
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })
  it('keeps inferred link names, search results and the rename placeholder in sync with child edits', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'cta',
              type: 'button',
              tagName: 'a',
              attributes: { href: '/register' },
              children: [{ id: 'photo', type: 'image', attributes: { ALT: '前往報名' } }],
            },
            { id: 'widget', type: 'text', content: '<strong>raw-template</strong>' },
          ],
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount, {
      searchable: true,
      richText: { supports: (node) => node.id === 'widget' },
    })
    const row = (id: string) =>
      mount.querySelector<HTMLElement>('[role=treeitem][data-layer-id="' + id + '"]')!
    const query = mount.querySelector<HTMLInputElement>('input[type=search]')!
    const search = (text: string) => {
      query.value = text
      query.dispatchEvent(new Event('input', { bubbles: true }))
      return Array.from(
        mount.querySelectorAll<HTMLElement>('[data-layer-result]'),
        (el) => el.dataset.layerResult,
      )
    }
    try {
      const link = row('cta'),
        widget = row('widget')
      expect(link.getAttribute('aria-label')).toBe('前往報名')
      expect(search('raw-template')).toEqual([])
      expect(search('前往報名')).toEqual(['cta', 'photo'])
      search('')
      panel.startRenaming('cta')
      const field = renameInput(link)
      expect(field.placeholder).toBe('前往報名')
      typeName(link, '草稿')
      engine.update('photo', { attributes: { alt: '報名截止' } })
      expect(row('cta')).toBe(link)
      expect(row('widget')).toBe(widget)
      expect(link.getAttribute('aria-label')).toBe('報名截止')
      expect(field.placeholder).toBe('報名截止')
      expect(field.value).toBe('草稿')
      expect(document.activeElement).toBe(field)
      engine.undo()
      expect(link.getAttribute('aria-label')).toBe('前往報名')
      expect(field.placeholder).toBe('前往報名')
      link.querySelector<HTMLButtonElement>('.sigil-layer-rename-cancel')!.click()
      engine.redo()
      expect(search('前往報名')).toEqual([])
      expect(search('報名截止')).toEqual(['cta', 'photo'])
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })
  it('uses item text for unnamed list rows and preserves author-assigned layer names', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'steps',
          type: 'section',
          tagName: 'ol',
          children: [
            { id: 'first', type: 'text', tagName: 'li', content: '領取材料' },
            { id: 'next', type: 'text', tagName: 'li', content: '印製作品', name: '工作坊' },
          ],
        },
      },
    })
    const panel = document.createElement('div')
    const layers = createLayersPanel(engine, panel)
    try {
      const row = panel.querySelector('[role=treeitem][data-layer-id="first"]')!
      expect(row.getAttribute('aria-label')).toBe('領取材料')
      expect(
        panel.querySelector('[role=treeitem][data-layer-id="next"]')?.getAttribute('aria-label'),
      ).toBe('工作坊')
      engine.update('first', { content: '核對名單' })
      expect(row.getAttribute('aria-label')).toBe('核對名單')
    } finally {
      layers.destroy()
      engine.destroy()
    }
  })

  it('單一改名按鈕可挑選鎖定圖層並連續移至下一同層；與普通啟用及畫布定位分開', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'a',
              type: 'section',
              name: '首張',
              locked: true,
              children: [{ id: 'inner', type: 'text' }],
            },
            { id: 'b', type: 'section', name: '第二張' },
            { id: 'c', type: 'section', name: '第三張' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const onActivate = vi.fn()
    const handle = createLayersPanel(engine, box, {
      headingOutline: true,
      searchable: true,
      onActivate,
    })
    const row = (id: string) =>
      box.querySelector<HTMLElement>('[role=treeitem][data-layer-id="' + id + '"]')!
    const first = row('a'),
      second = row('b')
    const picker = box.querySelector<HTMLButtonElement>('[data-layer-rename-picker]')!
    try {
      expect(box.querySelectorAll('[data-layer-rename-picker]')).toHaveLength(1)
      picker.click()
      expect(picker.getAttribute('aria-pressed')).toBe('true')
      picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(picker.getAttribute('aria-pressed')).toBe('false')
      picker.click()
      first.querySelector<HTMLElement>('.sigil-layer-label')!.click()
      expect(document.activeElement).toBe(renameInput(first))
      expect(engine.getSelection()).toBe('a')
      typeName(first, '第一張活動卡')
      first.querySelector<HTMLButtonElement>('.sigil-layer-rename-next')!.click()
      expect(engine.getTree().children![0]?.name).toBe('第一張活動卡')
      expect(first).toBe(row('a'))
      expect(second).toBe(row('b'))
      expect(engine.getSelection()).toBe('b')
      expect(document.activeElement).toBe(renameInput(second))
      typeName(second, '第二張的草稿')
      second.querySelector<HTMLButtonElement>('.sigil-layer-rename-cancel')!.click()
      expect(document.activeElement).toBe(second)
      expect(engine.getTree().children![1]?.name).toBe('第二張')
      expect(onActivate).not.toHaveBeenCalled()
      engine.undo()
      expect(engine.getTree().children![0]?.name).toBe('首張')
      second.querySelector<HTMLElement>('.sigil-layer-label')!.click()
      expect(onActivate).toHaveBeenCalledWith('b')
    } finally {
      handle.destroy()
      box.remove()
      engine.destroy()
    }
  })
  it('從搜尋或標題大綱回到樹並揭露目標；未選取父層用 F2 不移動畫布選取，隱藏、改選與 destroy 清草稿', () => {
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
              name: '主視覺',
              children: [{ id: 'leaf', type: 'text', tagName: 'h2', content: 'Workshop' }],
            },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const i18n = createI18n({ zh: {}, en: {} }, 'zh')
    const onActivate = vi.fn()
    const handle = createLayersPanel(engine, box, {
      headingOutline: true,
      searchable: true,
      onActivate,
      i18n,
    })
    const row = (id: string) =>
      box.querySelector<HTMLElement>('[role=treeitem][data-layer-id="' + id + '"]')!
    const search = box.querySelector<HTMLInputElement>('.sigil-layer-search-input')!
    try {
      engine.select('leaf')
      row('card').dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
      typeName(row('card'), '草稿')
      i18n.setLocale('en')
      expect(renameInput(row('card')).value).toBe('草稿')
      expect(document.activeElement).toBe(renameInput(row('card')))
      commitName(row('card'), 'Hero')
      expect(engine.getSelection()).toBe('leaf')
      expect(engine.getTree().children![0]?.name).toBe('Hero')
      search.value = 'Workshop'
      search.dispatchEvent(new Event('input', { bubbles: true }))
      const picker = box.querySelector<HTMLButtonElement>('[data-layer-rename-picker]')!
      picker.click()
      box.querySelector<HTMLButtonElement>('[data-layer-result=leaf]')!.click()
      expect(search.value).toBe('')
      expect(document.activeElement).toBe(renameInput(row('leaf')))
      typeName(row('leaf'), '丟棄')
      handle.setSearchVisible(false)
      expect(box.querySelector('form')).toBeNull()
      expect(handle.startRenaming('card')).toBe(false)
      handle.setSearchVisible(true)
      box.querySelector<HTMLButtonElement>('[data-layer-view=outline]')!.click()
      expect(handle.startRenaming('missing')).toBe(false)
      expect(handle.startRenaming('card')).toBe(true)
      expect(document.activeElement).toBe(renameInput(row('card')))
      engine.select('page')
      expect(box.querySelector('form')).toBeNull()
      expect(onActivate).not.toHaveBeenCalled()
      expect(engine.getHistory().entries).toHaveLength(2)
      expect(handle.startRenaming('leaf')).toBe(true)
      handle.destroy()
      expect(box.querySelector('form')).toBeNull()
      expect(handle.startRenaming('leaf')).toBe(false)
    } finally {
      handle.destroy()
      box.remove()
      engine.destroy()
    }
  })
  it('切換標題大綱時保留圖層查詢與展開狀態，返回時揭露新選取', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'hero',
              type: 'section',
              children: [{ id: 'title', type: 'text', tagName: 'h1', content: '首場活動' }],
            },
            { id: 'intro', type: 'text', content: '報名方式' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const onActivate = vi.fn()
    const i18n = createI18n({ zh: {}, en: { 'layers.all': 'All layers' } })
    const handle = createLayersPanel(engine, box, {
      searchable: true,
      headingOutline: true,
      onActivate,
      i18n,
    })
    const tree = box.querySelector<HTMLElement>('[role="tree"]')!
    const group = tree.querySelector<HTMLElement>('[role="treeitem"][data-layer-id="hero"]')!
    const all = box.querySelector<HTMLButtonElement>('[data-layer-view="tree"]')!
    const outline = box.querySelector<HTMLButtonElement>('[data-layer-view="outline"]')!
    const search = box.querySelector<HTMLInputElement>('.sigil-layer-search-input')!
    Object.defineProperty(box, 'clientHeight', { value: 140 })
    Object.defineProperties(tree, { clientHeight: { value: 100 }, scrollHeight: { value: 900 } })
    const treeBounds = vi
      .spyOn(tree, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 180, 100))
    try {
      group.querySelector<HTMLButtonElement>('[data-layer-action="toggle"]')!.click()
      search.value = '報名'
      search.dispatchEvent(new Event('input', { bubbles: true }))
      const result = box.querySelector('[data-layer-result="intro"]')!
      expect(box.querySelector('[data-heading-id]')).toBeNull()
      outline.click()
      expect(all.getAttribute('aria-pressed')).toBe('false')
      expect(outline.getAttribute('aria-pressed')).toBe('true')
      expect(result.closest('[hidden]')).not.toBeNull()
      all.click()
      expect(search.value).toBe('報名')
      expect(box.querySelector('[data-layer-result="intro"]')?.closest('[hidden]')).toBeNull()
      expect(group.getAttribute('aria-expanded')).toBe('false')
      outline.click()
      handle.focus('search')
      expect(document.activeElement?.getAttribute('aria-label')).toBe('搜尋標題或區段')
      box.querySelector<HTMLButtonElement>('[data-heading-id="title"]')!.click()
      expect(onActivate.mock.calls).toEqual([['title']])
      expect(engine.getSelection()).toBe('title')
      expect(engine.canUndo()).toBe(false)
      i18n.setLocale('en')
      expect(all.textContent).toBe('All layers')
      all.click()
      expect(treeBounds).not.toHaveBeenCalled()
      search.value = ''
      search.dispatchEvent(new Event('input', { bubbles: true }))
      expect(tree.hidden).toBe(false)
      expect(treeBounds).toHaveBeenCalled()
      expect(tree.querySelector('[data-layer-id="hero"][aria-expanded="true"]')).not.toBeNull()
      expect(tree.querySelector('[data-layer-id="title"][aria-selected="true"]')).not.toBeNull()
      expect(box.querySelector('[data-heading-id]')?.closest('[hidden]')).not.toBeNull()
    } finally {
      handle.destroy()
      box.remove()
      engine.destroy()
    }
  })

  it('can reset expansion left behind by a normally collapsed branch without changing selection', () => {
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
              children: [
                { id: 'group', type: 'section', children: [{ id: 'label', type: 'text' }] },
              ],
            },
            { id: 'sibling', type: 'section', children: [{ id: 'other', type: 'text' }] },
          ],
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    const panel = createLayersPanel(engine, mount)
    const row = (id: string) =>
      mount.querySelector<HTMLElement>(`[role=treeitem][data-layer-id=${id}]`)
    const toggle = (id: string) =>
      row(id)!.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
    try {
      engine.select('other')
      const root = engine.getTree()
      const unaffected = row('other')
      expect(row('label')).not.toBeNull()
      toggle('card')
      expect(row('group')).toBeNull()
      toggle('card')
      expect(row('label')).not.toBeNull()

      toggle('card')
      expect(panel.canChangeBranchExpansion('card', false)).toBe(true)
      expect(panel.changeBranchExpansion('card', false)).toBe(true)
      expect(panel.canChangeBranchExpansion('card', false)).toBe(false)
      toggle('card')
      expect(row('group')?.getAttribute('aria-expanded')).toBe('false')
      expect(panel.changeBranchExpansion('card', true)).toBe(true)
      expect(row('label')).not.toBeNull()
      expect(panel.canChangeBranchExpansion('card', true)).toBe(false)
      expect(panel.canChangeBranchExpansion('label', true)).toBe(false)
      expect(row('other')).toBe(unaffected)
      expect(engine.getSelection()).toBe('other')
      expect(engine.getTree()).toBe(root)
      expect(engine.canUndo()).toBe(false)
    } finally {
      panel.destroy()
      engine.destroy()
      mount.remove()
    }
  })

  it('再收合到新選取分支時，還原會回到第一次收合前的展開狀態', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: ['a', 'b', 'c', 'd'].map((id) => ({
            id,
            type: 'section',
            children: [{ id: id + '-heading', type: 'text', tagName: 'h2', content: id }],
          })),
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const onActivate = vi.fn()
    const handle = createLayersPanel(engine, box, { searchable: true, onActivate })
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role="treeitem"][data-layer-id="${id}"]`)
    try {
      row('d')!.querySelector<HTMLButtonElement>('[data-layer-action="toggle"]')!.click()
      expect(handle.canCollapseOtherBranches()).toBe(false)
      engine.select('a-heading')
      const before = engine.toJSON()
      expect(handle.canCollapseOtherBranches()).toBe(true)
      expect(handle.collapseOtherBranches()).toBe(true)
      expect(row('b')?.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(row('a-heading'))
      expect(handle.canRestoreBranchExpansion()).toBe(true)
      expect(handle.canCollapseOtherBranches()).toBe(false)
      engine.select('c-heading')
      expect(handle.collapseOtherBranches()).toBe(true)
      expect(row('a')?.getAttribute('aria-expanded')).toBe('false')

      const restore = box.querySelector<HTMLButtonElement>('.sigil-layer-restore-branches')!
      expect(restore.hidden).toBe(false)
      restore.click()
      expect(restore.hidden).toBe(true)
      expect(handle.canRestoreBranchExpansion()).toBe(false)
      expect(['a', 'b', 'c', 'd'].map((id) => row(id)?.getAttribute('aria-expanded'))).toEqual([
        'true',
        'true',
        'true',
        'false',
      ])
      expect(engine.getSelection()).toBe('c-heading')
      expect(document.activeElement).toBe(row('c-heading'))
      expect(engine.toJSON()).toEqual(before)
      expect(engine.canUndo()).toBe(false)
      expect(onActivate).not.toHaveBeenCalled()
    } finally {
      handle.destroy()
      engine.destroy()
      box.remove()
    }
  })

  it('單獨啟用大綱可重新揭露收合的同一個標題，將最新圖層列捲入內層清單', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'group',
              type: 'section',
              children: [{ id: 'title', type: 'text', tagName: 'h2', content: '報名' }],
            },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const handle = createLayersPanel(engine, box, { headingOutline: true })
    const tree = box.querySelector<HTMLElement>('[role="tree"]')!
    const row = () => tree.querySelector<HTMLElement>('[role="treeitem"][data-layer-id="title"]')
    Object.defineProperty(box, 'clientHeight', { value: 140 })
    Object.defineProperties(tree, { clientHeight: { value: 100 }, scrollHeight: { value: 900 } })
    const bounds = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return this === tree ? new DOMRect(0, 0, 180, 100) : new DOMRect(0, 410, 180, 30)
      })
    try {
      engine.select('title')
      tree
        .querySelector<HTMLButtonElement>(
          '[role="treeitem"][data-layer-id="group"] [data-layer-action="toggle"]',
        )!
        .click()
      expect(row()).toBeNull()
      tree.scrollTop = 0
      box.querySelector<HTMLButtonElement>('[data-layer-view="outline"]')!.click()
      box.querySelector<HTMLButtonElement>('[data-heading-id="title"]')!.click()
      engine.insert('page', { id: 'other', type: 'text', content: '更多內容' })
      expect(row()).toBeNull()
      box.querySelector<HTMLButtonElement>('[data-layer-view="tree"]')!.click()
      expect(row()?.getAttribute('aria-selected')).toBe('true')
      expect(tree.scrollTop).toBe(340)
      expect(box.scrollTop).toBe(0)
    } finally {
      bounds.mockRestore()
      handle.destroy()
      engine.destroy()
      box.remove()
    }
  })

  it('可依目前面板保留搜尋結果與焦點，切回一般模式會揭露所選圖層', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [{ id: 'heading', type: 'text', name: '活動標題' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    let preserve = true
    const onPreviewLayer = vi.fn()
    const handle = createLayersPanel(engine, box, {
      searchable: true,
      preserveSearchOnActivate: () => preserve,
      onPreviewLayer,
    })
    try {
      const input = box.querySelector('input')!
      input.value = '活動'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.focus()
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(document.activeElement).toBe(box.querySelector('[data-layer-result="heading"]'))
      expect(onPreviewLayer).not.toHaveBeenCalled()
      expect(engine.getSelection()).toBe('heading')
      expect(input.value).toBe('活動')
      expect(box.querySelector<HTMLElement>('[role="tree"]')!.hidden).toBe(true)
      preserve = false
      input.focus()
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      expect(onPreviewLayer.mock.calls).toEqual([['heading']])
      box.querySelector<HTMLButtonElement>('[data-layer-result="heading"]')!.click()
      expect(onPreviewLayer.mock.calls).toEqual([['heading'], [null, { keepScroll: true }]])
      expect(input.value).toBe('')
      expect(document.activeElement).toBe(
        box.querySelector('[role="treeitem"][aria-label="活動標題"]'),
      )
      expect(engine.canUndo()).toBe(false)
    } finally {
      handle.destroy()
      box.remove()
      engine.destroy()
    }
  })

  it('在收合的圖層中搜尋及取消，選擇結果時才展開該分支並交還鍵盤焦點', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: ['a', 'b'].map((id) => ({
            id,
            type: 'section',
            children: [{ id: id + '-leaf', type: 'text', name: '小標題', content: '報名資訊' }],
          })),
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const onActivate = vi.fn()
    const handle = createLayersPanel(engine, box, { searchable: true, onActivate })
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role="treeitem"][data-layer-id="${id}"]`)
    const tree = box.querySelector<HTMLElement>('[role="tree"]')!
    const input = box.querySelector<HTMLInputElement>('input[type="search"]')!
    const search = (text: string) => {
      input.focus()
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    try {
      engine.select('root')
      for (const id of ['a', 'b'])
        row(id)!.querySelector<HTMLButtonElement>('[data-layer-action="toggle"]')!.click()
      const originalRow = row('a')
      search('報名資訊')
      expect(tree.hidden).toBe(true)
      expect(box.querySelectorAll('[data-layer-result]')).toHaveLength(2)
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(tree.hidden).toBe(false)
      expect(row('a')).toBe(originalRow)
      expect(row('a-leaf')).toBeNull()
      expect(row('b-leaf')).toBeNull()
      expect(engine.getSelection()).toBe('root')
      search('報名資訊')
      box.querySelector<HTMLButtonElement>('[data-layer-result="b-leaf"]')!.click()
      expect(tree.hidden).toBe(false)
      expect(engine.getSelection()).toBe('b-leaf')
      expect(row('a-leaf')).toBeNull()
      expect(document.activeElement).toBe(row('b-leaf'))
      expect(row('b-leaf')?.getAttribute('aria-selected')).toBe('true')
      expect(onActivate.mock.calls).toEqual([['b-leaf']])
      expect(engine.canUndo()).toBe(false)
    } finally {
      handle.destroy()
      box.remove()
      engine.destroy()
    }
  })

  it('折疊子樹保留選取與其他分支的 DOM，外部選取可揭露並捲到指定列', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            {
              id: 'group',
              type: 'section',
              children: [
                {
                  id: 'inner',
                  type: 'section',
                  children: [{ id: 'leaf', type: 'text', name: '初稿', hidden: true }],
                },
              ],
            },
            { id: 'sibling', type: 'text' },
          ],
        },
      },
    })
    const panel = document.createElement('div')
    const outside = document.createElement('button')
    document.body.append(panel, outside)
    const handle = createLayersPanel(engine, panel)
    const row = (id: string) =>
      panel.querySelector<HTMLElement>(`[role="treeitem"][data-layer-id="${id}"]`)
    const key = (id: string, value: string) =>
      row(id)!.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }))
    try {
      const sibling = row('sibling')
      expect(row('group')?.getAttribute('aria-expanded')).toBe('true')
      expect(row('leaf')?.hasAttribute('aria-expanded')).toBe(false)
      engine.select('leaf')
      row('inner')!.querySelector<HTMLButtonElement>('[data-layer-action="toggle"]')!.click()
      expect(engine.getSelection()).toBe('leaf')
      expect(row('leaf')).toBeNull()
      row('group')!.focus()
      key('group', 'ArrowLeft')
      expect(row('group')?.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(row('group'))
      key('group', 'ArrowDown')
      expect(document.activeElement).toBe(sibling)
      key('sibling', 'ArrowUp')
      key('group', 'ArrowRight')
      expect(document.activeElement).toBe(row('group'))
      expect(row('inner')?.getAttribute('aria-expanded')).toBe('false')
      key('group', 'ArrowRight')
      expect(document.activeElement).toBe(row('inner'))
      key('inner', 'ArrowLeft')
      expect(document.activeElement).toBe(row('group'))
      key('group', 'ArrowLeft')
      engine.update('leaf', { name: '已更名' })
      engine.undo()
      engine.redo()
      expect(row('leaf')).toBeNull()
      expect(row('sibling')).toBe(sibling)
      outside.focus()
      engine.select('leaf')
      expect(row('group')?.getAttribute('aria-expanded')).toBe('true')
      expect(row('inner')?.getAttribute('aria-expanded')).toBe('true')
      expect(row('leaf')?.getAttribute('aria-label')).toBe('已更名')
      expect(row('leaf')?.classList.contains('sigil-layer-row--hidden')).toBe(true)
      expect(row('leaf')?.getAttribute('aria-selected')).toBe('true')
      expect(row('leaf')?.tabIndex).toBe(0)
      expect(document.activeElement).toBe(outside)
      Object.defineProperties(panel, { clientHeight: { value: 100 }, scrollHeight: { value: 900 } })
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 180, 100))
      vi.spyOn(row('leaf')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 410, 180, 30))
      engine.select('leaf')
      expect(panel.scrollTop).toBe(340)
    } finally {
      handle.destroy()
      engine.destroy()
      panel.remove()
      outside.remove()
    }
  })

  it('大型文件只建立根與第一層，選取時只掛載目標所屬分支', () => {
    const sections = Array.from({ length: 10 }, (_, i) => ({
      id: `section-${i}`,
      type: 'section',
      children: Array.from({ length: 10 }, (_, j) => ({ id: `text-${i}-${j}`, type: 'text' })),
    }))
    const engine = createEngine({
      doc: { version: 1, root: { id: 'root', type: 'section', children: sections } },
    })
    const panel = document.createElement('div')
    const handle = createLayersPanel(engine, panel)
    try {
      expect(panel.querySelectorAll('[role="treeitem"]')).toHaveLength(11)
      expect(panel.querySelectorAll('[aria-expanded="false"]')).toHaveLength(10)
      engine.select('text-8-4')
      expect(panel.querySelectorAll('[role="treeitem"]')).toHaveLength(21)
      expect(panel.querySelector('[aria-selected="true"]')?.getAttribute('data-layer-id')).toBe(
        'text-8-4',
      )
      expect(panel.querySelectorAll('[aria-expanded="false"]')).toHaveLength(9)
    } finally {
      handle.destroy()
      engine.destroy()
    }
  })

  it('顯示節點並可選取', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'hi', name: '我的文字' }],
        },
      },
    })
    const box = document.createElement('div')
    const panel = createLayersPanel(engine, box)
    expect(box.textContent).toContain('我的文字')
    const row = box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement
    row.click()
    expect(engine.getSelection()).toBe('t')
    panel.destroy()
  })

  it('可自訂圖層樹的無障礙名稱', () => {
    const engine = createEngine({
      doc: { version: 1, root: { id: 'r', type: 'section' } },
    })
    const box = document.createElement('div')
    const panel = createLayersPanel(engine, box, { ariaLabel: 'Layers' })

    expect(box.getAttribute('aria-label')).toBe('Layers')

    panel.destroy()
  })

  it('提供 tree 語意、roving focus 與鍵盤選取', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            {
              id: 'a',
              type: 'section',
              name: 'A',
              children: [{ id: 'a1', type: 'text', content: 'nested', name: 'A1' }],
            },
            { id: 'b', type: 'text', content: 'sibling', name: 'B' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.appendChild(box)
    const panel = createLayersPanel(engine, box)
    const rows = () => [...box.querySelectorAll<HTMLElement>('.sigil-layer-row')]
    const row = (id: string) =>
      rows().find((candidate) => candidate.dataset.layerId === id) as HTMLElement

    expect(box.getAttribute('role')).toBe('tree')
    expect(box.getAttribute('aria-label')).toBe('圖層')
    expect(row('r').getAttribute('role')).toBe('treeitem')
    expect(row('a1').getAttribute('aria-level')).toBe('3')
    expect(rows().filter((candidate) => candidate.tabIndex === 0)).toEqual([row('r')])

    row('r').focus()
    row('r').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(document.activeElement).toBe(row('a'))

    row('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(row('a1'))

    row('a1').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(document.activeElement).toBe(row('a'))

    row('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement).toBe(row('b'))

    row('b').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(engine.getSelection()).toBe('b')
    expect(row('b').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(row('b'))
    expect(rows().filter((candidate) => candidate.tabIndex === 0)).toEqual([row('b')])

    row('b').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(document.activeElement).toBe(row('r'))

    panel.destroy()
    box.remove()
  })

  it('只有明確點選圖層和鍵盤確認才會通知宿主定位已選取的元件', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: { id: 'page', type: 'section', children: [{ id: 'title', type: 'text' }] },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const onActivate = vi.fn((id: string) => expect(engine.getSelection()).toBe(id))
    const panel = createLayersPanel(engine, box, { onActivate, onContextMenu: vi.fn() })
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role="treeitem"][data-layer-id="${id}"]`)!
    const key = (id: string, value: string) =>
      row(id).dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }))
    const action = (id: string, value: string) =>
      row(id).querySelector<HTMLButtonElement>(`[data-layer-action="${value}"]`)!.click()

    try {
      engine.select('title')
      key('page', 'ArrowDown')
      key('title', 'Home')
      action('page', 'toggle')
      key('page', 'ArrowRight')
      action('title', 'lock')
      action('title', 'visibility')
      key('title', 'F2')
      row('title').querySelector<HTMLButtonElement>('.sigil-layer-rename-cancel')!.click()
      key('title', 'ContextMenu')
      row('title').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      expect(onActivate).not.toHaveBeenCalled()
      row('title').querySelector<HTMLButtonElement>('.sigil-layer-rename-cancel')!.click()

      row('title').querySelector<HTMLElement>('.sigil-layer-label')!.click()
      row('title').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
      key('page', 'Enter')
      key('title', ' ')
      expect(onActivate.mock.calls).toEqual([['title'], ['page'], ['title']])
    } finally {
      panel.destroy()
      box.remove()
    }
  })

  it('F2 重命名，選單鍵同步選取並回報列座標', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'x', name: '舊名稱' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.appendChild(box)
    const onContextMenu = vi.fn()
    const panel = createLayersPanel(engine, box, { onContextMenu })
    const getRow = () => box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement

    getRow().focus()
    getRow().dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    expect(document.activeElement).toBe(renameInput(getRow()))
    expect(renameInput(getRow()).value).toBe('舊名稱')
    commitName(getRow(), '新名稱')
    expect(engine.getTree().children?.[0]?.name).toBe('新名稱')
    expect(document.activeElement).toBe(getRow())

    getRow().dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
    expect(engine.getSelection()).toBe('t')
    expect(onContextMenu).toHaveBeenCalledWith('t', 0, 0)
    expect(document.activeElement).toBe(getRow())

    panel.destroy()
    box.remove()
  })

  it('鎖定／隱藏按鈕切換旗標', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'x' }],
        },
      },
    })
    const box = document.createElement('div')
    const panel = createLayersPanel(engine, box)
    const row = box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement
    const btns = row.querySelectorAll('.sigil-layer-icon-btn')
    expect(btns.length).toBeGreaterThanOrEqual(2)
    // 隱藏
    ;(btns[0] as HTMLButtonElement).click()
    expect(engine.getTree().children?.[0]?.hidden).toBe(true)
    // 鎖定
    ;(btns[1] as HTMLButtonElement).click()
    expect(engine.getTree().children?.[0]?.locked).toBe(true)
    panel.destroy()
  })

  it('雙擊重命名', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'x' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const panel = createLayersPanel(engine, box)

    const row = box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement
    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    commitName(row, '新名稱')
    expect(engine.getTree().children?.[0]?.name).toBe('新名稱')
    panel.destroy()
    box.remove()
  })

  it('右鍵同步選取與焦點並回報節點與座標', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'x' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const onContextMenu = vi.fn()
    const panel = createLayersPanel(engine, box, { onContextMenu })
    const row = box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 18,
      clientY: 24,
    })

    row.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(engine.getSelection()).toBe('t')
    expect(onContextMenu).toHaveBeenCalledOnce()
    expect(onContextMenu).toHaveBeenCalledWith('t', 18, 24)
    expect(document.activeElement).toBe(row)
    panel.destroy()
    box.remove()
  })

  it('runtime locale 切換更新操作並保留焦點，destroy 後停止更新', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'x', hidden: true, locked: true }],
        },
      },
    })
    const i18n = createI18n({
      zh: {},
      en: {
        'layers.title': 'Layers',
        'layers.show': 'Show',
        'layers.hide': 'Hide',
        'layers.lock': 'Lock',
        'layers.unlock': 'Unlock',
        'layers.rename_prompt': 'Layer name',
      },
    })
    const box = document.createElement('div')
    document.body.appendChild(box)

    const panel = createLayersPanel(engine, box, { i18n })
    let row = box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement
    let actions = row.querySelectorAll<HTMLButtonElement>('.sigil-layer-icon-btn')

    expect(box.getAttribute('aria-label')).toBe('圖層')
    expect(actions[0]?.getAttribute('aria-label')).toBe('顯示')
    actions[0]?.focus()

    i18n.setLocale('en')

    row = box.querySelector('.sigil-layer-row[data-layer-id="t"]') as HTMLElement
    actions = row.querySelectorAll<HTMLButtonElement>('.sigil-layer-icon-btn')

    expect(box.getAttribute('aria-label')).toBe('Layers')
    expect(actions[0]?.getAttribute('aria-label')).toBe('Show')
    expect(actions[1]?.getAttribute('aria-label')).toBe('Unlock')
    expect((document.activeElement as HTMLElement).dataset.layerAction).toBe('visibility')
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    expect(row.querySelector('label')?.textContent).toBe('Layer name')
    expect(renameInput(row).value).toBe('')

    panel.destroy()
    i18n.setLocale('zh')
    expect(box.getAttribute('aria-label')).toBe('Layers')
    box.remove()
  })

  it('選取只更新受影響列，保留 DOM、焦點與單一 tab stop', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            { id: 'a', type: 'text', name: 'A' },
            { id: 'b', type: 'text', name: 'B' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.appendChild(box)
    const panel = createLayersPanel(engine, box)
    const a = box.querySelector<HTMLElement>('.sigil-layer-row[data-layer-id="a"]')!
    const b = box.querySelector<HTMLElement>('.sigil-layer-row[data-layer-id="b"]')!

    a.focus()
    engine.select('a')
    expect(box.querySelector('.sigil-layer-row[data-layer-id="a"]')).toBe(a)
    expect(box.querySelector('.sigil-layer-row[data-layer-id="b"]')).toBe(b)
    expect(document.activeElement).toBe(a)
    expect(a.getAttribute('aria-selected')).toBe('true')

    engine.select('b')
    expect(a.getAttribute('aria-selected')).toBe('false')
    expect(b.getAttribute('aria-selected')).toBe('true')
    expect(b.classList.contains('sigil-layer-row--active')).toBe(true)
    expect(document.activeElement).toBe(a)
    expect(
      [...box.querySelectorAll<HTMLElement>('.sigil-layer-row')].filter(
        (row) => row.tabIndex === 0,
      ),
    ).toEqual([a])

    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    engine.select('b')
    expect(
      [...box.querySelectorAll<HTMLElement>('.sigil-layer-row')].filter(
        (row) => row.tabIndex === 0,
      ),
    ).toEqual([b])
    expect(box.querySelector('.sigil-layer-row[data-layer-id="a"]')).toBe(a)
    expect(box.querySelector('.sigil-layer-row[data-layer-id="b"]')).toBe(b)

    panel.destroy()
    box.remove()
    outside.remove()
  })

  it('段落加入連結與復原只更新該分支，保留其他列的 DOM 與焦點', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'note', type: 'text', tagName: 'p', content: '請看說明。' },
            { id: 'other', type: 'text', content: '其他段落' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const panel = createLayersPanel(engine, box)
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)
    const paragraph = row('note')!
    const sibling = row('other')!
    sibling.focus()
    try {
      engine.update('note', {
        content: '請看',
        children: [
          {
            id: 'link',
            tagName: 'a',
            type: 'text',
            content: '說明',
            attributes: { href: '#details' },
          },
          { id: 'tail', tagName: 'span', type: 'text', content: '。' },
        ],
      })
      expect(row('note')).toBe(paragraph)
      expect(paragraph.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(sibling)
      expect(row('link')).toBeNull()
      engine.select('link')
      expect(row('link')?.getAttribute('aria-selected')).toBe('true')
      expect(paragraph.getAttribute('aria-expanded')).toBe('true')
      engine.undo()
      expect(paragraph.hasAttribute('aria-expanded')).toBe(false)
      expect(paragraph.hasAttribute('aria-owns')).toBe(false)
      expect(row('link')).toBeNull()
      engine.redo()
      expect(paragraph.getAttribute('aria-expanded')).toBe('true')
      expect(row('tail')?.getAttribute('aria-level')).toBe('3')
      expect(row('other')).toBe(sibling)
      expect(document.activeElement).toBe(sibling)
    } finally {
      panel.destroy()
      box.remove()
    }
  })

  it('跨區段加連結時沿用已掛載的章節與其他列，復原可收回新連結列', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'note', type: 'text', tagName: 'p', content: '閱讀場次細節。' },
            { id: 'target', type: 'text', tagName: 'h2', content: '場次細節' },
            { id: 'aside', type: 'section', name: '備註' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const panel = createLayersPanel(engine, box)
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)
    try {
      engine.select('note')
      const other = row('aside')!
      const heading = row('target')!
      other.focus()
      const capture = captureInlineTextLink(engine.getTree(), 'note', {
        text: '閱讀場次細節。',
        start: 2,
        end: 6,
      })!
      const id = applyInlineTextLink(engine, capture, '', false, 'target')!
      engine.select(id)
      expect(row(id)?.getAttribute('aria-selected')).toBe('true')
      expect(row('target')).toBe(heading)
      expect(document.activeElement).toBe(other)
      engine.undo()
      expect(row(id)).toBeNull()
      expect(row('note')?.hasAttribute('aria-expanded')).toBe(false)
      engine.redo()
      expect(row(id)?.getAttribute('aria-selected')).toBe('true')
      expect(row('target')).toBe(heading)
      expect(row('aside')).toBe(other)
      expect(document.activeElement).toBe(other)
    } finally {
      panel.destroy()
      box.remove()
    }
  })

  it('單節點更新與 Undo／Redo 保留列，操作讀取最新節點狀態', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', name: '舊名稱', content: 'old' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.appendChild(box)
    const panel = createLayersPanel(engine, box)
    const row = box.querySelector<HTMLElement>('.sigil-layer-row[data-layer-id="t"]')!
    const visibility = row.querySelector<HTMLButtonElement>('[data-layer-action="visibility"]')!
    const lock = row.querySelector<HTMLButtonElement>('[data-layer-action="lock"]')!

    visibility.focus()
    engine.update('t', { name: '新名稱', hidden: true, locked: true })
    expect(box.querySelector('.sigil-layer-row[data-layer-id="t"]')).toBe(row)
    expect(document.activeElement).toBe(visibility)
    expect(row.getAttribute('aria-label')).toBe('新名稱')
    expect(row.classList.contains('sigil-layer-row--hidden')).toBe(true)
    expect(row.classList.contains('sigil-layer-row--locked')).toBe(true)
    expect(visibility.getAttribute('aria-pressed')).toBe('true')
    expect(lock.getAttribute('aria-pressed')).toBe('true')

    visibility.click()
    expect(engine.getTree().children?.[0]?.hidden).toBeUndefined()
    expect(visibility.getAttribute('aria-pressed')).toBe('false')
    engine.undo()
    expect(box.querySelector('.sigil-layer-row[data-layer-id="t"]')).toBe(row)
    expect(engine.getTree().children?.[0]?.hidden).toBe(true)
    expect(visibility.getAttribute('aria-pressed')).toBe('true')
    engine.redo()
    expect(box.querySelector('.sigil-layer-row[data-layer-id="t"]')).toBe(row)
    expect(visibility.getAttribute('aria-pressed')).toBe('false')

    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(row.querySelector('label')?.textContent).toBe('圖層名稱')
    expect(renameInput(row).value).toBe('新名稱')
    commitName(row, '最後名稱')
    expect(row.querySelector('.sigil-layer-label')?.textContent).toBe('最後名稱')

    panel.destroy()
    box.remove()
  })

  it('展開分支只掛載插入的元件，收合分支維持收合，其他列及操作焦點保留', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            { id: 'left', type: 'section', children: [{ id: 'a', type: 'text' }] },
            { id: 'right', type: 'section', children: [{ id: 'b', type: 'text' }] },
            { id: 'empty', type: 'section' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const panel = createLayersPanel(engine, box)
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)
    function toggle(id: string) {
      row(id)!.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
    }
    try {
      toggle('right')
      const a = row('a')!,
        left = row('left')!,
        right = row('right')!,
        empty = row('empty')!
      const focus = a.querySelector<HTMLButtonElement>('[data-layer-action=visibility]')!
      focus.focus()
      engine.insert(
        'left',
        { id: 'inserted', type: 'section', children: [{ id: 'grandchild', type: 'text' }] },
        0,
      )
      const ordered = () =>
        Array.from(box.querySelectorAll<HTMLElement>('[role=treeitem]'), (el) => el.dataset.layerId)
      expect(ordered()).toEqual(['root', 'left', 'inserted', 'a', 'right', 'empty'])
      expect(row('inserted')?.getAttribute('aria-level')).toBe('3')
      expect(row('inserted')?.getAttribute('aria-expanded')).toBe('false')
      engine.insert('right', { id: 'hidden', type: 'text' })
      expect(row('right')).toBe(right)
      expect(row('hidden')).toBeNull()
      engine.insert('empty', { id: 'first', type: 'text' })
      expect(row('empty')).toBe(empty)
      expect(empty.getAttribute('aria-expanded')).toBe('false')
      expect(row('first')).toBeNull()
      expect(row('a')).toBe(a)
      expect(row('left')).toBe(left)
      expect(document.activeElement).toBe(focus)
      engine.select('first')
      expect(row('first')?.getAttribute('aria-selected')).toBe('true')
      expect(empty.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(focus)
      toggle('right')
      expect(ordered()).toEqual([
        'root',
        'left',
        'inserted',
        'a',
        'right',
        'b',
        'hidden',
        'empty',
        'first',
      ])
    } finally {
      panel.destroy()
      box.remove()
    }
  })

  it('依最新直接子元件更新圖片連結名稱及展開按鈕，保留原本的圖層列', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            { id: 'link', type: 'section', tagName: 'a', attributes: { href: '#anchor' } },
          ],
        },
      },
    })
    const box = document.createElement('div')
    const panel = createLayersPanel(engine, box)
    const row = box.querySelector<HTMLElement>('[role=treeitem][data-layer-id=link]')!
    try {
      engine.insert('link', { id: 'img', type: 'image' })
      expect(row.getAttribute('aria-label')).toBe('圖片連結')
      expect(row.querySelector('[data-layer-action=toggle]')?.getAttribute('aria-label')).toContain(
        '圖片連結',
      )
      engine.insert('link', { id: 'caption', type: 'text' })
      expect(row.getAttribute('aria-label')).toBe('連結')
      expect(row.querySelector('[data-layer-action=toggle]')?.getAttribute('aria-label')).toContain(
        '連結',
      )
    } finally {
      panel.destroy()
    }
  })

  it.each(['rename', 'select', 'undo'])(
    '較早的訂閱者在 insert 中 %s 時，依最新快照顯示實際的圖層與選取',
    (action) => {
      const engine = createEngine({
        doc: {
          version: 1,
          root: {
            id: 'root',
            type: 'section',
            children: [
              { id: 'empty', type: 'section' },
              { id: 'other', type: 'text' },
            ],
          },
        },
      })
      engine.subscribe((event) => {
        if (event.type !== 'patch' || event.patch.type !== 'insert') return
        if (action === 'rename') engine.update('other', { name: 'after' })
        if (action === 'select') engine.select(event.patch.node.id)
        if (action === 'undo') engine.undo()
      })
      const box = document.createElement('div')
      const panel = createLayersPanel(engine, box)
      const row = (id: string) =>
        box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)
      try {
        engine.insert('empty', { id: 'new', type: 'text' })
        if (action === 'undo') {
          expect(row('new')).toBeNull()
          expect(row('empty')?.hasAttribute('aria-expanded')).toBe(false)
        } else if (action === 'select') {
          expect(row('new')?.getAttribute('aria-selected')).toBe('true')
          expect(row('empty')?.getAttribute('aria-expanded')).toBe('true')
        } else {
          expect(row('other')?.getAttribute('aria-label')).toBe('after')
          row('empty')?.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')?.click()
          expect(row('new')).not.toBeNull()
        }
      } finally {
        panel.destroy()
      }
    },
  )

  it.each(['outside', 'other row'])(
    '已選取的元件插入時同步選取狀態，不搶走 %s 的鍵盤焦點',
    (focus) => {
      const engine = createEngine({
        doc: {
          version: 1,
          root: { id: 'root', type: 'section', children: [{ id: 'other', type: 'text' }] },
        },
      })
      const box = document.createElement('div')
      const outside = document.createElement('button')
      document.body.append(box, outside)
      const panel = createLayersPanel(engine, box)
      try {
        const other = box.querySelector<HTMLElement>('[role=treeitem][data-layer-id=other]')!
        const active = focus === 'outside' ? outside : other
        active.focus()
        engine.select('future')
        engine.insert('root', { id: 'future', type: 'text' })
        const added = box.querySelector<HTMLElement>('[role=treeitem][data-layer-id=future]')!
        expect(added.getAttribute('aria-selected')).toBe('true')
        expect([...box.querySelectorAll('[role=treeitem][tabindex="0"]')]).toEqual([
          focus === 'outside' ? added : other,
        ])
        expect(document.activeElement).toBe(active)
      } finally {
        panel.destroy()
        box.remove()
        outside.remove()
      }
    },
  )

  it('包成版面容器只新增一列，保留展開中的子樹、焦點、原本的鍵盤停靠列並更新深度', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'outside', type: 'text' },
            { id: 'branch', type: 'section', children: [{ id: 'deep', type: 'text' }] },
            { id: 'peer', type: 'text' },
            { id: 'after', type: 'text' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const panel = createLayersPanel(engine, box)
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)!
    try {
      const branch = row('branch'),
        deep = row('deep'),
        outside = row('outside'),
        peer = row('peer')
      engine.select('deep')
      const active = deep.querySelector<HTMLButtonElement>('[data-layer-action=lock]')!
      active.focus()
      engine.wrapChildren!('page', ['branch', 'peer'], {
        id: 'wrap',
        type: 'section',
        tagName: 'div',
        name: '新容器',
      })
      expect(row('outside')).toBe(outside)
      expect(row('branch')).toBe(branch)
      expect(row('peer')).toBe(peer)
      expect(row('deep')).toBe(deep)
      expect(row('wrap').getAttribute('aria-expanded')).toBe('true')
      expect(branch.getAttribute('aria-expanded')).toBe('true')
      expect(branch.getAttribute('aria-level')).toBe('3')
      expect(deep.getAttribute('aria-level')).toBe('4')
      expect(deep.style.paddingInlineStart).toBe('31px')
      expect(peer.getAttribute('aria-level')).toBe('3')
      expect(document.activeElement).toBe(active)
      expect(deep.getAttribute('aria-selected')).toBe('true')
      expect([...box.querySelectorAll('[role=treeitem][tabindex="0"]')]).toEqual([deep])
      expect(
        Array.from(
          box.querySelectorAll<HTMLElement>('[role=treeitem]'),
          (el) => el.dataset.layerId,
        ),
      ).toEqual(['page', 'outside', 'wrap', 'branch', 'deep', 'peer', 'after'])
      row('wrap').focus()
      row('wrap').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      expect(document.activeElement).toBe(branch)
      row('wrap').querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
      expect(row('deep')).toBeNull()
      row('wrap').querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
      expect(row('deep').getAttribute('aria-level')).toBe('4')
    } finally {
      panel.destroy()
      box.remove()
    }
  })

  it.each([true, false])('解除容器會將子圖層提升一層並保留鍵盤停靠點，原容器展開為 %s', (open) => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'before', type: 'text' },
            {
              id: 'card',
              type: 'section',
              tagName: 'div',
              children: [
                { id: 'hero', type: 'section', children: [{ id: 'title', type: 'text' }] },
                { id: 'cta', type: 'button' },
              ],
            },
            { id: 'after', type: 'text' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const panel = createLayersPanel(engine, box)
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)!
    try {
      const before = row('before')
      const title = row('title')
      const active = open
        ? title.querySelector<HTMLButtonElement>('[data-layer-action=lock]')!
        : row('card')
      engine.select(open ? 'title' : 'card')
      if (!open) row('card').querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
      active.focus()
      engine.unwrapChildren!('page', 'card', ['hero', 'cta'])
      expect(row('before')).toBe(before)
      expect(row('card')).toBeNull()
      expect(
        [...box.querySelectorAll<HTMLElement>('[role=treeitem]')].map((el) => el.dataset.layerId),
      ).toEqual(['page', 'before', 'hero', 'title', 'cta', 'after'])
      expect(row('hero').getAttribute('aria-level')).toBe('2')
      expect(row('title').getAttribute('aria-level')).toBe('3')
      expect(row('title').style.paddingInlineStart).toBe('22px')
      expect(row('hero').getAttribute('aria-expanded')).toBe('true')
      if (open) expect(row('title')).toBe(title)
      const selected = open ? row('title') : row('hero')
      expect(selected.getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(open ? active : selected)
      expect([...box.querySelectorAll('[role=treeitem][tabindex="0"]')]).toEqual([selected])
      engine.undo()
      expect(row('card')).toBeTruthy()
      engine.redo()
      expect(row('card')).toBeNull()
    } finally {
      panel.destroy()
      box.remove()
    }
  })

  it('已收合的父層可延後掛載新容器，大綱期間的結構變更也會在切回時同步', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'group',
              type: 'section',
              children: [
                { id: 'a', type: 'text' },
                { id: 'b', type: 'text' },
              ],
            },
          ],
        },
      },
    })
    const box = document.createElement('div')
    const panel = createLayersPanel(engine, box, { headingOutline: true })
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)!
    try {
      const parent = row('group')
      parent.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
      engine.wrapChildren!('group', ['a', 'b'], {
        id: 'closed-wrap',
        type: 'section',
        tagName: 'div',
      })
      expect(row('group')).toBe(parent)
      expect(row('closed-wrap')).toBeNull()
      engine.select('closed-wrap')
      expect(row('closed-wrap').getAttribute('aria-selected')).toBe('true')
      expect(row('closed-wrap').getAttribute('aria-expanded')).toBe('false')
      box.querySelector<HTMLButtonElement>('[data-layer-view=outline]')!.click()
      engine.wrapChildren!('closed-wrap', ['a'], { id: 'inside', type: 'section', tagName: 'div' })
      engine.select('a')
      box.querySelector<HTMLButtonElement>('[data-layer-view=tree]')!.click()
      expect(row('inside').getAttribute('aria-expanded')).toBe('true')
      expect(row('a').getAttribute('aria-level')).toBe('5')
      expect(row('a').getAttribute('aria-selected')).toBe('true')
    } finally {
      panel.destroy()
    }
  })

  it('增量提示的來源快照不符時完整同步目前文件', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'a', type: 'text' },
            { id: 'other', type: 'text' },
          ],
        },
      },
    })
    const api: Engine = {
      ...engine,
      subscribe(listener) {
        return engine.subscribe((event) => {
          if (event.type === 'tree' && event.wrappedChildren)
            listener({
              ...event,
              wrappedChildren: {
                ...event.wrappedChildren,
                from: { ...event.wrappedChildren.from },
              },
            })
          else listener(event)
        })
      },
    }
    const box = document.createElement('div')
    const panel = createLayersPanel(api, box)
    const row = (id: string) =>
      box.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)!
    try {
      const outside = row('other')
      engine.select('a')
      engine.wrapChildren!('page', ['a'], { id: 'wrap', type: 'section', tagName: 'div' })
      expect(row('other')).not.toBe(outside)
      expect(row('wrap').getAttribute('aria-expanded')).toBe('true')
      expect(row('a').getAttribute('aria-selected')).toBe('true')
      expect(row('a').getAttribute('aria-level')).toBe('3')
    } finally {
      panel.destroy()
    }
  })

  it('插入時保留同層列，多節點 Undo／Redo 顯示正確樹', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 'a', type: 'text', name: 'A' }],
        },
      },
    })
    const box = document.createElement('div')
    const panel = createLayersPanel(engine, box)
    const oldA = box.querySelector('.sigil-layer-row[data-layer-id="a"]')

    engine.insert('r', { id: 'b', type: 'text', name: 'B' }, 0)
    expect(
      [...box.querySelectorAll<HTMLElement>('.sigil-layer-row')].map((row) => row.dataset.layerId),
    ).toEqual(['r', 'b', 'a'])
    expect(box.querySelector('.sigil-layer-row[data-layer-id="a"]')).toBe(oldA)
    engine.batch(() => {
      engine.update('a', { name: 'A2' })
      engine.update('b', { name: 'B2' })
    })
    engine.undo()
    expect(
      [...box.querySelectorAll('.sigil-layer-label')].map((label) => label.textContent),
    ).toEqual(['頁面', 'B', 'A'])
    engine.redo()
    expect(
      [...box.querySelectorAll('.sigil-layer-label')].map((label) => label.textContent),
    ).toEqual(['頁面', 'B2', 'A2'])

    panel.destroy()
  })
})
