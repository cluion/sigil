import {
  createId,
  type AssetItem,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import type { ImageSourceReplacementRow } from './image-source-replacement.js'
import type { CanvasImageFrame } from './image-framing-preview.js'
import { createImageSourceCropPreview } from './image-source-crop-preview.js'
import type { FocusPoint } from './image-crop-geometry.js'

export interface ImageSourceReview {
  current: AssetItem
  rows: readonly ImageSourceReplacementRow[]
  readFrame?(row: ImageSourceReplacementRow): CanvasImageFrame | undefined
  focus?: { device: ResponsiveDevice; accepts(point: FocusPoint): boolean }
  apply(ids: ReadonlySet<string>, positions?: ReadonlyMap<string, FocusPoint>): boolean
}

const labels = {
  title: ['批次替換相同圖源', 'Replace matching image sources'],
  back: ['返回大圖', 'Back to image'],
  back_to_url: ['返回網址預覽', 'Back to URL preview'],
  current: ['目前圖源', 'Current image'],
  replacement: ['新圖源', 'Replacement image'],
  search: ['搜尋區段或圖片', 'Search sections or images'],
  all: ['選取所有可替換的位置', 'Select all editable locations'],
  clear: ['清除選取', 'Clear selection'],
  count: ['已選 {count} 處', '{count} locations selected'],
  apply: ['替換所選 {count} 處', 'Replace {count} selected locations'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  location: ['第 {index} 處', 'Location {index}'],
  default: ['預設圖', 'Default image'],
  mobile: ['手機圖', 'Mobile image'],
  both: ['預設圖與手機圖', 'Default and mobile image'],
  compare_frame: ['比較畫框', 'Compare in frame'],
  close_frame: ['回到圖源縮圖', 'Back to thumbnails'],
  frame: ['目前畫框 {width} × {height} px', 'Current frame {width} × {height} px'],
  loading_photo: ['載入圖片中…', 'Loading image…'],
  unavailable_photo: ['圖片暫時無法顯示', 'Image unavailable'],
  focus_horizontal: ['新圖水平焦點', 'New image horizontal focus'],
  focus_vertical: ['新圖垂直焦點', 'New image vertical focus'],
  focus_desktop: ['桌面樣式', 'Desktop style'],
  focus_tablet: ['平板樣式', 'Tablet style'],
  focus_mobile: ['手機樣式', 'Mobile style'],
  focus_reset: ['還原焦點', 'Reset focus'],
  focus_rejected: ['無法套用這個焦點值。', 'This focus value could not be applied.'],
  focus_count: ['{count} 處已調整焦點', '{count} with adjusted focus'],
  frame_unavailable: ['目前無法讀取這個畫框。', 'This frame is currently unavailable.'],
  locked: ['已鎖定', 'Locked'],
  unsupported: ['圖源需個別調整', 'This source requires a separate edit'],
  empty: ['沒有符合的使用位置。', 'No matching locations.'],
  changed: [
    '無法套用替換，請返回並重新核對圖源。',
    'Could not apply the replacement. Go back and review the sources again.',
  ],
} as const

const css = `
.sigil-image-source-review {box-sizing:border-box;width:min(36rem,calc(100% - 24px));max-height:calc(100dvh - 24px);
  padding:14px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:12px;color:var(--sigil-color-text,#172033);
  background:var(--sigil-color-surface,#fff);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 14px 48px #17203345;}
.sigil-image-source-review.sigil-theme-dark {color-scheme:dark;color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);}
.sigil-image-source-review::backdrop {background:#0f172a66;}
.sigil-image-source-review[open] {display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:8px;overflow:hidden;}
.sigil-image-source-review-body {display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto;
  overscroll-behavior:contain;padding:3px;margin:-3px;}
.sigil-image-source-review-body>* {flex:none;}
.sigil-image-source-review :is(header,footer,nav) {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}
.sigil-image-source-review :is(h2,p,figure) {margin:0;overflow-wrap:anywhere;}
.sigil-image-source-review h2 {font-size:1.075rem;}
.sigil-image-source-review button,.sigil-image-source-review input[type=search] {box-sizing:border-box;min-height:44px;
  min-width:0;padding:6px 9px;border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;}
.sigil-image-source-review :focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-image-source-review input[type=search] {width:100%;font-size:16px;}
.sigil-image-source-review button[data-apply]:not(:disabled) {background:var(--sigil-color-accent,#4f46e5);color:var(--sigil-color-accent-on,#fff);border-color:transparent;font-weight:650;}
.sigil-image-source-review button:disabled {opacity:.6;}
.sigil-image-source-review .sigil-image-source-pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-image-source-pair figure {min-width:0;padding:5px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-pair img {display:block;width:100%;height:56px;object-fit:contain;}
.sigil-image-source-pair figcaption {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-image-source-review ol {list-style:none;max-height:min(34dvh,18rem);overflow:auto;overscroll-behavior:contain;margin:0;padding:0;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-review li+li {border-top:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-image-source-review li label {display:flex;align-items:center;gap:8px;min-height:44px;padding:5px 8px;}
.sigil-image-source-review li :is(strong,small) {display:block;overflow-wrap:anywhere;}
.sigil-image-source-review li input {inline-size:1.1rem;block-size:1.1rem;flex:none;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-image-source-review li small {color:var(--sigil-color-muted,#475569);}
.sigil-image-source-review li:has(>button) {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px;padding-inline-end:6px;}
.sigil-image-source-review li>button {font-size:.875em;}
.sigil-image-source-frame {display:grid;gap:6px;}
.sigil-image-source-frame h3 {margin:0;font-size:1rem;overflow-wrap:anywhere;}
.sigil-image-source-frame>p,.sigil-image-source-crops figcaption span {font-size:.9em;color:var(--sigil-color-muted,#475569);}
.sigil-image-source-crops {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-image-source-crops figure {min-width:0;}
.sigil-image-source-crop-stage {height:clamp(108px,23dvh,210px);display:grid;place-items:center;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:5px;background:var(--sigil-color-bg,#f1f5f9);}
.sigil-image-source-crop-surface {position:relative;overflow:hidden;}
.sigil-image-source-crop-surface img {position:absolute;inset:0 auto auto 0;max-width:none;max-height:none;transform-origin:top left;}
.sigil-image-source-crops figcaption {display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px;padding-block-start:4px;}
.sigil-image-source-focus {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:0 8px;
  margin-block-start:8px;padding:8px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-focus>div {grid-column:1/-1;display:flex;justify-content:space-between;gap:6px;}
.sigil-image-source-focus>div span {font-variant-numeric:tabular-nums;color:var(--sigil-color-muted,#475569);}
.sigil-image-source-focus input {inline-size:100%;min-block-size:44px;margin:0;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-image-source-focus p {grid-column:1/-1;}
@media (max-width:480px) {
  .sigil-image-source-review ol {max-height:none;overflow:visible;}
  .sigil-image-source-crop-stage {height:clamp(96px,34vw,160px);}
}
.sigil-image-source-review [hidden] {display:none;}
`

export function openImageSourceReview(options: {
  trigger: HTMLElement
  i18n?: I18n
  replacement: AssetItem
  backTo?: 'url'
  review: ImageSourceReview
}): { close(): void } {
  const { trigger, i18n, replacement, review } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-image-source-review'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-image-source-review-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const head = doc.createElement('header')
  const allIds = review.rows.filter((row) => row.targets.length).map((row) => row.componentId)
  const selected = new Set(allIds)
  const staged = new Map<string, FocusPoint>()
  const pageSize = 16
  let start = 0
  let closed = false
  let failed = false

  function t(key: keyof typeof labels): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'media.replace_source_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function button(action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.addEventListener('click', action)
    return control
  }
  const back = button(close)
  head.append(title, back)
  const pair = doc.createElement('div')
  pair.className = 'sigil-image-source-pair'
  const photos = [review.current, replacement].map((item) => {
    const figure = doc.createElement('figure')
    const image = doc.createElement('img')
    image.alt = ''
    image.src = item.thumbUrl ?? item.url
    const caption = doc.createElement('figcaption')
    figure.append(image, caption)
    pair.append(figure)
    return caption
  })
  const canvasComparison = review.readFrame
    ? createImageSourceCropPreview(doc, replacement.url)
    : undefined
  const framePanel = doc.createElement('section')
  framePanel.className = 'sigil-image-source-frame'
  framePanel.hidden = true
  const frameHead = doc.createElement('header')
  const frameTitle = doc.createElement('h3')
  frameTitle.id = title.id + '-frame'
  framePanel.setAttribute('aria-labelledby', frameTitle.id)
  const closeFrame = button(closeComparison)
  frameHead.append(frameTitle, closeFrame)
  const dimensions = doc.createElement('p')
  framePanel.append(frameHead, dimensions)
  if (canvasComparison) framePanel.append(canvasComparison.el)
  const frameButtons = new Map<string, HTMLButtonElement>()
  let shownFrame: { id: string; name: string; frame: CanvasImageFrame } | undefined
  const search = doc.createElement('input')
  search.type = 'search'
  const list = doc.createElement('ol')
  list.setAttribute('role', 'list')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const nav = doc.createElement('nav')
  const all = button(() => {
    const shouldSelect = selected.size !== allIds.length
    selected.clear()
    if (shouldSelect) allIds.forEach((id) => selected.add(id))
    render()
  })
  const previous = button(() => {
    start -= pageSize
    render()
    if (previous.disabled) search.focus()
  })
  const next = button(() => {
    start += pageSize
    render()
    if (next.disabled) search.focus()
  })
  nav.append(previous, next)
  const footer = doc.createElement('footer')
  const apply = button(() => {
    if (closed || failed || !selected.size) return
    if (review.apply(selected, new Map([...staged].filter(([id]) => selected.has(id))))) close()
    else {
      failed = true
      counts()
    }
  })
  apply.dataset.apply = ''
  footer.append(all, apply)
  const body = doc.createElement('div')
  body.className = 'sigil-image-source-review-body'
  body.append(pair, framePanel, search, status, list, nav)
  dialog.append(style, head, body, footer)

  function closeComparison() {
    if (!shownFrame) return
    const previous = frameButtons.get(shownFrame.id) ?? search
    shownFrame = undefined
    canvasComparison?.clear()
    framePanel.hidden = true
    pair.hidden = false
    previous.focus()
  }

  function nameComparison() {
    if (!shownFrame) return
    frameTitle.textContent = t('compare_frame') + ' · ' + shownFrame.name
    const { width, height } = shownFrame.frame.frame
    dimensions.textContent = t('frame')
      .replace('{width}', String(Math.round(width)))
      .replace('{height}', String(Math.round(height)))
  }

  function compare(row: ImageSourceReplacementRow, name: string) {
    if (closed || !canvasComparison) return
    const frame = review.readFrame?.(row)
    if (!frame) {
      status.textContent = t('frame_unavailable')
      return
    }
    shownFrame = { id: row.componentId, name, frame }
    nameComparison()
    pair.hidden = true
    framePanel.hidden = false
    const focus = review.focus
    canvasComparison.show(
      frame,
      focus && frame.element.style.getPropertyPriority('object-position') !== 'important'
        ? {
            point: staged.get(row.componentId),
            change(point) {
              if (point && !focus.accepts(point)) return false
              if (point) staged.set(row.componentId, point)
              else staged.delete(row.componentId)
              counts()
              return true
            },
          }
        : undefined,
    )
    closeFrame.focus()
  }

  function counts() {
    apply.disabled = !selected.size || failed
    apply.textContent = t('apply').replace('{count}', String(selected.size))
    all.textContent = t(selected.size === allIds.length ? 'clear' : 'all')
    let message = failed ? t('changed') : t('count').replace('{count}', String(selected.size))
    let focusCount = 0
    for (const id of staged.keys()) if (selected.has(id)) focusCount++
    if (focusCount && !failed)
      message += ' · ' + t('focus_count').replace('{count}', String(focusCount))
    if (status.textContent !== message) status.textContent = message
  }
  function normalized(value: string): string {
    return value.normalize('NFKC').toLowerCase()
  }
  function render() {
    const query = normalized(search.value).trim().split(/\s+/u).filter(Boolean)
    const matching = review.rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const text = normalized([row.label, row.path, row.alt, t(row.variant)].join(' '))
        return query.every((term) => text.includes(term))
      })
    if (start >= matching.length) start = 0
    frameButtons.clear()
    list.replaceChildren(
      ...matching.slice(start, start + pageSize).map(({ row, index }) => {
        const item = doc.createElement('li')
        const label = doc.createElement('label')
        const input = doc.createElement('input')
        input.type = 'checkbox'
        input.value = row.componentId
        input.checked = selected.has(row.componentId)
        input.disabled = !row.targets.length
        const text = doc.createElement('span')
        const name = doc.createElement('strong')
        name.textContent =
          row.label || row.alt || t('location').replace('{index}', String(index + 1))
        const detail = doc.createElement('small')
        detail.textContent = [row.path, t(row.variant), row.unavailable && t(row.unavailable)]
          .filter(Boolean)
          .join(' · ')
        text.append(name, detail)
        label.append(input, text)
        item.append(label)
        if (row.targets.length && review.readFrame?.(row)) {
          const subject = [name.textContent, row.path].filter(Boolean).join(' · ')
          const inspect = button(() => compare(row, subject))
          inspect.textContent = t('compare_frame')
          inspect.setAttribute('aria-description', subject)
          frameButtons.set(row.componentId, inspect)
          item.append(inspect)
        }
        return item
      }),
    )
    list.scrollTop = 0
    previous.disabled = start === 0
    next.disabled = start + pageSize >= matching.length
    list.hidden = !matching.length
    nav.hidden = matching.length <= pageSize
    counts()
    if (!matching.length && !failed) status.textContent = t('empty') + ' ' + status.textContent
  }
  function translate() {
    title.textContent = t('title')
    back.textContent = t(options.backTo === 'url' ? 'back_to_url' : 'back')
    search.placeholder = t('search')
    search.setAttribute('aria-label', search.placeholder)
    photos[0]!.textContent = [t('current'), review.current.name].filter(Boolean).join(' · ')
    photos[1]!.textContent = [t('replacement'), replacement.name].filter(Boolean).join(' · ')
    previous.textContent = t('previous')
    next.textContent = t('next')
    closeFrame.textContent = t('close_frame')
    canvasComparison?.translate({
      current: t('current'),
      replacement: t('replacement'),
      loading: t('loading_photo'),
      unavailable: t('unavailable_photo'),
      horizontal: t('focus_horizontal'),
      vertical: t('focus_vertical'),
      device: review.focus ? t(`focus_${review.focus.device}`) : '',
      reset: t('focus_reset'),
      rejected: t('focus_rejected'),
    })
    nameComparison()
    render()
  }
  list.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement
    if (input.type !== 'checkbox' || input.disabled) return
    if (input.checked) selected.add(input.value)
    else selected.delete(input.value)
    counts()
  })
  function searchChanged() {
    start = 0
    render()
  }
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) searchChanged()
  })
  search.addEventListener('compositionend', searchChanged)
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || event.key === 'Escape') event.stopPropagation()
    if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      if (shownFrame) closeComparison()
      else close()
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (shownFrame) closeComparison()
    else close()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function close(): void {
    if (closed) return
    closed = true
    stopLocale()
    canvasComparison?.destroy()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  doc.body.append(dialog)
  translate()
  dialog.showModal()
  search.focus()
  return { close }
}
