import {
  createStylePreviewJump,
  jumpCaptions,
  type StylePreviewTarget,
} from './style-preview-jump.js'
import { createStyleChangesPreviewFrame } from './style-transfer-preview-frame.js'
import type { StylePreviewText } from './style-preview-marker.js'

export const previewCaptions = {
  ...jumpCaptions,
  before: ['套用前', 'Before'],
  after: ['套用後', 'After'],
  actual: ['原尺寸', 'Actual size'],
  previous: ['上一個元件', 'Previous component'],
  next: ['下一個元件', 'Next component'],
  frame: ['樣式預覽', 'Style preview'],
  unavailable: ['無法載入此預覽。', 'Could not load this preview.'],
  hidden: ['這個元件目前無法在此尺寸顯示。', 'This component is not visible at this size.'],
} as const

export const styleChangesPreviewStyles = `
.sigil-style-target-preview {display:flex;flex:1 0 10rem;flex-direction:column;min-height:0;border-block:1px solid var(--st-line);}
.sigil-style-preview-toolbar {display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 16px 4px;}
.sigil-style-preview-switch,.sigil-style-preview-nav {display:flex;gap:4px;}
.sigil-style-preview-nav {margin-inline-start:auto;}
.sigil-style-preview-switch {padding:2px;background:var(--st-soft);border-radius:7px;}
.sigil-style-preview-switch button {background:transparent;border-color:transparent;}
.sigil-style-preview-switch button[aria-pressed=true] {background:var(--st-bg);border-color:var(--st-accent);color:var(--st-accent);font-weight:600;}
.sigil-style-preview-size[aria-pressed=true] {background:var(--st-soft);border-color:var(--st-accent);color:var(--st-accent);}
.sigil-style-preview-nav button[aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-style-preview-location,.sigil-style-preview-notice {padding:4px 16px;color:var(--st-muted);}
.sigil-style-preview-location {display:flex;align-items:baseline;gap:8px;max-block-size:5.6em;overflow:auto;}
.sigil-style-preview-location strong {flex:none;color:var(--st-text);font-variant-numeric:tabular-nums;}
.sigil-style-preview-viewport {flex:1;min-height:0;position:relative;overflow:hidden;background:var(--sigil-color-bg,#f1f5f9);}
.sigil-style-preview-jump:not([hidden]) {position:absolute;inset:4px 4px auto auto;z-index:4;display:flex;flex-direction:column;gap:6px;box-sizing:border-box;inline-size:min(30rem,calc(100% - 8px));max-block-size:calc(100% - 8px);padding:8px;background:var(--st-bg);color:var(--st-text);border:1px solid var(--st-line);border-radius:8px;box-shadow:0 4px 16px #0f172a38;}
.sigil-style-preview-jump > div:first-child {display:flex;gap:4px;}
.sigil-style-preview-jump input {flex:1;min-inline-size:0;}
.sigil-style-preview-jump button {flex:none;}
.sigil-style-preview-jump-results {min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-style-preview-jump-results button {display:block;inline-size:100%;text-align:start;overflow-wrap:anywhere;}
.sigil-style-preview-jump-results button + button {margin-block-start:3px;}
@media (max-width:520px) {
  .sigil-style-preview-toolbar,.sigil-style-preview-location,.sigil-style-preview-notice {padding-inline:8px;}
  .sigil-style-preview-jump input {font-size:16px;}
}
@media (orientation:landscape) and (max-height:440px) {
  .sigil-style-target-preview {display:grid;grid-template-columns:auto minmax(5rem,1fr);grid-template-rows:auto auto minmax(0,1fr);}
  .sigil-style-preview-toolbar {padding:4px 6px;}
  .sigil-style-preview-location {align-self:center;padding:2px 6px;max-block-size:2.8em;}
  .sigil-style-preview-notice,.sigil-style-preview-viewport {grid-column:1/-1;}
  .sigil-style-preview-viewport {grid-row:3;}
}
`

type FrameOptions = Parameters<typeof createStyleChangesPreviewFrame>[1]
interface PanelOptions extends Omit<FrameOptions, 'title' | 'unavailableLabel' | 'onReady'> {
  targets: readonly StylePreviewTarget[]
  extraAction?: HTMLButtonElement
  text(key: keyof typeof previewCaptions): string
}

