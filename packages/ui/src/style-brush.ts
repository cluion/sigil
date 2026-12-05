import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { inheritedStylePreview } from './canvas-style-preview.js'
import type { ComponentDisplayNameOptions } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { editingPickers } from './preview-picker.js'
import { createStyleBrushModel } from './style-brush-model.js'
import { deviceLabel } from './style-device.js'
import type { StyleTransferSnapshot } from './style-transfer-targets.js'
import { styleTransferGroupLabels, type StyleTransferGroup } from './style-transfer-values.js'

interface StyleBrushOptions extends ComponentDisplayNameOptions {
  frame: HTMLIFrameElement
  engine: Engine
  device: ResponsiveDevice
  snapshot: StyleTransferSnapshot
  canApply?(): boolean
  onClose(applied: number, returnFocus: boolean): void
}

const words = {
  title: ['畫布樣式刷', 'Canvas style brush'],
  pick: ['選取刷樣式元件', 'Choose components to style'],
  hint: [
    '點選元件，或用方向鍵定位、空白鍵勾選。',
    'Click components, or use the arrow keys and Space to select.',
  ],
  count: ['已選 {n} 個', '{n} selected'],
  review: ['已選元件', 'Selected components'],
  empty: ['尚未選取元件', 'No components selected'],
  locate: ['定位 {name}', 'Locate {name}'],
  locateFailed: [
    '目前無法在畫布定位此元件。',
    'This component can’t be located on the canvas right now.',
  ],
  remove: ['移除', 'Remove'],
  removeTarget: ['移除 {name}', 'Remove {name}'],
  clear: ['清除全部', 'Clear selection'],
  addMatching: ['加入 {n} 個同類', 'Add {n} matches'],
  addOneMatching: ['加入 1 個同類', 'Add 1 match'],
  matchingHelp: ['加入同一容器內的同類元件。', 'Add matching components in the same container.'],
  apply: ['套用至 {n} 個元件', 'Apply to {n} components'],
  one: ['套用至 1 個元件', 'Apply to 1 component'],
  cancel: ['取消', 'Cancel'],
  scope: ['樣式範圍', 'Style scope'],
  all: ['全部樣式', 'All styles'],
  originalScope: ['原本範圍', 'Original scope'],
  preview: ['預覽效果', 'Preview styles'],
  previewUnavailable: ['{n} 個元件暫時無法預覽', '{n} could not be previewed'],
  locked: ['已鎖定', 'Locked'],
  same: ['樣式已相同', 'Styles already match'],
  source: ['樣式來源', 'Style source'],
  selected: ['已勾選', 'Selected'],
  failed: ['無法套用樣式，請重試。', 'Could not apply styles. Try again.'],
} as const

