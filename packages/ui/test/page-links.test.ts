import { createI18n, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPageLinksPanel } from '../src/page-links.js'
import { pageTargets } from '../src/link-destination.js'
import { collectPageLinkTargets } from '../src/page-link-targets.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function link(id: string, href?: string): ComponentNode {
  return {
    id,
    type: 'text',
    tagName: 'a',
    content: id,
    attributes: href === undefined ? {} : { href },
  }
}

function root(children: ComponentNode[]): ComponentNode {
  return { id: 'root', type: 'section', children }
}

function target(id: string, name: string): ComponentNode {
  return { id, type: 'section', attributes: { ID: name } }
}

function mount(doc: ComponentNode, options?: Parameters<typeof createPageLinksPanel>[1]) {
  const panel = createPageLinksPanel(doc, options)
  document.body.append(panel.el)
  cleanups.push(panel.destroy)
  const rows = () => Array.from(panel.el.querySelectorAll<HTMLElement>('[data-page-link-id]'))
  const statuses = () =>
    Object.fromEntries(
      rows().map((row) => [
        row.dataset.pageLinkId,
        row.querySelector('.sigil-page-link-status')!.textContent,
      ]),
    )
  const filter = panel.el.querySelector<HTMLButtonElement>('.sigil-page-links-filter')!
  const more = panel.el.querySelector<HTMLButtonElement>('.sigil-page-links-more')!
  const search = panel.el.querySelector<HTMLInputElement>('input[type="search"]')!
  function query(value: string) {
    search.value = value
    search.dispatchEvent(new Event('input'))
  }
  function open(value = true) {
    panel.el.open = value
    panel.el.dispatchEvent(new Event('toggle'))
  }
  return { panel, rows, statuses, filter, more, open, search, query }
}

