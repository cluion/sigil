import { createId, type I18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import type { PreviewSection } from './preview-sections.js'

const styles = `
.sigil-page-map {
  --map-border:var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  --map-accent:var(--sigil-color-accent,var(--chrome-accent,#4f46e5));
  display:grid; gap:2px; min-inline-size:0; padding:2px 8px 6px;
  border:1px solid var(--map-border); border-radius:8px;
  color:var(--sigil-color-text,var(--chrome-text,#0f172a));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  font:13px/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-page-map-header,.sigil-page-map-controls {
  display:flex; gap:8px; align-items:center; min-inline-size:0;
}
.sigil-page-map-header strong,.sigil-page-map-header button { flex:none; }
.sigil-page-map-location {
  flex:1; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;
  color:var(--sigil-color-muted,var(--chrome-muted,#475569));
}
.sigil-page-map-progress { flex:none; font-variant-numeric:tabular-nums; }
.sigil-page-map button {
  box-sizing:border-box; min-block-size:36px; min-inline-size:0; border:1px solid var(--map-border);
  border-radius:6px; color:inherit; background:inherit; font:inherit; cursor:pointer;
}
.sigil-page-map-header button { inline-size:36px; font-size:18px; line-height:1; }
.sigil-page-map button:hover { border-color:var(--map-accent); }
.sigil-page-map .sigil-page-map-chapters {
  max-inline-size:45%; min-inline-size:36px; padding-inline:8px;
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
:is(.sigil-theme-dark,[data-theme=dark]) .sigil-page-map { color-scheme:dark; }
.sigil-page-map :is(input,button):focus-visible { outline:2px solid var(--map-accent); outline-offset:1px; }
.sigil-page-map-range { flex:1; min-inline-size:0; }
.sigil-page-map-range input { display:block; inline-size:100%; min-block-size:30px; margin:0; accent-color:var(--map-accent); }
.sigil-page-map-track {
  position:relative; block-size:7px; background:var(--map-border); border-radius:4px;
}
.sigil-page-map-mark,.sigil-page-map-viewport { position:absolute; inset-block:0; }
.sigil-page-map-mark { inline-size:2px; margin-inline-start:-1px; background:currentColor; opacity:.55; }
.sigil-page-map-viewport { background:var(--map-accent); border-radius:4px; min-inline-size:2px; }
@media (any-pointer:coarse),(max-width:560px) {
  .sigil-page-map :is(input,button) { min-block-size:44px; }
  .sigil-page-map-header button { inline-size:44px; }
  .sigil-page-map .sigil-page-map-chapters { min-inline-size:44px; }
}
@media (forced-colors:active) {
  .sigil-page-map-viewport { background:Highlight; forced-color-adjust:none; }
}
`

type Heading = {
  entry: PreviewSection
  target: HTMLElement
  laidOut: boolean
}

export function openCanvasPageMap(options: {
  mount: HTMLElement
  iframe: HTMLIFrameElement
  i18n?: I18n
  headings(doc: Document): Heading[]
  jump(doc: Document, percent: number): void
  openHeadings(doc: Document, trigger: HTMLButtonElement): void
  canReturnToPosition(doc: Document): boolean
  returnToPosition(doc: Document): boolean
  onClose(restoreFocus: boolean): void
}) {
  const { mount, iframe, i18n } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = styles
  const panel = doc.createElement('section')
  panel.className = 'sigil-page-map'
  const header = doc.createElement('div')
  header.className = 'sigil-page-map-header'
  const title = doc.createElement('strong')
  title.id = `sigil-page-map-${createId()}`
  panel.setAttribute('aria-labelledby', title.id)
  const location = doc.createElement('span')
  location.className = 'sigil-page-map-location'
  const progress = doc.createElement('span')
  progress.className = 'sigil-page-map-progress'
  progress.setAttribute('aria-hidden', 'true')
  const returnButton = doc.createElement('button')
  returnButton.type = 'button'
  returnButton.textContent = '←'
  returnButton.hidden = true
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  closeButton.textContent = '×'
  header.append(title, location, progress, returnButton, closeButton)

  const controls = doc.createElement('div')
  controls.className = 'sigil-page-map-controls'
  const range = doc.createElement('div')
  range.className = 'sigil-page-map-range'
  const track = doc.createElement('div')
  track.className = 'sigil-page-map-track'
  track.setAttribute('aria-hidden', 'true')
  const visible = doc.createElement('span')
  visible.className = 'sigil-page-map-viewport'
  const slider = doc.createElement('input')
  slider.type = 'range'
  slider.min = '0'
  slider.max = '100'
  slider.defaultValue = '0'
  range.append(track, slider)
  const chapters = doc.createElement('button')
  chapters.type = 'button'
  chapters.className = 'sigil-page-map-chapters'
  chapters.setAttribute('aria-haspopup', 'dialog')
  controls.append(range, chapters)
  panel.append(header, controls)
  mount.append(style, panel)

  const tr = (key: string, fallback: string) => uiText(i18n, `page_map.${key}`, fallback)
  let frameDoc: Document | null = null
  let frameWindow: Window | null = null
  let sections: { entry: PreviewSection; top: number }[] = []
  let frameHeight = 0
  let pageHeight = 0
  let distance = 0
  let requested: number | undefined
  let pending: number | undefined
  let geometryDirty = true
  let closed = false

  function updatePosition() {
    const scrollY = frameWindow?.scrollY ?? 0
    const top = Math.max(0, Math.min(distance, scrollY))
    const percent = distance ? Math.round((top / distance) * 100) : 0
    visible.style.insetInlineStart = `${pageHeight ? (top / pageHeight) * 100 : 0}%`
    const readingLine = top + Math.min(32, frameHeight / 8)
    let first = 0
    let last = sections.length
    while (first < last) {
      const middle = (first + last) >>> 1
      if (sections[middle]!.top <= readingLine) first = middle + 1
      else last = middle
    }
    const preceding = sections[first - 1]
    const next = sections[first]
    const current =
      (!preceding || preceding.top < top) && next && next.top < top + frameHeight
        ? next.entry
        : preceding?.entry
    const description = current?.title ?? tr('start', '頁首')
    if (location.textContent !== description) location.textContent = location.title = description
    const sliderValue = String(requested ?? percent)
    if (slider.value !== sliderValue) slider.value = sliderValue
    const shown = distance ? `${sliderValue}%` : tr('fits', '全頁')
    if (progress.textContent !== shown) progress.textContent = shown
    if (slider.getAttribute('aria-valuetext') !== shown)
      slider.setAttribute('aria-valuetext', shown)
    const canReturn = !!frameDoc && options.canReturnToPosition(frameDoc)
    if (!canReturn && doc.activeElement === returnButton) focusMapControl()
    returnButton.hidden = !canReturn
  }

  function readGeometry() {
    const scrolling = frameDoc?.scrollingElement
    frameHeight = scrolling?.clientHeight ?? 0
    pageHeight = scrolling?.scrollHeight ?? 0
    distance = Math.max(0, pageHeight - frameHeight)
    slider.disabled = !distance
    const entries = frameDoc ? options.headings(frameDoc) : []
    const chaptersFocused = doc.activeElement === chapters
    chapters.hidden = !entries.length
    if (chapters.hidden && chaptersFocused) focusMapControl()
    const scrollTop = frameWindow?.scrollY ?? 0
    sections = []
    for (const { entry, target, laidOut } of entries) {
      if (laidOut) sections.push({ entry, top: target.getBoundingClientRect().top + scrollTop })
    }
    sections.sort((first, second) => first.top - second.top)

    const marks = new Set(
      sections.flatMap(({ top }) =>
        pageHeight && top > 0 && top < pageHeight ? [Math.round((100 * top) / pageHeight)] : [],
      ),
    )
    track.replaceChildren(
      ...Array.from(marks, (point) => {
        const mark = doc.createElement('span')
        mark.className = 'sigil-page-map-mark'
        mark.style.insetInlineStart = `${point}%`
        return mark
      }),
      visible,
    )
    visible.style.inlineSize = `${pageHeight ? Math.min(100, (100 * frameHeight) / pageHeight) : 100}%`
  }

  function schedule() {
    if (closed || pending !== undefined) return
    pending = win.requestAnimationFrame(() => {
      pending = undefined
      if (geometryDirty) {
        geometryDirty = false
        readGeometry()
      }
      updatePosition()
    })
  }

  function refresh() {
    geometryDirty = true
    schedule()
  }

  const observer = new ResizeObserver(refresh)
  function detachFrame() {
    observer.disconnect()
    frameWindow?.removeEventListener('scroll', schedule)
    frameDoc?.removeEventListener('toggle', refresh, true)
  }
  function bind() {
    detachFrame()
    frameDoc = iframe.contentDocument
    frameWindow = frameDoc?.defaultView ?? null
    frameWindow?.addEventListener('scroll', schedule, { passive: true })
    frameDoc?.addEventListener('toggle', refresh, true)
    observer.observe(iframe)
    if (frameDoc?.body) observer.observe(frameDoc.body)
    refresh()
  }

  function translate() {
    title.textContent = tr('title', '頁面地圖')
    slider.setAttribute('aria-label', tr('scroll', '捲動頁面'))
    chapters.textContent = tr('sections', '章節')
    chapters.title = tr('chapters', '搜尋地圖章節')
    chapters.setAttribute('aria-label', chapters.title)
    returnButton.title = tr('return_to_position', '返回跳轉前的位置')
    returnButton.setAttribute('aria-label', returnButton.title)
    closeButton.title = tr('close', '關閉頁面地圖')
    closeButton.setAttribute('aria-label', closeButton.title)
    refresh()
  }

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    if (pending !== undefined) win.cancelAnimationFrame(pending)
    detachFrame()
    stopLocale()
    panel.remove()
    style.remove()
    options.onClose(restoreFocus)
  }

  slider.addEventListener('input', () => {
    requested = slider.valueAsNumber
    updatePosition()
  })
  function clearRequest() {
    requested = undefined
    schedule()
  }
  slider.addEventListener('change', () => {
    if (frameDoc) options.jump(frameDoc, slider.valueAsNumber)
    clearRequest()
  })
  slider.addEventListener('blur', clearRequest)
  slider.addEventListener('pointercancel', clearRequest)
  chapters.addEventListener('click', () => {
    if (frameDoc && !chapters.hidden) options.openHeadings(frameDoc, chapters)
  })
  returnButton.addEventListener('click', () => {
    if (frameDoc && options.returnToPosition(frameDoc)) focusMapControl()
    schedule()
  })
  closeButton.addEventListener('click', () => close())
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    close()
  })

  bind()
  translate()
  const stopLocale = subscribeLocale(i18n, translate)
  readGeometry()
  updatePosition()
  geometryDirty = false
  function focusMapControl() {
    const firstAction = slider.disabled ? (chapters.hidden ? closeButton : chapters) : slider
    firstAction.focus({ preventScroll: true })
  }
  focusMapControl()
  return { bind, refresh, close }
}