const css = `
.sigil-style-brush {display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;box-sizing:border-box;max-inline-size:100%;padding:8px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);font:14px/1.35 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-style-brush .sigil-brush-meta {display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;min-width:0;}
.sigil-style-brush .sigil-brush-source {max-inline-size:16ch;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.sigil-style-brush .sigil-brush-choice {min-width:0;flex:1 1 10rem;}
.sigil-style-brush .sigil-preview-pick-hint {position:static!important;color:inherit!important;background:none!important;border:0!important;padding:0!important;max-inline-size:100%!important;}
.sigil-style-brush .sigil-preview-pick-hint span {font-weight:400;}
.sigil-style-brush .sigil-brush-actions {display:flex;gap:6px;flex-wrap:wrap;}
.sigil-style-brush :is(button,select) {box-sizing:border-box;min-block-size:44px;max-inline-size:100%;padding:4px 10px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:5px;background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;cursor:pointer;}
.sigil-style-brush [hidden] {display:none;}
.sigil-style-brush .sigil-brush-apply {background:var(--sigil-color-accent,#4338ca);border-color:transparent;color:#fff;font-weight:600;}
.sigil-style-brush button[aria-pressed=true] {background:var(--sigil-color-accent-soft,#eef2ff);color:var(--sigil-color-accent,#4338ca);border-color:currentColor;}
.sigil-style-brush button:disabled {opacity:.55;cursor:default;}
.sigil-style-brush :is(button,select):focus-visible {outline:2px solid currentColor;outline-offset:-4px;}
.sigil-style-brush button[aria-expanded]::after {content:'';display:inline-block;inline-size:.42em;block-size:.42em;margin-inline-start:.6em;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-.16em) rotate(45deg);}
.sigil-style-brush button[aria-expanded=true]::after {transform:rotate(225deg);}
.sigil-style-brush .sigil-brush-review {flex:1 0 100%;box-sizing:border-box;max-block-size:min(25dvh,12rem);min-inline-size:0;padding:6px;overflow:auto;overscroll-behavior:contain;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:5px;}
.sigil-style-brush .sigil-brush-review ul {display:grid;gap:4px;list-style:none;margin:0;padding:0;}
.sigil-style-brush .sigil-brush-review li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
.sigil-style-brush .sigil-brush-review p {margin:4px;}
.sigil-style-brush .sigil-brush-review small {display:block;color:var(--sigil-color-muted,#64748b);}
.sigil-style-brush .sigil-brush-review li button:first-child {min-inline-size:0;text-align:start;overflow-wrap:anywhere;}
.sigil-style-brush .sigil-brush-review-actions {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;margin-block-start:6px;}
.sigil-style-brush .sigil-brush-review [hidden] {display:none;}
.sigil-theme-dark .sigil-style-brush {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);}
.sigil-theme-dark .sigil-style-brush .sigil-brush-apply {background:var(--sigil-color-accent,#a5b4fc);color:#111827;}
.sigil-canvas-host[data-sigil-brushing] .sigil-canvas-overlay:focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-2px;}
.sigil-canvas-host[data-sigil-brushing] .sigil-canvas-chrome {display:none!important;}
.sigil-style-brush[data-floating] {position:absolute;inset:auto 4px 4px;z-index:10;}
`
const frameCss = `
[data-sigil-id][data-sigil-brush-selected] {outline:3px solid #146351!important;outline-offset:-3px!important;box-shadow:inset 0 0 0 5px white!important;}
[data-sigil-id][data-sigil-preview-candidate] {outline:3px dashed #4338ca!important;outline-offset:-2px!important;box-shadow:inset 0 0 0 4px white!important;}
[data-sigil-id][data-sigil-preview-candidate][data-sigil-brush-selected] {box-shadow:inset 0 0 0 6px #9df1c8!important;}
`

const locationCss = `
[data-sigil-id][data-sigil-brush-located] {outline:3px dashed #4338ca!important;outline-offset:-3px!important;}
`

