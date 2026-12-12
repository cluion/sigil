import type { I18n } from '@cluion/sigil-core'
import { measureImageSample } from './canvas-image-sample-geometry.js'
import { iframeClientPoint } from './canvas-overlay-geometry.js'
import { visibleCanvasTargetBounds } from './canvas-visibility.js'
import { uiText } from './i18n.js'
import type { FocusPoint } from './image-crop-geometry.js'
import { sameImageFrame } from './image-framing-preview.js'
import { readImageLens, readImagePalette } from './image-palette.js'

const labels = {
  pixel: ['圖片取色點', 'Image pixel'],
  colors: ['圖片代表色', 'Image palette'],
  hint: [
    '拖曳取色點或用方向鍵微調，再選色票試色。',
    'Drag the point or use arrow keys. Choose a color to preview.',
  ],
  transparent: [
    '這個像素完全透明。請選擇其他位置。',
    'This pixel is transparent. Pick another point.',
  ],
  outside: [
    '這裡是圖片留白。請點選圖片內容。',
    'This is outside the picture. Pick a point on the image.',
  ],
  loading: ['正在載入圖片…', 'Loading image…'],
  unavailable: [
    '無法讀取這張圖片的像素，仍可選用元件色票。',
    'Image pixels are unavailable. Component colors are still available.',
  ],
  unsupported: [
    '此圖片的變形或裁切無法精確定位。',
    'This image transform or crop cannot be sampled precisely.',
  ],
  blocked: ['目前欄位無法使用這個色值。', 'This color cannot be used in this field.'],
  changed: [
    '圖片或構圖已更新，請重新點選圖片。',
    'The image or framing changed. Pick the image again.',
  ],
  clear: ['透明', 'Transparent'],
} as const
export const imageSamplerStyles = `
.sigil-sampler-image {
  grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:stretch;gap:6px 4px;min-width:0;
  container:sigil-sampler-image / inline-size;
}
.sigil-sampler-image[hidden],.sigil-sampler-stage [hidden] {display:none;}
.sigil-sampler-image button.sigil-sampler-pixel {
  flex:1 0 130px;min-width:0;border-color:var(--sample-accent);background:var(--sample-tint);
}
.sigil-sampler-image button.sigil-sampler-pixel[aria-disabled=true] {cursor:default;opacity:.7;}
.sigil-sampler-image button.sigil-sampler-tone {
  display:grid;grid-template-columns:1fr;place-items:center;flex:0 0 44px;padding:5px;
}
.sigil-sampler-image button.sigil-sampler-tone span {grid-row:1;}
@container sigil-sampler-image (width < 430px) {
  .sigil-sampler-image button.sigil-sampler-pixel:has(~ :nth-child(n+5)) {
    flex-basis:100%;display:flex;align-items:center;
  }
  .sigil-sampler-image .sigil-sampler-pixel:has(~ :nth-child(n+5)) ~ button.sigil-sampler-tone {
    flex-grow:1;
  }
  .sigil-sampler-pixel code {margin-inline-start:auto;}
}
.sigil-sampler-stage .sigil-image-probe {
  position:absolute;pointer-events:none;width:20px;height:20px;box-sizing:border-box;
  border:2px solid white;box-shadow:0 0 0 1px #0f172a,0 1px 5px #0f172a66;
  border-radius:50%;transform:translate(-50%,-50%);forced-color-adjust:none;
}
.sigil-sampler-lens {
  position:absolute;display:grid;justify-items:center;gap:4px;pointer-events:none;
  background:#0f172a;border:2px solid #fff;border-radius:12px;padding:4px;
  box-shadow:0 5px 18px #02061752,0 0 0 1px #0f172a66;color:white;forced-color-adjust:none;
}
.sigil-sampler-lens canvas {display:block;width:99px;height:99px;image-rendering:pixelated;
  border-radius:6px;background:conic-gradient(#cbd5e1 25%,white 0 50%,#cbd5e1 0 75%,white 0) 0 0/12px 12px;}
.sigil-sampler-lens::after {
  content:'';position:absolute;left:50%;top:49px;transform:translateX(-50%);width:9px;height:9px;
  box-sizing:border-box;border:1px solid white;box-shadow:0 0 0 1px #0f172a;
}
.sigil-sampler-lens code {font:500 12px/1.4 ui-monospace,monospace;}
@media (max-height:480px), (max-width:420px) {
  .sigil-sampler-lens canvas {width:77px;height:77px;}
  .sigil-sampler-lens::after {top:39px;width:7px;height:7px;}
}
`

