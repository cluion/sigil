import { describe, expect, it } from 'vitest'
import {
  createEngine,
  createTypeRegistry,
  findNode,
  getEffectiveStyle,
  mergeStyle,
  type ComponentNode,
  type Engine,
} from '@cluion/sigil-core'
import {
  acceptsPageColorDeclarations,
  applyPageColorReplacement,
  collectPageColorReplacementUpdates,
  collectPageColorUses,
  previewPageColorValue,
  validPageColorReplacement,
  type PageColorGroup,
} from '../src/page-color-replace.js'

function allRows(group: PageColorGroup) {
  return new Set(group.uses.map((use) => use.key))
}
function makeEngine(root: ComponentNode) {
  return createEngine({ doc: { version: 1, root } })
}

describe('頁面顏色使用位置與替換', () => {
  it('保留背景、陰影與漸層的其他原文，跳過動態函式、字串、自訂屬性與不透明子樹', () => {
    const background =
      'linear-gradient(45deg, #AbC 0%, var(--brand, #abc) 25%, #aabbcc 85%), url("file(#abc).svg") center / cover no-repeat #ABC'
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      name: 'Campaign',
      style: {
        background,
        'box-shadow': '0 1px 3px #AbC, inset 0 1px #123 /* #abc */',
        outline: '1px solid #abc !important',
        filter: 'drop-shadow(1px 2px 3px #abc)',
        'text-emphasis': '"#abc" #aabbccff',
        '--brand-color': '#abc',
        'font-family': '"#abc"',
        content: '"#abc"',
        color: 'currentColor',
        'background-image': 'image-set("red" 1x, url(#abc) 2x)',
      },
      children: [
        { id: 'one', type: 'text', name: 'Heading', style: { color: '#abc' } },
        {
          id: 'two',
          type: 'text',
          name: 'Heading',
          locked: true,
          children: [{ id: 'inside', type: 'text', name: 'Inside', style: { color: '#abc' } }],
        },
        {
          id: 'short',
          type: 'shortcode',
          children: [{ id: 'hidden', type: 'text', style: { color: '#abc' } }],
        },
        {
          id: 'custom',
          type: 'custom-rich',
          children: [{ id: 'internal', type: 'text', style: { color: '#abc' } }],
        },
        {
          id: 'void',
          type: 'image',
          children: [{ id: 'hidden2', type: 'text', style: { color: '#abc' } }],
        },
      ],
    }
    const groups = collectPageColorUses(root, 'desktop', {
      richText: { supports: (node) => node.type === 'custom-rich' },
    })
    const group = groups.find((g) => g.key === '#aabbcc')!
    expect(group.value).toBe('#AbC')
    expect(group.uses.map(({ id, property, count }) => [id, property, count])).toEqual([
      ['page', 'background', 3],
      ['page', 'box-shadow', 1],
      ['page', 'outline', 1],
      ['page', 'filter', 1],
      ['page', 'text-emphasis', 1],
      ['one', 'color', 1],
      ['inside', 'color', 1],
    ])
    expect(group.uses.at(-1)).toMatchObject({
      locked: true,
      path: 'Campaign › Heading · 2 › Inside',
    })
    expect(previewPageColorValue(group.uses[0]!, '#def')).toBe(
      'linear-gradient(45deg, #def 0%, var(--brand, #abc) 25%, #def 85%), url("file(#abc).svg") center / cover no-repeat #def',
    )
    expect(previewPageColorValue(group.uses[1]!, '#def')).toBe(
      '0 1px 3px #def, inset 0 1px #123 /* #abc */',
    )
    expect(previewPageColorValue(group.uses[2]!, '#def')).toBe('1px solid #def !important')
    expect(previewPageColorValue(group.uses[4]!, '#def')).toBe('"#abc" #def')
  })

  it('只提升使用到的宣告與後續競爭的宣告，選定裝置一次復原與重做', () => {
    const engine = makeEngine({
      id: 'root',
      type: 'section',
      style: {
        border: '1px solid #123',
        width: '80%',
        'border-left-color': '#eee',
        background: 'no-repeat #123',
        color: '#123',
        'background-position': '10% 0',
        'border-right-style': 'dashed !important',
      },
      responsiveStyles: {
        tablet: { 'border-bottom-color': '#aaa', 'background-size': 'cover', height: '200px' },
        mobile: {
          '--component': 'hero',
          'background-image': 'url(hero.png)',
          outline: '1px solid #123',
          'outline-offset': '3px',
        },
      },
      children: [{ id: 'subtitle', type: 'text', style: { color: '#123' } }],
    })
    const before = engine.getTree()
    const group = collectPageColorUses(before, 'mobile').find((g) => g.key === '#112233')!
    expect(group.uses.map(({ property, source }) => [property, source])).toEqual([
      ['border', 'desktop'],
      ['background', 'desktop'],
      ['color', 'desktop'],
      ['outline', 'mobile'],
      ['color', 'desktop'],
    ])
    const selected = new Set(
      group.uses.filter((use) => use.id !== 'root' || use.property !== 'color').map((u) => u.key),
    )
    const draft = collectPageColorReplacementUpdates(before, 'mobile', group, selected, '#fed')
    expect([...draft.keys()]).toEqual(['root', 'subtitle'])
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(applyPageColorReplacement(engine, 'mobile', group, selected, '#fed')).toBe(2)
    const after = engine.getTree()
    for (const [id, patch] of draft) {
      const original = getEffectiveStyle(findNode(before, id)!, 'mobile')
      const committed = getEffectiveStyle(findNode(after, id)!, 'mobile')
      expect(Object.entries(mergeStyle(original, patch, true))).toEqual(Object.entries(committed))
    }
    expect(after.style).toEqual(before.style)
    expect(after.responsiveStyles?.tablet).toEqual(before.responsiveStyles?.tablet)
    const mobile = after.responsiveStyles!.mobile!
    expect(Object.keys(mobile)).toEqual([
      'border',
      'border-left-color',
      'background',
      'background-position',
      'border-right-style',
      'border-bottom-color',
      'background-size',
      '--component',
      'background-image',
      'outline',
      'outline-offset',
    ])
    expect(mobile).toEqual({
      border: '1px solid #fed',
      'border-left-color': '#eee',
      background: 'no-repeat #fed',
      'background-position': '10% 0',
      'border-right-style': 'dashed !important',
      'border-bottom-color': '#aaa',
      'background-size': 'cover',
      '--component': 'hero',
      'background-image': 'url(hero.png)',
      outline: '1px solid #fed',
      'outline-offset': '3px',
    })
    expect(after.children![0]!.responsiveStyles!.mobile).toEqual({ color: '#fed' })
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(after)
    engine.destroy()
  })

  it('修改當層值保留所有原有順序與重要性', () => {
    const engine = makeEngine({
      id: 'page',
      type: 'section',
      style: {
        padding: '3px',
        background: '#abc !important',
        width: '90px',
        'background-color': '#eee !important',
        color: '#abc',
      },
    })
    const before = engine.getTree()
    const group = collectPageColorUses(before, 'desktop').find((g) => g.key === '#aabbcc')!
    expect(
      applyPageColorReplacement(engine, 'desktop', group, new Set([group.uses[0]!.key]), '#321'),
    ).toBe(1)
    expect(Object.keys(engine.getTree().style!)).toEqual(Object.keys(before.style!))
    expect(engine.getTree().style).toEqual({ ...before.style, background: '#321 !important' })
    engine.destroy()
  })

  it('確認時重讀來源、整個宣告與祖先鎖定；略過同值、宿主限制與跨裝置快照', () => {
    const engine = makeEngine({
      id: 'page',
      type: 'section',
      children: [
        { id: 'source', type: 'text', style: { color: '#abc' } },
        { id: 'changed', type: 'text', style: { border: '1px solid #abc' } },
        {
          id: 'locked',
          type: 'section',
          children: [{ id: 'inside', type: 'text', style: { color: '#abc' } }],
        },
        { id: 'ready', type: 'text', style: { color: '#abc' } },
      ],
    })
    const group = collectPageColorUses(engine.getTree(), 'mobile')[0]!
    const selected = allRows(group)
    for (const invalid of ['#aabbccff', 'var(--brand)', 'inherit', '#123; color: #456', '']) {
      expect(validPageColorReplacement(group, invalid)).toBe(false)
      expect(applyPageColorReplacement(engine, 'mobile', group, selected, invalid)).toBe(0)
    }
    expect(
      applyPageColorReplacement(engine, 'mobile', group, selected, '#123', {
        acceptsColorValue: () => false,
      }),
    ).toBe(0)
    expect(applyPageColorReplacement(engine, 'tablet', group, selected, '#123')).toBe(0)
    expect(engine.canUndo()).toBe(false)
    engine.update('source', { responsiveStyles: { tablet: { color: '#abc' } } })
    engine.update('changed', { style: { border: '3px solid #abc' } })
    engine.update('locked', { locked: true })
    const draft = collectPageColorReplacementUpdates(
      engine.getTree(),
      'mobile',
      group,
      selected,
      '#123',
    )
    expect([...draft]).toEqual([['ready', { color: '#123' }]])
    expect(applyPageColorReplacement(engine, 'mobile', group, selected, '#123')).toBe(1)
    expect(findNode(engine.getTree(), 'ready')!.responsiveStyles!.mobile).toEqual({ color: '#123' })
    for (const id of ['source', 'changed', 'inside'])
      expect(findNode(engine.getTree(), id)!.responsiveStyles?.mobile).toBeUndefined()
    engine.destroy()
  })

  it('窄螢幕不能把繼承的顏色搬到 all 後方，包括帶有 !important 的簡寫', () => {
    const engine = makeEngine({
      id: 'page',
      type: 'section',
      style: {
        color: '#abc',
        border: '1px solid #abc !important',
        'border-left-color': '#def',
        all: 'unset',
        outline: '2px solid #abc',
      },
    })
    const group = collectPageColorUses(engine.getTree(), 'mobile')[0]!
    expect(group.uses.map((u) => u.property)).toEqual(['outline'])
    expect(applyPageColorReplacement(engine, 'mobile', group, allRows(group), '#def')).toBe(1)
    expect(engine.getTree().responsiveStyles!.mobile).toEqual({ outline: '2px solid #def' })
    // The original device can edit the important declaration in its exact position.
    const desktop = collectPageColorUses(engine.getTree(), 'desktop')[0]!
    expect(desktop.uses.map((u) => u.property)).toEqual(['border', 'outline'])
    engine.destroy()
  })

  it('驗證勾選後的完整宣告，相同值只驗證一次，無法儲存則整批保持原樣', () => {
    const engine = makeEngine({
      id: 'page',
      type: 'section',
      style: { color: '#abc' },
      children: [
        { id: 'text', type: 'text', style: { color: '#abc' } },
        { id: 'shadow', type: 'section', style: { 'box-shadow': '0 1px #abc, 0 2px #abc' } },
      ],
    })
    const group = collectPageColorUses(engine.getTree(), 'mobile')[0]!
    const selected = allRows(group)
    const replacement = '#123456'
    const calls: string[][] = []
    const options = {
      acceptsStyleDeclaration: (property: string, value: string) => {
        calls.push([property, value])
        return value.length <= 25
      },
    }
    expect(acceptsPageColorDeclarations(group, selected, replacement, options)).toBe(false)
    expect(calls).toEqual([
      ['color', '#123456'],
      ['box-shadow', '0 1px #123456, 0 2px #123456'],
    ])
    const before = engine.getTree()
    expect(
      collectPageColorReplacementUpdates(before, 'mobile', group, selected, replacement, options)
        .size,
    ).toBe(0)
    expect(applyPageColorReplacement(engine, 'mobile', group, selected, replacement, options)).toBe(
      0,
    )
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    selected.delete(group.uses[2]!.key)
    expect(applyPageColorReplacement(engine, 'mobile', group, selected, replacement, options)).toBe(
      2,
    )
    expect(findNode(engine.getTree(), 'shadow')?.responsiveStyles).toBeUndefined()
    engine.destroy()
  })

  it.each([false, true])(
    '依最新 registry tagName 與明確標籤檢查可編輯子樹（舊版引擎 %s）',
    (legacy) => {
      const registry = createTypeRegistry({ spacer: { tagName: 'DIV' } })
      const engine = makeEngine({
        id: 'root',
        type: 'section',
        children: [
          {
            id: 'opaque',
            type: 'spacer',
            children: [{ id: 'private', type: 'text', style: { color: '#abc' } }],
          },
          {
            id: 'override',
            tagName: 'section',
            type: 'spacer',
            children: [{ id: 'authored', type: 'text', style: { color: '#abc' } }],
          },
        ],
      })
      const group = collectPageColorUses(engine.getTree(), 'desktop', { registry })[0]!
      expect(group.uses.map((u) => u.id)).toEqual(['private', 'authored'])
      registry.register('spacer', { tagName: 'IMG' })
      expect(
        collectPageColorUses(engine.getTree(), 'desktop', { registry })[0]!.uses.map((u) => u.id),
      ).toEqual(['authored'])
      const target: Engine = legacy ? { ...engine, updateStyles: undefined } : engine
      expect(
        applyPageColorReplacement(target, 'desktop', group, allRows(group), '#def', { registry }),
      ).toBe(1)
      expect(findNode(engine.getTree(), 'private')?.style?.color).toBe('#abc')
      expect(findNode(engine.getTree(), 'authored')?.style?.color).toBe('#def')
      engine.destroy()
    },
  )

  it('舊版 engine 在每次通知後重新驗證下一個目標', () => {
    const engine = makeEngine({
      id: 'root',
      type: 'section',
      children: [
        { id: 'one', type: 'text', style: { color: '#abc' } },
        { id: 'two', type: 'text', style: { color: '#abc' } },
      ],
    })
    const legacy: Engine = { ...engine, updateStyles: undefined }
    engine.subscribe((e) => {
      if (e.type === 'patch' && e.patch.type === 'update' && e.patch.id === 'one')
        engine.update('two', { style: { color: '#555' } })
    })
    const group = collectPageColorUses(engine.getTree(), 'mobile')[0]!
    expect(applyPageColorReplacement(legacy, 'mobile', group, allRows(group), '#def')).toBe(1)
    expect(findNode(engine.getTree(), 'two')?.responsiveStyles).toBeUndefined()
    expect(findNode(engine.getTree(), 'one')?.responsiveStyles?.mobile).toEqual({ color: '#def' })
    engine.destroy()
  })

  it.each([false, true])('宿主在驗證期間修改文件時捨棄過期的換色計畫（舊版引擎 %s）', (legacy) => {
    const engine = makeEngine({ id: 'page', type: 'section', style: { color: '#abc' } })
    const target: Engine = legacy ? { ...engine, updateStyles: undefined } : engine
    const group = collectPageColorUses(engine.getTree(), 'desktop')[0]!
    const changes = applyPageColorReplacement(target, 'desktop', group, allRows(group), '#fed', {
      acceptsStyleDeclaration() {
        engine.update('page', { style: { padding: '1px' } })
        return true
      },
    })
    expect(changes).toBe(0)
    expect(engine.getTree().style).toEqual({ color: '#abc', padding: '1px' })
    engine.destroy()
  })
})
