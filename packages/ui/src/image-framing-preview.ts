import { getImageCrop, type FocusPoint, type ImageSize } from './image-crop-geometry.js'

export interface CanvasImageFrame {
  element: HTMLImageElement
  src: string
  source: ImageSize
  frame: ImageSize
  fit: string
  position: string
}

export function sameImageFrame(a?: CanvasImageFrame, b?: CanvasImageFrame): boolean {
  if (!a || !b) return a === b
  return (
    a.element === b.element &&
    a.src === b.src &&
    a.fit === b.fit &&
    a.position === b.position &&
    a.source.width === b.source.width &&
    a.source.height === b.source.height &&
    a.frame.width === b.frame.width &&
    a.frame.height === b.frame.height
  )
}

function contentBox(style: CSSStyleDeclaration): ImageSize {
  let width = Number.parseFloat(style.width)
  let height = Number.parseFloat(style.height)
  if (style.boxSizing === 'border-box') {
    const pixels = (property: string) => Number.parseFloat(style.getPropertyValue(property)) || 0
    width -=
      pixels('padding-left') +
      pixels('padding-right') +
      pixels('border-left-width') +
      pixels('border-right-width')
    height -=
      pixels('padding-top') +
      pixels('padding-bottom') +
      pixels('border-top-width') +
      pixels('border-bottom-width')
  }
  return { width, height }
}

export function previewImageRatio(measured: CanvasImageFrame, ratio: number, fit: string) {
  const style = measured.element.ownerDocument.defaultView?.getComputedStyle(measured.element)
  if (!style || !Number.isFinite(measured.frame.width) || measured.frame.width <= 0) return
  // CSS width and height use box-sizing. Keep the draft frame in image content-box dimensions.
  const height =
    measured.frame.height + Number.parseFloat(style.width) / ratio - Number.parseFloat(style.height)
  if (!Number.isFinite(height) || height <= 0) return
  return { ...measured, frame: { width: measured.frame.width, height }, fit }
}

export function measureCanvasImage(image: HTMLImageElement): CanvasImageFrame | undefined {
  if (
    !image.complete ||
    !image.currentSrc ||
    !image.naturalWidth ||
    !image.naturalHeight ||
    !image.getClientRects().length
  )
    return
  const style = image.ownerDocument.defaultView?.getComputedStyle(image)
  if (!style) return
  return {
    element: image,
    src: image.currentSrc,
    source: { width: image.naturalWidth, height: image.naturalHeight },
    frame: contentBox(style),
    fit: style.objectFit,
    position: style.objectPosition,
  }
}

/** Read the selected responsive image and its untransformed CSS content box. */
export function observeCanvasImage(
  frame: HTMLIFrameElement | undefined,
  id: string,
  refresh: () => void,
  signal: AbortSignal,
) {
  if (!frame) return () => undefined
  let observed: HTMLImageElement | undefined
  const win = frame.ownerDocument.defaultView
  let paint: number | undefined
  // Updating the inspector can resize the canvas again in the same observer delivery.
  const resize =
    win?.ResizeObserver &&
    new win.ResizeObserver(() => {
      if (paint === undefined)
        paint = win.requestAnimationFrame(() => {
          paint = undefined
          if (!signal.aborted) refresh()
        })
    })
  const attributes =
    typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(refresh)
  const selector = 'img[data-sigil-id="' + CSS.escape(id) + '"]'
  function release() {
    if (paint !== undefined) win?.cancelAnimationFrame(paint)
    paint = undefined
    resize?.disconnect()
    attributes?.disconnect()
    observed?.removeEventListener('load', refresh)
    observed?.removeEventListener('error', refresh)
    observed = undefined
  }
  frame.addEventListener('load', refresh, { signal })
  signal.addEventListener('abort', release, { once: true })
  return (src: string): CanvasImageFrame | undefined => {
    const doc = frame.contentDocument
    const image =
      observed?.isConnected && observed.ownerDocument === doc && observed.dataset.sigilId === id
        ? observed
        : (doc?.querySelector<HTMLImageElement>(selector) ?? undefined)
    if (image !== observed) {
      release()
      observed = image
      if (image) {
        resize?.observe(image)
        attributes?.observe(image, {
          attributes: true,
          attributeFilter: [
            'src',
            'srcset',
            'sizes',
            'class',
            'style',
            'width',
            'height',
            'hidden',
          ],
        })
        image.addEventListener('load', refresh)
        image.addEventListener('error', refresh)
      }
    }
    if (!image || (image.getAttribute('src') ?? '').trim() !== src) return
    return measureCanvasImage(image)
  }
}

type Translate = (key: string, fallback: string) => string

function sameSourceRatio(source: ImageSize, image: HTMLImageElement): boolean {
  const { naturalWidth, naturalHeight } = image
  if (!naturalWidth || !naturalHeight) return false
  // The canvas candidate's density-corrected natural size is rounded to whole CSS pixels.
  return source.width >= source.height
    ? Math.abs((naturalHeight * source.width) / naturalWidth - source.height) < 1
    : Math.abs((naturalWidth * source.height) / naturalHeight - source.width) < 1
}

