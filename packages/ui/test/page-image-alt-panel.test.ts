import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import {
  createPageImageAltPanel,
  type PageImageAltPanelOptions,
} from '../src/page-image-alt-panel.js'

const tidy: (() => void)[] = []
afterEach(() => {
  while (tidy.length) tidy.pop()?.()
})
function image(id: string, alt?: string, name = id): ComponentNode {
  return {
    id,
    type: 'image',
    name,
    attributes: alt === undefined ? { src: '/photo.png' } : { src: '/photo.png', alt },
  }
}
function setup(
  children: ComponentNode[] = [image('one'), image('two', ''), image('three', '湖岸')],
  opts: PageImageAltPanelOptions = {},
) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'root', type: 'section', name: '活動', children } },
  })
  const i18n = createI18n({ en: {}, zh: {} }, 'zh')
  const panel = createPageImageAltPanel(engine, { i18n, ...opts })
  document.body.append(panel.el)
  tidy.push(() => {
    panel.destroy()
    engine.destroy()
  })
  const el = panel.el
  const get = (action: string) =>
    el.querySelector<HTMLButtonElement>('[data-alt-action="' + action + '"]')!
  const select = (id: string) =>
    el.querySelector<HTMLElement>('[data-image-id="' + id + '"]')!.click()
  const alt = el.querySelector('textarea')!
  const search = el.querySelector('input')!
  const filter = el.querySelector('select')!
  const list = el.querySelector<HTMLElement>('[role=listbox]')!
  const status = el.querySelector('.sigil-alt-feedback')!
  const model = (id: string) => findNode(engine.getTree(), id)?.attributes?.alt
  const enter = (value: string) => {
    alt.value = value
    alt.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const find = (value: string) => {
    search.value = value
    search.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const only = (value: string) => {
    filter.value = value
    filter.dispatchEvent(new Event('change', { bubbles: true }))
  }
  return {
    engine,
    i18n,
    panel,
    el,
    get,
    select,
    alt,
    search,
    filter,
    list,
    status,
    model,
    enter,
    find,
    only,
  }
}
function key(el: HTMLElement, key: string, isComposing = false) {
  el.dispatchEvent(
    new KeyboardEvent('keydown', { key, isComposing, bubbles: true, cancelable: true }),
  )
}
describe('全頁圖片替代文字', () => {
  it('圖源檢查完成時保留輸入法正在組字的描述', async () => {
    const ui = setup([{ ...image('one'), attributes: { alt: '原描述' } }])
    ui.get('check-sources').click()
    ui.alt.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    ui.enter('新描述')

    await vi.waitFor(() => expect(ui.panel.snapshot().sourceChecks).toBeDefined())
    expect(ui.filter.value).toBe('all')
    expect(ui.alt.value).toBe('新描述')
    ui.alt.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))

    expect(ui.panel.snapshot().drafts.get('one')?.text).toBe('新描述')
    expect(ui.get('check-sources').textContent).toBe('檢查圖源載入')
  })

  it('預覽圖源稍後載入成功時會清除失敗提示並恢復縮圖', () => {
    const ui = setup()
    const image = ui.el.querySelector('picture img')!
    const status = ui.el.querySelector<HTMLElement>('.sigil-alt-preview-feedback')!
    image.dispatchEvent(new Event('error'))
    expect(status.hidden).toBe(false)
    expect(status.textContent).toBe('圖片無法載入。')
    image.dispatchEvent(new Event('load'))
    expect(status.hidden).toBe(true)
    expect(ui.el.querySelector<HTMLButtonElement>('.sigil-alt-thumb')?.disabled).toBe(false)
  })

  it('草稿清單翻頁保留各頁勾選，整批可一次復原', () => {
    const ids = Array.from({ length: 14 }, (_, index) => `photo-${index}`)
    const ui = setup(ids.map((id) => image(id)))
    for (const id of ids) {
      ui.select(id)
      ui.enter(`描述 ${id}`)
    }
    ui.get('review-drafts').click()
    const review = ui.el.querySelector<HTMLElement>('.sigil-alt-drafts')!
    review.querySelector<HTMLInputElement>('[data-alt-draft-id=photo-0] input')!.click()
    review.querySelector<HTMLButtonElement>('.sigil-alt-draft-pages button:last-child')!.click()
    review.querySelector<HTMLInputElement>('[data-alt-draft-id=photo-13] input')!.click()
    review.querySelector<HTMLButtonElement>('.sigil-alt-draft-pages button:first-child')!.click()
    expect(
      review.querySelector<HTMLInputElement>('[data-alt-draft-id=photo-0] input')!.checked,
    ).toBe(false)
    review.querySelector<HTMLButtonElement>('button.sigil-alt-primary')!.click()
    expect(ids.filter((id) => ui.model(id))).toEqual(ids.slice(1, -1))
    expect(ui.panel.snapshot().drafts.size).toBe(2)
    ui.engine.undo()
    expect(ids.some((id) => ui.model(id))).toBe(false)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('批次驗證先檢查全部所選草稿，遇到宿主拒絕時保留其他內容供重新確認', () => {
    const ui = setup([image('allowed'), image('rejected')], {
      acceptsImageAttribute: (_name, value) => value !== '宿主無法接受的描述',
    })
    ui.enter('可套用描述')
    ui.select('rejected')
    ui.enter('宿主無法接受的描述')
    ui.get('review-drafts').click()
    const apply = ui.el.querySelector<HTMLButtonElement>('.sigil-alt-drafts .sigil-alt-primary')!
    expect(apply.disabled).toBe(false)
    const before = ui.engine.getTree()
    apply.click()
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.engine.canUndo()).toBe(false)
    expect(ui.el.querySelector('[data-alt-draft-id=rejected]')?.textContent).toContain('無法儲存')
    expect(apply.disabled).toBe(true)

    ui.el.querySelector<HTMLInputElement>('[data-alt-draft-id=rejected] input')!.click()
    expect(apply.disabled).toBe(false)
    apply.click()
    expect(ui.model('allowed')).toBe('可套用描述')
    expect(ui.model('rejected')).toBeUndefined()
    expect(ui.panel.snapshot().drafts.get('rejected')?.text).toBe('宿主無法接受的描述')
    ui.engine.undo()
    expect(ui.model('allowed')).toBeUndefined()
  })

  it('同一來源的每一處用途各自計數、顯示與提交，鍵入不改文件，復原只需一次', async () => {
    const ui = setup([
      image('a', undefined, '活動照'),
      image('b', '原有描述', '活動照'),
      image('c', ' '),
      image('d', ''),
    ])
    expect(ui.el.querySelector('.sigil-alt-count')?.textContent).toBe('待補 2 · 已填 1 · 裝飾 1')
    expect(ui.list.querySelector('[data-image-id=a]')?.textContent).toContain('活動照 · 1')
    expect(ui.list.querySelector('[data-image-id=b]')?.textContent).toContain('活動照 · 2')
    expect(ui.el.querySelectorAll('img')).toHaveLength(1)
    ui.enter('志工介紹導覽路線')
    expect(ui.panel.hasDraft()).toBe(true)
    expect(ui.engine.canUndo()).toBe(false)
    ui.get('apply').click()
    expect(ui.model('a')).toBe('志工介紹導覽路線')
    expect(ui.model('b')).toBe('原有描述')
    expect(ui.engine.getHistory().entries).toHaveLength(2)
    expect(ui.panel.hasDraft()).toBe(false)
    ui.engine.undo()
    await Promise.resolve()
    expect(ui.alt.value).toBe('')
    expect(ui.model('a')).toBeUndefined()
    expect(ui.engine.canUndo()).toBe(false)
    ui.get('mark').click()
    expect(ui.model('a')).toBe('')
    expect(ui.get('mark').disabled).toBe(true)
    ui.enter('新版描述')
    key(ui.alt, 'Enter')
    expect(ui.model('a')).toBe('新版描述')
  })
  it('切圖、篩選、語系與無關元件異動保留不同草稿，失焦不套用', async () => {
    const ui = setup()
    ui.enter('未送出 A')
    ui.only('described')
    expect(ui.alt.value).toBe('湖岸')
    ui.enter('未送出 B')
    ui.i18n.setLocale('en')
    expect(ui.get('apply').textContent).toBe('Apply description')
    expect(ui.alt.value).toBe('未送出 B')
    ui.only('all')
    ui.find('one')
    expect(ui.alt.value).toBe('未送出 A')
    ui.engine.update('three', { name: '河畔' })
    await Promise.resolve()
    expect(ui.alt.value).toBe('未送出 A')
    ui.get('apply').click()
    expect(ui.panel.hasDraft()).toBe(true)
    expect(ui.model('three')).toBe('湖岸')
    ui.find('河畔 photo')
    expect(ui.alt.value).toBe('未送出 B')
    ui.get('apply').click()
    expect(ui.panel.hasDraft()).toBe(false)
    expect(ui.model('three')).toBe('未送出 B')
  })
  it('外部換 alt 或 picture 的來源時保留草稿，禁止舊內容覆寫；只有明確重新載入才清除', async () => {
    const ui = setup([
      {
        id: 'pic',
        type: 'section',
        tagName: 'picture',
        children: [
          {
            id: 'source',
            type: 'section',
            tagName: 'source',
            attributes: { srcset: '/wide.png', media: '(min-width:500px)' },
          },
          image('one'),
        ],
      },
    ])
    const source = ui.el.querySelector('picture source')!
    expect(source.getAttribute('srcset')).toBe('/wide.png')
    const device = ui.el.querySelectorAll<HTMLSelectElement>('select')[1]!
    device.value = 'mobile'
    device.dispatchEvent(new Event('change', { bubbles: true }))
    expect(ui.el.querySelector('picture source')).toBe(source)
    expect(source.getAttribute('media')).toBe('(min-width:500px)')
    ui.enter('原圖草稿')
    ui.engine.update('source', { attributes: { srcset: '/new.png' } })
    ui.get('apply').click()
    await Promise.resolve()
    expect(ui.status.textContent).toContain('已變更')
    expect(ui.alt.value).toBe('原圖草稿')
    expect(ui.model('one')).toBeUndefined()
    expect(ui.get('apply').disabled).toBe(true)
    expect(ui.get('reload').hidden).toBe(false)
    ui.get('reload').click()
    expect(ui.alt.value).toBe('')
    expect(ui.panel.hasDraft()).toBe(false)
    ui.enter('第二筆草稿')
    ui.engine.update('one', { attributes: { alt: '外部新版' } })
    await Promise.resolve()
    expect(ui.alt.value).toBe('第二筆草稿')
    ui.get('reload').click()
    expect(ui.alt.value).toBe('外部新版')
  })
  it('保留草稿後仍要另行套用，且無法覆蓋核對後才出現的外部變更', async () => {
    const ui = setup([image('one', '原本描述')])
    ui.enter('新版草稿')
    ui.engine.update('one', { attributes: { src: '/replacement.png' } })
    await Promise.resolve()

    expect(ui.get('apply').disabled).toBe(true)
    expect(ui.get('keep-draft').hidden).toBe(false)
    ui.get('keep-draft').click()
    expect(ui.model('one')).toBe('原本描述')
    expect(ui.get('apply').disabled).toBe(false)

    ui.engine.update('one', { attributes: { alt: '別人剛寫的描述' } })
    ui.get('apply').click()
    expect(ui.model('one')).toBe('別人剛寫的描述')
    expect(ui.alt.value).toBe('新版草稿')
    expect(ui.get('apply').disabled).toBe(true)
  })

  it('組字期間來源被移除，草稿不會流到下一張；可複製或捨棄', async () => {
    const ui = setup()
    ui.alt.dispatchEvent(new Event('compositionstart'))
    ui.enter('組字')
    ui.engine.remove('one')
    await Promise.resolve()
    key(ui.alt, 'Enter', true)
    ui.alt.dispatchEvent(new Event('compositionend'))
    expect(ui.alt.value).toBe('組字')
    expect(ui.alt.readOnly).toBe(true)
    expect(ui.status.textContent).toContain('不在頁面上')
    expect(ui.get('apply').disabled).toBe(true)
    expect(ui.model('two')).toBe('')
    expect(ui.panel.hasDraft()).toBe(true)
    ui.get('reload').click()
    expect(ui.panel.hasDraft()).toBe(false)
    expect(ui.alt.readOnly).toBe(false)
  })
  it('連結依靠圖片命名時列待補且禁裝飾，可改描述；上鎖分支唯讀可定位', () => {
    const onReveal = vi.fn()
    const ui = setup(
      [
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          attributes: { href: '/join' },
          children: [image('link-img', '')],
        },
        { id: 'lock', type: 'section', locked: true, children: [image('lock-img')] },
      ],
      { onReveal },
    )
    expect(ui.el.querySelector('.sigil-alt-count')?.textContent).toBe('待補 2 · 已填 0 · 裝飾 0')
    expect(ui.get('mark').disabled).toBe(true)
    expect(ui.el.querySelector('.sigil-alt-note')?.textContent).toContain('為連結或按鈕提供名稱')
    ui.enter('報名')
    ui.get('apply').click()
    expect(ui.model('link-img')).toBe('報名')
    ui.select('lock-img')
    expect(ui.alt.disabled).toBe(true)
    expect(ui.get('mark').disabled).toBe(true)
    ui.get('reveal').click()
    expect(onReveal).toHaveBeenCalledWith('lock-img')
    expect(ui.engine.getHistory().entries).toHaveLength(2)
  })
  it('輸入拒絕保留草稿，未提供可顯示來源與沒有圖片時可導覽；銷毀後不再寫入', () => {
    const ui = setup([{ id: 'orphan', type: 'image', attributes: { src: 'file:///missing' } }], {
      acceptsImageAttribute: (_key, val) => val.length <= 4,
    })
    expect(ui.el.querySelector('picture')?.hidden).toBe(true)
    ui.enter('long description')
    ui.get('apply').click()
    expect(ui.status.textContent).toContain('無法儲存')
    expect(ui.model('orphan')).toBeUndefined()
    expect(ui.panel.hasDraft()).toBe(true)
    ui.panel.focus()
    expect(document.activeElement).toBe(ui.search)
    ui.find('no match')
    expect(ui.el.textContent).toContain('沒有符合的圖片')
    ui.panel.destroy()
    ui.get('mark').click()
    expect(ui.engine.canUndo()).toBe(false)
    const empty = setup([])
    expect(empty.list.hidden).toBe(true)
    expect(empty.el.textContent).toContain('這個頁面沒有可檢查的圖片')
  })
  it('縮圖可用同一控制放大與收合，保持鍵盤焦點、草稿及原本單張圖片', () => {
    const ui = setup()
    const preview = ui.el.querySelector<HTMLButtonElement>('.sigil-alt-thumb')!
    const image = ui.el.querySelector('picture img')!
    ui.enter('未套用的現場記錄')
    preview.focus()
    preview.click()
    expect(preview.getAttribute('aria-expanded')).toBe('true')
    expect(preview.getAttribute('aria-label')).toBe('收合圖片')
    expect(ui.el.querySelector('picture img')).toBe(image)
    ui.i18n.setLocale('en')
    expect(preview.getAttribute('aria-label')).toBe('Collapse image')
    preview.click()
    expect(document.activeElement).toBe(preview)
    expect(preview.getAttribute('aria-label')).toBe('Enlarge image')
    expect(ui.alt.value).toBe('未套用的現場記錄')
    expect(ui.panel.hasDraft()).toBe(true)
    preview.click()
    ui.select('two')
    expect(preview.getAttribute('aria-expanded')).toBe('false')
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('空 alt 的圖片已有其他命名時歸為已填，保留名稱並禁裝飾', () => {
    const ui = setup([{ ...image('symbol', ''), attributes: { alt: '', title: '活動標誌' } }])
    expect(ui.el.querySelector('.sigil-alt-count')?.textContent).toBe('待補 0 · 已填 1 · 裝飾 0')
    expect(ui.list.textContent).toContain('另有圖片名稱')
    expect(ui.el.querySelector('.sigil-alt-note')?.textContent).toContain('螢幕閱讀器仍會讀出')
    expect(ui.get('mark').disabled).toBe(true)
    ui.only('decorative')
    expect(ui.list.hidden).toBe(true)
    ui.only('described')
    ui.enter('工作坊主辦單位標誌')
    ui.get('apply').click()
    expect(findNode(ui.engine.getTree(), 'symbol')?.attributes).toMatchObject({
      alt: '工作坊主辦單位標誌',
      title: '活動標誌',
    })
    expect(ui.get('mark').disabled).toBe(true)
  })
  it('宿主停用或正在確認放棄草稿時，舊畫面上的事件不能改圖', () => {
    const ui = setup()
    ui.enter('保留草稿')
    ui.el.setAttribute('inert', '')
    ui.get('apply').click()
    ui.get('mark').click()
    expect(ui.model('one')).toBeUndefined()
    ui.el.removeAttribute('inert')
    ui.el.hidden = true
    key(ui.alt, 'Enter')
    expect(ui.panel.hasDraft()).toBe(true)
    expect(ui.engine.canUndo()).toBe(false)
    ui.el.hidden = false
    ui.get('apply').click()
    expect(ui.model('one')).toBe('保留草稿')
  })
  it('超過五千個用途只掛當批資料，End、跨頁箭頭、搜尋及首末圖片可達', () => {
    const ui = setup(
      Array.from({ length: 5001 }, (_, i) => image('art-' + i, undefined, '圖 ' + i)),
    )
    expect(ui.list.children).toHaveLength(24)
    key(ui.list, 'End')
    expect(ui.list.querySelector('[aria-selected=true]')?.getAttribute('data-image-id')).toBe(
      'art-5000',
    )
    expect(ui.el.querySelectorAll('img')).toHaveLength(1)
    key(ui.list, 'Home')
    ui.get('next').click()
    expect(ui.list.querySelector('[aria-selected=true]')?.getAttribute('data-image-id')).toBe(
      'art-24',
    )
    key(ui.list, 'ArrowUp')
    expect(ui.list.querySelector('[aria-selected=true]')?.getAttribute('data-image-id')).toBe(
      'art-23',
    )
    ui.find('5000 photo')
    expect(ui.list.children).toHaveLength(1)
    key(ui.list, 'Enter')
    expect(document.activeElement).toBe(ui.alt)
  })
})
