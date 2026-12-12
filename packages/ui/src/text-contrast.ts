export type TextContrastReason =
  'background' | 'coverage' | 'effects' | 'color' | 'overlap' | 'previewControl'
export type TextContrastMeasurement =
  | { kind: 'measured'; ratio: number; threshold: 3 | 4.5; paintKey?: string }
  | { kind: 'manual'; reason: TextContrastReason }
  | { kind: 'hidden' }

export function formatTextContrastRatio(value: number): string {
  // Keep ratios below the target even when they differ by less than .01.
  return String(Math.floor(value * 100) / 100) + ':1'
}

export function isolatedTextContrast(
  text: Text,
  measurement: TextContrastMeasurement,
): TextContrastMeasurement {
  return measurement.kind !== 'hidden' &&
    text.parentElement?.closest(
      'a[role="link"][aria-disabled="true"], button[aria-disabled="true"], select:disabled, textarea:disabled',
    )
    ? { kind: 'manual', reason: 'previewControl' }
    : measurement
}

type Color = readonly [number, number, number, number]
export interface TextContrastPaint {
  ink: Color
  foreground?: Color
  background: Color
  threshold: 3 | 4.5
}

const white: Color = [1, 1, 1, 1]
const black: Color = [0, 0, 0, 1]
const transparent: Color = [0, 0, 0, 0]

function channel(token: string, divisor: number): number {
  return token.endsWith('%') ? Number(token.slice(0, -1)) / 100 : Number(token) / divisor
}

