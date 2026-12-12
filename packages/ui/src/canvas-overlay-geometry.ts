export function canvasAncestors(element: HTMLElement) {
  const nodes: HTMLElement[] = []
  for (let el: HTMLElement | null = element; el; el = el.parentElement) nodes.unshift(el)
  return nodes
}

export function iframeClientPoint(iframe: HTMLIFrameElement, clientX: number, clientY: number) {
  const box = iframe.getBoundingClientRect()
  const scaleX = (iframe.offsetWidth && box.width / iframe.offsetWidth) || 1
  const scaleY = (iframe.offsetHeight && box.height / iframe.offsetHeight) || 1
  return {
    x: (clientX - box.left) / scaleX - (iframe.clientLeft || 0),
    y: (clientY - box.top) / scaleY - (iframe.clientTop || 0),
    box,
  }
}

interface AxisProjection {
  x: number
  y: number
  style: CSSStyleDeclaration
}

function cssFactor(text: string) {
  return text.endsWith('%') ? parseFloat(text) / 100 : Number(text)
}

// Bounding rectangles give translations, but cannot distinguish an upright box from a flipped one.
function projectAxes(nodes: readonly HTMLElement[]) {
  const layers = new Map<HTMLElement, AxisProjection>()
  let x = 1
  let y = 1
  for (const node of nodes) {
    const view = node.ownerDocument.defaultView!
    const style = view.getComputedStyle(node)
    if (
      [style.rotate, style.perspective, style.offsetPath].some((value) => value && value !== 'none')
    )
      return
    if (style.transform && style.transform !== 'none') {
      const matrix = new view.DOMMatrixReadOnly(style.transform)
      if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0 || matrix.a <= 0 || matrix.d <= 0) return
      x *= matrix.a
      y *= matrix.d
    }
    if (style.scale && style.scale !== 'none') {
      const [sx, sy = sx] = style.scale.split(/\s+/).map(cssFactor)
      if (!(sx! > 0 && sy! > 0)) return
      x *= sx!
      y *= sy!
    }
    if (style.zoom && style.zoom !== 'normal') {
      const zoom = cssFactor(style.zoom)
      if (!(zoom > 0)) return
      x *= zoom
      y *= zoom
    }
    layers.set(node, { x, y, style })
  }
  return layers
}

export function canvasElementAxes(element: HTMLElement) {
  return projectAxes(canvasAncestors(element))?.get(element)
}

/** Keep text controls above the visible text when possible so wrapping doesn't move them. */
export function positionTextControls(
  controls: HTMLElement,
  geometry: NonNullable<ReturnType<typeof measureCanvasOverlay>>,
  pixels: number,
  dragging: boolean,
  inset = 0,
) {
  const { viewport, frame, top, bottom, left, right, content, frameX, frameY, fx, fy } = geometry
  const width = pixels / frame.x
  const height = 44 / frame.y
  controls.hidden =
    (!dragging && (bottom <= top || right <= left)) ||
    viewport.right - viewport.left < width ||
    viewport.bottom - viewport.top < height
  if (controls.hidden) return
  const end = content.style.direction === 'rtl' ? left - width / 3 : right - (width * 2) / 3
  const x = Math.max(
    viewport.left + inset / frame.x,
    Math.min(end, viewport.right - width - inset / frame.x),
  )
  const below = top - height < viewport.top
  let y = Math.max(viewport.top, Math.min(below ? bottom : top - height, viewport.bottom - height))
  const neighbor = below
    ? geometry.target.nextElementSibling
    : geometry.target.previousElementSibling
  const box = neighbor?.getBoundingClientRect()
  if (box && box.left < x + width && box.right > x && box.top < y + height && box.bottom > y) {
    const clear = below ? box.bottom : box.top - height
    if (clear >= viewport.top && clear + height <= viewport.bottom && Math.abs(clear - y) <= height)
      y = clear
  }
  controls.style.left = frameX + x * fx + 'px'
  controls.style.top = frameY + y * fy + 'px'
  controls.style.width = width * fx + 'px'
  controls.style.height = height * fy + 'px'
}

/** Project the visible iframe box into the canvas overlay, including clipping and axis-aligned scaling. */
export function measureCanvasOverlay(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: HTMLElement,
  outerNodes: readonly HTMLElement[],
  innerNodes: readonly HTMLElement[],
) {
  const outer = projectAxes(outerNodes)
  const inner = projectAxes(innerNodes)
  const host = outer?.get(container)
  const frame = outer?.get(iframe)
  const content = inner?.get(target)
  if (!host || !frame || !content || !inner) return
  const rect = target.getBoundingClientRect()
  const hostRect = container.getBoundingClientRect()
  const frameRect = iframe.getBoundingClientRect()
  // Convert iframe viewport coordinates into the overlay's absolute positioning space.
  const fx = frame.x / host.x
  const fy = frame.y / host.y
  const frameX =
    (frameRect.left - hostRect.left) / host.x -
    container.clientLeft +
    container.scrollLeft +
    iframe.clientLeft * fx
  const frameY =
    (frameRect.top - hostRect.top) / host.y -
    container.clientTop +
    container.scrollTop +
    iframe.clientTop * fy
  const viewport = {
    left: Math.max(0, (container.scrollLeft - frameX) / fx),
    top: Math.max(0, (container.scrollTop - frameY) / fy),
    right: Math.min(
      target.ownerDocument.documentElement.clientWidth || iframe.clientWidth,
      (container.scrollLeft + container.clientWidth - frameX) / fx,
    ),
    bottom: Math.min(
      target.ownerDocument.documentElement.clientHeight || iframe.clientHeight,
      (container.scrollTop + container.clientHeight - frameY) / fy,
    ),
  }
  // The target can be clipped by an ancestor. Its controls live outside the iframe.
  const clip = { ...viewport }
  for (const [el, layer] of inner) {
    if (
      el === target ||
      el === target.ownerDocument.body ||
      el === target.ownerDocument.documentElement
    )
      continue
    const cs = layer.style
    if (cs.display === 'inline' || cs.display === 'contents') continue
    const clipsX = /^(auto|scroll|hidden|clip|overlay)$/.test(cs.overflowX)
    const clipsY = /^(auto|scroll|hidden|clip|overlay)$/.test(cs.overflowY)
    if (!clipsX && !clipsY) continue
    const bounds = el.getBoundingClientRect()
    if (clipsX) {
      clip.left = Math.max(clip.left, bounds.left + el.clientLeft * layer.x)
      clip.right = Math.min(clip.right, bounds.left + (el.clientLeft + el.clientWidth) * layer.x)
    }
    if (clipsY) {
      clip.top = Math.max(clip.top, bounds.top + el.clientTop * layer.y)
      clip.bottom = Math.min(clip.bottom, bounds.top + (el.clientTop + el.clientHeight) * layer.y)
    }
  }
  const left = Math.max(rect.left, clip.left)
  const top = Math.max(rect.top, clip.top)
  const right = Math.min(rect.right, clip.right)
  const bottom = Math.min(rect.bottom, clip.bottom)
  const width = (right - left) * fx
  const height = (bottom - top) * fy
  return {
    host,
    frame,
    content,
    target,
    viewport,
    clip,
    rect,
    left,
    top,
    right,
    bottom,
    width,
    height,
    fx,
    fy,
    frameX,
    frameY,
  }
}
