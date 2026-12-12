import { describe, expect, it } from 'vitest'
import { createEngine, findNode, getEffectiveStyle, type Engine } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { createLayersPanel } from '../src/layers.js'
import {
  applyStyleTransferTargets,
  collectStyleTransferLayers,
  collectStyleTransferTargets,
  filterStyleTransferTargets,
  type StyleTransferSnapshot,
} from '../src/style-transfer-targets.js'

const snapshot: StyleTransferSnapshot = {
  id: 'source',
  name: 'Original',
  device: 'desktop',
  values: { color: 'red', padding: '19px' },
  selected: new Set(['appearance']),
}
function setup() {
  return createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        name: 'Workshop',
        children: [
          {
            id: 'source',
            type: 'section',
            name: 'Original',
            style: { color: 'red', padding: '19px' },
            responsiveStyles: { mobile: { color: 'blue' } },
          },
          {
            id: 'list',
            type: 'section',
            name: 'Sessions',
            children: [
              {
                id: 'a',
                type: 'text',
                name: 'Agenda',
                tagName: 'h2',
                content: 'Monday',
                style: { padding: '2px' },
              },
              {
                id: 'b',
                type: 'text',
                name: 'Agenda',
                tagName: 'h2',
                content: 'Tuesday',
                style: { color: 'red' },
              },
            ],
          },
          {
            id: 'locked',
            type: 'section',
            locked: true,
            children: [{ id: 'lockedChild', type: 'text', content: 'Locked child' }],
          },
          { id: 'short', type: 'shortcode', children: [{ id: 'internal', type: 'text' }] },
          { id: 'custom', type: 'host-rich', children: [{ id: 'plugin-internal', type: 'text' }] },
        ],
      },
    },
  })
}
describe('selecting several style targets', () => {
  it('searches normalized full paths and localized types, and exposes reasons for unavailable candidates', () => {
    const engine = setup()
    const options = {
      richText: { supports: (node: { type: string }) => node.type === 'host-rich' },
    }
    const targets = collectStyleTransferTargets(engine.getTree(), snapshot, 'desktop', options)
    const byId = new Map(targets.map((target) => [target.id, target]))
    expect(byId.get('source')?.status).toBe('source')
    expect(byId.get('lockedChild')?.status).toBe('locked')
    expect(byId.get('b')).toMatchObject({
      status: 'same',
      path: 'Workshop › Sessions › Agenda · 2',
    })
    expect(
      filterStyleTransferTargets(targets, ' ＡＧＥＮＤＡ    標題 WORKshop ').map((n) => n.id),
    ).toEqual(['a', 'b'])
    expect(byId.has('internal')).toBe(false)
    expect(byId.has('plugin-internal')).toBe(false)
    expect(byId.get('custom')?.status).toBe('ready')
    const crossDevice = collectStyleTransferTargets(engine.getTree(), snapshot, 'mobile', options)
    expect(crossDevice.find((row) => row.id === 'source')?.status).toBe('ready')
    expect(
      applyStyleTransferTargets(
        engine,
        snapshot,
        'desktop',
        new Set(['source', 'b', 'lockedChild', 'internal', 'plugin-internal', 'missing']),
        options,
      ),
    ).toBe(0)
    expect(engine.canUndo()).toBe(false)
  })

  it('keeps focused layer rows and canvas elements mounted, writes only the active device, and undoes both together', async () => {
    const engine = setup()
    const canvasHost = document.createElement('div'),
      layerHost = document.createElement('div')
    document.body.append(canvasHost, layerHost)
    const canvas = createCanvas(engine, canvasHost)
    const layers = createLayersPanel(engine, layerHost)
    try {
      if (!canvas.iframe.contentDocument?.body.children.length)
        await new Promise<void>((resolve) =>
          canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
        )
      canvas.setDevice('mobile')
      engine.select('a')
      const element = () =>
        canvas.iframe.contentDocument!.querySelector<HTMLElement>('[data-sigil-id="a"]')!
      const layer = () => layerHost.querySelector<HTMLElement>('[data-layer-id="a"]')!
      const dom = element(),
        row = layer()
      row.focus()
      const before = engine.getTree()
      expect(
        applyStyleTransferTargets(
          engine,
          snapshot,
          'mobile',
          new Set(['source', 'a', 'b', 'lockedChild']),
        ),
      ).toBe(2)
      expect(element()).toBe(dom)
      expect(dom.style.color).toBe('red')
      expect(layer()).toBe(row)
      expect(document.activeElement).toBe(row)
      expect(findNode(engine.getTree(), 'a')).toMatchObject({
        content: 'Monday',
        style: { padding: '2px' },
        responsiveStyles: { mobile: { color: 'red' } },
      })
      expect(engine.getSelection()).toBe('a')
      engine.undo()
      expect(engine.getTree()).toBe(before)
      expect(element()).toBe(dom)
      expect(dom.style.color).toBe('')
      expect(layer()).toBe(row)
      engine.redo()
      expect(element()).toBe(dom)
      expect(dom.style.color).toBe('red')
      expect(document.activeElement).toBe(row)
      expect(findNode(engine.getTree(), 'source')!.responsiveStyles!.mobile!.color).toBe('red')
    } finally {
      canvas.destroy()
      layers.destroy()
      engine.destroy()
      canvasHost.remove()
      layerHost.remove()
    }
  })

  it('rechecks eligibility between synchronous patches on an older engine', () => {
    const engine = setup()
    const legacy: Engine = { ...engine, updateStyles: undefined }
    engine.subscribe((e) => {
      if (e.type === 'patch' && e.patch.type === 'update' && e.patch.id === 'source')
        engine.update('list', { locked: true })
    })
    expect(applyStyleTransferTargets(legacy, snapshot, 'mobile', new Set(['source', 'a']))).toBe(1)
    expect(findNode(engine.getTree(), 'a')?.responsiveStyles).toBeUndefined()
    expect(engine.getHistory().entries).toHaveLength(2)
  })

  it('plans wider layers first and respects a narrower override separated by an unselected layer', () => {
    const engine = setup()
    engine.update('a', { responsiveStyles: { tablet: { color: 'blue' } } })
    const before = engine.getTree()
    const layers = collectStyleTransferLayers(
      before,
      snapshot,
      ['mobile', 'desktop'],
      new Set(['a', 'lockedChild']),
    )
    expect([...layers]).toEqual([
      ['a', { style: { color: 'red' }, responsiveStyles: { mobile: { color: 'red' } } }],
    ])
    expect(engine.updateStyleLayers!(before, layers)).toBe(true)
    const target = findNode(engine.getTree(), 'a')!
    expect(getEffectiveStyle(target, 'desktop').color).toBe('red')
    expect(getEffectiveStyle(target, 'tablet').color).toBe('blue')
    expect(getEffectiveStyle(target, 'mobile').color).toBe('red')
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('counts only targets that write a layer or finish matching through a wider change', () => {
    const engine = setup()
    engine.update('a', { responsiveStyles: { mobile: { color: 'blue' } } })
    const tree = engine.getTree()
    const effects: string[] = []
    const layers = collectStyleTransferLayers(
      tree,
      snapshot,
      ['desktop', 'tablet', 'mobile'],
      new Set(['a', 'b', 'lockedChild']),
      { onDeviceEffect: (device, effect) => effects.push(device + ':' + effect) },
    )
    expect(effects).toEqual(['desktop:write', 'tablet:inherit', 'mobile:write'])
    expect([...layers]).toEqual([
      ['a', { style: { color: 'red' }, responsiveStyles: { mobile: { color: 'red' } } }],
    ])
    expect(engine.getTree()).toBe(tree)
    engine.destroy()
  })
})