function srgb(input: string): Color | undefined {
  const value = input.toLowerCase().trim()
  if (value === 'transparent') return transparent
  if (value === 'white') return white
  if (value === 'black') return black
  if (/^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/.test(value)) {
    const digits =
      value.length < 6 ? [...value.slice(1)].map((c) => c + c).join('') : value.slice(1)
    const part = (at: number) => Number.parseInt(digits.slice(at, at + 2), 16) / 255
    return [part(0), part(2), part(4), digits.length === 8 ? part(6) : 1]
  }
  const match = /^(rgb\(|rgba\(|color\(srgb\s+)([\d.e%+,\s/-]+)\)$/.exec(value)
  if (!match) return
  const components = match[2]!.trim().split(/[\s,/]+/)
  if (components.length < 3 || components.length > 4) return
  const scale = match[1]!.startsWith('color') ? 1 : 255
  const color: Color = [
    channel(components[0]!, scale),
    channel(components[1]!, scale),
    channel(components[2]!, scale),
    components[3] ? channel(components[3], 1) : 1,
  ]
  return color.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) ? color : undefined
}

function over(front: Color, back: Color): Color {
  if (front[3] === 1 || back[3] === 0) return front
  if (front[3] === 0) return back
  const backAlpha = back[3] * (1 - front[3])
  const alpha = front[3] + backAlpha
  const mix = (i: 0 | 1 | 2) => (front[i] * front[3] + back[i] * backAlpha) / alpha
  return [mix(0), mix(1), mix(2), alpha]
}

function luminance([r, g, b]: Color): number {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function luminanceRatio(a: number, b: number) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function solidContrast(text: Color, fill: Color, backdrop: Color) {
  const background = over(fill, backdrop)
  const ink = over(text, background)
  return { ratio: luminanceRatio(luminance(ink), luminance(background)), ink, background }
}

export function measureSolidTextContrast(
  textColor: string,
  backgroundColor: string,
  backdrop: 'white' | 'black',
) {
  const text = srgb(textColor)
  const fill = srgb(backgroundColor)
  if (!text || !fill) return
  return {
    ...solidContrast(text, fill, backdrop === 'white' ? white : black),
    usesBackdrop: fill[3] < 1,
  }
}

function contrastShades([red, green, blue, alpha]: Color, passes: (shade: Color) => boolean) {
  return [0, 255]
    .flatMap((endpoint) => {
      for (let step = 1; step <= 255; step++) {
        const mix = (channel: number) =>
          Math.round(channel * (255 - step) + (endpoint * step) / 255)
        const r = mix(red)
        const g = mix(green)
        const b = mix(blue)
        const shade: Color = [r / 255, g / 255, b / 255, alpha]
        if (passes(shade)) {
          const distance = (r - red * 255) ** 2 + (g - green * 255) ** 2 + (b - blue * 255) ** 2
          return [{ shade, distance }]
        }
      }
      return []
    })
    .sort((a, b) => a.distance - b.distance)
    .map(({ shade }) => shade)
}

function shadeCSS([r, g, b, alpha]: Color): string {
  const rgb = [r, g, b].map((channel) => Math.round(channel * 255))
  return alpha < 1
    ? `rgb(${rgb.join(' ')} / ${alpha})`
    : '#' + rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')
}

export function suggestBackgroundContrastColor(
  textColor: string,
  backgroundColor: string,
  backdrop: 'white' | 'black',
  threshold: TextContrastPaint['threshold'],
) {
  const text = srgb(textColor)
  const fill = srgb(backgroundColor)
  const base = backdrop === 'white' ? white : black
  if (!text || !fill || !text[3] || solidContrast(text, fill, base).ratio >= threshold) return
  const passes = (shade: Color) => solidContrast(text, shade, base).ratio >= threshold
  const [closest] = contrastShades(fill, passes)
  if (closest) return { value: shadeCSS(closest), replacesTransparency: false }
  if (fill[3] < 1) {
    const [red, green, blue] = fill
    const [opaque] = contrastShades([red, green, blue, 1], passes)
    if (opaque) return { value: shadeCSS(opaque), replacesTransparency: true }
  }
}

export function suggestCanvasBackgroundContrastColors(
  paints: readonly TextContrastPaint[],
  backgroundColor: string,
): string[] {
  const fill = srgb(backgroundColor)
  if (!fill || fill[3] !== 1) return []
  const targets = paints.flatMap(({ foreground, background, threshold }) =>
    foreground && background.every((channel, index) => channel === fill[index])
      ? [{ foreground, threshold }]
      : [],
  )
  if (!targets.length) return []
  const shades = contrastShades(fill, (shade) =>
    targets.every(
      ({ foreground, threshold }) => solidContrast(foreground, shade, white).ratio >= threshold,
    ),
  )
  // The isolated canvas still verifies affected layers whose backdrop differs from this fill.
  return [...new Set([...shades.map(shadeCSS), '#000000', '#ffffff'])]
}

export function suggestTextContrastColors(paints: readonly TextContrastPaint[]) {
  const backgrounds = new Map<number, number>()
  let weakest: { ink: Color; score: number } | undefined
  for (const { ink, background, threshold } of paints) {
    const light = luminance(background)
    backgrounds.set(light, Math.max(threshold, backgrounds.get(light) ?? 0))
    const score = luminanceRatio(luminance(ink), light) / threshold
    if (!weakest || score < weakest.score) weakest = { ink, score }
  }
  if (!weakest || weakest.score >= 1) return []

  const [red, green, blue] = weakest.ink
  const targets = Array.from(backgrounds)
  return contrastShades([red, green, blue, 1], (shade) => {
    const light = luminance(shade)
    return targets.every(([bg, target]) => luminanceRatio(light, bg) >= target)
  }).map(shadeCSS)
}

function active(value: string, initial = 'none'): boolean {
  return !!value && value !== initial
}

interface Surface {
  style: CSSStyleDeclaration
  hiddenBranch: boolean
  effects: boolean
  outOfFlow: boolean
  background?: Color
  complexBackground: boolean
  pseudoOverlap: boolean
}

type Box = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>
type Radius = [number, number]

function radiusLength(token: string, size: number) {
  if (/^[\d.]+%$/.test(token)) return (Number.parseFloat(token) * size) / 100
  if (/^[\d.]+(?:px)?$/.test(token)) return Number.parseFloat(token)
  return NaN
}

function shapedCoverage(style: CSSStyleDeclaration, fragments: DOMRectReadOnly[]) {
  const clip = style.backgroundClip.split(',').at(-1)?.trim()
  const radii = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ]
  if ((!clip || clip === 'border-box') && radii.every((r) => !r || r === '0px')) return null
  if (clip && !['border-box', 'padding-box', 'content-box', 'text'].includes(clip))
    return () => false
  const cornerShape = style.getPropertyValue('corner-shape')
  const round = !cornerShape || cornerShape === 'round'
  const inner = clip === 'content-box'
  const inset = (border: string, padding: string) =>
    (inner || clip === 'padding-box' ? Number.parseFloat(border) || 0 : 0) +
    (inner ? Number.parseFloat(padding) || 0 : 0)
  const l = inset(style.borderLeftWidth, style.paddingLeft)
  const r = inset(style.borderRightWidth, style.paddingRight)
  const t = inset(style.borderTopWidth, style.paddingTop)
  const b = inset(style.borderBottomWidth, style.paddingBottom)
  const shapes = fragments.map((box) => {
    const corners = radii.map((raw): Radius => {
      const [x = '0', y = x] = (raw || '0').trim().split(/\s+/)
      return [radiusLength(x, box.width), radiusLength(y, box.height)]
    })
    const [tl, tr, br, bl] = corners as [Radius, Radius, Radius, Radius]
    // CSS scales all four radii together when adjacent corners would overlap.
    const scale = Math.min(
      1,
      box.width / (tl[0] + tr[0]),
      box.width / (bl[0] + br[0]),
      box.height / (tl[1] + bl[1]),
      box.height / (tr[1] + br[1]),
    )
    const innerRadii = corners.map(([x, y], i): Radius => [
      Math.max(0, x * scale - (i === 0 || i === 3 ? l : r)),
      Math.max(0, y * scale - (i < 2 ? t : b)),
    ])
    return {
      left: box.left + l,
      right: box.right - r,
      top: box.top + t,
      bottom: box.bottom - b,
      innerRadii,
    }
  })
  return (line: Box, tolerance: number) =>
    shapes.some((box) => {
      if (
        line.left < box.left - 0.1 ||
        line.right > box.right + 0.1 ||
        line.top < box.top - tolerance ||
        line.bottom > box.bottom + tolerance
      )
        return false
      return box.innerRadii.every(([rx, ry], i) => {
        const dx = i === 0 || i === 3 ? line.left - box.left : box.right - line.right
        const dy = i < 2 ? line.top - box.top : box.bottom - line.bottom
        return (
          !Number.isNaN(rx + ry) &&
          (rx === 0 ||
            ry === 0 ||
            dx >= rx ||
            dy >= ry ||
            (round && ((rx - dx) / rx) ** 2 + ((ry - dy) / ry) ** 2 <= 1))
        )
      })
    })
}

interface PaintBox {
  owner: Node
  rect: Box
}

function overlaps(a: Box, b: Box) {
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.1
  )
}

