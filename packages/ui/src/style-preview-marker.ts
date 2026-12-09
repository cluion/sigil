export interface StylePreviewText {
  range: Range
  highlightMatch: boolean
}

export function previewMarkerClip(target: Element, includeTarget: boolean, fitViewport: boolean) {
  const doc = target.ownerDocument
  const win = doc.defaultView
  if (!win) return
  let top = fitViewport ? 0 : -Infinity
  let left = top
  let bottom = fitViewport ? win.innerHeight : Infinity
  let right = fitViewport ? win.innerWidth : Infinity
  for (
    let port = includeTarget ? target : target.parentElement;
    port && port !== doc.scrollingElement;
    port = port.parentElement
  ) {
    const style = win.getComputedStyle(port)
    const clipX = /^(auto|scroll|overlay|hidden|clip)$/.test(style.overflowX)
    const clipY = /^(auto|scroll|overlay|hidden|clip)$/.test(style.overflowY)
    if (!clipX && !clipY) continue
    const bounds = port.getBoundingClientRect()
    if (clipX) {
      left = Math.max(left, bounds.left + port.clientLeft)
      right = Math.min(right, bounds.left + port.clientLeft + port.clientWidth)
    }
    if (clipY) {
      top = Math.max(top, bounds.top + port.clientTop)
      bottom = Math.min(bottom, bounds.top + port.clientTop + port.clientHeight)
    }
  }
  return { top, left, bottom, right }
}

/** Draw outside the snapshot so authored outlines, shadows and inline styles remain visible. */
export function createStylePreviewMarker(
  stage: HTMLElement,
  getScale: () => number,
  attribute:
    | 'data-sigil-style-preview-target'
    | 'data-sigil-layout-issue-target'
    | 'data-sigil-layout-overlap-partner' = 'data-sigil-style-preview-target',
) {
  const win = stage.ownerDocument.defaultView
  const marks: HTMLElement[] = []
  let target: Element | undefined
  let text: StylePreviewText | undefined
  let request: number | undefined
  const observer = win?.ResizeObserver && new win.ResizeObserver(schedule)
  function addMark() {
    const mark = stage.ownerDocument.createElement('div')
    mark.setAttribute('aria-hidden', 'true')
    mark.style.cssText =
      'position:absolute;box-sizing:border-box;pointer-events:none;z-index:2;border:2px dashed #4338ca;box-shadow:inset 0 0 0 1px white'
    if (attribute === 'data-sigil-layout-overlap-partner') mark.style.borderStyle = 'solid'
    stage.append(mark)
    marks.push(mark)
    return mark
  }
  function draw() {
    request = undefined
    const split = !!text?.highlightMatch
    const clipBounds = target?.isConnected && previewMarkerClip(target, !!text, split)
    if (!clipBounds || !target) {
      for (const mark of marks.splice(0)) mark.remove()
      return
    }
    const boxes = split
      ? text!.range.getClientRects()
      : [(text?.range ?? target).getBoundingClientRect()]
    const { top, left, bottom, right } = clipBounds
    const scale = getScale()
    const gap = 3
    let used = 0
    for (const box of boxes) {
      if (
        Math.min(box.right, right) <= Math.max(box.left, left) ||
        Math.min(box.bottom, bottom) <= Math.max(box.top, top)
      )
        continue
      const mark = marks[used++] ?? addMark()
      mark.toggleAttribute('data-sigil-style-preview-fragment', split)
      mark.style.left = box.left * scale - gap + 'px'
      mark.style.top = box.top * scale - gap + 'px'
      mark.style.width = box.width * scale + 2 * gap + 'px'
      mark.style.height = box.height * scale + 2 * gap + 'px'
      const clip = [top - box.top, box.right - right, box.bottom - bottom, left - box.left]
      mark.style.clipPath =
        'inset(' + clip.map((v) => (v > 0 ? v * scale + gap : 0) + 'px').join(' ') + ')'
    }
    for (const mark of marks.splice(used)) mark.remove()
  }
  function schedule() {
    if (target && win && request === undefined) request = win.requestAnimationFrame(draw)
  }
  function show(next?: Element, reading?: StylePreviewText) {
    text = reading
    if (target !== next) {
      target?.removeAttribute(attribute)
      observer?.disconnect()
      target = next
      if (target) {
        target.toggleAttribute(attribute, true)
        observer?.observe(target)
      }
    }
    if (request !== undefined) win?.cancelAnimationFrame(request)
    draw()
  }
  return {
    show,
    refresh: schedule,
    destroy() {
      show()
    },
  }
}
