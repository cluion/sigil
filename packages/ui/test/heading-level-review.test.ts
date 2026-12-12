import {
  createEngine,
  findNode,
  type ComponentNode,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import {
  applyHeadingLevel,
  createHeadingLevelPreview,
  createHeadingOutlinePreview,
  createMatchingHeadingPreview,
  createSelectedHeadingPreview,
  createSectionHeadingPreview,
  inspectHeadingLevels,
  readMatchingHeadingLevels,
  readSelectedHeadingLevels,
  readSectionHeadingLevels,
  sameHeadingLevelIssue,
} from '../src/heading-level-review.js'

const text = (id: string, tagName: string, content = id): ComponentNode => ({
  id,
  type: 'text',
  tagName,
  content,
})
const box = (id: string, children: ComponentNode[] = []): ComponentNode => ({
  id,
  type: 'section',
  children,
})
const root = (...children: ComponentNode[]) => box('page', children)
const engineFor = (...children: ComponentNode[]) =>
  createEngine({ doc: { version: 1, root: root(...children) } })
const ids = (tree: ComponentNode, device: ResponsiveDevice = 'desktop') =>
  inspectHeadingLevels(tree, device).issues.map((i) => i.id)

describe('標題層級校稿', () => {
  it('相符標題跨容器升降時略過不支援的標題，且不將超出範圍的值截到 H1 或 H6', () => {
    const tree = root(
      text('title', 'h1'),
      box('morning', [text('morning-heading', 'h2')]),
      box('evening', [
        text('evening-heading', 'h6'),
        { ...text('semantic-heading', 'h4'), attributes: { 'aria-level': '3' } },
      ]),
      { ...box('locked', [text('protected', 'h3')]), locked: true },
    )
    const scope = readMatchingHeadingLevels(tree, [
      'semantic-heading',
      'evening-heading',
      'protected',
      'morning-heading',
      'title',
    ])!
    expect(scope.headings.map(({ node }) => node.id)).toEqual([
      'title',
      'morning-heading',
      'evening-heading',
    ])
    const preview = createMatchingHeadingPreview(scope)
    expect(preview('raise')).toBeUndefined()
    expect(preview('lower')).toBeUndefined()
    expect(preview(2)).toMatchObject({
      updates: new Map([
        ['title', 2],
        ['evening-heading', 2],
      ]),
      gapCounts: [
        { device: 'desktop', before: 1, after: 1 },
        { device: 'tablet', before: 1, after: 1 },
        { device: 'mobile', before: 1, after: 1 },
      ],
    })
  })

  it('大綱依裝置預覽父層與縮排，並在宿主管理的內容處結束', () => {
    const tree = root(
      text('title', 'h1'),
      { ...text('wide', 'h2'), hiddenOn: ['mobile'] },
      text('selected', 'h4'),
      text('later', 'h5'),
      { ...box('host'), shortcode: { name: 'programme', props: {} } },
      text('after-host', 'h4'),
    )
    const desktop = createHeadingOutlinePreview(tree, 'desktop', 'selected')!
    const mobile = createHeadingOutlinePreview(tree, 'mobile', 'selected')!
    expect(desktop()).toMatchObject({
      parent: { id: 'wide' },
      rows: [
        { id: 'title', depth: 0 },
        { id: 'wide', depth: 1 },
        { id: 'selected', level: 4, depth: 2, current: true },
        { id: 'later', depth: 3 },
      ],
    })
    expect(desktop(2)).toMatchObject({
      parent: { id: 'title' },
      rows: [
        { id: 'title', depth: 0 },
        { id: 'wide', depth: 1 },
        { id: 'selected', level: 2, depth: 1, current: true },
        { id: 'later', depth: 2 },
      ],
    })
    expect(mobile().parent?.id).toBe('title')
    expect(createHeadingOutlinePreview(tree, 'mobile', 'wide')).toBeUndefined()
    expect(createHeadingOutlinePreview(tree, 'desktop', 'after-host')!().parent).toBeUndefined()
  })

  it('預覽整節標題相對層級，指出只在手機新增跳級的章節', () => {
    const tree = root(
      text('top', 'h1'),
      { ...text('wide', 'h2'), hiddenOn: ['mobile'] },
      text('workshop', 'h2'),
      text('intro', 'p'),
      box('schedule', [text('detail', 'h3')]),
      text('next', 'h2'),
    )
    const scope = readSectionHeadingLevels(tree, 'workshop', 'intro')!
    expect(scope.maximum).toBe(5)
    const preview = createSectionHeadingPreview(scope)
    expect(preview(6)).toBeUndefined()
    expect(preview(3)).toEqual({
      updates: new Map([
        ['workshop', 3],
        ['detail', 4],
      ]),
      impacts: [{ id: 'workshop', title: 'workshop', level: 3, devices: ['mobile'] }],
    })
    expect(findNode(tree, 'workshop')?.tagName).toBe('h2')
    const resolver = {
      supports: (node: ComponentNode) =>
        node.id === 'schedule' && node.children?.[0]?.tagName === 'h4',
    }
    expect(createSectionHeadingPreview(scope, resolver)(3)).toBeUndefined()
    expect(readSectionHeadingLevels(tree, 'workshop', 'next')).toBeUndefined()
  })

  it('只預覽所選的原生標題，略過已是目標層級的項目並找出新增跳級', () => {
    const engine = engineFor(
      text('top', 'h1'),
      { ...text('wide', 'h2'), hiddenOn: ['mobile'] },
      { ...text('morning', 'h2'), children: [text('emphasis', 'em')] },
      text('note', 'p'),
      text('evening', 'h3'),
      { ...text('locked', 'h2'), locked: true },
      { ...text('custom', 'h2'), attributes: { 'aria-level': '4' } },
    )
    const tree = engine.getTree()
    const scope = readSelectedHeadingLevels(tree, tree.id, ['evening', 'morning'])!
    expect(scope.headings.map(({ node }) => node.id)).toEqual(['morning', 'evening'])
    const preview = createSelectedHeadingPreview(scope)
    expect(preview(7)).toBeUndefined()
    const plan = preview(3)!
    expect(plan).toEqual({
      updates: new Map([['morning', 3]]),
      impacts: [{ id: 'morning', title: 'morningemphasis', level: 3, devices: ['mobile'] }],
    })
    expect(engine.getTree()).toBe(tree)
    for (const id of ['note', 'locked', 'custom', 'missing'])
      expect(readSelectedHeadingLevels(tree, tree.id, ['morning', id])).toBeUndefined()
    expect(engine.updateHeadingLevels?.(tree, plan.updates)).toBe(true)
    const changed = engine.getTree()
    expect(findNode(changed, 'morning')?.tagName).toBe('h3')
    expect(findNode(changed, 'emphasis')).toBe(findNode(tree, 'emphasis'))
    expect(findNode(changed, 'note')).toBe(findNode(tree, 'note'))
    expect(engine.updateHeadingLevels?.(tree, plan.updates)).toBe(false)
    engine.undo()
    expect(engine.getTree()).toEqual(tree)
  })

  it('逐裝置核對相鄰標題，忽略返回上層及同層章節', () => {
    const tree = root(
      text('first', 'H2'),
      text('intro', 'h1'),
      { ...box('wide', [text('section', 'h2')]), hiddenOn: ['mobile'] },
      text('detail', 'h3'),
      text('more', 'h3'),
      text('jump', 'h6'),
      text('back', 'h2'),
    )
    expect(ids(tree)).toEqual(['first', 'jump'])
    expect(ids(tree, 'tablet')).toEqual(['first', 'jump'])
    const mobile = inspectHeadingLevels(tree, 'mobile')
    expect(mobile.headingCount).toBe(6)
    expect(mobile.issues.map((i) => [i.id, i.previous?.title, i.suggestedLevel])).toEqual([
      ['first', undefined, 1],
      ['detail', 'intro', 2],
      ['jump', 'more', 4],
    ])
  })

  it('略過不可閱讀的內容，收合的 details 只計入第一個 summary', () => {
    const tree = root(
      text('h1', 'h1'),
      { ...box('inert', [text('a', 'h2')]), attributes: { INERT: '' } },
      { ...box('hidden', [text('b', 'h2')]), attributes: { 'aria-hidden': 'true' } },
      { ...box('modal', [text('c', 'h2')]), tagName: 'dialog' },
      { ...box('template', [text('d', 'h2')]), tagName: 'template' },
      {
        ...box('raw', [text('e', 'h2')]),
        attributes: { STYLE: 'background: red; display:none!important' },
        responsiveStyles: { mobile: { display: 'block' } },
      },
      {
        ...box('faq', [
          text('skip', 'h2'),
          { ...box('summary', [text('exposed', 'h3')]), tagName: 'summary' },
          text('skip2', 'h2'),
        ]),
        tagName: 'details',
      },
      { ...box('open', [text('visible', 'h5')]), tagName: 'dialog', attributes: { OPEN: '' } },
    )
    expect(inspectHeadingLevels(tree, 'mobile')).toMatchObject({
      headingCount: 3,
      opaque: false,
      issues: [
        { id: 'exposed', previous: { id: 'h1' } },
        { id: 'visible', previous: { id: 'exposed' } },
      ],
    })
  })

  it('從選定裝置可讀取的標題內容組合名稱，保留能顯式覆寫 visibility 的子項', () => {
    const tree = root(text('first', 'h1'), {
      ...text('next', 'H4', ' 報名 '),
      children: [
        text('strong', 'strong', '說明'),
        text('br', 'br', ''),
        { ...text('img', 'img', ''), attributes: { alt: '地圖' } },
        { ...text('wide', 'em', '桌面'), responsiveStyles: { mobile: { visibility: 'hidden' } } },
        {
          ...box('wrapper', [
            { ...text('visible', 'span', '入口'), style: { visibility: 'visible' } },
          ]),
          tagName: 'span',
          attributes: { style: 'visibility:hidden' },
        },
        { ...text('secret', 'span', '保密'), hidden: true },
      ],
    })
    expect(inspectHeadingLevels(tree, 'mobile').issues[0]?.title).toBe('報名 說明 地圖入口')
    expect(inspectHeadingLevels(tree, 'desktop').issues[0]?.title).toBe('報名 說明 地圖桌面入口')
  })

  it.each([
    { ...box('opaque'), shortcode: { name: 'directory', props: {} } },
    { ...box('opaque'), type: 'rich-text' },
    { ...box('opaque'), tagName: 'x-programme' },
    { ...box('opaque'), attributes: { role: 'heading', 'aria-level': '2' } },
    { ...text('opaque', 'h5'), attributes: { role: 'presentation' } },
  ])('在可見的宿主或覆寫語意邊界兩側分別核對', (node) => {
    const tree = root(node, text('after', 'h3'), text('child', 'h5'))
    expect(inspectHeadingLevels(tree, 'desktop')).toMatchObject({
      opaque: true,
      issues: [{ id: 'child', previous: { id: 'after' }, suggestedLevel: 4 }],
    })
    expect(ids(root({ ...node, hidden: true }, text('first', 'h3')))).toEqual(['first'])
  })

  it('只改所選標題外層標籤，保留行內元件、樣式、錨點、選取與一筆復原', () => {
    const first = text('opening', 'h1')
    const title = {
      ...text('print', 'h4', '套印'),
      attributes: { ID: 'print', 'data-code': 'open' },
      style: { color: 'red' },
      responsiveStyles: { mobile: { 'font-size': '20px' } },
      children: [
        {
          ...text('em', 'em', '現場'),
          children: [{ ...text('link', 'a', '預約'), attributes: { href: '#register' } }],
        },
      ],
    }
    const engine = engineFor(first, title, text('last', 'h5'))
    const before = engine.getTree()
    engine.select('link')
    const issue = inspectHeadingLevels(before, 'mobile').issues[0]!
    expect(issue).toMatchObject({
      editable: true,
      allowedLevels: [1, 2, 3, 5, 6],
      title: '套印現場預約',
    })
    expect(applyHeadingLevel(engine, issue, 2, 'mobile')).toBe('applied')
    const after = findNode(engine.getTree(), 'print')!
    expect(after).toEqual({ ...title, tagName: 'h2' })
    expect(after.children).toBe(title.children)
    expect(after.attributes).toBe(title.attributes)
    expect(engine.getSelection()).toBe('link')
    expect(ids(engine.getTree(), 'mobile')).toEqual(['last'])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(findNode(engine.getTree(), 'print')?.tagName).toBe('h2')
  })

  it('可顯示受保護的原生標題，但禁止變更其層級', () => {
    const wrapped = (heading: ComponentNode, options: Partial<ComponentNode> = {}) =>
      root(text('first', 'h1'), { ...box('outer', [heading]), ...options })
    for (const tree of [
      wrapped({ ...text('h', 'h4'), locked: true }),
      wrapped(text('h', 'h4'), { locked: true }),
      wrapped({ ...text('h', 'h4'), attributes: { HREF: '#p' } }),
      wrapped(text('h', 'h4'), { tagName: 'a' }),
      wrapped({ ...text('h', 'h4'), children: [text('code', 'p')] }),
      wrapped({ ...text('h', 'h4'), children: [{ ...text('managed', 'em'), type: 'rich-text' }] }),
    ]) {
      const issue = inspectHeadingLevels(tree, 'desktop').issues[0]!
      expect(issue).toMatchObject({ id: 'h', editable: false, allowedLevels: [] })
      const engine = createEngine({ doc: { version: 1, root: tree } })
      expect(applyHeadingLevel(engine, issue, 2, 'desktop')).toBe('unavailable')
      expect(engine.canUndo()).toBe(false)
    }
  })

  it('重新核對裝置、已看過的標題與所在小節，保留其他編輯', () => {
    const engine = engineFor(
      text('h', 'h1'),
      box('section', [text('item', 'h3')]),
      box('other'),
      text('notes', 'p'),
    )
    const issue = inspectHeadingLevels(engine.getTree(), 'mobile').issues[0]!
    expect(applyHeadingLevel(engine, issue, 2, 'desktop')).toBe('stale')
    engine.move('item', 'other', 0)
    expect(applyHeadingLevel(engine, issue, 2, 'mobile')).toBe('stale')
    engine.undo()
    engine.update('h', { content: '新頁名' })
    expect(applyHeadingLevel(engine, issue, 2, 'mobile')).toBe('stale')
    engine.undo()
    engine.update('notes', { content: '新增說明' })
    expect(
      sameHeadingLevelIssue(inspectHeadingLevels(engine.getTree(), 'mobile').issues[0]!, issue),
    ).toBe(true)
    expect(applyHeadingLevel(engine, issue, 2, 'mobile')).toBe('applied')
    engine.undo()
    expect(findNode(engine.getTree(), 'notes')?.content).toBe('新增說明')
  })

  it('預覽本標題跨裝置結果，以及下一標題新出現或擴大的跳級', () => {
    const engine = engineFor(
      text('page-title', 'h1'),
      { ...text('wide-section', 'h2'), hiddenOn: ['mobile'] },
      text('edited', 'h3'),
      { ...text('next-wide', 'h4', '版畫示範'), hiddenOn: ['mobile'] },
      { ...text('next-mobile', 'h5', '交通資訊'), hiddenOn: ['desktop', 'tablet'] },
    )
    const tree = engine.getTree()
    const issue = inspectHeadingLevels(tree, 'mobile').issues[0]!
    expect(issue.id).toBe('edited')
    let checks = 0
    const preview = createHeadingLevelPreview(tree, {
      supports: () => {
        checks++
        return false
      },
    })
    expect(checks).toBe(0)
    const proposal = preview('edited', 2)
    expect(proposal.outcomes).toEqual([
      { device: 'desktop', status: 'continuous' },
      { device: 'tablet', status: 'continuous' },
      { device: 'mobile', status: 'resolved' },
    ])
    expect(proposal.impacts).toEqual([
      { id: 'next-wide', title: '版畫示範', level: 4, devices: ['desktop', 'tablet'] },
      { id: 'next-mobile', title: '交通資訊', level: 5, devices: ['mobile'], worsened: true },
    ])
    const visited = checks
    expect(visited).toBeGreaterThan(0)
    expect(preview('edited', 3).impacts).toEqual([])
    const tooDeep = preview('edited', 5)
    expect(tooDeep.impacts).toEqual([])
    expect(tooDeep.outcomes).toEqual([
      { device: 'desktop', status: 'introduced', suggestedLevel: 3 },
      { device: 'tablet', status: 'introduced', suggestedLevel: 3 },
      { device: 'mobile', status: 'remaining', suggestedLevel: 2 },
    ])
    expect(preview('next-wide', 3).outcomes).toContainEqual({
      device: 'mobile',
      status: 'notVisible',
    })
    expect(checks).toBe(visited)
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
    expect(applyHeadingLevel(engine, issue, 2, 'mobile')).toBe('applied')
    expect(ids(engine.getTree(), 'desktop')).toContain('next-wide')
    expect(ids(engine.getTree(), 'mobile')).toEqual(['next-mobile'])
  })

  it('未知輸出會截斷預覽，回到上層不會提示跳級', () => {
    const unknown = {
      ...box('host'),
      type: 'rich-text',
      hiddenOn: ['mobile'],
    } satisfies ComponentNode
    const tree = root(
      text('sub', 'h3'),
      unknown,
      text('detail', 'h4'),
      text('same', 'h4'),
      text('return', 'h2'),
      text('old', 'h6'),
    )
    const preview = createHeadingLevelPreview(tree)
    expect(preview('sub', 1).impacts).toEqual([
      { id: 'detail', title: 'detail', level: 4, devices: ['mobile'] },
    ])
    expect(preview('detail', 6).outcomes).toEqual([
      { device: 'desktop', status: 'unknown' },
      { device: 'tablet', status: 'unknown' },
      { device: 'mobile', status: 'introduced', suggestedLevel: 4 },
    ])
    expect(preview('same', 1).impacts).toEqual([])
    expect(preview('return', 1).impacts).toEqual([
      {
        id: 'old',
        title: 'old',
        level: 6,
        devices: ['desktop', 'tablet', 'mobile'],
        worsened: true,
      },
    ])
  })

  it('同一個下一標題在不同裝置內文不同時可辨認各版本', () => {
    const next = {
      ...text('shared', 'h4', '場次'),
      children: [
        { ...text('suffix', 'span', '與報名'), hiddenOn: ['mobile'] satisfies ResponsiveDevice[] },
      ],
    }
    const preview = createHeadingLevelPreview(root(text('main', 'h1'), text('edit', 'h3'), next))
    expect(preview('edit', 2).impacts).toEqual([
      { id: 'shared', title: '場次與報名', level: 4, devices: ['desktop', 'tablet'] },
      { id: 'shared', title: '場次', level: 4, devices: ['mobile'] },
    ])
  })

  it('以最近的具名祖先辨認相同小節，已讀名稱改變須重新確認', () => {
    const work = (id: string, venue: string) => ({
      ...box(id, [
        text('intro-' + id, 'h1', '活動'),
        box('inner-' + id, [text('end-' + id, 'h4', '場次')]),
      ]),
      attributes: { 'aria-label': venue },
    })
    const engine = engineFor(work('east', '東廳'), work('west', '西廳'))
    const original = inspectHeadingLevels(engine.getTree(), 'mobile').issues
    expect(original.map((issue) => issue.section)).toEqual(['東廳', '西廳'])
    engine.update('east', { name: '新展廳' })
    expect(applyHeadingLevel(engine, original[0]!, 2, 'mobile')).toBe('stale')
    expect(applyHeadingLevel(engine, original[1]!, 2, 'mobile')).toBe('applied')
  })

  it('新標籤會使標題或祖先被宿主接管時保留文件', () => {
    const engine = engineFor(text('top', 'h1'), box('group', [text('sub', 'h5')]))
    const richText = {
      supports: (n: ComponentNode) =>
        (n.id === 'group' && n.children?.[0]?.tagName === 'h2') ||
        (n.id === 'sub' && n.tagName === 'h3'),
    }
    const issue = inspectHeadingLevels(engine.getTree(), 'desktop', richText).issues[0]!
    expect(issue.allowedLevels).not.toContain(3)
    expect(applyHeadingLevel(engine, issue, 3, 'desktop', richText)).toBe('unavailable')
    expect(applyHeadingLevel(engine, issue, 2, 'desktop', richText)).toBe('unavailable')
    expect(engine.canUndo()).toBe(false)
  })

  it('輸入不合法或宿主在確認期間更新、關閉或復原時不誤報成功', () => {
    const e = engineFor(text('a', 'h4'), text('note', 'p'))
    const issue = inspectHeadingLevels(e.getTree(), 'desktop').issues[0]!
    expect(applyHeadingLevel(e, issue, 7, 'desktop')).toBe('unavailable')
    expect(applyHeadingLevel(e, issue, 4, 'desktop')).toBe('unavailable')
    let active = true
    expect(
      applyHeadingLevel(
        e,
        issue,
        1,
        'desktop',
        {
          supports: () => {
            active = false
            return false
          },
        },
        () => active,
      ),
    ).toBe('unavailable')
    expect(e.canUndo()).toBe(false)
    const before = e.getTree()
    expect(
      applyHeadingLevel(e, issue, 1, 'desktop', {
        supports: () => {
          if (e.getTree() === before) e.update('note', { content: '保留' })
          return false
        },
      }),
    ).toBe('stale')
    expect(findNode(e.getTree(), 'a')?.tagName).toBe('h4')
    const off = e.subscribe((event) => {
      if (event.type === 'patch' && event.patch.type === 'update' && event.patch.tagName === 'h1')
        e.undo()
    })
    expect(applyHeadingLevel(e, issue, 1, 'desktop')).toBe('stale')
    off()
  })
})
