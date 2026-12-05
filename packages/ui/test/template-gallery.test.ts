import { afterEach, expect, it, vi } from 'vitest'
import { createEngine } from '@cluion/sigil-core'
import { createBlocksPanel, type BlockDef } from '../src/blocks-panel.js'
import { galleryImageFilename } from '../src/page-images.js'

function makeBlock(index: number): BlockDef {
  const templateSource = {
    id: 'heading-' + index,
    type: 'text',
    tagName: 'h2',
    content: 'Edition ' + index,
  }
  return {
    id: 'cover-' + index,
    label: 'Cover',
    category: 'Exhibitions',
    templateSource,
    preview: vi.fn(() => structuredClone(templateSource)),
    create: vi.fn(() => ({ ...templateSource, id: 'inserted-' + index })),
  }
}

function panelWith(blocks: BlockDef[]) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'root', type: 'section', children: [] } },
  })
  const box = document.createElement('section')
  document.body.append(box)
  const panel = createBlocksPanel(engine, box, document.createElement('iframe'), blocks, {
    blockPinStorageKey: false,
  })
  const gallery = box.querySelector<HTMLButtonElement>('.sigil-blocks-gallery-filter')!
  const search = box.querySelector<HTMLInputElement>('input[type=search]')!
  const cards = () => [...box.querySelectorAll<HTMLButtonElement>('.sigil-block-item')]
  const type = (value: string) => {
    search.value = value
    search.dispatchEvent(new Event('input', { bubbles: true }))
  }
  return {
    engine,
    box,
    panel,
    gallery,
    search,
    cards,
    type,
    destroy() {
      panel.destroy()
      engine.destroy()
    },
  }
}
afterEach(() => document.body.replaceChildren())

it('uses only image filenames as displayable and searchable URL hints', () => {
  expect(galleryImageFilename('covers/%E5%A4%8F%E6%97%A5.webp?size=small#art')).toBe('夏日.webp')
  for (const value of [
    'https://user@example.test/cover.jpg',
    'data:image/png;base64,AAAA',
    '/download?name=cover.png',
    '/area%2Fcover.png',
    'file:///private/cover.png',
  ]) {
    expect(galleryImageFilename(value)).toBe('')
  }
})

it('searches static content, describes same-name controls, and restores both search fields and the pinned scope', () => {
  const first = makeBlock(1)
  const second = makeBlock(2)
  const builtIn = { id: 'cover-kit', label: 'Cover kit', create: vi.fn(), preview: vi.fn() }
  const ui = panelWith([builtIn, first, second])
  try {
    ui.type('kit')
    ui.box.querySelector<HTMLButtonElement>('.sigil-block-pin')!.click()
    ui.box.querySelector<HTMLButtonElement>('.sigil-blocks-pin-filter')!.click()
    ui.gallery.click()
    expect(ui.cards().map((b) => b.dataset.blockId)).toEqual(['cover-1', 'cover-2'])
    expect(ui.search.value).toBe('')
    ui.type('exhibitions edition 2')
    expect(ui.cards()).toHaveLength(1)
    const row = ui.cards()[0]!.closest('.sigil-block-row')!
    for (const button of row.querySelectorAll('button')) {
      const desc = document.getElementById(button.getAttribute('aria-describedby')!)
      expect(desc?.textContent).toContain('Edition 2')
    }
    ui.gallery.click()
    expect(ui.search.value).toBe('kit')
    expect(ui.box.querySelector('.sigil-blocks-pin-filter')?.getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(ui.cards()[0]!.dataset.blockId).toBe('cover-kit')
    ui.gallery.click()
    expect(ui.search.value).toBe('exhibitions edition 2')
    expect(ui.panel.revealBlock?.(second.id)).toBe(true)
    expect(document.activeElement).toBe(ui.cards()[0])
    expect(ui.gallery.getAttribute('aria-pressed')).toBe('true')
    expect(ui.engine.canUndo()).toBe(false)
    for (const block of [builtIn, first, second]) {
      expect(block.create).not.toHaveBeenCalled()
      expect(block.preview).not.toHaveBeenCalled()
    }
    ui.cards()[0]!.click()
    expect(ui.engine.getSelection()).toBe('inserted-2')
  } finally {
    ui.destroy()
  }
})

it('pages through keyboard results and reveals a later saved template directly', () => {
  const templates = Array.from({ length: 31 }, (_, i) => makeBlock(i + 1))
  const ui = panelWith(templates)
  try {
    ui.gallery.click()
    expect(ui.cards()).toHaveLength(12)
    ui.cards()[11]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(ui.cards()).toHaveLength(24)
    expect(document.activeElement).toBe(ui.cards()[12])
    expect(ui.panel.revealBlock?.('cover-31')).toBe(true)
    expect(ui.cards()).toHaveLength(31)
    expect(document.activeElement).toBe(ui.cards()[30])
    ui.type('Edition 31')
    expect(ui.cards().map((b) => b.dataset.blockId)).toEqual(['cover-31'])
    ui.type('')
    expect(ui.cards()).toHaveLength(12)
    ui.box.querySelector<HTMLButtonElement>('.sigil-gallery-more')!.click()
    expect(document.activeElement).toBe(ui.cards()[12])
  } finally {
    ui.destroy()
  }
})

it('updates excerpts on reload and leaves an accessible exit after the last template is removed', () => {
  const old = makeBlock(1)
  const ui = panelWith([old])
  try {
    ui.gallery.click()
    expect(ui.cards()[0]!.textContent).toContain('Edition 1')
    old.templateSource!.content = 'Winter print'
    ui.panel.reload([old])
    ui.type('winter')
    expect(ui.cards()).toHaveLength(1)
    ui.panel.reload([])
    expect(ui.gallery.hidden).toBe(false)
    expect(ui.box.textContent).toContain('尚無範本')
    ui.gallery.click()
    expect(ui.gallery.hidden).toBe(true)
    expect(document.activeElement).toBe(ui.search)
  } finally {
    ui.destroy()
  }
})
