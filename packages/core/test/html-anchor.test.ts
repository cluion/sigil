import { describe, expect, it } from 'vitest'
import {
  createEngine,
  createRenderer,
  findNode,
  getHtmlAnchorInfo,
  listHtmlAnchorReferences,
  listHtmlReferencesAffectedByRemoval,
  listUnresolvedHtmlReferences,
  removeHtmlReferencesOutsideFragment,
  renameHtmlAnchor,
  toHTML,
  type ComponentNode,
} from '../src/index.js'

const node = (
  id: string,
  attributes: Record<string, string>,
  other?: Partial<ComponentNode>,
): ComponentNode => ({
  id,
  type: 'section',
  attributes,
  ...other,
})
function setup(...children: ComponentNode[]) {
  const root: ComponentNode = { id: 'page', type: 'section', children }
  const engine = createEngine({ doc: { version: 1, root } })
  const attrs = (id: string) => findNode(engine.getTree(), id)?.attributes
  return { root, engine, attrs }
}

describe('authored HTML anchors', () => {
  it('finds unresolved local fragments and ID tokens in an exported tree', () => {
    const { root } = setup(
      node('heading', { id: '展間' }),
      node('legacy', { name: 'entry' }, { tagName: 'a' }),
      node('local', { href: '#%E5%B1%95%E9%96%93', 'aria-describedby': '展間 missing' }),
      node('goto-legacy', { href: '#entry', 'aria-controls': 'entry' }),
      node('outside', { href: '#other', 'aria-labelledby': ' ' }),
      node('site', { href: '/events#other' }),
    )
    expect(listUnresolvedHtmlReferences(root)).toEqual([
      { nodeId: 'local', attribute: 'aria-describedby', value: '展間 missing' },
      { nodeId: 'goto-legacy', attribute: 'aria-controls', value: 'entry' },
      { nodeId: 'outside', attribute: 'href', value: '#other' },
    ])
  })

  it('cleans only references to known targets outside a detached fragment', () => {
    const heading = node('heading', { id: '內文' })
    const card = node(
      'card',
      {},
      {
        children: [
          heading,
          node(
            'outbound',
            {
              HREF: ' #%E5%A0%B4%E5%9C%B0 ',
              'aria-describedby': ' 場地\t內文   unknown  ',
              'aria-controls': '場地',
              class: 'card-link',
            },
            { tagName: 'a', content: 'Venue' },
          ),
          node('inside', { href: '#內文' }, { tagName: 'a' }),
          node('other-page', { href: '/events#場地' }, { tagName: 'a' }),
          node('opaque', { href: '#unknown' }, { tagName: 'a' }),
          node('named', { href: '#venue' }, { tagName: 'a' }),
          node('top', { href: '#TOP' }, { tagName: 'a' }),
          node('text-fragment', { href: '#場地:~:text=Venue' }, { tagName: 'a' }),
          node('graphic', { 'xlink:href': '#場地' }, { tagName: 'use' }),
        ],
      },
    )
    const { root } = setup(
      card,
      node('outside', { id: '場地' }),
      node('legacy', { name: 'venue' }, { tagName: 'a' }),
      node('page-top', { id: 'TOP' }),
    )
    const result = removeHtmlReferencesOutsideFragment(card, root)
    expect(findNode(result, 'outbound')).toMatchObject({
      content: 'Venue',
      attributes: { 'aria-describedby': '內文 unknown', class: 'card-link' },
    })
    expect(findNode(result, 'outbound')?.attributes).not.toHaveProperty('HREF')
    expect(findNode(result, 'outbound')?.attributes).not.toHaveProperty('aria-controls')
    expect(findNode(result, 'named')?.attributes).toEqual({})
    for (const id of [
      'heading',
      'inside',
      'other-page',
      'opaque',
      'top',
      'text-fragment',
      'graphic',
    ])
      expect(findNode(result, id)).toBe(findNode(card, id))
    expect(findNode(root, 'outbound')?.attributes).toHaveProperty('HREF', ' #%E5%A0%B4%E5%9C%B0 ')
    expect(removeHtmlReferencesOutsideFragment(result, root)).toBe(result)
  })

  it('reports surviving links and IDREF attributes only when their original target is removed', () => {
    const { root } = setup(
      node(
        'removed',
        {},
        {
          children: [
            node('heading', { id: '展間' }),
            node('first-duplicate', { id: 'desk' }),
            node('id', { id: 'legacy' }),
            node('hint', { id: 'hint' }),
            node('removed-link', { href: '#展間' }),
          ],
        },
      ),
      node('other-duplicate', { id: 'desk' }),
      node('legacy-anchor', { name: 'legacy' }, { tagName: 'a' }),
      node('visitor', {
        href: '#%E5%B1%95%E9%96%93',
        'aria-describedby': 'missing legacy hint',
        'aria-controls': 'desk 展間 展間',
      }),
      node('kept-link', { href: '#legacy' }),
      node('unrelated', { href: '#missing', 'aria-labelledby': 'desk' }),
    )
    const lostTargets = new Set<string>()
    expect(listHtmlReferencesAffectedByRemoval(root, new Set(['removed']), lostTargets)).toEqual([
      { nodeId: 'visitor', attribute: 'href', value: '#%E5%B1%95%E9%96%93' },
      { nodeId: 'visitor', attribute: 'aria-describedby', value: 'missing legacy hint' },
      { nodeId: 'visitor', attribute: 'aria-controls', value: 'desk 展間 展間' },
    ])
    expect(lostTargets).toEqual(new Set(['展間', 'legacy', 'hint']))
  })

  it('renames local references and ordered IDREF tokens in one undo step', () => {
    const { root, engine, attrs } = setup(
      node('place', { ID: 'venue', role: 'region', 'aria-labelledby': 'venue extra' }),
      node('link', {
        HREF: '  #venue:~:text=tickets',
        'aria-describedby': 'a\tvenue  venue',
        rel: 'external',
      }),
      node('svg', { 'xlink:href': '#venue', for: 'venue' }),
      node('outside', { href: '/tickets#venue', 'data-config': '#venue', 'aria-label': 'venue' }),
      node(
        'host',
        {},
        { type: 'shortcode', shortcode: { name: 'event', props: { href: '#venue' } } },
      ),
      node('rich', {}, { type: 'rich-text', content: '<a href="#venue">Visit</a>' }),
    )
    expect(getHtmlAnchorInfo(root, 'place')).toEqual({
      name: 'venue',
      fragment: '#venue',
      referenceCount: 5,
      duplicate: false,
      locked: false,
    })
    const nextName = "報名/門票'區"
    const fragment = '#' + encodeURIComponent(nextName).replaceAll("'", '%27')
    expect(renameHtmlAnchor(engine, 'place', nextName)).toEqual({ ok: true })
    expect(attrs('place')).toEqual({
      ID: nextName,
      role: 'region',
      'aria-labelledby': nextName + ' extra',
    })
    expect(attrs('link')).toEqual({
      HREF: '  ' + fragment + ':~:text=tickets',
      'aria-describedby': 'a\t' + nextName + '  ' + nextName,
      rel: 'external',
    })
    expect(attrs('svg')).toEqual({ 'xlink:href': fragment, for: nextName })
    expect(engine.getTree().children?.slice(3)).toEqual(root.children!.slice(3))
    expect(getHtmlAnchorInfo(engine.getTree(), 'place')?.fragment).toBe(fragment)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(attrs('link')?.HREF).toBe('  ' + fragment + ':~:text=tickets')
  })

  it('reports each matching attribute once, preserving case, whitespace and fragment spelling', () => {
    const { root, engine } = setup(
      node('target', { ID: '展間', 'aria-controls': '展間 展間' }),
      node('cta', {
        HREF: '  #' + encodeURIComponent('展間') + ':~:text=maps',
        'ARIA-DESCRIBEDBY': '  展間\tmain  展間 ',
      }),
      node('vector', { 'xlink:href': '#展間' }),
      node('foreign', {
        href: '/the-page#展間',
        src: '#展間',
        'data-id': '展間',
        'aria-description': '展間',
      }),
      node('managed', {}, { type: 'rich-text', content: '<a href="#展間">text inside HTML</a>' }),
    )
    const result = listHtmlAnchorReferences(root, 'target')
    expect(result).toEqual({
      ...getHtmlAnchorInfo(root, 'target'),
      references: [
        { nodeId: 'target', attribute: 'aria-controls', value: '展間 展間' },
        {
          nodeId: 'cta',
          attribute: 'HREF',
          value: '  #' + encodeURIComponent('展間') + ':~:text=maps',
        },
        { nodeId: 'cta', attribute: 'ARIA-DESCRIBEDBY', value: '  展間\tmain  展間 ' },
        { nodeId: 'vector', attribute: 'xlink:href', value: '#展間' },
      ],
    })
    expect(result!.referenceCount).toBe(result!.references.length)
    expect(engine.canUndo()).toBe(false)
    expect(renameHtmlAnchor(engine, 'target', 'studio')).toEqual({ ok: true })
    expect(
      listHtmlAnchorReferences(engine.getTree(), 'target')?.references.map((ref) => [
        ref.nodeId,
        ref.attribute,
      ]),
    ).toEqual(result!.references.map((ref) => [ref.nodeId, ref.attribute]))
    expect(findNode(engine.getTree(), 'foreign')?.attributes?.href).toBe('/the-page#展間')
  })

  it('gives serialized IDs precedence over decoded/legacy names and safely reports duplicate and empty targets', () => {
    const { root } = setup(
      node('slash', { id: 'a/b' }),
      node('encoded', { id: 'a%2Fb' }),
      node('duplicate', { id: 'a%2Fb' }),
      node('target', { id: '世界' }),
      node('link', { href: '#a%2Fb' }),
      node('literal', { href: '#a/b' }),
      node('raw', { href: '#世界' }),
      node('old', { name: encodeURIComponent('世界') }, { tagName: 'a' }),
      node('no-id', {}),
      node('short', { id: 'host' }, { shortcode: { name: 'cards', props: {} } }),
    )
    expect(listHtmlAnchorReferences(root, 'slash')?.references.map((r) => r.nodeId)).toEqual([
      'literal',
    ])
    for (const id of ['encoded', 'duplicate'])
      expect(listHtmlAnchorReferences(root, id)).toMatchObject({
        name: 'a%2Fb',
        duplicate: true,
        fragment: null,
        referenceCount: 1,
        references: [{ nodeId: 'link' }],
      })
    expect(listHtmlAnchorReferences(root, 'target')?.references).toEqual([])
    expect(listHtmlAnchorReferences(root, 'no-id')).toMatchObject({ name: '', references: [] })
    expect(listHtmlAnchorReferences(root, 'missing')).toBeUndefined()
    expect(listHtmlAnchorReferences(root, 'short')).toBeUndefined()
  })

  it('detects a fragment that the proposed literal percent spelling would steal', () => {
    const { root, engine } = setup(
      node('place', { id: 'place' }),
      node('slash', { id: 'a/b' }),
      node('link', { href: '#a%2Fb' }),
      node('old-link', { href: '#place' }),
    )
    expect(renameHtmlAnchor(engine, 'place', 'a%2Fb')).toEqual({ ok: false, reason: 'conflict' })
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    const other = setup(
      node('a', { id: 'old' }),
      node('literal', { id: 'a%2Fb' }),
      node('go', { href: '#old' }),
    )
    expect(renameHtmlAnchor(other.engine, 'a', 'a/b')).toEqual({ ok: true })
    expect(other.attrs('go')?.href).toBe('#a/b')
  })

  it('repairs a duplicate without guessing which occurrence a reference meant', () => {
    const { engine, root, attrs } = setup(
      node('a', { id: 'shared' }),
      node('b', { id: 'shared' }),
      node('link', { href: '#shared' }),
    )
    expect(getHtmlAnchorInfo(root, 'a')).toMatchObject({
      duplicate: true,
      fragment: null,
      referenceCount: 1,
    })
    expect(renameHtmlAnchor(engine, 'a', 'private')).toEqual({ ok: true })
    expect(attrs('a')?.id).toBe('private')
    expect(attrs('link')?.href).toBe('#shared')
    expect(getHtmlAnchorInfo(engine.getTree(), 'b')).toMatchObject({
      duplicate: false,
      fragment: '#shared',
      referenceCount: 1,
    })
  })

  it('keeps all nodes unchanged on invalid input, collision, or a locked reference', () => {
    const { root, engine } = setup(
      node('target', { id: 'old' }),
      node('link', { href: '#old' }),
      node('locked', { id: 'fixed', 'aria-owns': 'old' }, { locked: true }),
    )
    for (const name of ['a b', 'a\nb', 'a\\b', String.fromCharCode(0xd800)]) {
      expect(renameHtmlAnchor(engine, 'target', name)).toEqual({ ok: false, reason: 'invalid' })
    }
    expect(renameHtmlAnchor(engine, 'locked', 'other')).toEqual({ ok: false, reason: 'locked' })
    expect(renameHtmlAnchor(engine, 'target', 'fixed')).toEqual({ ok: false, reason: 'conflict' })
    expect(renameHtmlAnchor(engine, 'target', '')).toEqual({ ok: false, reason: 'referenced' })
    expect(renameHtmlAnchor(engine, 'target', 'ready')).toEqual({
      ok: false,
      reason: 'locked-reference',
    })
    expect(renameHtmlAnchor(engine, 'missing', 'new')).toEqual({ ok: false, reason: 'missing' })
    expect(renameHtmlAnchor(engine, 'target', 'old')).toEqual({ ok: true })
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  })

  it('removes an unused ID from the model, renderer and HTML while preserving other attributes', () => {
    const { root, engine, attrs } = setup(
      node('unused', { ID: 'extra', title: 'Keep me' }),
      node('only', { id: 'alone' }),
    )
    const renderer = createRenderer()
    const host = document.createElement('div')
    renderer.mount(root, host)
    engine.subscribe((ev) => {
      if (ev.type === 'patch') renderer.applyPatch(ev.patch)
      if (ev.type === 'tree') renderer.reconcile(ev.tree)
    })
    expect(renameHtmlAnchor(engine, 'unused', '')).toEqual({ ok: true })
    expect(attrs('unused')).toEqual({ title: 'Keep me' })
    expect(host.querySelector('[title]')?.hasAttribute('id')).toBe(false)
    expect(toHTML(engine.toJSON())).not.toContain('id="extra"')
    expect(renameHtmlAnchor(engine, 'only', '')).toEqual({ ok: true })
    expect(attrs('only')).toBeUndefined()
    engine.undo()
    expect(host.querySelector('#alone')).toBeTruthy()
    engine.undo()
    expect(host.querySelector('#extra')).toBeTruthy()
    renderer.destroy()
  })

  it('keeps the active anchor spelling consistent after a host updates mixed-case attributes', () => {
    const { engine, attrs } = setup(
      node('target', { ID: 'old' }),
      node('link', { HREF: '#old' }, { tagName: 'a' }),
    )
    engine.update('target', { attributes: { id: 'new' } })
    engine.update('link', { attributes: { href: '#new' } })
    expect(attrs('target')).toEqual({ id: 'new' })
    expect(attrs('link')).toEqual({ href: '#new' })
    expect(getHtmlAnchorInfo(engine.getTree(), 'target')?.referenceCount).toBe(1)
    expect(renameHtmlAnchor(engine, 'target', 'final')).toEqual({ ok: true })
    expect(toHTML(engine.toJSON())).toContain('href="#final"')
    expect(toHTML(engine.toJSON())).not.toContain('#old')
  })

  it('preserves the outer batch for a host wrapping anchor edits in a larger operation', () => {
    const { root, engine, attrs } = setup(node('target', {}), node('link', { href: '#new' }))
    engine.batch(() => {
      engine.update('link', { content: 'Details' })
      expect(renameHtmlAnchor(engine, 'target', 'new')).toEqual({ ok: true })
      engine.update('target', { name: 'My section' })
    })
    expect(getHtmlAnchorInfo(engine.getTree(), 'target')?.referenceCount).toBe(1)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(attrs('target')?.id).toBe('new')
  })

  it('removes only authored attributes, preserving the rendering of component classes and styles', () => {
    const { engine, attrs } = setup(
      node(
        'box',
        { ID: 'box', class: 'before', style: 'opacity:0.5', 'data-note': 'important' },
        { className: 'card', style: { color: 'red' } },
      ),
    )
    const root = document.createElement('div')
    const renderer = createRenderer()
    renderer.mount(engine.getTree(), root)
    engine.subscribe((ev) => {
      if (ev.type === 'patch') renderer.applyPatch(ev.patch)
    })
    const el = root.querySelector<HTMLElement>('#box')!
    engine.update('box', {
      attributes: { title: 'temporary' },
      removeAttributes: ['id', 'class', 'style', 'TITLE', 'data-sigil-id'],
    })
    expect(attrs('box')).toEqual({ 'data-note': 'important' })
    expect(el.hasAttribute('id')).toBe(false)
    expect(el.hasAttribute('title')).toBe(false)
    expect(el.className).toBe('card')
    expect(el.style.color).toBe('red')
    expect(el.style.opacity).toBe('')
    expect(el.dataset.sigilId).toBe('box')
    renderer.destroy()
  })
})