describe('匯出快照的頁面連結', () => {
  it('compares destination visibility against the actual source or its shared link', () => {
    const photo: ComponentNode = { id: 'photo', type: 'image', hiddenOn: ['mobile'] }
    const doc = root([
      { ...link('cover', '#schedule'), children: [photo] },
      {
        ...target('schedule', 'schedule'),
        responsiveStyles: { mobile: { display: 'none' } },
      },
      {
        id: 'raw-hidden',
        type: 'section',
        attributes: { style: 'visibility: hidden' },
        children: [
          target('raw-target', 'raw-target'),
          { ...target('shown-child', 'shown-child'), style: { visibility: 'visible' } },
        ],
      },
      {
        id: 'heading',
        type: 'text',
        tagName: 'h2',
        content: 'Another schedule',
        hiddenOn: ['desktop'],
      },
    ])
    expect(collectPageLinkTargets(doc, 'photo').unavailableOn('schedule')).toEqual([])
    const picker = collectPageLinkTargets(doc, 'photo', undefined, 'cover')
    expect(picker.unavailableOn('schedule')).toEqual(['mobile'])
    expect(picker.unavailableOn('raw-target')).toEqual(['desktop', 'tablet', 'mobile'])
    expect(picker.unavailableOn('shown-child')).toEqual([])
    expect(picker.newHeadings.has('heading')).toBe(true)
    expect(picker.unavailableOn('heading')).toEqual(['desktop'])
  })

  it('只略過在所有裝置都看不到的來源和目的地，包括父子隱藏設定的組合', () => {
    const doc = root([
      link('public', '#never'),
      link('another', '#small'),
      { ...link('desktop-only', '#small'), hiddenOn: ['tablet', 'mobile'] },
      {
        id: 'branch',
        type: 'section',
        hiddenOn: ['desktop', 'tablet'],
        children: [
          { ...target('never', 'never'), hiddenOn: ['mobile'] },
          target('small', 'small'),
          { ...link('invisible', '#small'), hiddenOn: ['mobile'] },
          link('readable', '#small'),
        ],
      },
    ])
    const { open, statuses, panel, rows, filter } = mount(doc)
    open()
    expect(statuses()).toEqual({
      public: '頁內目標已隱藏',
      another: '頁內目標在部分裝置隱藏',
      'desktop-only': '頁內目標已隱藏',
      readable: '頁內連結',
    })
    expect(panel.hasSource(doc, 'invisible')).toBe(false)
    expect(panel.hasSource(doc, 'readable')).toBe(true)
    expect(panel.editDevice(doc, 'another', 'mobile')).toBe('desktop')
    expect(panel.editDevice(doc, 'another', 'tablet')).toBe('tablet')
    expect(panel.editDevice(doc, 'readable', 'tablet')).toBe('mobile')
    expect(panel.editDevice(doc, 'invisible', 'mobile')).toBeUndefined()
    const updated = root([link('another', '#small'), target('small', 'small')])
    expect(panel.editDevice(updated, 'another', 'mobile')).toBe('mobile')
    filter.click()
    expect(rows().map((row) => row.dataset.pageLinkId)).toEqual([
      'public',
      'another',
      'desktop-only',
    ])
    expect(rows()[1]?.querySelector('.sigil-page-link-devices')?.textContent).toBe(
      '受影響裝置 · 桌面、平板',
    )
    expect(rows()[2]?.querySelector('.sigil-page-link-devices')?.textContent).toBe(
      '受影響裝置 · 桌面',
    )
    const options = pageTargets(doc, 'public')
    expect(pageTargets(doc, 'desktop-only').targets).toEqual([])
    expect(options.targets.map((node) => node.id)).toEqual(['small'])
    expect(options.hasTarget('never')).toBe(true)
  })
  it('依照 HTML fragment 的 literal/decoded 及 ID/name 順序處理隱藏目標、重複、頁首和文字片段', () => {
    const { open, statuses, filter } = mount(
      root([
        link('literal', '  #a%2Fb  '),
        link('decoded', '#part%2Fone'),
        link('named', '#legacy'),
        link('duplicates', '#copies'),
        link('duplicate-names', '#old'),
        link('id-first', '#shadow'),
        link('missing', '#absent'),
        link('top', '#ToP'),
        link('empty', '#'),
        link('until', '#findable'),
        link('aria', '#scrollable'),
        link('hidden-html', '#collapsed'),
        link('text', '#:~:text=words'),
        link('fallback', '#absent:~:text=words'),
        link('with-text', '#legacy:~:text=words'),
        link('unset', ' \t'),
        link('new'),
        link('relative', 'sibling.html#other'),
        link('mail', 'MAILTO:person@example.com'),
        link('tel', 'tel:+88612345678'),
        target('literal-target', 'a%2Fb'),
        target('decoded-1', 'a/b'),
        target('decoded-2', 'a/b'),
        {
          id: 'hidden',
          type: 'section',
          hidden: true,
          children: [
            target('part-target', 'part/one'),
            target('copy-one', 'copies'),
            link('hidden-link', '#gone'),
          ],
        },
        target('copy-two', 'copies'),
        target('real', 'shadow'),
        { id: 'find', type: 'section', attributes: { id: 'findable', hidden: 'UNTIL-FOUND' } },
        {
          id: 'aria-target',
          type: 'section',
          attributes: { id: 'scrollable', 'aria-hidden': 'true' },
        },
        { id: 'collapsed', type: 'section', attributes: { id: 'collapsed', hidden: '' } },
        ...['legacy', 'old', 'old', 'shadow', 'shadow'].map((name, index) => ({
          id: 'bookmark-' + index,
          type: 'text',
          tagName: 'A',
          attributes: { NAME: name },
        })),
        { ...link('id-only'), attributes: { id: 'bookmark' } },
      ]),
    )
    open()
    expect(statuses()).toEqual({
      literal: '頁內連結',
      decoded: '頁內目標已隱藏',
      named: '頁內連結',
      duplicates: '頁內目標重複',
      'duplicate-names': '頁內目標重複',
      'id-first': '頁內連結',
      missing: '找不到頁內目標',
      top: '頁內連結',
      empty: '頁內連結',
      text: '文字片段',
      fallback: '需在預覽確認目標',
      until: '頁內連結',
      aria: '頁內連結',
      'hidden-html': '頁內目標已隱藏',
      'with-text': '頁內連結',
      unset: '未設定目的地',
      new: '未設定目的地',
      relative: '網址',
      mail: '電子郵件',
      tel: '電話',
    })
    filter.click()
    expect(filter.getAttribute('aria-pressed')).toBe('true')
    expect(Object.keys(statuses())).toEqual([
      'decoded',
      'duplicates',
      'duplicate-names',
      'missing',
      'hidden-html',
      'fallback',
      'unset',
      'new',
    ])
  })

  it('保留鎖定、圖片與行內文字，在不載入 HTML 的情況下區分結構化和動態目標', () => {
    const locked: ComponentNode = {
      ...link('locked', '#widget'),
      content: '檢視',
      locked: true,
      children: [
        { id: 'inline', type: 'text', tagName: 'b', content: '活動' },
        { id: 'line', type: 'text', tagName: 'br' },
        { id: 'img', type: 'image', attributes: { ALT: '地圖' } },
        { ...link('excluded', 'x'), attributes: { 'aria-hidden': 'true' } },
      ],
    }
    const doc = root([
      locked,
      link('rich-host', '#rich'),
      link('unknown', '#from-slot'),
      link('void-target', '#discarded'),
      {
        ...link('case'),
        tagName: 'A',
        attributes: { HREF: 'https://example.com/<b>test</b>', 'ARIA-LABEL': '$&' },
      },
      {
        id: 'code',
        type: 'shortcode',
        shortcode: { name: 'widget', props: {} },
        attributes: { id: 'widget' },
        children: [link('slot', '#broken'), target('slot-id', 'from-slot')],
      },
      {
        ...link('managed', 'x'),
        attributes: { id: 'rich' },
        content: '<a href="#">rich</a>',
        children: [link('child', 'x')],
      },
      {
        id: 'hidden',
        type: 'section',
        attributes: { HIDDEN: 'false' },
        children: [link('internal', '/')],
      },
      {
        id: 'img-void',
        type: 'image',
        children: [link('void', 'x'), target('void-id', 'discarded')],
      },
    ])
    const onEdit = vi.fn()
    const { panel, open, rows, statuses } = mount(doc, {
      onEdit,
      richText: { supports: (node) => node.id === 'managed' },
    })
    open()
    expect(statuses()).toEqual({
      locked: '頁內連結',
      'rich-host': '頁內連結',
      unknown: '需在預覽確認目標',
      'void-target': '需在預覽確認目標',
      case: '網址',
    })
    expect(rows()[0]!.getAttribute('aria-label')).toBe('查看連結 檢視活動 地圖')
    expect(rows().at(-1)!.getAttribute('aria-label')).toBe('查看連結 $&')
    expect(rows().at(-1)!.querySelector('.sigil-page-link-href')?.textContent).toBe(
      'https://example.com/<b>test</b>',
    )
    expect(panel.el.querySelector('a, img, b')).toBeNull()
    rows()[0]!.querySelector('span')!.click()
    expect(onEdit).toHaveBeenCalledWith('locked')
    expect(panel.hasSource(doc, 'locked')).toBe(true)
    for (const id of ['slot', 'managed', 'internal', 'void', 'child', 'gone'])
      expect(panel.hasSource(doc, id)).toBe(false)
    expect(panel.hasSource(root([{ ...locked, hidden: true }]), 'locked')).toBe(false)
  })

  it('只在首次展開時走訪，每批 40 列，切換語系保留篩選及鍵盤焦點', () => {
    const children = Array.from({ length: 82 }, (_, i) =>
      link('item-' + i, i === 81 ? undefined : '#'),
    )
    const read = vi.fn(() => children)
    const doc: ComponentNode = {
      id: 'root',
      type: 'section',
      get children() {
        return read()
      },
    }
    const i18n = createI18n({
      zh: {},
      en: { 'page_links.inspect': 'Inspect {name}', 'page_links.unset': 'Unset' },
    })
    const { panel, open, filter, more, rows } = mount(doc, { onEdit: vi.fn(), i18n })
    panel.refreshLocale()
    expect(read).not.toHaveBeenCalled()
    expect(rows()).toHaveLength(0)
    open()
    expect(read).toHaveBeenCalledTimes(1)
    expect(rows()).toHaveLength(40)
    const first = rows()[0]
    more.click()
    expect(rows()).toHaveLength(80)
    expect(rows()[0]).toBe(first)
    expect(document.activeElement).toBe(rows()[40])
    more.click()
    expect(rows()).toHaveLength(82)
    expect(more.hidden).toBe(true)
    expect(document.activeElement).toBe(rows()[80])
    filter.click()
    expect(rows().map((row) => row.dataset.pageLinkId)).toEqual(['item-81'])
    rows()[0]!.focus()
    i18n.setLocale('en')
    panel.refreshLocale()
    expect(document.activeElement).toBe(rows()[0])
    expect(rows()[0]!.getAttribute('aria-label')).toBe('Inspect item-81')
    expect(rows()[0]!.textContent).toContain('Unset')
    open(false)
    open()
    expect(read).toHaveBeenCalledTimes(1)
    expect(rows()).toHaveLength(1)
  })

  it('唯讀清單沒有列按鈕，篩選後提供空狀態', () => {
    const { panel, open, filter, rows } = mount(root([link('home', '#')]))
    open()
    expect(rows()[0]!.tagName).toBe('DIV')
    filter.click()
    expect(rows()).toHaveLength(0)
    expect(panel.el.querySelector('.sigil-page-links-empty')?.textContent).toBe('沒有待處理的連結')
  })

  it('下載全部符合搜尋和待處理篩選的連結，包含尚未顯示的列', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:sigil-links')
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    cleanups.push(() => {
      createUrl.mockRestore()
      revokeUrl.mockRestore()
      click.mockRestore()
    })
    const { panel, open, filter, rows, query } = mount(
      root([
        {
          id: 'studio',
          type: 'section',
          name: '手作區',
          children: [
            ...Array.from({ length: 41 }, (_, i) =>
              link(i === 40 ? '=2+2' : `項目 ${i + 1}`, `#缺少-${i + 1}`),
            ),
            link('返回頁首', '#top'),
          ],
        },
        link('其他區域', '#missing'),
      ]),
    )
    open()
    filter.click()
    query('手作區')
    expect(rows()).toHaveLength(40)
    const download = panel.el.querySelector<HTMLButtonElement>('.sigil-page-links-download')!
    const notice = panel.el.querySelector('.sigil-page-links-notice')!
    expect(download.textContent).toBe('下載 TSV（41 筆）')
    download.click()
    expect(click).toHaveBeenCalledOnce()
    expect(click.mock.instances[0]).toHaveProperty('download', 'sigil-page-links.tsv')
    expect(revokeUrl).toHaveBeenCalledWith('blob:sigil-links')
    const payload = createUrl.mock.calls[0]![0] as Blob
    const lines = (await payload.text()).replace(/^\uFEFF/u, '').split('\r\n')
    expect(lines).toHaveLength(42)
    expect(lines[0]).toBe('連結文字\t所在容器\t目的地\t狀態\t連結顯示裝置\t受影響裝置')
    expect(lines[1]).toBe(
      '項目 1\t手作區\t#缺少-1\t找不到頁內目標\t桌面、平板、手機\t桌面、平板、手機',
    )
    expect(lines.at(-1)).toBe(
      "'=2+2\t手作區\t#缺少-41\t找不到頁內目標\t桌面、平板、手機\t桌面、平板、手機",
    )
    expect(notice.textContent).toBe('已開始下載連結清單。')

    createUrl.mockImplementationOnce(() => {
      throw new Error('Download unavailable')
    })
    download.click()
    expect(notice.textContent).toBe('無法下載連結清單，請再試一次。')
    query('沒有結果')
    expect(download.disabled).toBe(true)
    expect(notice.textContent).toBe('')
    download.click()
    expect(createUrl).toHaveBeenCalledTimes(2)
  })

  it('以同名連結的容器、原文錨點與狀態搜尋，返回時接續原查詢', () => {
    const href = '#' + encodeURIComponent('報名方式')
    const branch = (name: string, id: string) => ({
      id: name,
      type: 'section',
      name,
      children: [{ ...link(id, href), content: '立即報名' }],
    })
    const morning = branch('上午場', 'morning')
    const evening = branch('晚場', 'evening')
    const doc = root([morning, evening])
    const original = mount(doc, { onEdit: vi.fn() })
    original.open()
    original.filter.click()
    original.query('晚場 ＃報名方式 找不到')
    expect(original.rows().map((row) => row.dataset.pageLinkId)).toEqual(['evening'])
    expect(original.rows()[0]?.querySelector('.sigil-page-link-context mark')?.textContent).toBe(
      '晚場',
    )
    const view = original.panel.view()
    original.panel.destroy()
    const restored = mount(doc, { view, onEdit: vi.fn() })
    restored.panel.focusSource('evening')
    expect(document.activeElement).toBe(restored.rows()[0])
    expect(restored.search.value).toBe('晚場 ＃報名方式 找不到')
    restored.panel.refresh(root([morning, evening, target('tickets', '報名方式')]))
    expect(restored.rows()).toHaveLength(0)
    expect(document.activeElement).toBe(restored.search)
    restored.filter.click()
    expect(restored.rows()).toHaveLength(0)
    restored.query('晚場 ＃報名方式')
    expect(restored.rows().map((row) => row.dataset.pageLinkId)).toEqual(['evening'])
  })

  it('返回連結清單會保留已展開的頁數，篩掉原連結時把焦點交還篩選', () => {
    const doc = root(Array.from({ length: 62 }, (_, i) => link('link-' + i, '#missing')))
    const original = mount(doc, { onEdit: vi.fn() })
    original.open()
    original.filter.click()
    original.more.click()
    const view = original.panel.view()
    original.panel.destroy()
    const restored = mount(doc, { view, onEdit: vi.fn() })
    expect(restored.rows()).toHaveLength(62)
    expect(restored.filter.getAttribute('aria-pressed')).toBe('true')
    restored.panel.focusSource('link-61')
    expect(document.activeElement).toBe(restored.rows().at(-1))
    restored.panel.refresh(root(doc.children!.slice(0, 61)))
    restored.panel.focusSource('link-61')
    expect(document.activeElement).toBe(restored.filter)
  })

  it('計入祖先的裝置樣式，並且只列出來源在該裝置出現的問題', () => {
    const doc = root([
      { ...link('everyone', '#details'), hiddenOn: ['tablet'] },
      { ...link('desktop', '#details'), hiddenOn: ['tablet', 'mobile'] },
      { ...link('source-hidden', '#details'), style: { display: 'none' } },
      {
        id: 'wrapper',
        type: 'section',
        responsiveStyles: { mobile: { display: 'none' } },
        children: [target('details', 'details')],
      },
    ])
    const { open, rows, statuses, panel } = mount(doc)
    open()
    expect(statuses()).toEqual({ everyone: '頁內目標在部分裝置隱藏', desktop: '頁內連結' })
    expect(rows()[0]?.querySelector('.sigil-page-link-devices')?.textContent).toBe(
      '受影響裝置 · 手機',
    )
    expect(panel.hasSource(doc, 'source-hidden')).toBe(false)
  })

  it('受影響裝置會沿用到編輯定位及返回清單', () => {
    const doc = root([
      link('shared', '#details'),
      { ...link('desktop-missing', '#old'), hiddenOn: ['tablet', 'mobile'] },
      { ...link('mobile-missing', '#old'), hiddenOn: ['desktop', 'tablet'] },
      { ...link('desktop-working', '#details'), hiddenOn: ['tablet', 'mobile'] },
      { ...target('details', 'details'), hiddenOn: ['tablet', 'mobile'] },
    ])
    const original = mount(doc, { onEdit: vi.fn() })
    original.open()
    const devices = original.panel.el.querySelector('select')!
    devices.value = 'mobile'
    devices.dispatchEvent(new Event('change'))
    expect(original.rows().map((row) => row.dataset.pageLinkId)).toEqual([
      'shared',
      'mobile-missing',
    ])
    expect(original.panel.editDevice(doc, 'shared', 'tablet')).toBe('mobile')
    const view = original.panel.view()
    original.panel.destroy()
    const restored = mount(doc, { view, onEdit: vi.fn() })
    const restoredDevice = restored.panel.el.querySelector('select')!
    expect(restoredDevice.value).toBe('mobile')
    restored.panel.focusSource('desktop-missing')
    expect(document.activeElement).toBe(restoredDevice)
  })
})