/** Inspect each chosen component in a single isolated copy of the canvas. */
export function createStyleChangesPreviewPanel(mount: HTMLElement, opts: PanelOptions) {
  const doc = mount.ownerDocument
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-style-preview-toolbar'
  const compare = doc.createElement('div')
  compare.className = 'sigil-style-preview-switch'
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-style-preview-nav'
  function button(parent: HTMLElement) {
    const control = doc.createElement('button')
    control.type = 'button'
    parent.append(control)
    return control
  }
  const before = button(compare)
  const after = button(compare)
  const size = button(toolbar)
  size.className = 'sigil-style-preview-size'
  const jumpTrigger = button(toolbar)
  const previous = button(navigation)
  const next = button(navigation)
  toolbar.prepend(compare)
  if (opts.extraAction) toolbar.append(opts.extraAction)
  toolbar.append(navigation)
  const location = doc.createElement('p')
  location.className = 'sigil-style-preview-location'
  location.setAttribute('role', 'status')
  const position = doc.createElement('strong')
  const path = doc.createElement('span')
  location.append(position, ' ', path)
  const notice = doc.createElement('p')
  notice.className = 'sigil-style-preview-notice'
  notice.setAttribute('role', 'status')
  notice.hidden = true
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-style-preview-viewport'
  mount.replaceChildren(toolbar, location, notice, viewport)
  let targets = opts.targets
  let index = 0
  let showingAfter = true
  let actualSize = false
  let ready = false
  let reading: { text: StylePreviewText; path: string } | undefined
  const preview = createStyleChangesPreviewFrame(viewport, {
    ...opts,
    title: opts.text('frame'),
    unavailableLabel: opts.text('unavailable'),
    onReady() {
      ready = true
      locate()
    },
  })

  const jump = createStylePreviewJump(viewport, jumpTrigger, opts.text, (targetIndex) => {
    reading = undefined
    index = targetIndex
    locate()
  })

  function locate(keepScroll = false) {
    const target = targets[index]!
    position.textContent = index + 1 + ' / ' + targets.length
    path.textContent = reading?.path ?? target.path
    previous.setAttribute('aria-disabled', String(index === 0))
    next.setAttribute('aria-disabled', String(index === targets.length - 1))
    if (ready) notice.hidden = preview.locate(target.id, { keepScroll, text: reading?.text })
  }
  function switchView(nextAfter: boolean) {
    if (showingAfter === nextAfter) return
    showingAfter = nextAfter
    preview.setAfter(nextAfter)
    before.setAttribute('aria-pressed', String(!showingAfter))
    after.setAttribute('aria-pressed', String(showingAfter))
    locate(true)
  }
  before.addEventListener('click', () => switchView(false))
  after.addEventListener('click', () => switchView(true))
  size.addEventListener('click', () => {
    actualSize = !actualSize
    size.setAttribute('aria-pressed', String(actualSize))
    preview.setFit(!actualSize)
    locate()
  })
  previous.addEventListener('click', () => {
    if (index > 0) {
      reading = undefined
      index--
      locate()
    }
  })
  next.addEventListener('click', () => {
    if (index + 1 < targets.length) {
      reading = undefined
      index++
      locate()
    }
  })
  function translate(updated: readonly StylePreviewTarget[]) {
    targets = updated
    jump.update(updated)
    before.textContent = opts.text('before')
    after.textContent = opts.text('after')
    before.setAttribute('aria-pressed', String(!showingAfter))
    after.setAttribute('aria-pressed', String(showingAfter))
    size.textContent = opts.text('actual')
    size.setAttribute('aria-pressed', String(actualSize))
    previous.textContent = opts.text('previous')
    next.textContent = opts.text('next')
    notice.textContent = opts.text('hidden')
    preview.frame.title = opts.text('frame')
    viewport.querySelector('[role=region]')?.setAttribute('aria-label', preview.frame.title)
    navigation.hidden = targets.length === 1
    locate()
  }
  translate(targets)
  return {
    translate,
    frame: preview.frame,
    getAfter: () => showingAfter,
    setDraft: preview.setAfter,
    showText(id: string, path: string, text: StylePreviewText) {
      const next = targets.findIndex((target) => target.id === id)
      if (next < 0) return
      index = next
      reading = { text, path }
      switchView(true)
      locate()
    },
    focus: () => after.focus({ preventScroll: true }),
    firstControl: before,
    destroy() {
      jump.destroy()
      preview.destroy()
      mount.replaceChildren()
    },
  }
}
