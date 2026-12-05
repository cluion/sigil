import type { AssetItem, I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { MediaPreviewResult } from './media-results.js'
import { createMediaUsageList } from './media-usage-list.js'
import type { PreparePageImageLocation } from './page-images.js'
import { openImageSourceReview, type ImageSourceReview } from './image-source-replacement-dialog.js'

interface MediaPreviewOptions {
  doc: Document
  i18n?: I18n
  currentUrl?: string
  preparePageImageLocation?: PreparePageImageLocation
  prepareSourceReview?: (item: AssetItem) => ImageSourceReview | undefined
  pickLabel?: () => string | undefined
  onStep(delta: -1 | 1): void
  onBack(): void
  onPick(item: AssetItem): void
}

const captions = {
  back: ['返回搜尋結果', 'Back to results'],
  previous: ['上一張', 'Previous image'],
  next: ['下一張', 'Next image'],
  position: ['第 {n} 張，共 {total} 張', 'Image {n} of {total}'],
  compare: ['與使用中的圖片比較', 'Compare with current image'],
  current_photo: ['使用中的圖片', 'Current image'],
  candidate_photo: ['正在檢視的圖片', 'Preview image'],
  actual_size: ['原始大小', 'Actual size'],
  fit: ['符合視窗', 'Fit to view'],
  use_image: ['使用這張圖片', 'Use image'],
  loading_image: ['正在載入圖片…', 'Loading image…'],
  original_failed: ['無法載入原圖。', 'Could not load the full image.'],
  retry_image: ['重新載入原圖', 'Retry full image'],
  page_uses: ['本頁使用 {count} 次', 'Uses on this page: {count}'],
  view_usage: ['查看 {count} 個使用位置', 'View {count} image locations'],
  back_to_photo: ['返回大圖', 'Back to image'],
  replace_matching: ['批次替換相同圖源', 'Replace matching image sources'],
  rejected_url: [
    '此網站無法儲存這個圖片網址，請更換網址。',
    'This site cannot save that image URL. Use a different address.',
  ],
} as const

const css = `
.sigil-media-preview {--mp-fg:var(--sigil-color-text,#172033);--mp-muted:var(--sigil-color-muted,#475569);--mp-edge:var(--sigil-color-border-strong,#94a3b8);--mp-rule:var(--sigil-color-border,#d3dae6);--mp-paper:var(--sigil-color-surface,#fff);--mp-well:var(--sigil-color-surface-2,#f1f4f8);--mp-accent:var(--sigil-color-accent,#4f46e5);--mp-on:#fff;display:grid;gap:10px;min-width:0;color:var(--mp-fg);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-theme-dark .sigil-media-preview {--mp-fg:var(--sigil-color-text,#f1f5f9);--mp-muted:var(--sigil-color-muted,#cbd5e1);--mp-edge:var(--sigil-color-border-strong,#64748b);--mp-rule:var(--sigil-color-border,#475569);--mp-paper:var(--sigil-color-surface,#1e293b);--mp-well:var(--sigil-color-surface-2,#111827);--mp-accent:var(--sigil-color-accent,#a5b4fc);--mp-on:#101827;}
.sigil-media-preview[hidden],.sigil-media-preview [hidden] {display:none;}
.sigil-media-preview header,.sigil-media-preview footer {display:flex;flex-wrap:wrap;align-items:center;gap:6px;}
.sigil-media-preview header {justify-content:space-between;}
.sigil-media-preview .sigil-media-preview-paging {display:flex;align-items:center;gap:4px;}
.sigil-media-preview button {box-sizing:border-box;min-block-size:44px;min-inline-size:44px;max-inline-size:100%;padding:6px 10px;border:1px solid var(--mp-edge);border-radius:6px;background:var(--mp-paper);color:var(--mp-fg);font:inherit;cursor:pointer;}
.sigil-media-preview button:disabled {opacity:.55;cursor:default;}
.sigil-media-preview :is(button,[tabindex]):focus-visible {outline:2px solid var(--sigil-color-focus,var(--mp-accent));outline-offset:-2px;}
.sigil-media-preview :is([data-media-preview-action=next],[data-media-preview-action=previous]) {padding:2px;font-size:1.65rem;line-height:1;}
.sigil-media-preview h4,.sigil-media-preview figure,.sigil-media-preview p {margin:0;}
.sigil-media-preview h4 {font-size:1rem;overflow-wrap:anywhere;}
.sigil-media-preview-overview {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-media-preview-overview > div {flex:1 1 10rem;min-width:0;}
.sigil-media-usage {display:grid;gap:8px;min-width:0;}
.sigil-media-usage input {box-sizing:border-box;min-height:44px;width:100%;padding:6px 10px;border:1px solid var(--mp-edge);
  border-radius:6px;background:var(--mp-paper);color:var(--mp-fg);font:inherit;font-size:max(1em,16px);}
.sigil-media-usage input::placeholder {color:var(--mp-muted);opacity:1;}
.sigil-media-usage [role=status] {color:var(--mp-muted);font-variant-numeric:tabular-nums;}
.sigil-media-usage ol {list-style:none;padding:0;margin:0;max-block-size:min(48dvh,360px);overflow:auto;
  overscroll-behavior:contain;border:1px solid var(--mp-rule);border-radius:6px;background:var(--mp-paper);}
.sigil-media-usage li {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,auto);align-items:baseline;gap:2px 8px;padding:8px 10px;overflow-wrap:anywhere;}
.sigil-media-usage li + li {border-block-start:1px solid var(--mp-rule);}
.sigil-media-usage li p {grid-column:1/-1;color:var(--mp-muted);}
.sigil-media-usage li button {grid-column:1/-1;justify-self:start;margin-block-start:5px;}
.sigil-media-usage-variant {max-inline-size:11em;color:var(--mp-muted);font-size:.875em;text-align:end;}
.sigil-media-usage-pages {display:flex;justify-content:flex-end;gap:8px;}
.sigil-media-preview-info,.sigil-media-preview-count,.sigil-media-preview figcaption {color:var(--mp-muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
.sigil-media-preview-photos {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;}
.sigil-media-preview[data-comparing] .sigil-media-preview-photos {grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-media-preview figure {display:grid;align-content:start;gap:4px;min-width:0;}
.sigil-media-preview .sigil-media-preview-stage {position:relative;display:block;height:clamp(100px,36dvh,330px);overflow:hidden;background:var(--mp-well);border:1px solid var(--mp-rule);border-radius:6px;box-sizing:border-box;}
.sigil-media-preview .sigil-media-preview-feedback:not([hidden]) {position:absolute;inset:0;display:grid;align-content:center;justify-items:center;gap:6px;text-align:center;padding:6px;}
.sigil-media-preview .sigil-media-preview-stage img {display:block;width:100%;height:100%;object-fit:contain;}
.sigil-media-preview [data-actual-size] {overflow:auto;overscroll-behavior:contain;}
.sigil-media-preview [data-actual-size] img {width:auto;height:auto;max-width:none;max-height:none;}
.sigil-media-preview figcaption {display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;}
.sigil-media-preview figcaption strong {color:var(--mp-fg);}
.sigil-media-preview footer {justify-content:flex-end;}
.sigil-media-preview button[aria-pressed=true] {border-color:var(--mp-accent);background:var(--sigil-color-accent-soft,var(--mp-well));}
.sigil-media-preview button[data-media-preview-action=pick] {margin-inline-start:auto;color:var(--mp-on);background:var(--mp-accent);border-color:transparent;font-weight:650;}
@media(max-width:480px) {
  .sigil-media-preview header {gap:4px;}
  .sigil-media-preview button[data-media-preview-action=back] {padding-inline:6px;}
  .sigil-media-preview .sigil-media-preview-paging {gap:2px;}
  .sigil-media-preview[data-comparing] .sigil-media-preview-photos {grid-template-columns:minmax(0,1fr);}
  .sigil-media-preview[data-comparing] .sigil-media-preview-stage {height:clamp(88px,21dvh,165px);}
  .sigil-media-preview[data-comparing] footer {display:grid;grid-template-columns:minmax(0,1fr) auto;}
}
`

export function createMediaPreview(opts: MediaPreviewOptions) {
  const { doc } = opts
  const events = new AbortController()
  const { signal } = events
  let result: MediaPreviewResult | undefined
  let compare = false
  let zoom = false
  let rejected = false
  let sourceReview: ReturnType<typeof openImageSourceReview> | undefined
  const t = (key: keyof typeof captions) => {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'media.' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const el = doc.createElement('section')
  el.className = 'sigil-media-preview'
  el.dataset.mediaPreview = ''
  el.hidden = true
  const style = doc.createElement('style')
  style.textContent = css
  function button(action: string, click: () => void) {
    const b = doc.createElement('button')
    b.type = 'button'
    b.dataset.mediaPreviewAction = action
    b.addEventListener(
      'click',
      () => {
        if (result) click()
      },
      { signal },
    )
    return b
  }
  const head = doc.createElement('header')
  const back = button('back', opts.onBack)
  const paging = doc.createElement('div')
  paging.className = 'sigil-media-preview-paging'
  const previous = button('previous', () => step(-1))
  const next = button('next', () => step(1))
  previous.textContent = '‹'
  next.textContent = '›'
  const count = doc.createElement('span')
  count.className = 'sigil-media-preview-count'
  paging.append(previous, count, next)
  head.append(back, paging)
  const summary = doc.createElement('div')
  summary.setAttribute('aria-live', 'polite')
  summary.setAttribute('aria-atomic', 'true')
  const name = doc.createElement('h4')
  const info = doc.createElement('p')
  info.className = 'sigil-media-preview-info'
  summary.append(name, info)
  const usage = createMediaUsageList(
    doc,
    opts.i18n,
    signal,
    (location) => result && opts.preparePageImageLocation?.(location, result.item.url),
  )
  const usageButton = button('usage', () => {
    showUsage(usage.el.hidden)
    usageButton.focus({ preventScroll: true })
  })
  usageButton.setAttribute('aria-controls', usage.el.id)
  const overview = doc.createElement('div')
  overview.className = 'sigil-media-preview-overview'
  overview.append(summary, usageButton)
  const photos = doc.createElement('div')
  photos.className = 'sigil-media-preview-photos'
  function photo(kind: 'candidate' | 'current') {
    const figure = doc.createElement('figure')
    figure.dataset.mediaPreviewPhoto = kind
    const stage = doc.createElement('div')
    stage.className = 'sigil-media-preview-stage'
    const caption = doc.createElement('figcaption')
    const label = doc.createElement('strong')
    const status = doc.createElement('span')
    const feedback = doc.createElement('div')
    feedback.className = 'sigil-media-preview-feedback'
    const message = doc.createElement('span')
    message.setAttribute('role', 'status')
    const retry = button('retry', () => {
      if (!url) return
      back.focus({ preventScroll: true })
      load(url, description)
    })
    feedback.append(message, retry)
    stage.append(feedback)
    caption.append(label, status)
    figure.append(stage, caption)
    let url: string | undefined
    let description = ''
    let state: 'loading' | 'failed' | 'ready' = 'loading'
    let active: HTMLImageElement | undefined
    function clear() {
      if (active) {
        active.onload = active.onerror = null
        active.removeAttribute('src')
        active.remove()
      }
      active = undefined
      url = undefined
      state = 'loading'
      description = ''
      stage.scrollLeft = stage.scrollTop = 0
    }
    function load(src: string, alt: string) {
      clear()
      url = src
      description = alt
      const img = doc.createElement('img')
      img.alt = alt
      active = img
      function finish(loaded: boolean) {
        if (active !== img || !result || signal.aborted) return
        img.onload = img.onerror = null
        state = loaded && img.naturalWidth > 0 && img.naturalHeight > 0 ? 'ready' : 'failed'
        if (state === 'failed') img.remove()
        refreshLocale()
      }
      img.onload = () => finish(true)
      img.onerror = () => finish(false)
      stage.prepend(img)
      if (src) img.src = src
      else finish(false)
      refreshLocale()
    }
    function update(comparing: boolean) {
      label.textContent = t(kind === 'candidate' ? 'candidate_photo' : 'current_photo')
      if (active && kind === 'current') active.alt = label.textContent
      label.hidden = !comparing
      status.textContent =
        state === 'ready' && active
          ? active.naturalWidth + ' × ' + active.naturalHeight + ' px'
          : ''
      feedback.hidden = state === 'ready'
      message.textContent = feedback.hidden
        ? ''
        : t(state === 'failed' ? 'original_failed' : 'loading_image')
      retry.textContent = t('retry_image')
      retry.hidden = state !== 'failed'
      stage.setAttribute('aria-busy', String(state === 'loading'))
    }
    return {
      figure,
      stage,
      clear,
      load,
      update,
      get url() {
        return url
      },
      get ready() {
        return state === 'ready'
      },
    }
  }
  const current = photo('current')
  const candidate = photo('candidate')
  photos.append(current.figure, candidate.figure)
  const footer = doc.createElement('footer')
  const comparison = button('compare', () => {
    compare = !compare
    zoom = false
    refreshComparison()
  })
  const actual = button('zoom', () => {
    if (!candidate.ready || !current.figure.hidden) return
    zoom = !zoom
    refreshLocale()
    if (zoom) candidate.stage.focus({ preventScroll: true })
  })
  const pick = button('pick', () => {
    if (result && candidate.ready && !rejected) opts.onPick(result.item)
  })
  const batch = button('replace-matching', () => {
    if (!result || !candidate.ready || rejected) return
    const review = opts.prepareSourceReview?.(result.item)
    if (!review) return
    sourceReview?.close()
    sourceReview = openImageSourceReview({
      trigger: batch,
      i18n: opts.i18n,
      replacement: result.item,
      review,
    })
  })
  batch.setAttribute('aria-haspopup', 'dialog')
  const issue = doc.createElement('p')
  issue.setAttribute('role', 'alert')
  footer.append(comparison, actual, batch, pick)
  el.append(style, head, overview, photos, usage.el, issue, footer)
  function showUsage(open: boolean) {
    usage.el.hidden = !open
    usage.refresh()
    refreshLocale()
  }
  function refreshComparison() {
    const showCurrent = !!(
      result &&
      opts.currentUrl &&
      result.item.url !== opts.currentUrl &&
      compare
    )
    current.figure.hidden = !showCurrent
    el.toggleAttribute('data-comparing', showCurrent)
    if (showCurrent && opts.currentUrl && !current.url)
      current.load(opts.currentUrl, t('current_photo'))
    else if (!showCurrent && current.url) current.clear()
    refreshLocale()
  }
  function refreshLocale() {
    if (!result || signal.aborted) return
    back.textContent = t('back')
    previous.setAttribute('aria-label', t('previous'))
    next.setAttribute('aria-label', t('next'))
    previous.disabled = result.index === 0
    next.disabled = result.index >= result.total - 1
    count.textContent = result.index + 1 + ' / ' + result.total
    count.setAttribute(
      'aria-label',
      t('position')
        .replace('{n}', String(result.index + 1))
        .replace('{total}', String(result.total)),
    )
    name.textContent = result.item.name || result.filename || result.item.id
    const meta = []
    if (result.filename && result.filename !== name.textContent) meta.push(result.filename)
    const hasLocations = !!result.locations?.length
    const showingLocations = !usage.el.hidden
    if (result.uses !== undefined && !hasLocations)
      meta.push(t('page_uses').replace('{count}', String(result.uses)))
    info.textContent = meta.join(' · ')
    info.hidden = !meta.length
    usageButton.hidden = !hasLocations
    usageButton.setAttribute('aria-expanded', String(showingLocations))
    usageButton.textContent = showingLocations
      ? t('back_to_photo')
      : t('view_usage').replace('{count}', String(result.locations?.length ?? 0))
    photos.hidden = showingLocations
    const comparing = !current.figure.hidden
    candidate.update(comparing)
    if (comparing) current.update(true)
    comparison.textContent = t('compare')
    comparison.hidden = showingLocations || !opts.currentUrl || result.item.url === opts.currentUrl
    comparison.setAttribute('aria-pressed', String(comparing))
    actual.textContent = t(zoom ? 'fit' : 'actual_size')
    actual.hidden = showingLocations || !candidate.ready || comparing
    candidate.stage.toggleAttribute('data-actual-size', zoom)
    candidate.stage.tabIndex = zoom ? 0 : -1
    if (zoom) {
      candidate.stage.setAttribute('role', 'region')
      candidate.stage.setAttribute('aria-label', name.textContent)
    } else {
      candidate.stage.removeAttribute('tabindex')
      candidate.stage.removeAttribute('role')
      candidate.stage.removeAttribute('aria-label')
    }
    issue.textContent = rejected ? t('rejected_url') : ''
    issue.hidden = !rejected
    pick.disabled = !candidate.ready || rejected
    pick.textContent = opts.pickLabel?.() ?? t('use_image')
    batch.hidden = !opts.prepareSourceReview?.(result.item)
    batch.disabled = pick.disabled
    batch.textContent = t('replace_matching')
  }
  function step(delta: -1 | 1) {
    if (!result || result.index + delta < 0 || result.index + delta >= result.total) return
    opts.onStep(delta)
  }
  el.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return
      if (!usage.el.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          showUsage(false)
          usageButton.focus({ preventScroll: true })
        }
        return
      }
      if (zoom && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        zoom = false
        refreshLocale()
        actual.focus({ preventScroll: true })
        return
      }
      if (zoom && event.target === candidate.stage) {
        const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
        if (horizontal || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          event.stopPropagation()
          const sign = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
          const stage = candidate.stage
          if (horizontal) stage.scrollLeft += sign * Math.max(32, stage.clientWidth / 4)
          else stage.scrollTop += sign * Math.max(32, stage.clientHeight / 4)
        }
        return
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        event.stopPropagation()
        step(event.key === 'ArrowLeft' ? -1 : 1)
      }
    },
    { signal },
  )
  function hide() {
    sourceReview?.close()
    sourceReview = undefined
    result = undefined
    compare = zoom = rejected = false
    usage.set(undefined)
    current.clear()
    candidate.clear()
    el.hidden = true
  }
  return {
    el,
    focus: () => back.focus(),
    show(entry: MediaPreviewResult) {
      if (signal.aborted) return
      const focused = doc.activeElement
      const forward = !result || entry.index >= result.index
      const ownedFocus = !!focused && el.contains(focused)
      sourceReview?.close()
      sourceReview = undefined
      result = entry
      rejected = zoom = false
      usage.set(entry.locations)
      el.hidden = false
      candidate.load(entry.item.url, entry.item.name || entry.filename || entry.item.id)
      refreshComparison()
      if (
        ownedFocus &&
        (!focused.isConnected ||
          focused === candidate.stage ||
          focused.matches(':disabled') ||
          focused.closest('[hidden]'))
      ) {
        const navigation = forward ? next : previous
        ;(navigation.disabled ? back : navigation).focus({ preventScroll: true })
      }
    },
    hide,
    refreshLocale() {
      refreshLocale()
      usage.refresh()
    },
    reject() {
      if (!result) return
      const returnFocus = doc.activeElement === pick
      rejected = true
      refreshLocale()
      if (returnFocus) back.focus()
    },
    destroy() {
      events.abort()
      hide()
    },
  }
}
