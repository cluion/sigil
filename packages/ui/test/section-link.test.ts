import { createEngine, createTypeRegistry, findNode, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import {
  applySectionLink,
  canShareSectionLink,
  collectLinkPageSections,
  inspectSectionLink,
  readerSectionLink,
  sameSectionLinkTarget,
} from '../src/section-link.js'
import { createCanvas } from '../src/canvas.js'

const heading = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  content,
})
const section = (id: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  children,
})
const titled: ComponentNode = {
  ...heading('print', '套印 '),
  children: [{ id: 'word', type: 'text', tagName: 'em', content: '示範' }],
  style: { color: 'rebeccapurple' },
  attributes: { 'aria-describedby': 'instructions' },
}
const group = (nodes: ComponentNode[]): ComponentNode => ({
  ...section('programme', nodes),
  name: '課程流程',
})
function setup(...siblings: ComponentNode[]) {
  const tree = section('root', [group([titled]), ...siblings])
  const engine = createEngine({ doc: { version: 1, root: tree } })
  engine.select('print')
  return { tree, engine, target: inspectSectionLink(tree, 'print')! }
}

it('catalogs existing readable section IDs without offering ambiguous or hidden destinations', () => {
  const tree = section('root', [
    {
      ...group([{ ...titled, attributes: { ID: '套印/示範' }, hiddenOn: ['mobile'] }]),
      attributes: { id: 'schedule' },
    },
    { ...heading('unanchored', '待命名') },
    { ...heading('duplicate', '重複'), attributes: { id: 'duplicate' } },
    {
      ...section('hidden', [{ ...heading('nested', '隱藏'), attributes: { id: 'hidden' } }]),
      attributes: { style: 'display: none' },
    },
    { ...heading('inert', '無法到達'), attributes: { id: 'inert', inert: '' } },
    { id: 'other', type: 'text', tagName: 'p', attributes: { ID: 'duplicate' } },
    { ...heading('literal', '字面編碼'), attributes: { id: '%E6%9C%AC' } },
    { ...heading('unicode', '同一片段'), attributes: { id: '本' } },
  ])
  expect(collectLinkPageSections(tree)).toEqual([
    { anchor: 'schedule', title: '課程流程' },
    { anchor: '套印/示範', title: '套印 示範' },
    { anchor: '%E6%9C%AC', title: '字面編碼' },
  ])
  expect(tree.children?.[1]?.attributes).toBeUndefined()
})

