import { createId, type I18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { watchDrag } from './pointer-drag.js'
import type { PreviewSection, PreviewSectionSearchResult } from './preview-sections.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const styles = `
.sigil-page-map {
  --map-border:var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  --map-accent:var(--sigil-color-accent,var(--chrome-accent,#4f46e5));
  display:grid; gap:2px; min-inline-size:0; padding:2px 8px 6px;
  container:sigil-page-map / inline-size;
  border:1px solid var(--map-border); border-radius:8px;
  color:var(--sigil-color-text,var(--chrome-text,#0f172a));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  font:13px/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-page-map-header,.sigil-page-map-controls {
  display:flex; gap:8px; align-items:center; min-inline-size:0;
}
.sigil-page-map-header strong,.sigil-page-map-header button { flex:none; }
.sigil-page-map-progress { flex:none; font-variant-numeric:tabular-nums; }
.sigil-page-map button {
  box-sizing:border-box; min-block-size:36px; min-inline-size:0; border:1px solid var(--map-border);
  border-radius:6px; color:inherit; background:inherit; font:inherit; cursor:pointer;
}
.sigil-page-map-header button { inline-size:36px; font-size:18px; line-height:1; }
.sigil-page-map button.sigil-page-map-location {
  flex:1; inline-size:auto; padding-inline:4px; text-align:start; border-color:transparent;
  overflow:hidden; white-space:nowrap; text-overflow:ellipsis;
  color:var(--sigil-color-muted,var(--chrome-muted,#475569)); font:inherit;
}
.sigil-page-map .sigil-page-map-location:enabled {
  color:var(--map-accent); text-decoration:underline; text-underline-offset:3px;
}
.sigil-page-map .sigil-page-map-location:disabled { cursor:default; }
.sigil-page-map[data-scrubbing] .sigil-page-map-location { color:var(--map-accent); font-weight:600; }
.sigil-page-map button:hover { border-color:var(--map-accent); }
.sigil-page-map-steps { display:flex; flex:none; gap:4px; }
.sigil-page-map-steps[hidden] { display:none; }
.sigil-page-map-steps button { inline-size:36px; font-size:18px; line-height:1; }
.sigil-page-map button[aria-disabled=true] {
  color:var(--sigil-color-muted,var(--chrome-muted,#475569)); opacity:.65; cursor:default;
  border-color:var(--map-border);
}
.sigil-page-map .sigil-page-map-chapters {
  max-inline-size:45%; min-inline-size:36px; padding-inline:8px;
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
.sigil-page-map :is(.sigil-page-map-history,.sigil-page-map-bookmarks,.sigil-page-map-text) {
  flex:none; padding-inline:8px;
}
.sigil-page-map .sigil-page-map-text[hidden] { display:none; }
:is(.sigil-theme-dark,[data-theme=dark]) .sigil-page-map { color-scheme:dark; }
.sigil-page-map :is(input,button):focus-visible { outline:2px solid var(--map-accent); outline-offset:1px; }
.sigil-page-map-range-row {
  display:flex; align-items:end; flex:1; min-inline-size:0; gap:4px;
}
.sigil-page-map-range { flex:1; min-inline-size:0; }
.sigil-page-map-text { white-space:nowrap; }
.sigil-page-map-range input { display:block; inline-size:100%; min-block-size:30px; margin:0; accent-color:var(--map-accent); touch-action:none; }
.sigil-page-map-track {
  position:relative; block-size:7px; background:var(--map-border); border-radius:4px;
}
.sigil-page-map-mark,.sigil-page-map-viewport,.sigil-page-map-destination { position:absolute; inset-block:0; }
.sigil-page-map-mark { inline-size:2px; margin-inline-start:-1px; background:currentColor; opacity:.55; }
.sigil-page-map-viewport { background:var(--map-accent); border-radius:4px; min-inline-size:2px; }
.sigil-page-map-destination {
  inset-block:-2px; box-sizing:border-box; border:2px solid var(--map-accent);
  border-radius:4px; background:color-mix(in srgb,var(--map-accent) 18%,transparent);
}
@media (any-pointer:coarse),(max-width:560px) {
  .sigil-page-map :is(input,button) { min-block-size:44px; }
  .sigil-page-map-header button,.sigil-page-map-steps button { inline-size:44px; }
  .sigil-page-map :is(.sigil-page-map-chapters,.sigil-page-map-history,.sigil-page-map-bookmarks,.sigil-page-map-text) {
    min-inline-size:44px;
  }
}
@container sigil-page-map (max-width:340px) {
  .sigil-page-map-controls:has(.sigil-page-map-bookmarks:not([hidden])) {
    flex-wrap:wrap; gap:4px;
  }
  .sigil-page-map-controls:has(.sigil-page-map-bookmarks:not([hidden])) .sigil-page-map-range-row {
    flex:1 0 100%;
  }
  .sigil-page-map-controls:has(.sigil-page-map-bookmarks:not([hidden])) > button {
    flex:1 1 auto; min-inline-size:44px; max-inline-size:100%; padding-inline:3px;
    font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
  }
}
@media (max-width:380px) {
  .sigil-page-map[data-two-directions] .sigil-page-map-header strong {
    position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%);
  }
}
@media (forced-colors:active) {
  .sigil-page-map-viewport { background:Highlight; forced-color-adjust:none; }
  .sigil-page-map-destination { border-color:Highlight; }
}
`

type Heading = {
  entry: PreviewSection
  target: HTMLElement
  laidOut: boolean
}

export type PageMapDirection = 'back' | 'forward'

export function openCanvasPageMap(options: {
  mount: HTMLElement
  iframe: HTMLIFrameElement
  i18n?: I18n
  headings(doc: Document): Heading[]
  jump(doc: Document, percent: number, fromId?: string): void
  jumpToSection(
    doc: Document,
    entry: Pick<PreviewSectionSearchResult, 'id' | 'anchor'>,
    fromId?: string,
  ): boolean
  openHeadings(
    doc: Document,
    trigger: HTMLButtonElement,
    view: { fromId?: string; showHistory?: boolean },
  ): void
  showBookmarks(): boolean
  openBookmarks(doc: Document, trigger: HTMLButtonElement, fromId?: string): void
  canSearchChapter?(): boolean
  searchChapter?(doc: Document, id: string, trigger: HTMLButtonElement): void
  canVisitPosition(doc: Document, direction: PageMapDirection): boolean
  visitPosition(doc: Document, direction: PageMapDirection, fromId?: string): string | null | false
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
  const location = doc.createElement('button')
  location.type = 'button'
  location.className = 'sigil-page-map-location'
  const progress = doc.createElement('span')
  progress.className = 'sigil-page-map-progress'
  progress.setAttribute('aria-hidden', 'true')
  const returnButton = doc.createElement('button')
  returnButton.type = 'button'
  returnButton.textContent = '←'
  returnButton.hidden = true
  const forwardButton = doc.createElement('button')
  forwardButton.type = 'button'
  forwardButton.textContent = '→'
  forwardButton.hidden = true
  const positionButtons = { back: returnButton, forward: forwardButton }
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  closeButton.textContent = '×'
  header.append(title, location, progress, returnButton, forwardButton, closeButton)

  const controls = doc.createElement('div')
  controls.className = 'sigil-page-map-controls'
  const range = doc.createElement('div')
  range.className = 'sigil-page-map-range'
  const track = doc.createElement('div')
  track.className = 'sigil-page-map-track'
  track.setAttribute('aria-hidden', 'true')
  const visible = doc.createElement('span')
  visible.className = 'sigil-page-map-viewport'
  const destination = doc.createElement('span')
  destination.className = 'sigil-page-map-destination'
  destination.hidden = true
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
  const steps = doc.createElement('div')
  steps.className = 'sigil-page-map-steps'
  const previousChapter = doc.createElement('button')
  previousChapter.type = 'button'
  previousChapter.textContent = '‹'
  const nextChapter = doc.createElement('button')
  nextChapter.type = 'button'
  nextChapter.textContent = '›'
  steps.append(previousChapter, nextChapter)
  const historyButton = doc.createElement('button')
  historyButton.type = 'button'
  historyButton.className = 'sigil-page-map-history'
  historyButton.setAttribute('aria-haspopup', 'dialog')
  historyButton.hidden = true
  const bookmarks = doc.createElement('button')
  bookmarks.type = 'button'
  bookmarks.className = 'sigil-page-map-bookmarks'
  bookmarks.setAttribute('aria-haspopup', 'dialog')
  bookmarks.hidden = true
  const textSearch = doc.createElement('button')
  textSearch.type = 'button'
  textSearch.className = 'sigil-page-map-text'
  textSearch.setAttribute('aria-haspopup', 'dialog')
  textSearch.hidden = true
  const rangeRow = doc.createElement('div')
  rangeRow.className = 'sigil-page-map-range-row'
  rangeRow.append(range, textSearch)
  controls.append(rangeRow, steps, chapters, bookmarks, historyButton)
  panel.append(header, controls)
  mount.append(style, panel)

  const tr = (key: string, fallback: string) => uiText(i18n, `page_map.${key}`, fallback)
  let frameDoc: Document | null = null
  let frameWindow: Window | null = null
  let chapterOrder: PreviewSection[] = []
  let chapterIndexes = new Map<string, number>()
  let sections: { index: number; top: number }[] = []
  let visited: { id: string; scrollY: number } | undefined
  let currentChapter: PreviewSection | undefined
  let adjacent: { previous?: PreviewSection; next?: PreviewSection } = {}
  let frameHeight = 0
  let pageHeight = 0
  let distance = 0
  let requested: number | undefined
  let scrub: { id: number; unwatch(): void } | undefined
  let pending: number | undefined
  let geometryDirty = true
  let closed = false

  function currentVisit() {
    if (visited && Math.abs(visited.scrollY - (frameWindow?.scrollY ?? 0)) >= 1) visited = undefined
    return visited?.id
  }

  function chapterIndexAt(top: number) {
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
    return (!preceding || preceding.top < top) && next && next.top < top + frameHeight
      ? next.index
      : (preceding?.index ?? -1)
  }

  function updatePosition() {
    const scrollY = frameWindow?.scrollY ?? 0
    const top = Math.max(0, Math.min(distance, scrollY))
    const percent = distance ? Math.round((top / distance) * 100) : 0
    visible.style.insetInlineStart = `${pageHeight ? (top / pageHeight) * 100 : 0}%`
    const visitedId = currentVisit()
    const visitedChapter = visitedId ? chapterIndexes.get(visitedId) : undefined
    const currentIndex = visitedChapter ?? chapterIndexAt(top)
    currentChapter = chapterOrder[currentIndex]
    adjacent = { previous: chapterOrder[currentIndex - 1], next: chapterOrder[currentIndex + 1] }
    updateStep(previousChapter, tr('previous_chapter', '上一個地圖章節'), adjacent.previous)
    updateStep(nextChapter, tr('next_chapter', '下一個地圖章節'), adjacent.next)
    const proposedTop =
      requested === undefined || !distance ? undefined : (requested * distance) / 100
    const proposedChapter =
      proposedTop === undefined ? undefined : chapterOrder[chapterIndexAt(proposedTop)]
    panel.toggleAttribute('data-scrubbing', proposedTop !== undefined)
    destination.hidden = proposedTop === undefined
    if (proposedTop !== undefined)
      destination.style.insetInlineStart = `${(proposedTop / pageHeight) * 100}%`
    const description =
      proposedTop === undefined
        ? (currentChapter?.title ?? tr('start', '頁首'))
        : tr('scrub_preview', '預看 · {section}').replace(
            '{section}',
            () => proposedChapter?.title ?? tr('position', '頁面位置'),
          )
    const canLocate = proposedTop === undefined && !!currentChapter
    if (location.textContent !== description) location.textContent = description
    location.disabled = !canLocate
    if (!canLocate && doc.activeElement === location) focusMapControl()
    location.title = canLocate
      ? tr('locate_section', '定位章節 · {section}').replace('{section}', () => description)
      : description
    location.setAttribute('aria-label', location.title)
    const sliderValue = String(proposedTop === undefined ? percent : requested)
    if (slider.value !== sliderValue) slider.value = sliderValue
    const shown = distance ? `${sliderValue}%` : tr('fits', '全頁')
    if (progress.textContent !== shown) progress.textContent = shown
    const reading = proposedChapter ? `${shown} · ${proposedChapter.title}` : shown
    if (slider.getAttribute('aria-valuetext') !== reading)
      slider.setAttribute('aria-valuetext', reading)
    let hasHistory = false
    for (const direction of ['back', 'forward'] as const) {
      const button = positionButtons[direction]
      const available = !!frameDoc && options.canVisitPosition(frameDoc, direction)
      if (!available && doc.activeElement === button) focusMapControl()
      button.hidden = !available
      hasHistory ||= available
    }
    if (!hasHistory && doc.activeElement === historyButton) focusMapControl()
    historyButton.hidden = !hasHistory
    bookmarks.hidden = !frameDoc || !options.showBookmarks()
    if (bookmarks.hidden && doc.activeElement === bookmarks) focusMapControl()
    textSearch.hidden = !frameDoc || !currentChapter || !options.canSearchChapter?.()
    textSearch.disabled = !canLocate
    if (textSearch.hidden && doc.activeElement === textSearch) focusMapControl()
    if (!textSearch.hidden && currentChapter) {
      const { title } = currentChapter
      const searchLabel = tr('find_chapter_text', '搜尋「{section}」的文字').replace(
        '{section}',
        () => title,
      )
      textSearch.title = searchLabel
      textSearch.setAttribute('aria-label', searchLabel)
    }
    panel.toggleAttribute('data-two-directions', !returnButton.hidden && !forwardButton.hidden)
  }

  function updateStep(button: HTMLButtonElement, label: string, heading?: PreviewSection) {
    const name = heading ? `${label} · ${heading.title}` : label
    if (button.title !== name) {
      button.title = name
      button.setAttribute('aria-label', name)
    }
    const disabled = String(!heading)
    if (button.getAttribute('aria-disabled') !== disabled)
      button.setAttribute('aria-disabled', disabled)
  }

  function readGeometry() {
    const scrolling = frameDoc?.scrollingElement
    frameHeight = scrolling?.clientHeight ?? 0
    pageHeight = scrolling?.scrollHeight ?? 0
    distance = Math.max(0, pageHeight - frameHeight)
    slider.disabled = !distance
    const entries = frameDoc ? options.headings(frameDoc) : []
    chapterOrder = entries.map(({ entry }) => entry)
    chapterIndexes = new Map(chapterOrder.map(({ id }, index) => [id, index]))
    const chaptersFocused = doc.activeElement === chapters
    chapters.hidden = !entries.length
    if (chapters.hidden && chaptersFocused) focusMapControl()
    if (!entries.length && steps.contains(doc.activeElement)) focusMapControl()
    steps.hidden = !entries.length
    const scrollTop = frameWindow?.scrollY ?? 0
    sections = []
    for (const [index, { target, laidOut }] of entries.entries()) {
      if (laidOut) sections.push({ index, top: target.getBoundingClientRect().top + scrollTop })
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
      destination,
    )
    const span = `${pageHeight ? Math.min(100, (100 * frameHeight) / pageHeight) : 100}%`
    visible.style.inlineSize = destination.style.inlineSize = span
  }

  function syncPosition() {
    if (geometryDirty) {
      geometryDirty = false
      readGeometry()
    }
    updatePosition()
  }

  function schedule() {
    if (closed || pending !== undefined) return
    pending = win.requestAnimationFrame(() => {
      pending = undefined
      syncPosition()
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
    stopScrub()
    requested = undefined
    visited = undefined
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
    historyButton.textContent = tr('history_short', '紀錄')
    historyButton.title = tr('history', '跳轉紀錄')
    historyButton.setAttribute('aria-label', historyButton.title)
    bookmarks.textContent = uiText(i18n, 'canvas.preview_bookmarks_short', '書籤')
    bookmarks.title = uiText(i18n, 'canvas.preview_bookmarks', '閱讀書籤')
    bookmarks.setAttribute('aria-label', bookmarks.title)
    textSearch.textContent = tr('text_short', '找文字')
    returnButton.title = tr('return_to_position', '返回跳轉前的位置')
    returnButton.setAttribute('aria-label', returnButton.title)
    forwardButton.title = tr('next_position', '前往下一個跳轉位置')
    forwardButton.setAttribute('aria-label', forwardButton.title)
    closeButton.title = tr('close', '關閉頁面地圖')
    closeButton.setAttribute('aria-label', closeButton.title)
    refresh()
  }

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    if (pending !== undefined) win.cancelAnimationFrame(pending)
    stopScrub()
    detachFrame()
    stopLocale()
    panel.remove()
    style.remove()
    options.onClose(restoreFocus)
  }

  function clearRequest() {
    requested = undefined
    if (!closed) syncPosition()
  }
  function jumpToPercent(percent: number) {
    if (frameDoc) options.jump(frameDoc, percent, currentVisit())
    visited = undefined
    clearRequest()
  }
  function stopScrub() {
    const active = scrub
    if (!active) return
    scrub = undefined
    active.unwatch()
    if (slider.hasPointerCapture(active.id)) slider.releasePointerCapture(active.id)
  }
  function cancelScrub() {
    stopScrub()
    clearRequest()
  }
  slider.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || scrub || slider.disabled) return
    const bounds = slider.getBoundingClientRect()
    if (!bounds.width) return
    const rtl = win.getComputedStyle(slider).direction === 'rtl'
    const id = event.pointerId
    event.preventDefault()
    slider.focus({ preventScroll: true })
    function percent(clientX: number) {
      const fraction = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width))
      return Math.round((rtl ? 1 - fraction : fraction) * 100)
    }
    function preview(move: PointerEvent) {
      if (move.pointerId !== id) return
      requested = percent(move.clientX)
      syncPosition()
    }
    scrub = {
      id,
      unwatch: watchDrag(
        slider,
        preview,
        (end) => {
          if (end.pointerId !== id) return
          stopScrub()
          jumpToPercent(percent(end.clientX))
        },
        cancelScrub,
        id,
        () => !!scrub,
      ),
    }
    slider.setPointerCapture(id)
    preview(event)
  })
  slider.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId === scrub?.id) cancelScrub()
  })
  slider.addEventListener('input', () => {
    if (scrub) return
    requested = slider.valueAsNumber
    syncPosition()
  })
  slider.addEventListener('change', () => {
    if (!scrub) jumpToPercent(slider.valueAsNumber)
  })
  slider.addEventListener('blur', () => {
    if (scrub) cancelScrub()
    else if (requested !== undefined) clearRequest()
  })
  chapters.addEventListener('click', () => {
    if (frameDoc && !chapters.hidden)
      options.openHeadings(frameDoc, chapters, { fromId: currentVisit() })
  })
  activatePreviewButtonOnTap(bookmarks)
  bookmarks.addEventListener('click', () => {
    if (frameDoc && !bookmarks.hidden) options.openBookmarks(frameDoc, bookmarks, currentVisit())
  })
  activatePreviewButtonOnTap(textSearch)
  textSearch.addEventListener('click', () => {
    syncPosition()
    if (frameDoc && currentChapter && !textSearch.hidden && !textSearch.disabled)
      options.searchChapter?.(frameDoc, currentChapter.id, textSearch)
  })
  historyButton.addEventListener('click', () => {
    if (frameDoc && !historyButton.hidden)
      options.openHeadings(frameDoc, historyButton, { fromId: currentVisit(), showHistory: true })
  })
  function rememberHeading(id?: string | null) {
    visited = id ? { id, scrollY: frameWindow?.scrollY ?? 0 } : undefined
    refresh()
  }
  function visitSection(entry: Pick<PreviewSectionSearchResult, 'id' | 'anchor'>) {
    if (!closed && frameDoc && options.jumpToSection(frameDoc, entry, currentVisit()))
      rememberHeading(entry.anchor ? undefined : entry.id)
  }
  function stepChapter(direction: 'previous' | 'next') {
    syncPosition()
    const target = adjacent[direction]
    if (target) visitSection(target)
  }
  previousChapter.addEventListener('click', () => stepChapter('previous'))
  nextChapter.addEventListener('click', () => stepChapter('next'))
  location.addEventListener('click', () => {
    syncPosition()
    if (!location.disabled && currentChapter) visitSection(currentChapter)
  })
  for (const direction of ['back', 'forward'] as const) {
    positionButtons[direction].addEventListener('click', () => {
      if (!frameDoc) return
      const restored = options.visitPosition(frameDoc, direction, currentVisit())
      if (restored !== false) {
        rememberHeading(restored)
        if (!options.canVisitPosition(frameDoc, direction)) focusMapControl()
      }
      schedule()
    })
  }
  closeButton.addEventListener('click', () => close())
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (requested !== undefined) return cancelScrub()
    close()
  })

  bind()
  translate()
  const stopLocale = subscribeLocale(i18n, translate)
  readGeometry()
  updatePosition()
  geometryDirty = false
  function focusMapControl() {
    const firstAction = slider.disabled
      ? !chapters.hidden
        ? chapters
        : bookmarks.hidden
          ? closeButton
          : bookmarks
      : slider
    firstAction.focus({ preventScroll: true })
  }
  focusMapControl()
  return { bind, refresh, rememberHeading, visitSection, focusMapControl, close }
}