export function createCropView(
  surface: HTMLButtonElement,
  image: HTMLImageElement,
  marker: HTMLElement,
  hint: HTMLElement,
  onToggle: () => void,
  signal: AbortSignal,
) {
  const group = document.createElement('div')
  group.className = 'sigil-framing-views'
  group.style.cssText = 'display:flex;gap:4px'
  let result = false
  function toggle(isResult: boolean) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    button.style.cssText = 'flex:1;min-height:44px;min-width:0;white-space:normal'
    button.addEventListener(
      'click',
      () => {
        if (group.hidden || result === isResult) return
        result = isResult
        onToggle()
      },
      { signal },
    )
    group.append(button)
    return button
  }
  const original = toggle(false)
  const cropped = toggle(true)
  const shade = document.createElement('span')
  shade.setAttribute('aria-hidden', 'true')
  shade.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'
  const guide = document.createElement('span')
  guide.className = 'sigil-framing-crop-guide'
  guide.style.cssText =
    'position:absolute;box-sizing:border-box;border:1px solid white;box-shadow:inset 0 0 0 1px #16203180,0 0 0 9999px #11182799'
  shade.append(guide)
  surface.insertBefore(shade, marker)
  let current: CanvasImageFrame | undefined
  let point: FocusPoint | undefined
  let previewingRatio = false
  let previousResult = false
  function paint(next: FocusPoint | undefined) {
    point = next
    const crop = current && getImageCrop(current.source, current.frame, current.fit, point)
    shade.hidden = result || !crop
    if (!shade.hidden && crop) {
      guide.style.left = crop.left * 100 + '%'
      guide.style.top = crop.top * 100 + '%'
      guide.style.width = crop.width * 100 + '%'
      guide.style.height = crop.height * 100 + '%'
    }
    if (result) {
      image.style.objectPosition = point
        ? point.x + '% ' + point.y + '%'
        : (current?.position ?? '')
      marker.hidden = true
    }
  }
  return {
    group,
    isResult: () => result,
    crop: () => current && getImageCrop(current.source, current.frame, current.fit, point),
    paint,
    sync(
      measured: CanvasImageFrame | undefined,
      focus: FocusPoint | undefined,
      t: Translate,
      ratioPreview = false,
    ) {
      const crop = measured && getImageCrop(measured.source, measured.frame, measured.fit, focus)
      // The Inspector copy must have decoded the same candidate, including srcset density variants.
      const matching =
        !!measured && image.currentSrc === measured.src && sameSourceRatio(measured.source, image)
      const overflow =
        crop && measured
          ? Math.max(
              (measured.frame.width * (1 - crop.width)) / crop.width,
              (measured.frame.height * (1 - crop.height)) / crop.height,
            )
          : 0
      // Layout rounds auto-sized boxes to fractional CSS pixels.
      const displayingRatio = matching && ratioPreview
      const enabled = matching && (displayingRatio || overflow > 1 / 32)
      if (displayingRatio !== previewingRatio) {
        if (displayingRatio) previousResult = result
        result = displayingRatio || previousResult
        previewingRatio = displayingRatio
      }
      current = enabled ? measured : undefined
      if (!enabled) result = false
      group.hidden = !enabled
      group.style.display = enabled ? 'flex' : 'none'
      original.textContent = t('source', '原圖')
      cropped.textContent = ratioPreview ? t('ratio_preview', '比例預覽') : t('result', '裁切結果')
      for (const [button, pressed] of [
        [original, !result],
        [cropped, result],
      ] as const) {
        button.setAttribute('aria-pressed', String(pressed))
        button.style.fontWeight = pressed ? '600' : ''
        button.style.borderColor = pressed ? 'var(--sigil-color-accent,#4f46e5)' : ''
      }
      surface.setAttribute(
        'aria-label',
        result ? t('pan', '拖曳調整裁切') : t('point', '在原圖設定焦點'),
      )
      hint.textContent = result
        ? t('pan_hint', '拖曳照片調整構圖，也可使用方向鍵微調。')
        : t('focus_hint', '點選原圖或輸入百分比調整焦點。')
      surface.style.cursor = result ? 'grab' : 'crosshair'
      const size =
        result && measured
          ? measured.frame
          : { width: image.naturalWidth, height: image.naturalHeight }
      if (size.height > 0) surface.style.width = (176 * size.width) / size.height + 'px'
      surface.style.aspectRatio = result ? size.width + ' / ' + size.height : ''
      image.style.position = result ? 'absolute' : ''
      image.style.inset = result ? '0' : ''
      image.style.height = result ? '100%' : 'auto'
      image.style.objectFit = result ? (measured?.fit ?? 'cover') : ''
      if (!result) image.style.objectPosition = ''
    },
  }
}