function reachable(overflow: string, content: number, viewport: number) {
  return /^(auto|scroll|overlay)$/.test(overflow) && content > viewport
}

function projectAxis(start: number, end: number, near: number, far: number) {
  const size = Math.min(end - start, far - near)
  const projected = Math.max(near, Math.min(far - size, start))
  return [projected, projected + size] as const
}

function hasPaintedBox(el: Element, surface: Surface) {
  const { style } = surface
  return (
    (surface.background?.[3] ?? 1) > 0 ||
    surface.complexBackground ||
    surface.pseudoOverlap ||
    active(style.boxShadow) ||
    /^(?:img|svg|canvas|video|textarea|input|select|button|hr)$/.test(el.localName) ||
    [
      style.borderLeftWidth,
      style.borderTopWidth,
      style.borderRightWidth,
      style.borderBottomWidth,
    ].some((width) => Number.parseFloat(width) > 0)
  )
}

function pseudoRules(doc: Document) {
  const selectors = new Map<string, Set<string>>()
  function visit(rules: CSSRuleList) {
    for (const rule of rules) {
      if ('selectorText' in rule) {
        const selector = String(rule.selectorText)
        for (const match of selector.matchAll(/::?(before|after|first-letter|first-line)\b/gi)) {
          const kind = match[1]!.toLowerCase()
          if (!selectors.has(kind)) selectors.set(kind, new Set())
          selectors
            .get(kind)!
            .add(selector.replace(new RegExp('::?' + kind + '\\b', 'gi'), ':where(*)'))
        }
      }
      if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules)
    }
  }
  const available = new Map<string, string>()
  try {
    for (const sheet of doc.styleSheets) visit(sheet.cssRules)
    for (const [key, values] of selectors) available.set(key, [...values].join(','))
  } catch {
    for (const key of ['before', 'after', 'first-letter', 'first-line']) available.set(key, '*')
  }
  return (el: Element, key: string) => {
    const selector = available.get(key)
    if (!selector) return false
    try {
      return el.matches(selector)
    } catch {
      return true
    }
  }
}

function shadowReach(shadow: string) {
  // A shadow can reach text outside its owner's border box.
  let reach = 0
  for (const layer of shadow.split(/,(?![^()]*\))/)) {
    if (layer.includes('inset')) continue
    const [x = 0, y = 0, blur = 0, spread = 0] = [...layer.matchAll(/(-?[\d.]+)px/g)].map((m) =>
      Number(m[1]),
    )
    reach = Math.max(reach, Math.max(Math.abs(x), Math.abs(y)) + 2 * blur + spread)
  }
  return reach
}

