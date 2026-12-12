import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel, type PropsPanelOptions } from '../src/props.js'

const children: ComponentNode[] = [
  {
    id: 'figure',
    type: 'section',
    tagName: 'figure',
    children: [
      { id: 'image', type: 'image', attributes: { src: '/proof.jpg', alt: '工作坊的試印' } },
      { id: 'caption', type: 'text', tagName: 'figcaption', content: '舊圖說' },
    ],
  },
  { id: 'other', type: 'image', attributes: { src: '/another.jpg' } },
]
const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.()
})
function setup(panel: typeof createInspector | typeof createPropsPanel, opts?: PropsPanelOptions) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'root', type: 'section', children: structuredClone(children) } },
  })
  engine.select('image')
  const host = document.createElement('div')
  document.body.append(host)
  const i18n = createI18n({ zh: {}, en: {} }, 'zh')
  const view = panel(engine, host, { i18n, ...opts })
  cleanup.push(() => {
    view.destroy()
    engine.destroy()
    host.remove()
  })
  const button = (action: string) =>
    host.querySelector<HTMLButtonElement>('[data-figure-caption-' + action + ']')!
  const input = () => host.querySelector<HTMLTextAreaElement>('[data-figure-caption-text]')!
  function write(value: string) {
    input().value = value
    input().dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(key: string, init: KeyboardEventInit = {}) {
    input().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    )
  }
  return {
    engine,
    host,
    view,
    i18n,
    button,
    input,
    write,
    key,
    getCaption: () =>
      findNode(engine.getTree(), 'figure')?.children?.find((n) => n.tagName === 'figcaption'),
  }
}

describe.each([
  ['Studio', createInspector],
  ['SDK', createPropsPanel],
] as const)('%s 的圖片圖說', (_, panel) => {
  it('可用鍵盤輸入多行圖說、取消或套用，語系切換仍保留游標與草稿', () => {
    const h = setup(panel)
    h.button('open').click()
    expect(h.input()).toBe(document.activeElement)
    expect(h.host.querySelector('[data-caption-photo]')?.textContent).toBe('工作坊的試印')
    h.write('第一行\n第二行 <&>')
    h.key('Enter', { ctrlKey: true, isComposing: true })
    expect(h.getCaption()?.content).toBe('舊圖說')
    h.i18n.setLocale('en')
    expect(h.input()).toBe(document.activeElement)
    expect(h.input().value).toBe('第一行\n第二行 <&>')
    expect(h.button('apply').textContent).toBe('Apply caption')
    h.key('Enter', { metaKey: true })
    expect(h.getCaption()?.content).toBe('第一行\n第二行 <&>')
    expect(document.activeElement).toBe(h.button('open'))
    expect(h.host.querySelector('[data-figure-caption-summary]')?.textContent).toBe(
      '第一行\n第二行 <&>',
    )
    expect(h.engine.getSelection()).toBe('image')
    h.button('open').click()
    h.write('取消改稿')
    h.key('Escape')
    expect(h.getCaption()?.content).toBe('第一行\n第二行 <&>')
    expect(document.activeElement).toBe(h.button('open'))
    h.engine.undo()
    expect(h.getCaption()?.content).toBe('舊圖說')
  })
  it('先清空草稿再確認移除，能新增圖說並復原', () => {
    const h = setup(panel)
    h.button('open').click()
    h.button('remove').click()
    expect(h.getCaption()?.content).toBe('舊圖說')
    expect(h.input().value).toBe('')
    expect(h.button('apply').textContent).toBe('確認移除')
    expect(document.activeElement).toBe(h.button('apply'))
    h.button('apply').click()
    expect(h.getCaption()).toBeUndefined()
    expect(h.button('open').textContent).toBe('新增圖說')
    h.button('open').click()
    h.write('重新加入')
    h.button('apply').click()
    expect(h.getCaption()?.content).toBe('重新加入')
    expect(document.activeElement).toBe(h.button('open'))
    h.engine.undo()
    expect(h.getCaption()).toBeUndefined()
    h.engine.undo()
    expect(h.getCaption()?.id).toBe('caption')
  })
  it('編輯期間外部變更不會覆寫，重載後可繼續', () => {
    const h = setup(panel)
    h.button('open').click()
    h.write('我的修改')
    h.engine.update('caption', { content: '外部文字' })
    expect(h.input().value).toBe('我的修改')
    expect(h.button('apply').disabled).toBe(true)
    expect(h.button('reload').hidden).toBe(false)
    h.key('Enter', { ctrlKey: true })
    expect(h.getCaption()?.content).toBe('外部文字')
    h.button('reload').click()
    expect(h.input().value).toBe('外部文字')
    expect(document.activeElement).toBe(h.input())
    h.write('校訂後')
    h.button('apply').click()
    expect(h.getCaption()?.content).toBe('校訂後')
  })
  it('開啟圖說後換圖會要求重新載入，避免把舊草稿套給新照片', () => {
    const h = setup(panel)
    h.button('open').click()
    h.write('第一張照片的草稿')
    h.engine.update('image', { attributes: { src: '/second.jpg', alt: '第二張照片' } })
    expect(h.button('apply').disabled).toBe(true)
    expect(h.input().value).toBe('第一張照片的草稿')
    h.button('reload').click()
    expect(h.host.querySelector('[data-caption-photo]')?.textContent).toBe('第二張照片')
    expect(h.input().value).toBe('舊圖說')
  })
  it('宿主拒絕保留可修正的草稿，檢查期間關閉面板也不會寫入', () => {
    let hide: () => void = () => {}
    const validate = vi
      .fn()
      .mockReturnValueOnce('文字太長 <&>')
      .mockImplementationOnce(() => {
        hide()
      })
    const h = setup(panel, { validateGalleryDocument: validate })
    hide = () => {
      h.host.hidden = true
    }
    h.button('open').click()
    h.write('我的草稿')
    h.button('apply').click()
    expect(h.host.querySelector('[data-figure-caption-error]')?.textContent).toBe('文字太長 <&>')
    expect(h.input().value).toBe('我的草稿')
    expect(document.activeElement).toBe(h.input())
    expect(h.getCaption()?.content).toBe('舊圖說')
    h.write('已修改')
    h.button('apply').click()
    expect(h.getCaption()?.content).toBe('舊圖說')
    h.host.hidden = false
    h.button('apply').click()
    expect(h.getCaption()?.content).toBe('已修改')
    expect(validate.mock.calls.map((call) => call[1])).toEqual([
      'edit-caption',
      'edit-caption',
      'edit-caption',
    ])
  })
  it('無 figure 的圖片不提供編輯，切換選取或銷毀後舊表單無法寫入', () => {
    const h = setup(panel)
    h.button('open').click()
    h.write('未送出')
    const old = h.button('apply')
    h.engine.select('other')
    expect(h.button('open').closest('[hidden]')).toBeTruthy()
    old.click()
    h.engine.select('image')
    h.button('open').click()
    expect(h.input().value).toBe('舊圖說')
    h.write('銷毀時未送出')
    h.view.destroy()
    old.click()
    expect(h.getCaption()?.content).toBe('舊圖說')
  })
})
