import {
  createId,
  getEffectiveStyle,
  type ComponentNode,
  type Engine,
  type I18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { attribute } from './link-destination.js'
import { uiText } from './i18n.js'
import {
  heightLimitOverrides,
  imageFramingRatios as ratios,
  panImageCrop,
  parseImageFocus as position,
  type FocusPoint,
  type ImageCrop,
  type ImageSize,
} from './image-crop-geometry.js'
import {
  createCropView,
  observeCanvasImage,
  previewImageRatio,
  sameImageFrame,
  type CanvasImageFrame,
} from './image-framing-preview.js'
import { isImageLinkLayout, readImageLink } from './image-link.js'
import { getDeviceStyleValue } from './style-device.js'

const fitChoices = { cover: '填滿裁切', contain: '完整顯示', fill: '伸展填滿' } as const
const heightProperties = ['height', 'min-height', 'max-height'] as const
const frameProperties = ['aspect-ratio', ...heightProperties, 'object-fit'] as const
const fieldColumns = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px'

export function supportsImageFraming(node: ComponentNode): boolean {
  return node.type === 'image' && !node.shortcode && (node.tagName ?? 'img').toLowerCase() === 'img'
}

function isImageSourceAttribute(name: string): boolean {
  return ['src', 'srcset', 'sizes'].includes(name.toLowerCase())
}

function positiveRatio(width: number, height: number) {
  const ratio = width / height
  return width > 0 && height > 0 && Number.isFinite(ratio) && ratio > 0 ? ratio : undefined
}

function readRatio(value: string | undefined) {
  const match = /^(\+?\d*\.?\d+(?:e[+-]?\d+)?)\s*(?:\/\s*(\+?\d*\.?\d+(?:e[+-]?\d+)?))?$/i.exec(
    value?.trim() ?? '',
  )
  if (!match) return
  const width = Number(match[1])
  const height = Number(match[2] ?? 1)
  const ratio = positiveRatio(width, height)
  if (ratio) return { width, height, ratio }
}

function sameRatio(original: string | undefined, proposed: string) {
  const before = readRatio(original)?.ratio
  const after = readRatio(proposed)?.ratio
  return before !== undefined && after !== undefined && Math.abs(before / after - 1) < 0.000001
}

function allowsAspectRatio(style: Style = {}, limits = heightLimitOverrides(style)): boolean {
  return (!style.height || style.height === 'auto') && !Object.keys(limits).length
}

export function createImageFraming(
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  i18n?: I18n,
  canvasFrame?: HTMLIFrameElement,
) {
  const t = (key: string, fallback: string) => uiText(i18n, 'framing.' + key, fallback)
  const events = new AbortController()
  const { signal } = events
  const el = document.createElement('div')
  el.className = 'sigil-image-framing'
  el.tabIndex = -1
  el.setAttribute('role', 'group')
  const title = document.createElement('h4')
  title.id = 'sigil-framing-' + createId()
  title.className = 'sigil-framing-title'
  el.setAttribute('aria-labelledby', title.id)
  const modes = document.createElement('div')
  modes.className = 'sigil-framing-modes'
  modes.style.cssText = fieldColumns
  const axes = document.createElement('div')
  axes.className = 'sigil-framing-coordinates'
  axes.style.cssText = fieldColumns
  const actions = document.createElement('div')
  actions.className = 'sigil-framing-actions'

  function field(parent: HTMLElement, input: HTMLSelectElement | HTMLInputElement) {
    const label = document.createElement('label')
    label.className = 'sigil-field'
    label.style.cssText = 'display:grid;gap:4px;min-width:0'
    const caption = document.createElement('span')
    caption.className = 'sigil-field-label'
    input.className = 'sigil-input'
    input.style.minWidth = '0'
    label.append(caption, input)
    parent.append(label)
    return caption
  }

  function select(key: string) {
    const input = document.createElement('select')
    input.dataset.framing = key
    return { input, caption: field(modes, input) }
  }
  const ratio = select('ratio')
  const fit = select('fit')
  function option(select: HTMLSelectElement, value: string, text: string, disabled = false) {
    const entry = document.createElement('option')
    entry.value = value
    entry.textContent = text
    entry.disabled = disabled
    select.append(entry)
    return entry
  }
  const ratioOther = option(ratio.input, '', '', true)
  for (const value of ratios) option(ratio.input, value, value.replace(' / ', ':'))
  const ratioCustom = option(ratio.input, 'custom', '')
  const fitOther = option(fit.input, '', '', true)
  for (const [key, label] of Object.entries(fitChoices)) option(fit.input, key, label)

  const ratioEditor = document.createElement('div')
  ratioEditor.hidden = true
  const dimensions = document.createElement('div')
  dimensions.style.cssText = fieldColumns
  const ratioError = document.createElement('p')
  ratioError.id = title.id + '-ratio-error'
  ratioError.className = 'sigil-muted'
  ratioError.setAttribute('role', 'status')
  function dimension() {
    const input = document.createElement('input')
    input.type = 'number'
    input.step = 'any'
    input.inputMode = 'decimal'
    input.style.cssText = 'box-sizing:border-box;width:100%;min-width:0;min-height:44px'
    input.setAttribute('aria-describedby', ratioError.id)
    return { input, caption: field(dimensions, input) }
  }
  const width = dimension()
  const height = dimension()
  const ratioActions = document.createElement('div')
  ratioActions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-block:8px'
  const cancelRatio = document.createElement('button')
  cancelRatio.type = 'button'
  cancelRatio.className = 'sigil-btn sigil-btn--ghost'
  cancelRatio.style.minHeight = '44px'
  const applyRatioButton = document.createElement('button')
  applyRatioButton.type = 'button'
  applyRatioButton.className = 'sigil-btn sigil-btn--primary'
  applyRatioButton.style.minHeight = '44px'
  ratioActions.append(cancelRatio, applyRatioButton)
  ratioEditor.append(dimensions, ratioError, ratioActions)
  let editingRatio = false

  const photo = document.createElement('div')
  photo.className = 'sigil-framing-photo'
  photo.style.textAlign = 'center'
  const surface = document.createElement('button')
  surface.type = 'button'
  surface.className = 'sigil-framing-surface'
  surface.style.cssText =
    'position:relative;display:inline-block;vertical-align:middle;max-width:100%;padding:0;border:0;line-height:0;touch-action:none'
  const image = document.createElement('img')
  image.alt = ''
  image.draggable = false
  image.style.cssText = 'display:block;width:100%;height:auto;pointer-events:none'
  const marker = document.createElement('span')
  marker.className = 'sigil-framing-marker'
  marker.setAttribute('aria-hidden', 'true')
  marker.style.cssText =
    'position:absolute;pointer-events:none;transform:translate(-50%,-50%);width:14px;height:14px;border:2px solid white;box-shadow:0 0 0 1px #27344a;border-radius:50%'
  surface.append(image, marker)
  photo.append(surface)
  const hint = document.createElement('p')
  hint.className = 'sigil-framing-hint sigil-muted'
  hint.id = title.id + '-hint'
  surface.setAttribute('aria-describedby', hint.id)
  const custom = document.createElement('p')
  custom.className = 'sigil-framing-custom sigil-muted'
  const missing = document.createElement('p')
  missing.className = 'sigil-framing-missing sigil-muted'

  let editing: HTMLInputElement | undefined
  let lastPosition: string | undefined

  function axis(key: 'x' | 'y') {
    const input = document.createElement('input')
    input.type = 'number'
    input.min = '0'
    input.max = '100'
    input.step = '1'
    input.dataset.framing = key
    const finish = () => {
      editing = undefined
      const current = selected()
      const value = input.valueAsNumber
      if (current && Number.isFinite(value) && value >= 0 && value <= 100) {
        const point = position(
          measured?.position ?? getEffectiveStyle(current, device)['object-position'],
        ) ?? {
          x: 50,
          y: 50,
        }
        commitFocus({ ...point, [key]: value })
      }
      sync()
    }
    input.addEventListener('input', () => (editing = input), { signal })
    input.addEventListener('change', finish, { signal })
    input.addEventListener(
      'blur',
      () => {
        if (editing === input) finish()
      },
      { signal },
    )
    return { input, caption: field(axes, input) }
  }
  const x = axis('x')
  const y = axis('y')
  function resetButton(keys: readonly string[], resetLayout = false) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.addEventListener(
      'click',
      () => {
        const current = selected()
        if (!current || !canEdit(current)) return
        const layout = resetLayout ? imageLayout(current) : undefined
        if (layout && !layout.canEdit) return
        engine.batch(() => {
          if (layout) clearStyle(layout.link, heightProperties)
          clearStyle(current, keys)
        })
      },
      { signal },
    )
    actions.append(button)
    return button
  }
  const resetFocus = resetButton(['object-position'])
  const resetFrame = resetButton(frameProperties, true)
  const view = createCropView(
    surface,
    image,
    marker,
    hint,
    () => {
      cancelGesture()
      sync()
    },
    signal,
  )
  const canvasImage = observeCanvasImage(canvasFrame, node.id, sync, signal)
  el.append(title, modes, ratioEditor, view.group, photo, missing, hint, custom, axes, actions)

  let src: string | undefined
  let loaded = false
  let failed = false
  let layoutId: string | undefined
  let pointer: number | undefined
  let draft: FocusPoint | undefined
  let measured: CanvasImageFrame | undefined
  let pan: { focus: FocusPoint; crop: ImageCrop; size: ImageSize; x: number; y: number } | undefined
  const previewObserver =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(() => {
          if (pan && !samePreviewSize(pan.size)) {
            cancelGesture()
            sync()
          }
        })
  previewObserver?.observe(surface)

  let inspectedTree: ComponentNode | undefined
  let imageNode: ComponentNode | undefined
  let pathLocked = false
  let imageLink: ReturnType<typeof readImageLink>
  function selected(): ComponentNode | undefined {
    if (signal.aborted || engine.getSelection() !== node.id) return
    const tree = engine.getTree()
    if (tree !== inspectedTree) {
      const path = findComponentPath(tree, node.id)
      const target = path.at(-1)
      imageNode = target && supportsImageFraming(target) ? target : undefined
      pathLocked = path.some((entry) => entry.locked)
      imageLink = imageNode ? readImageLink(tree, node.id) : null
      inspectedTree = tree
    }
    return imageNode
  }
  function canEdit(current: ComponentNode): boolean {
    return current === selected() && !pathLocked
  }
  function imageLayout(current: ComponentNode) {
    if (imageLink?.link && isImageLinkLayout(imageLink.link, current))
      return { link: imageLink.link, canEdit: imageLink.canEdit }
  }
  function clearStyle(current: ComponentNode, keys: readonly string[]): void {
    const changes: Style = {}
    for (const key of keys) {
      if (getDeviceStyleValue(current, device, key).override !== undefined) changes[key] = ''
    }
    update(current, changes)
  }
  function update(current: ComponentNode, changes: Style): void {
    if (Object.keys(changes).length)
      engine.update(
        current.id,
        device === 'desktop' ? { style: changes } : { responsiveStyles: { [device]: changes } },
      )
  }
  function commitFocus(point: FocusPoint): void {
    const current = selected()
    if (!current || !canEdit(current)) return
    const old = position(
      measured?.position ?? getEffectiveStyle(current, device)['object-position'],
    )
    if (point.x === old?.x && point.y === old.y) return
    update(current, { 'object-position': point.x + '% ' + point.y + '%' })
  }
  function applyRatio(value: string) {
    const current = selected()
    if (!current || !canEdit(current)) return
    const layout = imageLayout(current)
    if (layout && !layout.canEdit) return
    const effective = getEffectiveStyle(current, device)
    const limits = heightLimitOverrides(effective)
    const box = layout && getEffectiveStyle(layout.link, device)
    const boxLimits = heightLimitOverrides(box ?? {})
    if (
      sameRatio(effective['aspect-ratio'], value) &&
      effective.height === 'auto' &&
      effective['object-fit'] &&
      !Object.keys(limits).length &&
      allowsAspectRatio(box, boxLimits)
    )
      return
    const changes: Style = { 'aspect-ratio': value, height: 'auto', ...limits }
    if (!effective['object-fit']) changes['object-fit'] = 'cover'
    engine.batch(() => {
      // 裁切時同步調整連結承接的高度，讓點擊範圍貼齊圖片。
      if (layout) update(layout.link, { height: 'auto', ...boxLimits })
      update(current, changes)
    })
  }

  function closeRatioEditor() {
    editingRatio = false
    sync()
    ratio.input.focus({ preventScroll: true })
  }

  function commitCustomRatio() {
    if (!editingRatio || applyRatioButton.disabled) return
    const w = width.input.valueAsNumber
    const h = height.input.valueAsNumber
    if (!positiveRatio(w, h)) return
    editingRatio = false
    applyRatio(`${w} / ${h}`)
    closeRatioEditor()
  }

  ratio.input.addEventListener(
    'change',
    () => {
      const value = ratio.input.value
      if (value === ratioCustom.value) {
        const current = selected()
        if (!editingRatio && current && !ratio.input.disabled) {
          const defined = readRatio(getEffectiveStyle(current, device)['aspect-ratio'])
          width.input.value = String(defined?.width ?? 1)
          height.input.value = String(defined?.height ?? 1)
          cancelGesture()
          editingRatio = true
          sync()
          width.input.focus({ preventScroll: true })
        }
        return
      }
      editingRatio = false
      const preset = ratios.find((preset) => preset === value)
      if (preset) applyRatio(preset)
      sync()
    },
    { signal },
  )
  width.input.addEventListener('input', sync, { signal })
  height.input.addEventListener('input', sync, { signal })
  applyRatioButton.addEventListener('click', commitCustomRatio, { signal })
  cancelRatio.addEventListener('click', closeRatioEditor, { signal })
  el.addEventListener(
    'keydown',
    (event) => {
      if (!editingRatio || event.isComposing || event.keyCode === 229) return
      if (
        event.key === 'Escape' ||
        (event.key === 'Enter' && (event.target === width.input || event.target === height.input))
      ) {
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') closeRatioEditor()
        else commitCustomRatio()
      }
    },
    { signal },
  )
  fit.input.addEventListener(
    'change',
    () => {
      const current = selected()
      const value = fit.input.value
      if (!current || !Object.hasOwn(fitChoices, value) || !canEdit(current)) return
      if ((measured?.fit || getEffectiveStyle(current, device)['object-fit'] || 'fill') !== value)
        update(current, { 'object-fit': value })
    },
    { signal },
  )

  function displayPoint(point: FocusPoint | undefined): void {
    marker.hidden = !point
    if (point) {
      marker.style.left = point.x + '%'
      marker.style.top = point.y + '%'
    }
    view.paint(point)
    for (const [field, value] of [
      [x, point?.x],
      [y, point?.y],
    ] as const) {
      const next = value === undefined ? '' : String(value)
      if (field.input !== editing && field.input.value !== next) field.input.value = next
    }
  }
  function sync(): void {
    if (signal.aborted) return
    const current = selected()
    const locked = !current || !canEdit(current)
    const authoredSrc = (current && attribute(current, 'src')?.trim()) || ''
    const actual = current ? canvasImage(authoredSrc) : undefined
    if (!sameImageFrame(measured, actual)) cancelGesture()
    measured = actual
    const nextSrc = actual?.src || authoredSrc
    if (src !== nextSrc) {
      editing = undefined
      cancelGesture()
      src = nextSrc
      failed = false
      loaded = false
      if (src) image.src = src
      else image.removeAttribute('src')
    }
    if (locked) cancelGesture()
    const style = current ? getEffectiveStyle(current, device) : {}
    const layout = current && imageLayout(current)
    layoutId = layout?.link.id
    const box = layout && getEffectiveStyle(layout.link, device)
    const frame = style['aspect-ratio']
    const preset =
      allowsAspectRatio(style) &&
      allowsAspectRatio(box) &&
      ratios.find((value) => sameRatio(frame, value))
    ratio.input.disabled = locked || !!(layout && !layout.canEdit)
    if (ratio.input.disabled) editingRatio = false
    ratioOther.textContent = frame ? t('custom', '自訂') + ' · ' + frame : t('original', '原有尺寸')
    ratio.input.value = editingRatio ? ratioCustom.value : preset || ''
    const proposed = editingRatio
      ? positiveRatio(width.input.valueAsNumber, height.input.valueAsNumber)
      : undefined
    ratioEditor.hidden = !editingRatio
    ratioError.hidden = !editingRatio || proposed !== undefined
    applyRatioButton.disabled = proposed === undefined
    for (const field of [width, height]) {
      if (editingRatio && proposed === undefined && !(field.input.valueAsNumber > 0))
        field.input.setAttribute('aria-invalid', 'true')
      else field.input.removeAttribute('aria-invalid')
    }
    const mode = measured?.fit || style['object-fit'] || 'fill'
    fitOther.textContent = t('custom', '自訂') + ' · ' + mode
    fitOther.hidden = Object.hasOwn(fitChoices, mode)
    fit.input.value = fitOther.hidden ? mode : ''
    const value = measured?.position ?? style['object-position']
    if (locked || value !== lastPosition) editing = undefined
    lastPosition = value
    const point = draft ?? position(value)
    custom.hidden = !!point
    if (!point) custom.textContent = t('custom_position', '自訂焦點') + ' · ' + value
    const preview =
      proposed &&
      measured &&
      previewImageRatio(measured, proposed, style['object-fit'] ? mode : 'cover')
    view.sync(loaded ? preview || measured : undefined, point, t, !!preview)
    displayPoint(point)
    for (const control of [fit.input, x.input, y.input]) control.disabled = locked || editingRatio
    surface.disabled = locked || !loaded || editingRatio
    hint.hidden = editingRatio
    photo.hidden = !loaded
    missing.hidden = !!src && !failed
    const own = device === 'desktop' ? current?.style : current?.responsiveStyles?.[device]
    resetFocus.disabled = locked || editingRatio || !own?.['object-position']
    const outer =
      device === 'desktop' ? layout?.link.style : layout?.link.responsiveStyles?.[device]
    resetFrame.disabled =
      ratio.input.disabled ||
      editingRatio ||
      (!frameProperties.some((key) => own?.[key]) && !heightProperties.some((key) => outer?.[key]))
  }

  image.addEventListener(
    'load',
    () => {
      if (!src || !image.naturalWidth || !image.naturalHeight) return
      loaded = true
      failed = false
      sync()
    },
    { signal },
  )
  image.addEventListener(
    'error',
    () => {
      cancelGesture()
      loaded = false
      failed = true
      sync()
    },
    { signal },
  )

  function samePreviewSize(size: ImageSize): boolean {
    const rect = surface.getBoundingClientRect()
    return size.width === rect.width && size.height === rect.height
  }

  function pointAt(event: PointerEvent): FocusPoint | undefined {
    if (pan) {
      if (!samePreviewSize(pan.size)) return
      const point = panImageCrop(
        pan.crop,
        pan.focus,
        pan.size,
        event.clientX - pan.x,
        event.clientY - pan.y,
      )
      if (!point) return
      return {
        x: point.x === pan.focus.x ? point.x : Math.round(point.x),
        y: point.y === pan.focus.y ? point.y : Math.round(point.y),
      }
    }
    const box = image.getBoundingClientRect()
    if (!box.width || !box.height) return
    const coordinate = (n: number) => Math.min(100, Math.max(0, Math.round(n * 100)))
    return {
      x: coordinate((event.clientX - box.left) / box.width),
      y: coordinate((event.clientY - box.top) / box.height),
    }
  }
  function cancelGesture(): void {
    const previous = pointer
    pointer = undefined
    if (pan) surface.style.cursor = 'grab'
    pan = undefined
    draft = undefined
    if (previous !== undefined && surface.hasPointerCapture?.(previous))
      surface.releasePointerCapture(previous)
  }
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (pointer !== undefined || event.button !== 0 || surface.disabled || !selected()) return
      editing?.blur()
      const wasResult = view.isResult()
      sync()
      if (wasResult) {
        const crop = view.crop()
        const focus = measured && position(measured.position)
        const size = surface.getBoundingClientRect()
        if (!view.isResult() || !crop || !focus || !size.width || !size.height) return
        pan = { focus, crop, size, x: event.clientX, y: event.clientY }
      }
      const point = pointAt(event)
      if (!point) return
      // Keep WebKit's compatibility mousedown from moving focus away during the drag.
      event.preventDefault()
      surface.focus({ preventScroll: true })
      pointer = event.pointerId
      draft = point
      if (pan) surface.style.cursor = 'grabbing'
      surface.setPointerCapture?.(pointer)
      displayPoint(point)
    },
    { signal },
  )
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (pointer !== event.pointerId) return
      const point = pointAt(event)
      if (point) {
        draft = point
        displayPoint(point)
      }
    },
    { signal },
  )
  surface.addEventListener(
    'pointerup',
    (event) => {
      if (pointer !== event.pointerId) return
      sync()
      if (pointer !== event.pointerId) return
      const point = pointAt(event)
      cancelGesture()
      if (point) commitFocus(point)
      sync()
    },
    { signal },
  )
  function abortPointer(event: PointerEvent): void {
    if (event.pointerId !== pointer) return
    cancelGesture()
    sync()
  }
  surface.addEventListener('pointercancel', abortPointer, { signal })
  surface.addEventListener('lostpointercapture', abortPointer, { signal })
  function abortOnBlur(): void {
    if (pointer === undefined) return
    cancelGesture()
    sync()
  }
  surface.addEventListener('blur', abortOnBlur, { signal })
  window.addEventListener('blur', abortOnBlur, { signal })
  surface.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0 && !surface.disabled) x.input.focus()
    },
    { signal },
  )
  surface.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && pointer !== undefined) {
        cancelGesture()
        sync()
        event.preventDefault()
        event.stopPropagation()
        return
      }
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }
      const delta = arrows[event.key]
      const current = selected()
      if (
        !delta ||
        !current ||
        surface.disabled ||
        pointer !== undefined ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return
      event.preventDefault()
      event.stopPropagation()
      const point = position(
        measured?.position ?? getEffectiveStyle(current, device)['object-position'],
      ) ?? { x: 50, y: 50 }
      const result = view.isResult()
      const crop = result ? view.crop() : undefined
      const step = (event.shiftKey ? 10 : 1) * (result ? -1 : 1)
      commitFocus({
        x: crop?.width === 1 ? point.x : Math.min(100, Math.max(0, point.x + delta[0] * step)),
        y: crop?.height === 1 ? point.y : Math.min(100, Math.max(0, point.y + delta[1] * step)),
      })
    },
    { signal },
  )

  function refreshLocale(): void {
    title.textContent = t('title', '圖片構圖')
    ratio.caption.textContent = t('ratio', '裁切比例')
    ratioCustom.textContent = t('custom_ratio', '自訂比例')
    width.caption.textContent = t('ratio_width', '比例寬')
    height.caption.textContent = t('ratio_height', '比例高')
    ratioError.textContent = t('invalid_ratio', '請輸入大於 0 的寬和高。')
    cancelRatio.textContent = t('cancel_ratio', '取消')
    applyRatioButton.textContent = t('apply_ratio', '套用比例')
    fit.caption.textContent = t('fit', '圖片適應方式')
    for (const entry of Array.from(fit.input.options).slice(1)) {
      const key = entry.value as keyof typeof fitChoices
      entry.textContent = t(key, fitChoices[key])
    }
    x.caption.textContent = t('x', '水平焦點 (%)')
    y.caption.textContent = t('y', '垂直焦點 (%)')
    missing.textContent = t('unavailable', '無法預覽原圖')
    resetFocus.textContent =
      device === 'desktop' ? t('reset_focus', '清除焦點設定') : t('inherit_focus', '沿用上層焦點')
    resetFrame.textContent =
      device === 'desktop'
        ? t('reset_frame', '清除比例、高度、上下限與適應方式')
        : t('inherit_frame', '沿用上層比例、高度、上下限與適應方式')
    sync()
  }
  refreshLocale()
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'selection') {
      editing = undefined
      editingRatio = false
      cancelGesture()
      sync()
      return
    }
    if (event.type !== 'patch') return
    if (event.patch.type === 'update') {
      if (
        event.patch.id !== node.id &&
        event.patch.id !== layoutId &&
        event.patch.locked === undefined
      )
        return
      if (
        event.patch.style ||
        event.patch.responsiveStyles ||
        event.patch.locked !== undefined ||
        Object.keys(event.patch.attrs ?? {}).some(isImageSourceAttribute) ||
        event.patch.removeAttributes?.some(isImageSourceAttribute)
      ) {
        cancelGesture()
        sync()
      }
    } else sync()
  })
  return {
    el,
    refreshLocale,
    destroy() {
      cancelGesture()
      previewObserver?.disconnect()
      events.abort()
      unsubscribe()
    },
  }
}
