import { afterEach, describe, expect, it } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { readAlbumOrder, readReorderPhoto } from '../src/album-order.js'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const photo = (id: string): ComponentNode => ({
  id,
  type: 'image',
  attributes: { src: '/' + id + '.webp', alt: '工作坊' },
})
const group = (id: string, tagName: string, ...children: ComponentNode[]): ComponentNode => ({
  id,
  tagName,
  type: 'section',
  children,
})
function workshop() {
  return group(
    'album',
    'section',
    group('red', 'figure', photo('red-print')),
    group(
      'blue',
      'figure',
      { id: 'blue-caption', type: 'text', tagName: 'figcaption', content: '初版校稿' },
      group(
        'catalog',
        'a',
        group(
          'responsive',
          'picture',
          {
            id: 'blue-mobile',
            type: 'element',
            tagName: 'source',
            attributes: { srcset: '/blue-small.webp' },
          },
          photo('blue-print'),
        ),
      ),
    ),
    group('yellow', 'figure', photo('yellow-print')),
  )
}
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose()
})

it('identifies native photo figures independently of names, attributes, language or layout', () => {
  const root = workshop(),
    source = findNode(root, 'blue-print')!,
    caption = findNode(root, 'blue-caption')!
  expect(readReorderPhoto(root.children![1]!)).toEqual({ image: source, caption })
  expect(readAlbumOrder(root, source.id)).toEqual({
    albumId: 'album',
    figureId: 'blue',
    imageId: 'blue-print',
  })
  expect(readAlbumOrder(root, 'blue-caption')).toBeNull()
  const opaque = { richText: { supports: (n: ComponentNode) => n.id === 'blue-caption' } }
  expect(readReorderPhoto(root.children![1]!, opaque)).toEqual({
    image: source,
    caption: undefined,
  })
  expect(
    readAlbumOrder(root, source.id, { richText: { supports: (n) => n.id === 'catalog' } }),
  ).toBeNull()
  root.children!.push({ id: 'unrelated', type: 'text', content: '散文' })
  expect(readAlbumOrder(root, source.id)).toBeNull()
  root.children!.pop()
  root.children![2]!.children!.push(photo('another-photo'))
  expect(readAlbumOrder(root, source.id)).toBeNull()
})

it('offers the shortcut only when the selected photo can move inside its own unlocked segment', () => {
  const root = workshop()
  const selected = 'blue-print'
  root.children![0]!.locked = true
  expect(readAlbumOrder(root, selected)).toBeTruthy()
  root.children![2]!.locked = true
  expect(readAlbumOrder(root, selected)).toBeNull()
  root.children![2]!.locked = false
  findNode(root, 'responsive')!.locked = true
  expect(readAlbumOrder(root, selected)).toBeNull()
  delete findNode(root, 'responsive')!.locked
  const page = group('page', 'main', root)
  page.attributes = { inert: '' }
  expect(readAlbumOrder(page, selected)).toBeNull()
})

describe.each([
  ['Studio', createInspector],
  ['SDK', createPropsPanel],
] as const)('%s 的相簿照片入口', (_, panel) => {
  function openPanel() {
    const engine = createEngine({ doc: { version: 1, root: workshop() } })
    const host = document.createElement('div')
    document.body.append(host)
    engine.select('blue-print')
    const i18n = createI18n({ zh: {}, en: {} }, 'zh')
    const view = panel(engine, host, { i18n })
    const button = host.querySelector<HTMLButtonElement>('[data-reorder-album-photos]')!
    const dialog = () => document.querySelector<HTMLDialogElement>('.sigil-reorder-dialog')
    const action = (key: string) =>
      dialog()!.querySelector<HTMLButtonElement>('[data-caption="' + key + '"]')!
    const captionDraft = () =>
      host.querySelector<HTMLTextAreaElement>('[data-figure-caption-text]')!
    cleanup.push(() => {
      view.destroy()
      engine.destroy()
      host.remove()
    })
    return { engine, host, button, i18n, dialog, action, captionDraft }
  }
  it('取消與套用均保留照片選取與未套用的圖說，並復原整次順序變更', () => {
    const { engine, host, button, i18n, dialog, action, captionDraft } = openPanel()
    const root = engine.getTree(),
      blue = root.children![1]!
    host.querySelector<HTMLButtonElement>('[data-figure-caption-open]')!.click()
    captionDraft().value = '未套用的校稿'
    captionDraft().dispatchEvent(new Event('input', { bubbles: true }))
    expect(button.hidden).toBe(false)
    expect(button.textContent).toBe('排列相簿照片')
    i18n.setLocale('en')
    expect(button.textContent).toBe('Arrange album photos')
    button.focus()
    button.click()
    expect(dialog()!.querySelector<HTMLElement>('[aria-selected=true]')?.dataset.childId).toBe(
      'blue',
    )
    action('last').click()
    action('cancel').click()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    expect(engine.getSelection()).toBe('blue-print')
    expect(document.activeElement).toBe(button)
    button.click()
    action('first').click()
    action('apply').click()
    expect(engine.getTree().children!.map((n) => n.id)).toEqual(['blue', 'red', 'yellow'])
    expect(engine.getTree().children![0]).toBe(blue)
    expect(engine.getSelection()).toBe('blue-print')
    expect(document.activeElement).toBe(button)
    expect(captionDraft().value).toBe('未套用的校稿')
    expect(findNode(engine.getTree(), 'blue-caption')!.content).toBe('初版校稿')
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree().children![0]).toBe(blue)
  })
  it('已離開照片設定不可再開啟或套用原相簿順序', async () => {
    const { engine, host, button, dialog, action } = openPanel()
    const root = engine.getTree()
    host.inert = true
    button.click()
    expect(dialog()).toBeNull()
    host.inert = false
    button.click()
    action('last').click()
    engine.select('red-print')
    expect(dialog()).toBeNull()
    expect(engine.getTree()).toBe(root)
    engine.insert('album', { id: 'inserted', type: 'text', content: '其他內容' })
    expect(button.hidden).toBe(true)
    button.click()
    expect(dialog()).toBeNull()
  })
})
