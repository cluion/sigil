import { describe, expect, it, vi } from 'vitest'
import { createEngine, findNode, type ComponentNode, type Engine } from '@cluion/sigil-core'
import { createStyleBrushModel } from '../src/style-brush-model.js'
import {
  copyComponentStyles,
  styleSnapshot,
  type StyleTransferSnapshot,
} from '../src/style-transfer-targets.js'

function setup() {
  return createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'source', type: 'button', style: { color: 'navy' } },
          { id: 'same', type: 'text', style: { color: 'navy' } },
          {
            id: 'card',
            type: 'section',
            children: [
              { id: 'title', type: 'text', content: 'Agenda' },
              { id: 'cta', type: 'button', content: 'Sign up', style: { padding: '4px' } },
            ],
          },
          { id: 'other', type: 'text', style: { color: 'maroon' } },
        ],
      },
    },
  })
}

const copy: StyleTransferSnapshot = {
  id: 'source',
  device: 'desktop',
  name: 'Register',
  values: { color: 'navy', padding: '1rem' },
  selected: new Set(['appearance']),
}

describe('choosing style targets on the canvas', () => {
  it('copies effective declarations and the source name independently of later edits and scope changes', () => {
    const props = { color: 'green' }
    const source = {
      id: 'page',
      type: 'section',
      style: props,
      responsiveStyles: { tablet: { padding: '1rem' } },
    }
    const first = copyComponentStyles(source, 'mobile', { root: true })!
    const second = copyComponentStyles(source, 'desktop')!
    const preset = styleSnapshot('Card', 'desktop', props)
    props.color = 'orange'
    first.selected.delete('appearance')
    expect(first).toMatchObject({
      id: 'page',
      name: '頁面',
      device: 'mobile',
      values: { color: 'green', padding: '1rem' },
    })
    expect([...first.selected]).toEqual(['spacing'])
    expect(second.groups).toEqual(['appearance'])
    expect([...second.selected]).toEqual(['appearance'])
    expect(preset.values).toEqual({ color: 'green' })
    expect(preset.id).toBeUndefined()
    expect(copyComponentStyles({ id: 'empty', type: 'text' }, 'desktop')).toBeUndefined()
  })

  it('holds independent choices and the original brush settings until a single undoable edit', () => {
    const engine = setup()
    engine.select('source')
    const values = { ...copy.values }
    const selected = new Set(copy.selected)
    const brush = createStyleBrushModel(engine, { ...copy, values, selected }, 'mobile')
    const before = engine.getTree()
    selected.add('spacing')
    values.color = 'tomato'

    expect(brush.target('title')).toEqual({ id: 'title', name: 'Agenda', status: 'ready' })
    expect(brush.target('same')?.status).toBe('same')
    expect(brush.toggle('same')).toBe(false)
    expect(brush.toggle('title')).toBe(true)
    expect(brush.toggle('title')).toBe(false)
    expect(brush.toggle('other')).toBe(true)
    expect(brush.remove('other')).toBe(true)
    expect(brush.toggle('cta')).toBe(true)
    expect(brush.toggle('title')).toBe(true)
    expect([...brush.selected]).toEqual(['cta', 'title'])
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(brush.apply()).toBe(2)
    for (const id of ['title', 'cta'])
      expect(findNode(engine.getTree(), id)?.responsiveStyles).toEqual({
        mobile: { color: 'navy' },
      })
    expect(findNode(engine.getTree(), 'cta')?.style).toEqual({ padding: '4px' })
    expect(engine.getSelection()).toBe('source')
    expect(brush.selected.size).toBe(0)
    expect(brush.apply()).toBe(0)
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(findNode(engine.getTree(), 'title')?.responsiveStyles?.mobile).toEqual({ color: 'navy' })
  })

  it('protects a live source only on its own device, while a preset may use the same ID', () => {
    const engine = setup()
    engine.update('source', { style: { color: 'orange' } })
    expect(createStyleBrushModel(engine, copy, 'desktop').target('source')?.status).toBe('source')
    expect(createStyleBrushModel(engine, copy, 'tablet').target('source')?.status).toBe('ready')
    const preset = createStyleBrushModel(engine, { ...copy, id: undefined }, 'desktop')
    expect(preset.target('source')?.status).toBe('ready')
    expect(preset.toggle('source')).toBe(true)
    expect(preset.apply()).toBe(1)
  })

  it('uses exact authored class tokens and refreshes candidates when a target changes', () => {
    const engine = setup()
    engine.update('cta', { className: 'ticket featured' })
    engine.update('title', { attributes: { class: 'ticket featured ticket' } })
    engine.update('other', { className: 'ticket-extra featured' })
    const brush = createStyleBrushModel(engine, copy, 'desktop')
    brush.add('cta')
    expect(brush.matchingClasses()).toEqual([
      { name: 'ticket', candidates: ['title'] },
      { name: 'featured', candidates: ['title', 'other'] },
    ])
    engine.update('other', { className: 'ticket' })
    engine.update('title', { hiddenOn: ['desktop'] })
    expect(brush.matchingClasses()).toEqual([
      { name: 'ticket', candidates: ['other'] },
      { name: 'featured', candidates: [] },
    ])
    engine.update('other', { style: { color: 'navy' } })
    expect(brush.matchingClasses()[0]?.candidates).toEqual([])
  })

  it('keeps picked targets when narrowing scope and projects the active device before applying', () => {
    const engine = setup()
    const brush = createStyleBrushModel(
      engine,
      { ...copy, selected: new Set(['appearance', 'spacing']) },
      'mobile',
    )
    const before = engine.getTree()
    brush.toggle('title')
    brush.toggle('same')
    brush.setDeclarations(new Set(['color']))
    expect([...brush.selected]).toEqual(['title'])
    expect(brush.preview('same')).toBeUndefined()
    expect(brush.preview('title')?.after.responsiveStyles).toEqual({ mobile: { color: 'navy' } })
    brush.setDeclarations(new Set(['color', 'padding']))
    expect([...brush.selected]).toEqual(['title', 'same'])
    expect(brush.preview('same')?.after.responsiveStyles).toEqual({ mobile: { padding: '1rem' } })
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    brush.setDeclarations(new Set(['color']))
    expect(brush.apply()).toBe(1)
    expect(findNode(engine.getTree(), 'same')?.responsiveStyles).toBeUndefined()
  })

  it('limits the brush to available declarations and preserves their original order', () => {
    const engine = setup()
    const brush = createStyleBrushModel(
      engine,
      { ...copy, values: { padding: '1rem', 'padding-left': '2rem', color: 'navy' } },
      'desktop',
    )
    brush.add('cta')
    brush.setDeclarations(new Set(['unknown', 'padding-left', 'padding']))
    expect([...brush.included]).toEqual(['padding', 'padding-left'])
    expect(Object.keys(brush.preview('cta')!.after.style!)).toEqual(['padding', 'padding-left'])
    brush.setDeclarations(new Set(['unknown']))
    expect(brush.apply()).toBe(1)
    expect(findNode(engine.getTree(), 'cta')?.style).toEqual({
      padding: '1rem',
      'padding-left': '2rem',
    })
  })

  it('prunes invalid picks on a current tree, including inherited locks and hidden or opaque branches', () => {
    const engine = setup()
    const brush = createStyleBrushModel(engine, copy, 'mobile', {
      richText: { supports: (node) => node.type === 'plugin-card' },
    })
    brush.toggle('title')
    brush.toggle('other')
    engine.update('card', { locked: true })
    expect(brush.target('title')?.status).toBe('locked')
    expect([...brush.selected]).toEqual(['other'])
    engine.update('card', { locked: false })
    brush.toggle('title')
    engine.update('card', { hiddenOn: ['mobile'] })
    expect(brush.target('title')).toBeUndefined()
    expect(brush.toggle('card')).toBe(false)
    engine.update('card', { hiddenOn: [], type: 'plugin-card' })
    expect(brush.target('card')?.status).toBe('ready')
    expect(brush.target('title')).toBeUndefined()
    engine.update('card', { type: 'section', attributes: { 'ARIA-HIDDEN': 'true' } })
    expect(brush.target('card')).toBeUndefined()
    engine.update('card', { removeAttributes: ['aria-hidden'] })
    brush.toggle('title')
    engine.move('title', 'page')
    engine.remove('card')
    engine.update('other', { responsiveStyles: { mobile: { color: 'navy' } } })
    expect(brush.apply()).toBe(1)
    expect(findNode(engine.getTree(), 'title')?.responsiveStyles?.mobile).toEqual({ color: 'navy' })
    expect(brush.target('cta')).toBeUndefined()
  })

  it('reviews picked components with their enclosing sections and permanently removes matching picks', () => {
    const engine = setup()
    const brush = createStyleBrushModel(
      engine,
      { ...copy, selected: new Set(['appearance', 'spacing']) },
      'mobile',
    )
    brush.toggle('title')
    brush.toggle('same')
    brush.setDeclarations(new Set(['color']))
    expect(brush.reviewTargets()).toEqual([
      { id: 'title', name: 'Agenda', ancestors: [brush.target('card')!.name], ready: true },
      { id: 'same', name: brush.target('same')!.name, ancestors: [], ready: false },
    ])
    brush.remove('same')
    brush.setDeclarations(new Set(['color', 'padding']))
    expect([...brush.selected]).toEqual(['title'])
    brush.clear()
    expect(brush.reviewTargets()).toEqual([])
    expect(brush.apply()).toBe(0)
    expect(engine.canUndo()).toBe(false)
  })

  it('suggests editable siblings of the chosen component and adds them without toggling existing picks', () => {
    const line = (id: string, props: Partial<ComponentNode> = {}): ComponentNode => ({
      id,
      type: 'text',
      tagName: 'p',
      ...props,
    })
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            line('elsewhere'),
            {
              id: 'group',
              type: 'section',
              children: [
                line('source'),
                line('anchor'),
                line('peer'),
                line('locked', { locked: true }),
                line('hidden', { hiddenOn: ['mobile'] }),
                line('same', { style: { color: 'navy' } }),
                line('link', { tagName: 'a', attributes: { href: '/register' } }),
                { id: 'button', type: 'button' },
              ],
            },
          ],
        },
      },
    })
    const brush = createStyleBrushModel(engine, { ...copy, device: 'mobile' }, 'mobile')
    const before = engine.getTree()
    expect(brush.matchingSiblings()).toBeUndefined()
    expect(brush.toggle('anchor')).toBe(true)
    expect(brush.matchingSiblings()).toEqual({ anchorId: 'anchor', candidates: new Set(['peer']) })
    expect(brush.add('peer')).toBe(true)
    expect(brush.add('peer')).toBe(false)
    expect(brush.matchingSiblings()).toBeUndefined()
    expect([...brush.selected]).toEqual(['anchor', 'peer'])
    expect(engine.getTree()).toBe(before)
    expect(brush.apply()).toBe(2)
    expect(findNode(engine.getTree(), 'elsewhere')?.responsiveStyles).toBeUndefined()
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('rechecks authored visibility between writes when an older host hides the second target', () => {
    const engine = setup()
    const legacy: Engine = { ...engine, updateStyles: undefined }
    const brush = createStyleBrushModel(legacy, copy, 'desktop')
    brush.toggle('other')
    brush.toggle('title')
    const stop = engine.subscribe((event) => {
      if (event.type === 'patch' && event.patch.type === 'update' && event.patch.id === 'other') {
        engine.update('card', { attributes: { inert: '' } })
      }
    })
    expect(brush.apply()).toBe(1)
    expect(findNode(engine.getTree(), 'title')?.style).toBeUndefined()
    stop()
  })

  it('drops pending picks when the host replaces the document and reuses its component IDs', () => {
    let activeEngine = setup()
    const brush = createStyleBrushModel(
      {
        ...activeEngine,
        getTree: () => activeEngine.getTree(),
        updateStyles: (updates, device) => activeEngine.updateStyles!(updates, device),
      },
      copy,
      'desktop',
    )
    brush.toggle('title')
    activeEngine = createEngine({
      doc: { version: 1, root: { ...activeEngine.getTree(), id: 'next-page' } },
    })
    expect(brush.apply()).toBe(0)
    expect(brush.selected.size).toBe(0)
    expect(brush.target('title')).toBeUndefined()
    expect(activeEngine.canUndo()).toBe(false)
  })

  it('only compares hovered styles and reuses its page index when moving across 5,000 nodes', () => {
    const readStyle = vi.fn(() => ({ color: 'black' }))
    const children: ComponentNode[] = Array.from({ length: 4999 }, (_, index) => ({
      id: 'card-' + index,
      type: 'text',
      name: 'Card ' + index,
      get style() {
        return readStyle()
      },
    }))
    const readChildren = vi.fn(() => children)
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      get children() {
        return readChildren()
      },
    }
    const brush = createStyleBrushModel(
      createEngine({ doc: { version: 1, root } }),
      copy,
      'desktop',
    )
    expect(brush.target('card-4998')?.status).toBe('ready')
    const traversals = readChildren.mock.calls.length
    const reads = readStyle.mock.calls.length
    expect(traversals).toBeGreaterThan(0)
    expect(reads).toBeGreaterThan(0)
    expect(reads).toBeLessThan(5)
    for (let repeat = 0; repeat < 30; repeat++)
      expect(brush.target('card-4998')?.status).toBe('ready')
    expect(readStyle).toHaveBeenCalledTimes(reads)
    expect(brush.toggle('card-3010')).toBe(true)
    expect(brush.target('missing')).toBeUndefined()
    expect(readChildren).toHaveBeenCalledTimes(traversals)
  })
})