describe('share links to selected native components', () => {
  it('suggests a readable unique name across existing IDs and named anchors', () => {
    const { tree, engine, target } = setup(
      { ...heading('other', '前一場'), attributes: { ID: '套印-示範' } },
      { id: 'legacy', type: 'text', tagName: 'a', attributes: { NAME: '套印-示範-2' } },
    )
    expect(target).toMatchObject({
      label: '套印 示範',
      context: '課程流程',
      suggestedName: '套印-示範-3',
      name: '',
      fragment: undefined,
    })
    const fragment = '#' + encodeURIComponent('報名/入場')
    expect(target.preview('報名/入場')).toEqual({ ok: true, fragment })
    expect(engine.getTree()).toBe(tree)
    expect(applySectionLink(engine, target, '報名/入場')).toEqual({
      ok: true,
      created: true,
      fragment,
    })
    const updated = findNode(engine.getTree(), 'print')!
    expect(updated).toEqual({ ...titled, attributes: { ...titled.attributes, id: '報名/入場' } })
    expect(engine.getSelection()).toBe('print')
    const saved = inspectSectionLink(engine.getTree(), 'print')!
    expect(applySectionLink(engine, saved, saved.name)).toEqual({
      ok: true,
      fragment,
      created: false,
    })
    engine.undo()
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(findNode(engine.getTree(), 'print')).toBe(updated)
  })

  it('copies locked IDs and unambiguous legacy named anchors without creating history', () => {
    const tree = section('root', [
      {
        ...section('locked', [
          { ...heading('one', 'Existing'), attributes: { ID: '鹽/紙' } },
          { id: 'old', type: 'text', tagName: 'a', attributes: { NAME: '講義' } },
          heading('none', 'Missing'),
        ]),
        locked: true,
      },
    ])
    const engine = createEngine({ doc: { version: 1, root: tree } })
    for (const [id, name] of [
      ['one', '鹽/紙'],
      ['old', '講義'],
    ] as const) {
      engine.select(id)
      const target = inspectSectionLink(tree, id)!
      expect(canShareSectionLink(tree, id)).toBe(true)
      expect(target).toMatchObject({ name, locked: true })
      expect(applySectionLink(engine, target, name)).toEqual({
        ok: true,
        created: false,
        fragment: '#' + encodeURIComponent(name),
      })
    }
    expect(canShareSectionLink(tree, 'none')).toBe(false)
    expect(inspectSectionLink(tree, 'none')).toBeUndefined()
    expect(engine.canUndo()).toBe(false)
  })

  it('changes only the chosen duplicate and preserves all existing link and ARIA values', () => {
    const original = {
      ...titled,
      attributes: { ID: 'materials', 'aria-describedby': 'instructions' },
    }
    const link = {
      id: 'go',
      type: 'text',
      tagName: 'a',
      attributes: { href: '#materials', 'aria-controls': 'materials' },
    }
    const tree = section('root', [
      { ...heading('other', 'Other'), attributes: { id: 'materials' } },
      original,
      link,
    ])
    const engine = createEngine({ doc: { version: 1, root: tree } })
    engine.select(original.id)
    const target = inspectSectionLink(tree, original.id)!
    expect(target).toMatchObject({
      duplicate: true,
      name: 'materials',
      suggestedName: 'materials-2',
      fragment: undefined,
    })
    expect(target.preview('materials')).toEqual({ ok: false, reason: 'conflict' })
    expect(applySectionLink(engine, target, target.suggestedName)).toEqual({
      ok: true,
      created: true,
      fragment: '#materials-2',
    })
    expect(findNode(engine.getTree(), 'print')?.attributes).toEqual({
      ID: 'materials-2',
      'aria-describedby': 'instructions',
    })
    expect(findNode(engine.getTree(), 'go')).toBe(link)
    expect(findNode(engine.getTree(), 'other')).toBe(tree.children![0])
    engine.undo()
    expect(engine.getTree()).toBe(tree)
  })

  it('preserves decoded and literal fragment destinations, document-top links and native named anchors', () => {
    const { tree, engine, target } = setup(
      { ...heading('slash', 'Slash'), attributes: { id: 'a/b' } },
      { ...heading('encoded', 'Encoded'), attributes: { id: 'x%2Fy' } },
      { id: 'link', type: 'text', tagName: 'a', attributes: { href: '#a%2fb' } },
      { id: 'old', type: 'text', tagName: 'a', attributes: { name: '預約' } },
    )
    for (const input of ['a%2Fb', 'a%2fb', 'TOP', 'to%70', '預約', encodeURIComponent('預約')]) {
      expect(applySectionLink(engine, target, input)).toEqual({ ok: false, reason: 'conflict' })
      expect(engine.getTree()).toBe(tree)
    }
    expect(target.preview('x/y')).toEqual({ ok: true, fragment: '#x/y' })
    for (const input of ['', 'a b', 'x\u0000y', String.fromCharCode(0xd800), 'x\\y'])
      expect(target.preview(input)).toEqual({ ok: false, reason: 'invalid' })
    expect(engine.canUndo()).toBe(false)
  })

  it('rejects a stale choice after a collision, changed parent, retitled target or selection switch', () => {
    const { tree, engine, target } = setup(section('other', []))
    engine.update('other', { attributes: { id: 'shared' } })
    expect(applySectionLink(engine, target, 'shared')).toEqual({ ok: false, reason: 'conflict' })
    engine.undo()
    engine.update('print', { content: '另一堂課' })
    expect(applySectionLink(engine, target, 'shared')).toEqual({ ok: false, reason: 'stale' })
    engine.undo()
    engine.move('print', 'other')
    expect(sameSectionLinkTarget(target, inspectSectionLink(engine.getTree(), 'print')!)).toBe(
      false,
    )
    expect(applySectionLink(engine, target, 'shared')).toEqual({ ok: false, reason: 'stale' })
    engine.undo()
    engine.select('other')
    expect(applySectionLink(engine, target, 'shared')).toEqual({ ok: false, reason: 'stale' })
    engine.select('print')
    let checks = 0
    const canApply = () => {
      if (++checks === 2) engine.update('other', { name: 'host edited' })
      return true
    }
    expect(applySectionLink(engine, target, 'shared', { canApply })).toEqual({
      ok: false,
      reason: 'stale',
    })
    expect(findNode(engine.getTree(), 'print')).toBe(findNode(tree, 'print'))
  })

  it('checks a prospective host-owned branch before an ID is written', () => {
    const { tree, engine } = setup()
    const richText = {
      supports: (n: ComponentNode) =>
        n.children?.some((c) => c.attributes?.id === 'plugin') === true,
    }
    const target = inspectSectionLink(tree, 'print', { richText })!
    expect(applySectionLink(engine, target, 'plugin', { richText })).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
  })

  it('uses rendered native branches and their merged visibility on each device', () => {
    const make = (parent: Partial<ComponentNode>, child: Partial<ComponentNode> = {}) =>
      section('root', [{ ...group([{ ...titled, ...child }]), ...parent }])
    const registry = createTypeRegistry({ media: { tagName: 'img' } })
    const blockedParents: Partial<ComponentNode>[] = [
      { tagName: 'template' },
      { tagName: 'textarea' },
      { tagName: 'picture', shortcode: { name: 'opaque', props: {} } },
      { type: 'rich-text' },
      { type: 'media' },
      { tagName: 'x-session' },
      { attributes: { inert: '' } },
      { attributes: { 'aria-hidden': 'true' } },
      { attributes: { hidden: '' } },
      { tagName: 'dialog' },
      {
        attributes: { style: 'display:none !important' },
        responsiveStyles: { mobile: { display: 'block' } },
      },
    ]
    for (const parent of blockedParents)
      expect(canShareSectionLink(make(parent), 'print', { registry })).toBe(false)
    expect(
      inspectSectionLink(make({}, { attributes: { ID: 'old', id: 'other' } }), 'print'),
    ).toBeUndefined()
    const mobileOnly = make({ hiddenOn: ['tablet', 'desktop'] }, { hiddenOn: ['mobile'] })
    expect(canShareSectionLink(mobileOnly, 'print')).toBe(false)
    expect(
      canShareSectionLink(
        make(
          { style: { visibility: 'hidden' } },
          { responsiveStyles: { mobile: { visibility: 'visible' } } },
        ),
        'print',
      ),
    ).toBe(true)
    expect(canShareSectionLink(make({}, { hidden: true }), 'print')).toBe(false)
    expect(
      canShareSectionLink(make({}, { attributes: { style: 'visibility:collapse' } }), 'print'),
    ).toBe(false)
  })

  it('uses only a supplied reader address and preserves its path and query when replacing a hash', () => {
    const fragment = '#' + encodeURIComponent('示範/紙')
    expect(
      readerSectionLink('https://example.test/activities/print?lang=zh&room=1#old', fragment),
    ).toBe('https://example.test/activities/print?lang=zh&room=1' + fragment)
    expect(readerSectionLink('http://example.test', '#:~:text=ink')).toBe(
      'http://example.test/#:~:text=ink',
    )
    for (const input of [
      undefined,
      '',
      '/activities/1',
      '//example.test/',
      'javascript:void(0)',
      'mailto:x@y.test',
      'file:///handout.html',
      'https://user:password@example.test/read',
      'https://user@example.test',
      'https://example.test/%00',
    ])
      expect(readerSectionLink(input, fragment)).toBeUndefined()
  })

  it('keeps mounted canvas nodes and a reader-open FAQ during create, undo and redo', async () => {
    const { engine, target } = setup({
      ...section('faq', [
        { id: 'question', type: 'text', tagName: 'summary', content: 'What should I bring?' },
      ]),
      tagName: 'details',
    })
    const mount = document.createElement('div')
    document.body.append(mount)
    const canvas = createCanvas(engine, mount)
    try {
      if (!canvas.iframe.contentDocument?.querySelector('[data-sigil-id]'))
        await new Promise<void>((resolve) =>
          canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
        )
      const frame = canvas.iframe.contentDocument!
      const header = frame.querySelector('h2')!,
        emphasis = frame.querySelector('em')!,
        faq = frame.querySelector('details')!
      faq.open = true
      function check(id: string) {
        expect(frame.querySelector('h2')).toBe(header)
        expect(header.id).toBe(id)
        expect(header.querySelector('em')).toBe(emphasis)
        expect(frame.querySelector('details')).toBe(faq)
        expect(faq.open).toBe(true)
        expect(engine.getSelection()).toBe('print')
      }
      expect(applySectionLink(engine, target, 'print-demo').ok).toBe(true)
      check('print-demo')
      engine.undo()
      check('')
      engine.redo()
      check('print-demo')
    } finally {
      canvas.destroy()
      mount.remove()
      engine.destroy()
    }
  })
})