export function createCanvasImageSampler(
  image: HTMLImageElement,
  options: {
    container: HTMLElement
    iframe: HTMLIFrameElement
    stage: HTMLElement
    choices: HTMLElement
    hint: HTMLElement
    i18n?: I18n
    language: 0 | 1
    initial?: FocusPoint
    accepts(value: string): boolean
    choose(value: string): void
    focusColor(): void
    reposition(): void
  },
) {
  const { container, iframe, stage, choices, hint, initial } = options
  const doc = stage.ownerDocument
  const t = (key: keyof typeof labels) =>
    uiText(options.i18n, 'canvas.sample_image_' + key, labels[key][options.language])
  const marker = doc.createElement('span')
  marker.className = 'sigil-image-probe'
  const lens = doc.createElement('span')
  lens.className = 'sigil-sampler-lens'
  const pixels = doc.createElement('canvas')
  pixels.width = pixels.height = 11
  const hex = doc.createElement('code')
  lens.append(pixels, hex)
  lens.hidden = marker.hidden = true
  stage.append(marker, lens)

  const row = doc.createElement('div')
  row.className = 'sigil-sampler-image'
  row.setAttribute('role', 'group')
  row.setAttribute('aria-label', t('colors'))
  const sample = doc.createElement('button')
  sample.type = 'button'
  sample.className = 'sigil-sampler-pixel'
  sample.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight')
  const chip = doc.createElement('span')
  chip.setAttribute('aria-hidden', 'true')
  const label = doc.createElement('span')
  label.textContent = t('pixel')
  const code = doc.createElement('code')
  code.setAttribute('aria-live', 'polite')
  sample.append(chip, label, code)
  choices.prepend(row)
  type Projection = NonNullable<ReturnType<typeof measureImageSample>>
  let original: Projection | undefined
  let point: FocusPoint | undefined
  let value: string | null | undefined
  let disposed = false

  function message(reason: keyof typeof labels) {
    const lostFocus = row.contains(doc.activeElement)
    point = undefined
    value = undefined
    lens.hidden = marker.hidden = true
    row.hidden = true
    hint.textContent = t(reason)
    if (lostFocus) options.focusColor()
  }

  function current() {
    if (disposed || !row.isConnected || row.hidden) return
    const projection = image.isConnected ? measureImageSample(image) : undefined
    if (!projection || !sameImageFrame(original?.measured, projection.measured)) {
      message('changed')
      return
    }
    return projection
  }

  function place(projection = current()) {
    if (!point || !projection) return
    const visible = visibleCanvasTargetBounds(container, iframe, image)
    const position = projection.marker(point)
    if (
      !visible ||
      position.x < visible.left ||
      position.x >= visible.right ||
      position.y < visible.top ||
      position.y >= visible.bottom
    ) {
      lens.hidden = marker.hidden = true
      return
    }
    const frame = iframe.getBoundingClientRect()
    const bounds = stage.getBoundingClientRect()
    const x =
      frame.left +
      ((position.x + iframe.clientLeft) * frame.width) / iframe.offsetWidth -
      bounds.left
    const y =
      frame.top +
      ((position.y + iframe.clientTop) * frame.height) / iframe.offsetHeight -
      bounds.top
    marker.style.left = x + 'px'
    marker.style.top = y + 'px'
    marker.hidden = lens.hidden = false
    const w = lens.offsetWidth
    const h = lens.offsetHeight
    const left = x + w + 24 <= bounds.width ? x + 18 : x - w - 18
    lens.style.left = Math.max(4, Math.min(left, bounds.width - w - 4)) + 'px'
    lens.style.top = Math.max(4, Math.min(y - h * 0.75, bounds.height - h - 4)) + 'px'
    if (w + 32 > bounds.width || h + 8 > bounds.height) lens.hidden = true
  }

  function paint(projection: Projection, pixel: FocusPoint) {
    point = pixel
    value = readImageLens(image, point.x, point.y, pixels)
    if (value === undefined) return message('unavailable')
    const selectable = value !== null && options.accepts(value)
    const messageText = t(value === null ? 'transparent' : selectable ? 'hint' : 'blocked')
    if (hint.textContent !== messageText) hint.textContent = messageText
    code.textContent = hex.textContent = value ?? t('clear')
    chip.style.setProperty('--swatch', value ?? 'transparent')
    sample.setAttribute('aria-disabled', String(!selectable))
    sample.title = t('pixel') + ' · ' + (point.x + 1) + ' × ' + (point.y + 1)
    place(projection)
  }

  function pick(color: string) {
    if (!current()) return
    if (!options.accepts(color)) {
      hint.textContent = t('blocked')
      return
    }
    options.choose(color)
  }
  sample.addEventListener('click', () => {
    if (value) pick(value)
  })
  sample.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !point) return
    const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!dx && !dy) return
    event.stopPropagation()
    event.preventDefault()
    const projection = current()
    if (!projection) return
    const step = event.shiftKey ? 10 : 1
    paint(projection, projection.constrain(point.x + dx * step, point.y + dy * step))
  })

  function load() {
    if (disposed) return
    if (!image.complete) return message('loading')
    if (!image.naturalWidth) return message('unavailable')
    original = measureImageSample(image)
    if (!original) return message('unsupported')
    const colors = readImagePalette(image, original.crop)
    if (!colors) return message('unavailable')
    const visible = visibleCanvasTargetBounds(container, iframe, image)
    const start = initial ? original.sample(initial) : visible && original.center(visible)
    if (!start) return message('outside')
    row.hidden = false
    row.replaceChildren(sample)
    for (const color of colors) {
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'sigil-sampler-tone'
      button.title = color
      button.disabled = !options.accepts(color)
      button.setAttribute('aria-label', t('colors') + ' ' + color)
      const tone = doc.createElement('span')
      tone.style.setProperty('--swatch', color)
      button.append(tone)
      button.addEventListener('click', () => pick(color))
      row.append(button)
    }
    paint(original, start)
  }

  function loaded() {
    if (original && original.measured.src !== image.currentSrc) message('changed')
    else load()
    options.reposition()
  }
  image.addEventListener('load', loaded)
  image.addEventListener('error', loaded)
  const observer = new ResizeObserver(() => {
    if (!disposed && point) options.reposition()
  })
  observer.observe(image)
  load()
  return {
    place,
    canDrag(event: PointerEvent) {
      if (marker.hidden) return false
      const rect = marker.getBoundingClientRect()
      return (
        Math.hypot(
          rect.left + rect.width / 2 - event.clientX,
          rect.top + rect.height / 2 - event.clientY,
        ) <= 22
      )
    },
    move(event: PointerEvent) {
      const projection = current()
      if (!projection) return
      const local = iframeClientPoint(iframe, event.clientX, event.clientY)
      const pixel = projection.sample(local)
      if (pixel && (point?.x !== pixel.x || point.y !== pixel.y)) paint(projection, pixel)
    },
    destroy() {
      disposed = true
      observer.disconnect()
      image.removeEventListener('load', loaded)
      image.removeEventListener('error', loaded)
      row.remove()
      marker.remove()
      lens.remove()
    },
  }
}
