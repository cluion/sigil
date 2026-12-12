import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const group = (id: string, tagName: string, ...children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  tagName,
  children,
})
function workshop() {
  const anchor = group(
    'anchor',
    'figure',
    group(
      'picture',
      'picture',
      {
        id: 'mobile',
        type: 'section',
        tagName: 'source',
        attributes: { srcset: '/mobile.webp' },
      },
      { id: 'press', type: 'image', attributes: { src: '/press.webp' } },
    ),
    { id: 'caption', type: 'text', tagName: 'figcaption', content: '原本圖說' },
  )
  const album = group('album', 'section', anchor)
  album.name = '版畫'
  return group('page', 'main', album, group('other', 'section'))
}
function writeField(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))

describe.each([
  ['Studio', createInspector],
  ['SDK', createPropsPanel],
] as const)('%s 從照片補入既有相簿', (hostType, panel) => {
  function mount() {
    const shell = document.createElement('div'),
      host = document.createElement('div')
    shell.className = hostType === 'Studio' ? 'sigil-app' : 'sigil-sdk'
    shell.append(host)
    document.body.append(shell)
    const engine = createEngine({ doc: { version: 1, root: workshop() } })
    engine.select('press')
    const added = vi.fn()
    const view = panel(engine, host, {
      assets: { list: () => [{ id: 'ink', name: '油墨盤', url: '/ink.webp' }] },
      onAlbumPhotosAdded: added,
    })
    const trigger = host.querySelector<HTMLButtonElement>('[data-add-album-photos]')!
    const children = () => findNode(engine.getTree(), 'album')!.children!
    async function review() {
      expect(trigger.hidden).toBe(false)
      trigger.click()
      const picker = document.querySelector<HTMLElement>('.sigil-media-backdrop')!
      const button = (selector: string) => picker.querySelector<HTMLButtonElement>(selector)!
      await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
      button('[data-media-index="0"]').click()
      button('[data-media-album-open]').click()
      const caption = picker.querySelector<HTMLInputElement>('[data-album-field=caption]')!
      writeField(caption, '補拍圖說')
      return {
        picker,
        caption,
        submit: button('[data-album-action=submit]'),
        confirm: button('[data-album-action=review-position]'),
        position: picker.querySelector<HTMLElement>('[data-media-album-destination]')!,
      }
    }
    cleanup.push(() => {
      view.destroy()
      engine.destroy()
      shell.remove()
    })
    return { host, shell, engine, added, trigger, children, review }
  }

  it('關閉或套用都回到原按鈕，並保留原照片未套用的圖說', async () => {
    const { host, engine, added, trigger, children, review } = mount()
    const original = engine.getTree()
    host.querySelector<HTMLButtonElement>('[data-figure-caption-open]')!.click()
    const draft = () => host.querySelector<HTMLTextAreaElement>('[data-figure-caption-text]')!
    writeField(draft(), '待確認的原圖說')
    const cancelled = await review()
    for (let i = 0; i < 2; i++)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(cancelled.picker.isConnected).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(added).not.toHaveBeenCalled()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    expect(draft().value).toBe('待確認的原圖說')
    const accepted = await review()
    accepted.submit.click()
    expect(accepted.picker.isConnected).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(added).toHaveBeenCalledExactlyOnceWith(1)
    expect(draft().value).toBe('待確認的原圖說')
    expect(findNode(engine.getTree(), 'caption')!.content).toBe('原本圖說')
    expect(children()[1]!.children?.[1]?.content).toBe('補拍圖說')
    expect(engine.getSelection()).toBe('press')
    engine.undo()
    expect(engine.getTree()).toBe(original)
  })

  it('切換預覽會關閉選圖器，舊的確認控制不能寫入', async () => {
    const { shell, engine, added, review } = mount()
    const original = engine.getTree(),
      { picker, submit } = await review()
    if (hostType === 'Studio') shell.dataset.mode = 'preview'
    else shell.dataset.preview = ''
    await vi.waitFor(() => expect(picker.isConnected).toBe(false))
    submit.click()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    expect(added).not.toHaveBeenCalled()
  })

  it('原圖或手機圖源更換後，核對新版位置仍須再次確認才加入', async () => {
    const { engine, added, children, review } = mount()
    const { picker, caption, position, submit, confirm } = await review()
    for (const [id, attributes, filename] of [
      ['press', { src: '/new-print.webp' }, 'new-print.webp'],
      ['mobile', { srcset: '/new-mobile.webp' }, 'new-mobile.webp'],
    ] as const) {
      engine.update(id, { attributes })
      const before = engine.getTree()
      submit.click()
      expect(picker.isConnected).toBe(true)
      expect(caption.value).toBe('補拍圖說')
      expect(confirm.hidden).toBe(false)
      expect(engine.getTree()).toBe(before)
      confirm.click()
      expect(position.textContent).toContain(filename)
      expect(confirm.hidden).toBe(true)
      expect(document.activeElement).toBe(submit)
      expect(engine.getTree()).toBe(before)
      expect(added).not.toHaveBeenCalled()
    }
    submit.click()
    expect(picker.isConnected).toBe(false)
    expect(children()).toHaveLength(2)
    expect(children()[1]!.children?.[1]?.content).toBe('補拍圖說')
    expect(added).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('原照片移到另一相簿後，核對不能改寫目的地', async () => {
    const { engine, added, children, review } = mount()
    const { picker, confirm, submit, caption } = await review()
    engine.update('press', { attributes: { src: '/new-print.webp' } })
    submit.click()
    expect(confirm.hidden).toBe(false)
    engine.move('anchor', 'other')
    const before = engine.getTree()
    confirm.click()
    expect(confirm.hidden).toBe(true)
    submit.click()
    expect(picker.isConnected).toBe(true)
    expect(caption.value).toBe('補拍圖說')
    const albumError = picker.querySelector('[data-media-album-review] [role=alert]')
    expect(albumError?.textContent).toContain('相簿已變更')
    expect(albumError?.closest('[hidden]')).toBeNull()
    expect(engine.getTree()).toBe(before)
    expect(children()).toHaveLength(0)
    expect(findNode(before, 'other')!.children).toHaveLength(1)
    expect(added).not.toHaveBeenCalled()
  })
})