/** Read one unchanging preview state. Prepare the geometry in batches for long pages. */
export function createTextContrastReader(doc: Document) {
  const win = doc.defaultView
  const surfaces = new WeakMap<Element, Surface>()
  const lines = new WeakMap<Text, Box[]>()
  const bounds = new WeakMap<Element, DOMRectReadOnly[]>()
  const shapes = new WeakMap<Element, ReturnType<typeof shapedCoverage>>()
  const colors = new Map<string, Color | undefined>()
  const pseudos = pseudoRules(doc)
  const range = doc.createRange()
  const walker = doc.createTreeWalker(doc.body ?? doc.documentElement, 1 | 4)
  const bands = new Map<number, PaintBox[]>()
  const spans: PaintBox[] = []
  let ready = false

  function color(value: string) {
    if (!colors.has(value)) colors.set(value, srgb(value))
    return colors.get(value)
  }

  function boxes(el: Element) {
    let result = bounds.get(el)
    if (!result) {
      result = [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      bounds.set(el, result)
    }
    return result
  }

  function surface(el: Element): Surface {
    const cached = surfaces.get(el)
    if (cached) return cached
    const style = win!.getComputedStyle(el)
    const parent = el.parentElement && surface(el.parentElement)
    const hiddenBranch =
      !!parent?.hiddenBranch ||
      style.display === 'none' ||
      style.contentVisibility === 'hidden' ||
      style.opacity === '0'
    const effects =
      !!parent?.effects ||
      active(style.opacity, '1') ||
      (active(style.animationName) &&
        style.animationName.split(',').some((name) => active(name.trim()))) ||
      active(style.filter) ||
      active(style.getPropertyValue('backdrop-filter')) ||
      active(style.getPropertyValue('-webkit-backdrop-filter')) ||
      active(style.mixBlendMode, 'normal') ||
      active(style.maskImage) ||
      active(style.clipPath) ||
      active(style.transform) ||
      active(style.getPropertyValue('scale'))
    let pseudoOverlap = false
    for (const which of ['before', 'after']) {
      if (!pseudos(el, which)) continue
      const pseudo = win!.getComputedStyle(el, '::' + which)
      if (
        pseudo.content &&
        !['normal', 'none'].includes(pseudo.content) &&
        pseudo.display !== 'none' &&
        (['absolute', 'fixed', 'sticky'].includes(pseudo.position) ||
          active(pseudo.transform) ||
          [pseudo.marginLeft, pseudo.marginTop, pseudo.marginRight, pseudo.marginBottom].some(
            (v) => Number.parseFloat(v) < 0,
          ))
      )
        pseudoOverlap = true
    }
    const painted =
      style.display !== 'contents' && !['hidden', 'collapse'].includes(style.visibility)
    const result: Surface = {
      style,
      hiddenBranch,
      effects,
      outOfFlow: !!parent?.outOfFlow || ['absolute', 'fixed', 'sticky'].includes(style.position),
      pseudoOverlap,
      background: painted ? color(style.backgroundColor || 'transparent') : transparent,
      complexBackground:
        painted &&
        (active(style.backgroundImage) ||
          /\btext\b/.test(style.backgroundClip) ||
          /\binset\b/.test(style.boxShadow)),
    }
    surfaces.set(el, result)
    return result
  }

  function clippingParent(el: Element): Element | null {
    const position = surface(el).style.position
    if (position !== 'fixed' && position !== 'absolute') return el.parentElement
    // Out-of-flow boxes escape overflow clips between them and their containing block.
    for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const css = surface(ancestor).style
      if (
        (position === 'absolute' && active(css.position, 'static')) ||
        active(css.transform) ||
        active(css.filter) ||
        active(css.perspective) ||
        /\b(paint|layout|content|strict)\b/.test(css.contain)
      )
        return ancestor
    }
    return null
  }

  function textRects(text: Text) {
    let rects = lines.get(text)
    if (!rects) {
      range.selectNodeContents(text)
      rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      let scrollX = false
      let scrollY = false
      for (
        let el: Element | null = text.parentElement;
        el && rects.length;
        el = clippingParent(el)
      ) {
        const { style } = surface(el)
        const x = style.overflowX || style.overflow
        const y = style.overflowY || style.overflow
        const clipX = !scrollX && /^(clip|hidden)$/.test(x)
        const clipY = !scrollY && /^(clip|hidden)$/.test(y)
        if ((clipX || clipY) && el !== doc.scrollingElement && style.display !== 'inline') {
          const box = boxes(el)[0]
          if (!box) {
            rects = []
            break
          }
          rects = rects
            .map((rect) => ({
              left: clipX ? Math.max(box.left, rect.left) : rect.left,
              right: clipX ? Math.min(box.right, rect.right) : rect.right,
              top: clipY ? Math.max(box.top, rect.top) : rect.top,
              bottom: clipY ? Math.min(box.bottom, rect.bottom) : rect.bottom,
            }))
            .filter((r) => r.right > r.left && r.bottom > r.top)
        }
        scrollX ||= reachable(x, el.scrollWidth, el.clientWidth)
        scrollY ||= reachable(y, el.scrollHeight, el.clientHeight)
      }
      lines.set(text, rects)
    }
    return rects
  }

  function index(owner: Node, rect: Box) {
    if (rect.right <= rect.left || rect.bottom <= rect.top) return
    const first = Math.floor(rect.top / 128)
    const last = Math.floor(rect.bottom / 128)
    const box = { owner, rect }
    if (last - first > 24) {
      spans.push(box)
      return
    }
    for (let n = first; n <= last; n++) {
      const band = bands.get(n)
      if (band) band.push(box)
      else bands.set(n, [box])
    }
  }

  function prepare(limit = 64): boolean {
    if (ready || !win) return true
    while (limit-- > 0) {
      const node = walker.nextNode()
      if (!node) {
        ready = true
        break
      }
      const isText = node.nodeType === 3
      const element = isText ? node.parentElement! : (node as Element)
      const paint = surface(element)
      if (paint.hiddenBranch || ['hidden', 'collapse'].includes(paint.style.visibility)) continue
      if (isText) {
        if (node.nodeValue?.trim()) for (const rect of textRects(node as Text)) index(node, rect)
      } else if (hasPaintedBox(element, paint)) {
        const reach = active(paint.style.boxShadow) ? shadowReach(paint.style.boxShadow) : 0
        for (const rect of boxes(element)) {
          index(
            element,
            reach
              ? {
                  left: rect.left - reach,
                  right: rect.right + reach,
                  top: rect.top - reach,
                  bottom: rect.bottom + reach,
                }
              : rect,
          )
        }
        if (paint.pseudoOverlap) {
          // Generated absolute boxes have no DOM rectangles of their own.
          let block: Element = element
          while (block.parentElement && !active(surface(block).style.position, 'static'))
            block = block.parentElement
          for (const rect of boxes(block)) index(element, rect)
        }
      }
    }
    return ready
  }

  function overlapAt(text: Text, rect: Box) {
    const other = ({ owner, rect: bounds }: PaintBox) => {
      if (owner.contains(text) || !overlaps(rect, bounds)) return false
      // Two regular text ranges can each extend 0.5px beyond their adjoining lines.
      const height = Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top)
      if (
        owner.nodeType === 3 &&
        height <= 1 &&
        !surface(text.parentElement!).outOfFlow &&
        !surface(owner.parentElement!).outOfFlow
      )
        return false
      return true
    }
    if (spans.some(other)) return true
    for (let n = Math.floor(rect.top / 128); n <= Math.floor(rect.bottom / 128); n++)
      if (bands.get(n)?.some(other)) return true
    return false
  }

  function measure(
    text: Text,
    onPaint?: (paint: TextContrastPaint) => void,
  ): TextContrastMeasurement {
    const el = text.parentElement
    if (!win || text.ownerDocument !== doc || !text.isConnected || !text.data.trim() || !el)
      return { kind: 'hidden' }
    const leaf = surface(el)
    const style = leaf.style
    if (
      leaf.hiddenBranch ||
      ['hidden', 'collapse'].includes(style.visibility) ||
      Number.parseFloat(style.fontSize) === 0
    )
      return { kind: 'hidden' }
    const rects = textRects(text)
    if (!rects.length) return { kind: 'hidden' }
    if (
      el.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
      leaf.effects ||
      active(style.textShadow) ||
      Number.parseFloat(style.getPropertyValue('-webkit-text-stroke-width')) > 0
    )
      return { kind: 'manual', reason: 'effects' }
    const fill = style.getPropertyValue('-webkit-text-fill-color')
    const foreground = color(fill && fill.toLowerCase() !== 'currentcolor' ? fill : style.color)
    if (!foreground) return { kind: 'manual', reason: 'color' }

    let bg: Color = transparent
    let backgroundRects = rects
    let clippingAncestors: Set<Element> | undefined
    for (let current: Element | null = el; current; current = current.parentElement) {
      const paint = surface(current)
      if (paint.pseudoOverlap) return { kind: 'manual', reason: 'overlap' }
      for (const which of ['first-letter', 'first-line']) {
        if (!pseudos(current, which)) continue
        const ps = win.getComputedStyle(current, '::' + which)
        if (
          active(ps.backgroundImage) ||
          (color(ps.backgroundColor || 'transparent')?.[3] ?? 1) > 0 ||
          ['color', 'font-size', 'font-weight'].some(
            (prop) =>
              ps.getPropertyValue(prop) &&
              ps.getPropertyValue(prop) !== paint.style.getPropertyValue(prop),
          )
        )
          return { kind: 'manual', reason: 'effects' }
      }
      if (bg[3] === 1) continue
      const cs = paint.style
      const x = cs.overflowX || cs.overflow
      const y = cs.overflowY || cs.overflow
      if (/^(auto|scroll|overlay)$/.test(x) || /^(auto|scroll|overlay)$/.test(y)) {
        const scrollX = reachable(x, current.scrollWidth, current.clientWidth)
        const scrollY = reachable(y, current.scrollHeight, current.clientHeight)
        const port = (scrollX || scrollY) && boxes(current)[0]
        if (port) {
          if (!clippingAncestors) {
            clippingAncestors = new Set()
            for (let a: Element | null = el; a; a = clippingParent(a)) clippingAncestors.add(a)
          }
          // Sample the scrollport backdrop where offscreen content can become visible.
          if (clippingAncestors.has(current))
            backgroundRects = backgroundRects.map((line) => {
              const [left, right] = scrollX
                ? projectAxis(line.left, line.right, port.left, port.right)
                : [line.left, line.right]
              const [top, bottom] = scrollY
                ? projectAxis(line.top, line.bottom, port.top, port.bottom)
                : [line.top, line.bottom]
              return { left, right, top, bottom }
            })
        }
      }
      if (!paint.complexBackground && paint.background?.[3] === 0) continue
      // HTML propagates the body background to the canvas when the root is clear.
      const root = surface(doc.documentElement)
      const paintsCanvas =
        current === doc.documentElement ||
        (current === doc.body && root.background?.[3] === 0 && !root.complexBackground)
      if (!paintsCanvas) {
        const fragments = boxes(current)
        // WebKit's CJK font range can exceed its normal line box by a fractional pixel.
        const tolerance = ['absolute', 'fixed'].includes(style.position) ? 0.1 : 0.5
        const fullyCovered = backgroundRects.every((line) =>
          fragments.some(
            (box) =>
              line.left >= box.left - 0.1 &&
              line.right <= box.right + 0.1 &&
              line.top >= box.top - tolerance &&
              line.bottom <= box.bottom + tolerance,
          ),
        )
        if (!fullyCovered) {
          if (backgroundRects.every((line) => fragments.every((box) => !overlaps(line, box))))
            continue
          return { kind: 'manual', reason: 'coverage' }
        }
        if (!shapes.has(current)) shapes.set(current, shapedCoverage(cs, fragments))
        const covers = shapes.get(current)
        if (covers && !backgroundRects.every((line) => covers(line, tolerance)))
          return { kind: 'manual', reason: 'coverage' }
      }
      if (paint.complexBackground)
        return { kind: 'manual', reason: active(cs.backgroundImage) ? 'background' : 'effects' }
      if (!paint.background) return { kind: 'manual', reason: 'color' }
      bg = over(bg, paint.background)
    }
    prepare(Infinity)
    if (rects.some((rect) => overlapAt(text, rect))) return { kind: 'manual', reason: 'overlap' }
    bg = over(bg, white)
    const ink = over(foreground, bg)
    const ratio = luminanceRatio(luminance(ink), luminance(bg))
    const px = Number.parseFloat(style.fontSize)
    const weight = style.fontWeight === 'bold' ? 700 : Number(style.fontWeight)
    const threshold = px >= 24 || (weight >= 700 && px >= (14 * 96) / 72) ? 3 : 4.5
    onPaint?.({ ink, foreground, background: bg, threshold })
    return { kind: 'measured', ratio, threshold, paintKey: [...ink, ...bg, threshold].join(',') }
  }
  return { prepare, measure }
}