export function openStyleBrush(options: StyleBrushOptions): { close(): void } | undefined {
  const { frame, engine, device, snapshot, i18n } = options
  const register = editingPickers.get(frame)
  const host = frame.closest<HTMLElement>('.sigil-canvas-host')
  const surface = frame.parentElement?.querySelector<HTMLElement>(':scope > .sigil-canvas-overlay')
  const inside = frame.contentDocument
  if (
    !register ||
    !host ||
    !surface ||
    !inside?.head ||
    !frame.isConnected ||
    host.hasAttribute('data-sigil-brushing') ||
    !snapshot.selected.size ||
    options.canApply?.() === false
  )
    return
  const doc = frame.ownerDocument
  const win = doc.defaultView!
  const model = createStyleBrushModel(engine, snapshot, device, options)
  const listeners = new AbortController()
  const { signal } = listeners
  const dock = host.parentElement?.querySelector<HTMLElement>(':scope > .sigil-canvas-actions')
  const workspace = host.closest('.sigil-app,.sigil-sdk') ?? dock?.parentElement ?? host
  const bar = doc.createElement('section')
  bar.className = 'sigil-style-brush'
  bar.setAttribute('role', 'region')
  bar.toggleAttribute('data-floating', !dock)
  const meta = doc.createElement('div')
  meta.className = 'sigil-brush-meta'
  const title = doc.createElement('strong')
  const source = doc.createElement('span')
  source.className = 'sigil-brush-source'
  source.textContent = source.title = snapshot.name
  const count = doc.createElement('span')
  count.setAttribute('role', 'status')
  meta.append(title, source, count)
  const choice = doc.createElement('div')
  choice.className = 'sigil-brush-choice'
  const reviewToggle = doc.createElement('button')
  reviewToggle.type = 'button'
  const review = doc.createElement('div')
  review.id = 'sigil-brush-review-' + createId()
  review.className = 'sigil-brush-review'
  review.hidden = true
  reviewToggle.setAttribute('aria-controls', review.id)
  reviewToggle.setAttribute('aria-expanded', 'false')
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const locateStatus = doc.createElement('p')
  locateStatus.setAttribute('role', 'status')
  locateStatus.hidden = true
  const empty = doc.createElement('p')
  const reviewActions = doc.createElement('div')
  reviewActions.className = 'sigil-brush-review-actions'
  const addMatching = doc.createElement('button')
  addMatching.type = 'button'
  const clear = doc.createElement('button')
  clear.type = 'button'
  reviewActions.append(addMatching, clear)
  review.append(locateStatus, empty, list, reviewActions)
  const actions = doc.createElement('div')
  actions.className = 'sigil-brush-actions'
  const scope = doc.createElement('select')
  const preview = doc.createElement('button')
  preview.type = 'button'
  preview.setAttribute('aria-pressed', 'false')
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.className = 'sigil-brush-apply'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  actions.append(scope, preview, apply, cancel)
  bar.append(meta, choice, reviewToggle, review, actions)
  const style = doc.createElement('style')
  style.textContent = css
  const marks = inside.createElement('style')
  let session: ReturnType<typeof register>
  let located: Element | undefined
  let reviewSignature: string | undefined
  const marked = new Map<string, Element>()
  const projections = new Map<
    string,
    { before: ComponentNode; style: NonNullable<ReturnType<typeof inheritedStylePreview>> }
  >()
  let projectedTree = engine.getTree()
  let previewing = false
  let closed = false
  let writing = false
  const groupChoices = new Map<string, readonly StyleTransferGroup[]>([
    ['all', model.groups],
    ...model.groups.map((group) => [group, [group]] as const),
  ])
  const originalGroups = model.groups.filter((group) => snapshot.selected.has(group))
  const initialScope =
    originalGroups.length === model.groups.length
      ? 'all'
      : originalGroups.length === 1
        ? originalGroups[0]!
        : 'original'
  if (initialScope === 'original') groupChoices.set('original', originalGroups)
  for (const key of groupChoices.keys()) {
    const option = doc.createElement('option')
    option.value = key
    scope.append(option)
  }
  scope.hidden = model.groups.length < 2
  scope.value = initialScope

  function language(): 0 | 1 {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: keyof typeof words, n = 0) {
    return uiText(i18n, 'style.brush_' + key, words[key][language()]).replaceAll('{n}', String(n))
  }
  function targetElement(id: string): Element | undefined {
    return (
      marked.get(id) ??
      inside!.querySelector('[data-sigil-id="' + CSS.escape(id) + '"]') ??
      undefined
    )
  }
  function matchingElements() {
    const choice = model.matchingSiblings()
    const anchor = choice && targetElement(choice.anchorId)
    if (!choice || !anchor) return []
    const matches: { id: string; el: Element }[] = []
    for (const el of inside!.querySelectorAll('[data-sigil-id]')) {
      const id = el.getAttribute('data-sigil-id')!
      if (
        choice.candidates.has(id) &&
        el.localName === anchor.localName &&
        el.checkVisibility?.({ visibilityProperty: true }) !== false
      )
        matches.push({ id, el })
    }
    return matches
  }
  function markPicked(id: string, el: Element) {
    marked.set(id, el)
    el.setAttribute('data-sigil-brush-selected', '')
  }
  function clearLocation() {
    located?.removeAttribute('data-sigil-brush-located')
    located = undefined
    locateStatus.hidden = true
    locateStatus.textContent = ''
  }
  function locateTarget(id: string) {
    clearLocation()
    const element = targetElement(id)
    if (element && session?.locate(element)) {
      located = element
      element.setAttribute('data-sigil-brush-located', '')
    } else {
      locateStatus.hidden = false
      locateStatus.textContent = t('locateFailed')
    }
  }
  function closeReview() {
    review.hidden = true
    reviewToggle.setAttribute('aria-expanded', 'false')
    clearLocation()
    reviewToggle.focus({ preventScroll: true })
  }
  function refreshReview() {
    reviewToggle.textContent = t('review')
    if (review.hidden) return
    const targets = model.reviewTargets()
    const matchCount = matchingElements().length
    const signature = JSON.stringify([
      language(),
      t('same'),
      t('locate'),
      t('removeTarget'),
      matchCount,
      targets,
    ])
    if (signature === reviewSignature) return
    reviewSignature = signature
    clearLocation()
    const focused = doc.activeElement
    const oldRow = focused?.closest('li')
    const rowIndex = oldRow ? Array.from(list.children).indexOf(oldRow) : -1
    const focusedId = rowIndex >= 0 ? oldRow?.dataset.targetId : undefined
    const removeFocused = oldRow?.lastElementChild === focused
    empty.textContent = t('empty')
    empty.hidden = targets.length > 0
    addMatching.textContent = t(matchCount === 1 ? 'addOneMatching' : 'addMatching', matchCount)
    addMatching.setAttribute('aria-description', t('matchingHelp'))
    addMatching.hidden = !matchCount
    clear.textContent = t('clear')
    const wasClearing = focused === clear
    clear.hidden = !targets.length
    reviewActions.hidden = !targets.length
    list.setAttribute('aria-label', t('review'))
    list.hidden = !targets.length
    list.replaceChildren(
      ...targets.map(({ id, name, ancestors, ready }) => {
        const row = doc.createElement('li')
        row.dataset.targetId = id
        const path = ancestors.join(' › ')
        const context = path ? name + ' (' + path + ')' : name
        const locate = doc.createElement('button')
        locate.type = 'button'
        locate.setAttribute(
          'aria-label',
          t('locate').replace('{name}', () => context),
        )
        locate.textContent = t('locate').replace('{name}', () => name)
        if (!ready) locate.setAttribute('aria-description', t('same'))
        const details = [path, ready ? '' : t('same')].filter(Boolean).join(' · ')
        if (details) {
          const caption = doc.createElement('small')
          caption.textContent = details
          locate.append(caption)
        }
        locate.addEventListener('click', () => locateTarget(id))
        const remove = doc.createElement('button')
        remove.type = 'button'
        remove.setAttribute(
          'aria-label',
          t('removeTarget').replace('{name}', () => context),
        )
        remove.textContent = t('remove')
        remove.addEventListener('click', () => {
          model.remove(id)
          refresh()
        })
        row.append(locate, remove)
        return row
      }),
    )
    if (rowIndex >= 0 && targets.length) {
      const sameRow = targets.findIndex(({ id }) => id === focusedId)
      const next = list.children[sameRow >= 0 ? sameRow : Math.min(rowIndex, targets.length - 1)]!
      ;(next.children[removeFocused ? 1 : 0] as HTMLButtonElement).focus()
    } else if (rowIndex >= 0 || (wasClearing && !targets.length)) {
      reviewToggle.focus({ preventScroll: true })
    } else if (focused === addMatching && addMatching.hidden) {
      ;(list.querySelector('button') ?? reviewToggle).focus()
    }
  }
  function restorePreview(id: string) {
    const projection = projections.get(id)
    if (!projection) return
    const tree = engine.getTree()
    projection.style.restore(
      tree === projectedTree ? projection.before : findNode(tree, projection.before.id),
    )
    projections.delete(id)
  }
  function restorePreviews() {
    for (const id of projections.keys()) restorePreview(id)
    projectedTree = engine.getTree()
  }
  function showPreviews(selected: ReadonlySet<string>): number {
    if (!previewing) return 0
    for (const id of selected) {
      const el = marked.get(id)
      if (!el || !('style' in el) || projections.has(id)) continue
      const change = model.preview(id)
      if (!change) continue
      const projection = inheritedStylePreview(
        el as HTMLElement,
        change.before,
        change.after,
        device,
      )
      if (!projection) continue
      projection.show()
      projections.set(id, { before: change.before, style: projection })
    }
    return selected.size - projections.size
  }
  function current() {
    return (
      !closed &&
      frame.isConnected &&
      frame.contentDocument === inside &&
      options.canApply?.() !== false
    )
  }
  function describe(id: string) {
    const target = model.target(id)
    if (!target) return
    if (target.status !== 'ready') return target.name + ' · ' + t(target.status)
    return model.selected.has(id) ? target.name + ' · ' + t('selected') : target.name
  }
  function refresh(renderPreview = true) {
    if (closed || writing) return
    if (!current()) return finish(0, false)
    if (projectedTree !== engine.getTree()) restorePreviews()
    const selected = model.selected
    for (const [id, el] of marked) {
      if (selected.has(id) && el.isConnected) continue
      restorePreview(id)
      el.removeAttribute('data-sigil-brush-selected')
      marked.delete(id)
    }
    for (const id of selected) {
      const el = targetElement(id)
      if (
        !el ||
        ((!previewing || !renderPreview || !projections.size) &&
          el.checkVisibility?.({ visibilityProperty: true }) === false)
      ) {
        model.remove(id)
        restorePreview(id)
        el?.removeAttribute('data-sigil-brush-selected')
        marked.delete(id)
      } else if (!marked.has(id)) {
        markPicked(id, el)
      }
    }
    const n = selected.size
    const missing = renderPreview ? showPreviews(selected) : 0
    bar.setAttribute('aria-label', t('title'))
    title.textContent = t('title') + ' · ' + deviceLabel(device, i18n)
    count.textContent = missing
      ? t('count', n) + ' · ' + t('previewUnavailable', missing)
      : t('count', n)
    scope.setAttribute('aria-label', t('scope'))
    for (const option of Array.from(scope.options)) {
      const key = option.value
      option.textContent =
        key === 'all'
          ? t('all')
          : key === 'original'
            ? t('originalScope')
            : uiText(
                i18n,
                'style.transfer_group.' + key,
                styleTransferGroupLabels[key as StyleTransferGroup][language()],
              )
    }
    preview.textContent = t('preview')
    preview.setAttribute('aria-pressed', String(previewing))
    preview.disabled = !previewing && !n
    apply.textContent = t(n === 1 ? 'one' : 'apply', n)
    apply.disabled = !n
    cancel.textContent = t('cancel')
    refreshReview()
    session?.refresh()
  }
  function pick(id: string, el: Element) {
    if (writing) return
    if (!current()) return finish(0, false)
    if (el.ownerDocument !== inside || !el.isConnected) return
    clearLocation()
    if (model.toggle(id)) markPicked(id, el)
    refresh()
  }
  function finish(applied: number, returnFocus: boolean) {
    if (closed || writing) return
    closed = true
    listeners.abort()
    clearLocation()
    restorePreviews()
    for (const el of marked.values()) el.removeAttribute('data-sigil-brush-selected')
    session?.close()
    session = undefined
    host!.removeAttribute('data-sigil-brushing')
    marks.remove()
    style.remove()
    bar.remove()
    options.onClose(applied, returnFocus)
  }
  ;(dock ?? host).append(style, bar)
  session = register({
    mount: choice,
    title: () => t('pick'),
    hint: () => t('hint'),
    describe,
    pick,
    cancel: () => finish(0, false),
  })
  if (!session || closed) {
    session?.close()
    bar.remove()
    style.remove()
    return
  }
  host.setAttribute('data-sigil-brushing', '')
  marks.textContent = frameCss + locationCss
  inside.head.append(marks)
  refresh()
  if (closed) return
  cancel.addEventListener('click', () => finish(0, true), { signal })
  reviewToggle.addEventListener(
    'click',
    () => {
      if (!review.hidden) return closeReview()
      review.hidden = false
      reviewToggle.setAttribute('aria-expanded', 'true')
      refreshReview()
    },
    { signal },
  )
  clear.addEventListener(
    'click',
    () => {
      model.clear()
      refresh()
    },
    { signal },
  )
  addMatching.addEventListener(
    'click',
    () => {
      if (writing || !current()) return
      for (const { id, el } of matchingElements()) {
        if (model.add(id)) markPicked(id, el)
      }
      refresh()
    },
    { signal },
  )
  scope.addEventListener(
    'change',
    () => {
      const groups = groupChoices.get(scope.value)
      if (!groups || writing || !current()) return
      clearLocation()
      restorePreviews()
      model.setGroups(groups)
      refresh()
    },
    { signal },
  )
  preview.addEventListener(
    'click',
    () => {
      if (writing || !current()) return
      previewing = !previewing
      clearLocation()
      if (!previewing) restorePreviews()
      marks.textContent = previewing ? locationCss : frameCss + locationCss
      refresh()
    },
    { signal },
  )
  apply.addEventListener(
    'click',
    () => {
      if (writing) return
      restorePreviews()
      refresh(false)
      if (!current() || !model.selected.size) return
      writing = true
      let changed: number
      try {
        changed = model.apply()
      } catch {
        writing = false
        refresh()
        count.textContent = t('failed')
        return
      }
      writing = false
      finish(changed, true)
    },
    { signal },
  )
  function onKey(event: KeyboardEvent) {
    if (
      event.key !== 'Escape' ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented
    )
      return
    if (event.target !== surface && !bar.contains(event.target as Node)) return
    event.preventDefault()
    event.stopPropagation()
    if (!review.hidden && (event.target === reviewToggle || review.contains(event.target as Node)))
      return closeReview()
    finish(0, true)
  }
  doc.addEventListener('keydown', onKey, { capture: true, signal })
  let pointer: { id: number; x: number; y: number; dragged: boolean } | undefined
  surface.addEventListener(
    'pointerdown',
    (event) => {
      pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dragged: !event.isPrimary,
      }
    },
    { signal },
  )
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (
        pointer?.id === event.pointerId &&
        Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6
      )
        pointer.dragged = true
    },
    { signal },
  )
  surface.addEventListener(
    'pointercancel',
    () => {
      if (pointer) pointer.dragged = true
    },
    { signal },
  )
  surface.addEventListener(
    'click',
    (event) => {
      if (
        pointer?.dragged ||
        event.detail > 1 ||
        event.button ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      pointer = undefined
    },
    { capture: true, signal },
  )
  function leaveTool(event: Event) {
    if (
      event.target === frame ||
      bar.contains(event.target as Node) ||
      surface!.contains(event.target as Node)
    )
      return
    finish(0, false)
  }
  workspace.addEventListener('pointerdown', leaveTool, { capture: true, signal })
  workspace.addEventListener('focusin', leaveTool, { capture: true, signal })
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree' || event.type === 'selection') refresh()
  })
  signal.addEventListener('abort', unsubscribe, { once: true })
  signal.addEventListener('abort', subscribeLocale(i18n, refresh), { once: true })
  const observer = new win.MutationObserver(() => {
    if (!frame.isConnected || !bar.isConnected || host.closest('[hidden],[inert]')) finish(0, false)
  })
  for (let el: Element | null = host; el; el = el.parentElement) {
    observer.observe(el, {
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'inert'],
    })
  }
  observer.observe(frame.parentElement!, { childList: true })
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  return { close: () => finish(0, false) }
}
