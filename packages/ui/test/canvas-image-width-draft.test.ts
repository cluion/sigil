import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createRenderer,
  createTypeRegistry,
  findNode,
  getEffectiveStyle,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import {
  canEditCanvasImageWidth,
  createCanvasImageWidthDraft,
} from '../src/canvas-image-width-draft.js'
import { removeImageLink, setImageLink } from '../src/image-link.js'
import { setMobileImageSource } from '../src/mobile-image-source.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  cleanups
    .splice(0)
    .reverse()
    .forEach((destroy) => destroy())
  vi.restoreAllMocks()
})

function fixture(
  options: {
    image?: Partial<ComponentNode>
    mobilePicture?: boolean
    linked?: boolean
    device?: ResponsiveDevice
    innerStyle?: Style
  } = {},
) {
  const device = options.device ?? 'desktop'
  const imageNode: ComponentNode = {
    id: 'photo',
    type: 'image',
    style: { width: '300px', height: '160px', 'object-fit': 'cover', 'object-position': '25% 60%' },
    attributes: { alt: 'Workshop' },
    ...options.image,
  }
  const doc = {
    version: 1 as const,
    root: {
      id: 'page',
      type: 'section',
      style: { display: 'grid' },
      children: [imageNode, { id: 'text', type: 'text', content: 'Agenda' }],
    },
  }
  const seed = createEngine({ doc })
  if (options.linked) setImageLink(seed, 'photo', '/register')
  if (options.mobilePicture) setMobileImageSource(seed, 'photo', '/mobile.webp')
  if (options.innerStyle && device !== 'desktop')
    seed.update('photo', { responsiveStyles: { [device]: options.innerStyle } })
  const engine = createEngine({ doc: seed.toJSON() })
  seed.destroy()
  const scope = document.createElement('iframe')
  document.body.append(scope)
  const view = scope.contentWindow!
  const frame = scope.contentDocument!
  const renderer = createRenderer({ device })
  renderer.mount(engine.getTree(), frame.body)
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'patch') renderer.applyPatch(event.patch)
    if (event.type === 'tree') renderer.reconcile(event.tree)
  })
  const root = frame.body.firstElementChild!
  const image = root.querySelector('img')!
  const owner = options.linked ? image.closest('a')! : image
  const originalStyle = view.getComputedStyle.bind(view)
  let min = 0,
    max = Infinity
  function cssWidth(el: HTMLElement): number {
    let css = ''
    for (const key of Array.from(el.style)) {
      if (key === 'width' || key === 'inline-size') css = el.style.getPropertyValue(key)
    }
    for (const sheet of frame.styleSheets)
      for (const rule of Array.from(sheet.cssRules) as CSSStyleRule[]) {
        if (
          rule.style.getPropertyValue('width') &&
          el.matches(rule.selectorText) &&
          !el.style.getPropertyPriority('width')
        )
          css = rule.style.getPropertyValue('width')
      }
    const basis = el === owner ? 500 : cssWidth(owner)
    const width = css.endsWith('%')
      ? (Number.parseFloat(css) * basis) / 100
      : Number.parseFloat(css) || 300
    return el === owner ? Math.min(max, Math.max(min, width)) : width
  }
  // The DOM test environment lacks layout; supply the browser's resolved pixel sizes for a 500 px track.
  for (const el of new Set([owner, image]))
    Object.defineProperty(el, 'offsetLeft', {
      get: () => 12 + (el.style.left === '100%' ? (el === owner ? 500 : cssWidth(owner)) : 0),
    })
  vi.spyOn(view, 'getComputedStyle').mockImplementation((el) => {
    const css = originalStyle(el)
    return new Proxy(css, {
      get(target, prop) {
        if (prop === 'width' && (el === owner || el === image))
          return cssWidth(el as HTMLElement) + 'px'
        const value = Reflect.get(target, prop, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  })
  engine.select('photo')
  const draft = createCanvasImageWidthDraft(engine, 'photo', device, image)!
  expect(draft).toBeDefined()
  cleanups.push(() => {
    draft.destroy()
    unsubscribe()
    renderer.destroy()
    scope.remove()
    engine.destroy()
  })
  return {
    engine,
    image,
    owner,
    draft,
    device,
    frame,
    liveWidth: () => cssWidth(owner),
    limits: (lower: number, upper: number) => {
      min = lower
      max = upper
    },
  }
}

describe('canvas image width draft', () => {
  it('edits a linked picture width without removing the mobile source', () => {
    const h = fixture({ linked: true, mobilePicture: true, device: 'mobile' })
    const before = h.engine.toJSON()
    expect(h.draft.owner.tagName).toBe('A')
    expect(h.draft.set(40)).toBe(true)
    expect(h.draft.apply()).toBe(true)
    const link = h.engine.getTree().children![0]!
    expect(link.responsiveStyles?.mobile?.width).toBe('40%')
    expect(link.children![0]!.children?.map((n) => n.attributes?.srcset ?? n.id)).toEqual([
      '/mobile.webp',
      'photo',
    ])
    expect(findNode(link, 'photo')?.responsiveStyles?.mobile?.width).toBe('100%')
    h.engine.undo()
    expect(h.engine.toJSON()).toEqual(before)
  })

  it('previews without history, restores the original pixels after ruler calibration, and cancels without changing the document', () => {
    const h = fixture()
    const original = h.engine.getTree()
    const inline = h.owner.getAttribute('style')
    expect(h.draft.initial).toBe(60)
    expect(h.draft.set(40)).toBe(true)
    expect(h.liveWidth()).toBe(200)
    expect(h.owner.getAttribute('style')).toBe(inline)
    expect(h.engine.getTree()).toBe(original)
    h.draft.resetPreview()
    expect(h.liveWidth()).toBe(300)
    expect(h.draft.apply()).toBe(true)
    expect(h.engine.canUndo()).toBe(false)
    expect(h.owner.hasAttribute('data-sigil-sizing-image')).toBe(false)
    expect(h.frame.head.querySelector('style')).toBeNull()
  })
  it('explicitly converts an equivalent pixel width to a responsive percentage and restores it with one undo', () => {
    const h = fixture()
    const original = h.engine.getTree()
    expect(h.draft.set(60)).toBe(true)
    expect(h.draft.apply()).toBe(true)
    expect(findNode(h.engine.getTree(), 'photo')!.style).toEqual({
      ...original.children![0]!.style,
      width: '60%',
    })
    h.engine.undo()
    expect(h.engine.getTree()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
    h.engine.redo()
    expect(findNode(h.engine.getTree(), 'photo')!.style?.width).toBe('60%')
  })
  it('pins an explicitly chosen inherited percentage to the current device', () => {
    const h = fixture({ device: 'mobile', image: { style: { width: '60%' } } })
    const original = h.engine.getTree()
    expect(h.draft.source).toBe('desktop')
    expect(h.draft.canInherit).toBe(false)
    expect(h.draft.set(60)).toBe(true)
    expect(h.draft.source).toBe('mobile')
    expect(h.draft.apply()).toBe(true)
    expect(findNode(h.engine.getTree(), 'photo')!.responsiveStyles?.mobile).toEqual({
      width: '60%',
    })
    h.engine.undo()
    expect(h.engine.getTree()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('leaves an untouched inherited width alone and offers no desktop reset', () => {
    for (const device of ['desktop', 'mobile'] as const) {
      const h = fixture({ device })
      const original = h.engine.getTree()
      expect(h.draft.canInherit).toBe(false)
      expect(h.draft.inherit()).toBeUndefined()
      expect(h.draft.apply()).toBe(true)
      expect(h.engine.getTree()).toBe(original)
      expect(h.engine.canUndo()).toBe(false)
    }
  })

  it('previews a non-percentage tablet declaration in cascade order, restores on cancel and supports manual resizing', () => {
    const h = fixture({
      device: 'mobile',
      image: {
        style: { width: '25%', 'object-fit': 'contain' },
        responsiveStyles: {
          tablet: { width: '260px' },
          mobile: { 'inline-size': '70%', width: '80%' },
        },
      },
    })
    const original = h.engine.getTree()
    const inline = h.owner.getAttribute('style')
    expect(h.draft.canInherit).toBe(true)
    expect(h.draft.source).toBe('mobile')
    expect(h.draft.inherit()).toBe(70)
    expect(h.draft.source).toBe('tablet')
    expect(h.owner.style.width).toBe('260px')
    expect(h.liveWidth()).toBe(350)
    expect(h.engine.getTree()).toBe(original)
    expect(h.draft.measureAt(40)).toBeDefined()
    expect(h.liveWidth()).toBe(350)
    expect(h.draft.set(55)).toBe(true)
    expect(h.liveWidth()).toBe(275)
    expect(h.draft.source).toBe('mobile')
    expect(h.draft.inherit()).toBe(70)
    h.draft.resetPreview()
    expect(h.owner.getAttribute('style')).toBe(inline)
    expect(h.draft.source).toBe('mobile')
    expect(h.draft.inherit()).toBe(70)
    expect(h.draft.apply()).toBe(true)
    expect(h.liveWidth()).toBe(350)
    expect(findNode(h.engine.getTree(), 'photo')!.responsiveStyles).toEqual({
      tablet: { width: '260px' },
      mobile: { 'inline-size': '70%' },
    })
    h.engine.undo()
    expect(h.engine.getTree()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('removes an equal breakpoint width and reports the page when no wider physical width was authored', () => {
    const h = fixture({
      device: 'tablet',
      image: {
        style: { 'object-fit': 'cover' },
        responsiveStyles: {
          tablet: { width: '60%' },
          mobile: { width: '40%' },
        },
      },
    })
    expect(h.draft.inherit()).toBe(60)
    expect(h.draft.source).toBe('page')
    expect(h.owner.style.width).toBe('')
    expect(h.draft.apply()).toBe(true)
    expect(findNode(h.engine.getTree(), 'photo')!.responsiveStyles).toEqual({
      mobile: { width: '40%' },
    })
    expect(h.engine.canUndo()).toBe(true)
  })

  it('resets a same-value linked breakpoint and its mapped child together; unlink and undo preserve the inherited declaration', () => {
    const h = fixture({
      linked: true,
      device: 'mobile',
      image: {
        style: { width: '90%' },
        responsiveStyles: {
          tablet: { width: '60%' },
          mobile: { width: '60%', 'object-position': '28% 72%' },
        },
      },
    })
    const original = h.engine.getTree()
    expect(h.draft.inherit()).toBe(60)
    expect(h.engine.canUndo()).toBe(false)
    expect(h.draft.apply()).toBe(true)
    const reset = h.engine.getTree()
    expect(reset.children![0]!.responsiveStyles).toEqual({ tablet: { width: '60%' } })
    expect(findNode(reset, 'photo')!.responsiveStyles).toEqual({
      tablet: { width: '100%' },
      mobile: { 'object-position': '28% 72%' },
    })
    expect(reset.children![0]!.attributes?.href).toBe('/register')
    h.engine.undo()
    expect(h.engine.getTree()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
    h.engine.redo()
    expect(removeImageLink(h.engine, 'photo')).toBe(true)
    expect(h.engine.getTree().children![0]!.id).toBe('photo')
    expect(findNode(h.engine.getTree(), 'photo')!.responsiveStyles).toEqual({
      tablet: { width: '60%' },
      mobile: { 'object-position': '28% 72%' },
    })
    h.engine.undo()
    expect(h.engine.getTree()).toBe(reset)
  })

  it('keeps custom child dimensions in a managed frame', () => {
    const h = fixture({
      linked: true,
      device: 'mobile',
      image: { style: { width: '400px' }, responsiveStyles: { mobile: { width: '45%' } } },
      innerStyle: { width: '84%' },
    })
    expect(h.draft.inherit()).toBe(80)
    expect(h.image.style.width).toBe('84%')
    expect(h.draft.apply()).toBe(true)
    expect(findNode(h.engine.getTree(), 'photo')!.responsiveStyles?.mobile?.width).toBe('84%')
  })

  it('preserves host inline overrides and cancels a draft when its styles change', () => {
    const h = fixture({
      device: 'mobile',
      image: { style: { width: '180px' }, responsiveStyles: { mobile: { width: '45%' } } },
    })
    h.owner.style.setProperty('width', '120px', 'important')
    expect(h.draft.inherit()).toBeUndefined()
    expect(h.owner.style.getPropertyPriority('width')).toBe('important')
    h.owner.style.setProperty('width', '45%')
    expect(h.draft.inherit()).toBe(36)
    h.owner.style.setProperty('color', 'blue')
    expect(h.draft.apply()).toBe(false)
    h.draft.destroy()
    expect(h.owner.style.color).toBe('blue')
    expect(h.owner.style.width).toBe('45%')
    expect(h.engine.canUndo()).toBe(false)
  })

  it('retains a concurrent model width when its preview becomes stale', () => {
    const h = fixture({
      device: 'mobile',
      image: { style: { width: '180px' }, responsiveStyles: { mobile: { width: '45%' } } },
    })
    expect(h.draft.inherit()).toBe(36)
    h.engine.update('photo', { responsiveStyles: { mobile: { width: '32%' } } })
    expect(h.draft.valid()).toBe(false)
    expect(h.draft.apply()).toBe(false)
    expect(h.owner.style.width).toBe('32%')
  })

  it('keeps its inheritance preview for retry after a rejected update', () => {
    const h = fixture({
      device: 'mobile',
      image: { style: { width: '180px' }, responsiveStyles: { mobile: { width: '45%' } } },
    })
    expect(h.draft.inherit()).toBe(36)
    vi.spyOn(h.engine, 'update').mockImplementationOnce(() => {
      throw new Error('Update rejected')
    })
    expect(h.draft.apply()).toBe(false)
    expect(h.draft.source).toBe('desktop')
    expect(h.liveWidth()).toBe(180)
    expect(h.engine.canUndo()).toBe(false)
    expect(h.draft.apply()).toBe(true)
    expect(findNode(h.engine.getTree(), 'photo')!.responsiveStyles).toBeUndefined()
  })

  it('preserves the renderer declaration order after an unrelated responsive style invalidates the preview', () => {
    const h = fixture({
      device: 'mobile',
      image: {
        style: { width: '180px' },
        responsiveStyles: { mobile: { width: '45%', 'inline-size': '60%' } },
      },
    })
    expect(h.draft.inherit()).toBe(60)
    h.engine.update('photo', { responsiveStyles: { mobile: { height: '160px' } } })
    expect(h.draft.valid()).toBe(false)
    expect(Array.from(h.owner.style)).toEqual(['width', 'inline-size', 'height'])
    expect(h.owner.style.width).toBe('45%')
    expect(h.liveWidth()).toBe(300)
  })

  it('keeps a new host class applied to the linked image during a reset', () => {
    const h = fixture({
      linked: true,
      device: 'mobile',
      image: { style: { width: '180px' }, responsiveStyles: { mobile: { width: '45%' } } },
    })
    expect(h.draft.inherit()).toBe(36)
    h.image.classList.add('host-selected')
    expect(h.draft.apply()).toBe(false)
    h.draft.destroy()
    expect(h.image.className).toBe('host-selected')
    expect(h.owner.style.width).toBe('45%')
    expect(h.image.style.width).toBe('100%')
    expect(h.engine.canUndo()).toBe(false)
  })

  it('previews the original style attribute the renderer will mount on a linked image', () => {
    const h = fixture({
      linked: true,
      device: 'mobile',
      image: {
        style: { display: 'block' },
        attributes: { style: 'width: 120px' },
        responsiveStyles: { mobile: { width: '45%' } },
      },
    })
    expect(h.draft.inherit()).toBeDefined()
    expect(h.image.style.width).toBe('120px')
    expect(h.draft.apply()).toBe(true)
    expect(h.frame.querySelector('img')!.style.width).toBe('120px')
  })

  it('preserves runtime-only host styles when a link update would replace both elements', () => {
    const h = fixture({
      linked: true,
      device: 'mobile',
      image: { style: { width: '180px' }, responsiveStyles: { mobile: { width: '45%' } } },
    })
    h.image.style.setProperty('--host-active', '1')
    expect(h.draft.inherit()).toBeUndefined()
    expect(h.image.style.getPropertyValue('--host-active')).toBe('1')
    expect(h.draft.apply()).toBe(true)
    expect(h.engine.canUndo()).toBe(false)
    expect(h.image.isConnected).toBe(true)
  })

  it('moves an existing width after a competing logical declaration while retaining that declaration', () => {
    const h = fixture({ image: { style: { width: '60%', 'inline-size': '80%' } } })
    expect(h.draft.initial).toBe(80)
    expect(h.draft.set(60)).toBe(true)
    expect(h.draft.apply()).toBe(true)
    expect(Object.keys(findNode(h.engine.getTree(), 'photo')!.style!)).toEqual([
      'inline-size',
      'width',
    ])
    h.engine.undo()
    expect(Object.keys(findNode(h.engine.getTree(), 'photo')!.style!)).toEqual([
      'width',
      'inline-size',
    ])
  })

  it('restores an existing draft after a constrained edge probe and discards an unsubmitted preview', () => {
    const h = fixture()
    expect(h.draft.set(80)).toBe(true)
    h.limits(350, Infinity)
    expect(h.draft.measureAt(40)).toBeUndefined()
    expect(h.liveWidth()).toBe(400)
    expect(h.draft.measureAt(85)).toBeDefined()
    expect(h.liveWidth()).toBe(400)
    h.draft.destroy()
    h.limits(0, Infinity)
    expect(h.liveWidth()).toBe(300)
    expect(h.engine.canUndo()).toBe(false)
  })
  it('stages an originally oversized image at 100% and preserves clamps instead of rewriting them', () => {
    const h = fixture({
      image: { style: { width: '750px', 'min-width': '80px', 'max-width': '750px' } },
    })
    expect(h.draft.initial).toBe(100)
    expect(h.draft.originalPercent).toBe(150)
    h.limits(80, 750)
    expect(h.draft.set(100)).toBe(true)
    expect(h.liveWidth()).toBe(500)
    for (const v of [1, 0, -1, 100.5, 101, NaN]) expect(h.draft.set(v)).toBe(false)
    expect(h.liveWidth()).toBe(500)
    h.limits(80, 440)
    expect(h.draft.apply()).toBe(false)
    expect(h.engine.canUndo()).toBe(false)
    h.limits(80, 750)
    expect(h.draft.apply()).toBe(true)
    expect(findNode(h.engine.getTree(), 'photo')!.style).toEqual({
      width: '100%',
      'min-width': '80px',
      'max-width': '750px',
    })
  })
  it('writes only the mobile link box width, retains href, crop and tablet rules, and restores the width on unlink', () => {
    const h = fixture({
      linked: true,
      device: 'mobile',
      image: {
        style: { width: '80%', 'object-fit': 'cover' },
        responsiveStyles: { tablet: { height: '200px' }, mobile: { 'object-position': '28% 72%' } },
      },
    })
    const original = h.engine.getTree()
    const anchor = original.children![0]!
    const photo = anchor.children![0]!
    expect(h.draft.owner.localName).toBe('a')
    expect(h.draft.set(55)).toBe(true)
    expect(h.draft.apply()).toBe(true)
    expect(h.engine.getTree().children![0]).toEqual({
      ...anchor,
      children: [
        {
          ...photo,
          responsiveStyles: {
            ...photo.responsiveStyles,
            mobile: { ...photo.responsiveStyles?.mobile, width: '100%' },
          },
        },
      ],
      responsiveStyles: {
        ...anchor.responsiveStyles,
        mobile: { ...anchor.responsiveStyles?.mobile, width: '55%' },
      },
    })
    h.engine.undo()
    expect(h.engine.getTree()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
    h.engine.redo()
    expect(removeImageLink(h.engine, 'photo')).toBe(true)
    expect(getEffectiveStyle(findNode(h.engine.getTree(), 'photo')!, 'mobile')).toMatchObject({
      width: '55%',
      'object-position': '28% 72%',
    })
  })
  it('sets an unsized linked image to fill its owner atomically and preserves a concurrent layer rename', () => {
    const h = fixture({
      linked: true,
      image: { style: { display: 'block', 'object-fit': 'contain' } },
    })
    h.engine.update('photo', { name: 'New layer title' })
    expect(h.draft.valid()).toBe(true)
    const before = h.engine.getTree()
    const observed: string[] = []
    const unsub = h.engine.subscribe((event) => {
      if (event.type === 'patch') observed.push(event.patch.type)
    })
    expect(h.draft.set(40)).toBe(true)
    expect(h.draft.apply()).toBe(true)
    unsub()
    expect(observed).toHaveLength(1)
    expect(h.engine.getTree().children![0]!.style?.width).toBe('40%')
    expect(findNode(h.engine.getTree(), 'photo')).toMatchObject({
      name: 'New layer title',
      style: { width: '100%', 'object-fit': 'contain' },
    })
    h.engine.undo()
    expect(h.engine.getTree()).toBe(before)
  })
  it('retains the live host width when an important override prevents commit', () => {
    const h = fixture()
    expect(h.draft.set(52)).toBe(true)
    h.owner.style.setProperty('width', '252px', 'important')
    expect(h.draft.apply()).toBe(false)
    expect(h.engine.canUndo()).toBe(false)
    h.draft.destroy()
    expect(h.owner.style.getPropertyPriority('width')).toBe('important')
    expect(h.owner.style.width).toBe('252px')
  })
  it.each(['lock', 'selection', 'move', 'replaced'] as const)(
    'rejects a stale %s anchor and preserves independent edits',
    (reason) => {
      const h = fixture()
      h.engine.update('text', { content: 'Friday' })
      expect(h.draft.set(42)).toBe(true)
      if (reason === 'lock') h.engine.update('page', { locked: true })
      if (reason === 'selection') {
        h.engine.select('text')
        h.engine.select('photo')
      }
      if (reason === 'move') {
        h.engine.insert('page', { id: 'other', type: 'section' })
        h.engine.move('photo', 'other')
      }
      if (reason === 'replaced') h.image.replaceWith(h.image.cloneNode())
      expect(h.draft.valid()).toBe(false)
      expect(h.draft.apply()).toBe(false)
      h.draft.destroy()
      expect(findNode(h.engine.getTree(), 'text')?.content).toBe('Friday')
      expect(findNode(h.engine.getTree(), 'photo')?.style?.width).toBe('300px')
    },
  )
  it('checks native image ownership, the active responsive layer, and protected branches', () => {
    const image: ComponentNode = { id: 'image', type: 'image' }
    const root: ComponentNode = {
      id: 'root',
      type: 'section',
      children: [image],
      responsiveStyles: { mobile: { display: 'none' } },
    }
    expect(canEditCanvasImageWidth(root, 'image')).toBe(true)
    expect(canEditCanvasImageWidth(root, 'image', { device: 'mobile' })).toBe(false)
    const tabletHidden: ComponentNode = { ...root, hiddenOn: ['tablet'] }
    expect(canEditCanvasImageWidth(tabletHidden, 'image')).toBe(true)
    expect(canEditCanvasImageWidth(tabletHidden, 'image', { device: 'tablet' })).toBe(false)
    expect(
      canEditCanvasImageWidth(root, 'image', {
        registry: createTypeRegistry({ image: { tagName: 'canvas' } }),
      }),
    ).toBe(false)
    expect(
      canEditCanvasImageWidth(root, 'image', {
        richText: { supports: (node) => node.id === 'root' },
      }),
    ).toBe(false)
    expect(canEditCanvasImageWidth({ ...root, attributes: { INERT: '' } }, 'image')).toBe(false)
  })
})
