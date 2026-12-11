import { createEngine, getEffectiveStyle, type Style, type ComponentNode } from '@cluion/sigil-core'
import { describe, it, expect } from 'vitest'
import {
  styleTransferGroup,
  styleTransferGroups,
  styleTransferChanges,
  styleTransferComparisonProperties,
} from '../src/style-transfer-values.js'

const all = new Set(styleTransferGroups)
const node = (style: Style): ComponentNode => ({ id: 'target', type: 'section', style })
describe('selective style transfer', () => {
  it('expands copied shorthands into measurable CSS properties without including overlap slots', () => {
    const source = {
      PADDING: '4px 8px',
      'padding-left': '10px',
      'margin-inline': '1rem',
      'border-radius': '6px',
      all: 'unset',
      '--Brand': 'red',
    }
    expect(styleTransferComparisonProperties(source, new Set(['spacing']))).toEqual([
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'margin-inline-start',
      'margin-inline-end',
    ])
    expect(
      styleTransferComparisonProperties(source, new Set(['appearance', 'other']), [
        'opacity',
        'direction',
        'border-top-left-radius',
        '--Other',
        'unicode-bidi',
      ]),
    ).toEqual([
      'border-top-left-radius',
      'border-top-right-radius',
      'border-bottom-right-radius',
      'border-bottom-left-radius',
      'opacity',
      '--Brand',
    ])
  })

  it('categorizes native style fields and keeps custom names case-sensitive', () => {
    expect(styleTransferGroups).toEqual(['appearance', 'typography', 'spacing', 'layout', 'other'])
    const examples = {
      appearance: [
        'color',
        'background',
        'background-color',
        'border-radius',
        'box-shadow',
        'text-shadow',
      ],
      typography: [
        'font-size',
        'letter-spacing',
        'text-decoration',
        'text-decoration-color',
        'overflow-wrap',
      ],
      spacing: ['padding', 'margin-inline', 'padding-left'],
      layout: [
        'display',
        'flex-flow',
        'gap',
        'grid-row-gap',
        'width',
        'aspect-ratio',
        'grid-template-columns',
        'position',
        'left',
        'transform',
      ],
      other: ['--Gap', '--background', 'animation-duration', 'cursor'],
    }
    for (const [group, props] of Object.entries(examples))
      for (const prop of props) expect(styleTransferGroup(prop), prop).toBe(group)
    expect(styleTransferGroup('BACKGROUND')).toBe('appearance')
    expect(
      styleTransferChanges(
        { '--Foo': 'red', '--foo': 'gold' },
        node({ '--Foo': 'blue', '--foo': 'gold' }),
        'desktop',
        new Set(['other']),
      ),
    ).toEqual({ '--Foo': 'red' })
  })
  it('omits empty, unchanged and unselected declarations across devices', () => {
    const target: ComponentNode = {
      id: 'target',
      type: 'section',
      style: { padding: '8px', color: 'blue', opacity: '0.8' },
      responsiveStyles: { tablet: { color: 'navy' } },
    }
    const source = { color: 'navy', padding: '16px', 'font-size': '20px' }
    expect(styleTransferChanges(source, target, 'mobile', new Set(['appearance']))).toEqual({})
    expect(styleTransferChanges(source, target, 'mobile', new Set())).toEqual({})
    expect(styleTransferChanges(source, target, 'mobile', all)).toEqual({
      padding: '16px',
      'font-size': '20px',
    })
    expect(styleTransferChanges({}, target, 'desktop', all)).toEqual({})
  })
  it('writes only the selected groups into the target breakpoint, and restores the original in one undo', () => {
    const target: ComponentNode = {
      ...node({ color: 'navy', margin: '8px', padding: '12px', display: 'block' }),
      responsiveStyles: {
        tablet: { 'padding-left': '32px', 'border-radius': '15px' },
        mobile: { margin: '2px', opacity: '0.5' },
      },
    }
    const source = getEffectiveStyle(
      {
        ...node({ padding: '4px', display: 'grid', color: 'teal' }),
        responsiveStyles: { tablet: { 'padding-left': '32px' }, mobile: { 'font-size': '22px' } },
      },
      'mobile',
    )
    const engine = createEngine({ doc: { version: 1, root: target } })
    try {
      const groups = new Set(['spacing', 'typography'] as const)
      const changes = styleTransferChanges(source, target, 'mobile', groups)
      expect(Object.entries(changes)).toEqual([
        ['padding', '4px'],
        ['padding-left', '32px'],
        ['font-size', '22px'],
      ])
      engine.update(target.id, {
        responsiveStyles: { mobile: changes },
        appendStyleDeclarations: true,
      })
      const next = engine.getTree()
      expect(next.style).toEqual(target.style)
      expect(next.responsiveStyles?.tablet).toEqual(target.responsiveStyles?.tablet)
      expect(next.responsiveStyles?.mobile).toEqual({
        margin: '2px',
        opacity: '0.5',
        padding: '4px',
        'padding-left': '32px',
        'font-size': '22px',
      })
      expect(styleTransferChanges(source, next, 'mobile', groups)).toEqual({})
      expect(engine.getHistory().entries).toHaveLength(2)
      engine.undo()
      expect(engine.getTree()).toEqual(target)
    } finally {
      engine.destroy()
    }
  })
  it.each<[{ [key: string]: string }, { [key: string]: string }, string]>([
    [
      { padding: '8px', 'padding-left': '12px' },
      { 'padding-left': '12px', padding: '8px' },
      'padding-left',
    ],
    [
      { 'padding-left': '8px', 'padding-inline-start': '12px' },
      { 'padding-inline-start': '12px', 'padding-left': '8px' },
      'padding-inline-start',
    ],
    [
      { 'padding-inline-start': '12px', 'padding-right': '8px' },
      { 'padding-right': '8px', 'padding-inline-start': '12px' },
      'padding-right',
    ],
    [
      { 'margin-top': '8px', 'margin-inline': '4px 12px' },
      { 'margin-inline': '4px 12px', 'margin-top': '8px' },
      'margin-inline',
    ],
    [
      { 'inset-block-start': '2rem', left: '1rem' },
      { left: '1rem', 'inset-block-start': '2rem' },
      'left',
    ],
    [
      { background: '#fff', 'background-color': 'navy' },
      { 'background-color': 'navy', background: '#fff' },
      'background-color',
    ],
    [
      { 'border-color': 'black', 'border-left': '2px solid red' },
      { 'border-left': '2px solid red', 'border-color': 'black' },
      'border-left',
    ],
    [
      { font: '16px serif', 'line-height': '1.7' },
      { 'line-height': '1.7', font: '16px serif' },
      'line-height',
    ],
    [
      { gap: '6px', 'grid-row-gap': '12px' },
      { 'grid-row-gap': '12px', gap: '6px' },
      'grid-row-gap',
    ],
    [
      { 'flex-flow': 'row wrap', 'flex-direction': 'column' },
      { 'flex-direction': 'column', 'flex-flow': 'row wrap' },
      'flex-direction',
    ],
    [
      { 'grid-template': 'auto / 1fr 1fr', 'grid-template-columns': '1fr' },
      { 'grid-template-columns': '1fr', 'grid-template': 'auto / 1fr 1fr' },
      'grid-template-columns',
    ],
  ])(
    'restores the source declaration order even when all raw values already match (%o)',
    (source, targetStyle, expected) => {
      const target = node(targetStyle)
      const changes = styleTransferChanges(source, target, 'desktop', all)
      expect(changes).toEqual({ [expected]: source[expected] })
      const engine = createEngine({ doc: { version: 1, root: target } })
      try {
        engine.update(target.id, { style: changes, appendStyleDeclarations: true })
        expect(Object.keys(engine.getTree().style!)).toEqual(Object.keys(source))
        expect(styleTransferChanges(source, engine.getTree(), 'desktop', all)).toEqual({})
      } finally {
        engine.destroy()
      }
    },
  )
  it('keeps unrelated physical or logical edges untouched when mixing declarations', () => {
    const source = { 'padding-bottom': '3px', 'padding-left': '8px', 'padding-block-start': '12px' }
    const target = node({
      'padding-block-start': '12px',
      'padding-left': '8px',
      'padding-bottom': '3px',
    })
    expect(styleTransferChanges(source, target, 'desktop', all)).toEqual({
      'padding-block-start': '12px',
    })
    const disjoint = {
      'padding-inline-start': '1px',
      'padding-inline-end': '9px',
      'margin-top': '2px',
      'margin-block-end': '5px',
      left: '3px',
      right: '6px',
    }
    const reversed = node(Object.fromEntries(Object.entries(disjoint).reverse()))
    expect(styleTransferChanges(disjoint, reversed, 'desktop', all)).toEqual({})
  })
  it('reasserts only affected declarations, retaining target-only siblings and unrelated source values', () => {
    const target = node({
      border: '1px solid red',
      'border-radius': '12px',
      'border-right-width': '3px',
      'margin-left': '4px',
      'margin-right': '8px',
      opacity: '0.7',
    })
    expect(
      styleTransferChanges(
        { border: '1px solid red', 'margin-left': '4px' },
        target,
        'desktop',
        all,
      ),
    ).toEqual({ border: '1px solid red' })
    expect(
      styleTransferChanges(
        { 'margin-left': '4px', 'border-radius': '12px' },
        target,
        'desktop',
        all,
      ),
    ).toEqual({})
    const reset = node({ '--theme': 'cyan', color: 'red', all: 'initial', direction: 'ltr' })
    expect(
      styleTransferChanges(
        { '--theme': 'cyan', color: 'red', direction: 'ltr' },
        reset,
        'desktop',
        all,
      ),
    ).toEqual({ color: 'red' })
  })
})
