import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { layersInCanvasBounds } from './canvas-box-selection.js'
import { createMatchBox, matchBoxCss, type MatchBoxMode } from './canvas-match-box.js'
import { uiText } from './i18n.js'
import {
  createLayerPickControls,
  handlePickShortcut,
  type LayerPickHistory,
  type PickDirection,
} from './layer-pick-history.js'

export interface CanvasLayerMatches {
  eligible: ReadonlySet<string>
  excluded: ReadonlySet<string>
  review?(trigger: HTMLButtonElement): void
  actions?: { disabled: boolean; open(trigger: HTMLButtonElement): void }
  selectionHistory?: LayerPickHistory
  notice?: string
  undo?(): void
  toggle(id: string, extend: boolean): void
  selectOnly(ids: readonly string[]): void
  hover(id: string | null): void
  previewBox?(hits: ReadonlySet<string>, mode: MatchBoxMode): void
  previewSelection?(retained: ReadonlySet<string> | null): void
  finish(): void
}

export const canvasLayerMatchesCss = `
[data-sigil-id][data-sigil-layer-match] {
  outline:2px solid #4f46e5!important;outline-offset:-1px!important;
  box-shadow:inset 0 0 0 2px #fff9,inset 0 0 0 4px #6366f11a!important;
}
[data-sigil-id][data-sigil-layer-match="excluded"] {
  outline:2px dashed #64748b!important;box-shadow:inset 0 0 0 2px #ffffff70!important;
}
[data-sigil-id][data-sigil-layer-match]:is([data-sigil-match-hover],[data-sigil-layer-preview]) {
  outline-color:#0f766e!important;outline-offset:1px!important;
}
[data-sigil-id][data-sigil-layer-match][data-sigil-match-box-hit] {
  outline:3px solid #4338ca!important;outline-offset:-1px!important;
}
[data-sigil-match-replacing][data-sigil-id][data-sigil-layer-match]:not([data-sigil-match-box-hit]) {
  outline-width:1px!important;outline-color:#94a3b8!important;box-shadow:none!important;
}
[data-sigil-id][data-sigil-layer-match][data-sigil-match-box-hit=add] {outline-color:#047857!important;}
[data-sigil-id][data-sigil-layer-match][data-sigil-match-box-hit=remove] {outline:3px dashed #be123c!important;}
@media(forced-colors:active) {
  [data-sigil-id][data-sigil-layer-match] {outline-color:Highlight!important;}
  [data-sigil-id][data-sigil-layer-match="excluded"] {outline-color:CanvasText!important;}
  [data-sigil-id][data-sigil-layer-match]:is([data-sigil-match-hover],[data-sigil-layer-preview]) {outline-color:Highlight!important;}
  [data-sigil-id][data-sigil-layer-match][data-sigil-match-box-hit] {outline-color:Highlight!important;outline-offset:2px!important;}
}
`

const styles = `${matchBoxCss}
.sigil-canvas-match-bar:not([hidden]) {
  --match-accent:var(--chrome-accent,var(--sigil-color-accent,#4338ca));
  --match-tint:var(--chrome-tint,var(--sigil-color-accent-soft,#eef2ff));
  container-type:inline-size;display:flex;gap:6px;align-items:center;flex-wrap:wrap;
  padding:4px 6px 4px 10px;border:1px solid var(--chrome-line,var(--sigil-color-border,#cbd5e1));border-radius:6px;
  background:var(--chrome-surface,var(--sigil-color-surface,#fff));color:var(--chrome-text,var(--sigil-color-text,#172033));
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-canvas-match-bar > strong {
  color:var(--match-accent);background:var(--match-tint);font-variant-numeric:tabular-nums;
  padding:3px 7px;border-radius:5px;white-space:nowrap;
}
.sigil-canvas-match-bar span {display:flex;gap:6px;align-items:center;color:var(--chrome-muted,var(--sigil-color-text,#475569));}
.sigil-canvas-match-bar span::before {
  content:'';width:13px;height:13px;box-sizing:border-box;border:2px solid currentColor;border-radius:3px;
}
.sigil-canvas-match-bar span:first-of-type::before {border-color:var(--match-accent);background:var(--match-tint);}
.sigil-canvas-match-bar span:last-of-type::before {border-style:dashed;}
.sigil-canvas-match-bar button.sigil-btn {
  min-block-size:32px;min-inline-size:44px;font:600 13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  background:transparent;color:inherit;border:1px solid var(--chrome-line,var(--sigil-color-border-strong,#94a3b8));
  border-radius:5px;padding:4px 9px;cursor:pointer;
}
.sigil-canvas-match-bar button:is([data-box-toggle],[data-edit],[data-view]) {
  display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;
}
.sigil-canvas-match-bar button[data-box-toggle] {margin-inline-start:auto;}
.sigil-canvas-match-bar:not([data-box]) .sigil-layer-pick-history:not([hidden]) {
  display:flex;gap:2px;align-items:center;
}
.sigil-canvas-match-bar .sigil-layer-pick-history button.sigil-btn {
  display:grid;place-items:center;padding:0;min-inline-size:32px;border-color:transparent;box-shadow:none;
}
.sigil-canvas-match-bar .sigil-layer-pick-history button[aria-disabled=true] {opacity:.4;cursor:default;}
.sigil-canvas-match-bar .sigil-layer-pick-history button[aria-disabled=false]:is(:hover,:focus-visible) {
  background:var(--match-tint);color:var(--match-accent);
}
.sigil-canvas-match-bar[data-box] .sigil-layer-pick-history {display:none;}
.sigil-canvas-match-bar [data-next-count]:not([hidden]) {
  container:sigil-history-preview / inline-size;flex:1;min-width:0;
  display:inline-flex;align-items:center;gap:6px;color:var(--match-accent);font-variant-numeric:tabular-nums;white-space:nowrap;
}
.sigil-canvas-match-bar [data-next-count] em {font-style:normal;}
.sigil-canvas-match-bar [data-added],.sigil-canvas-match-bar [data-removed] {
  padding:2px 6px;border-radius:4px;background:color-mix(in srgb,currentColor 9%,transparent);font-weight:600;
}
.sigil-canvas-match-bar [data-added] {color:#047857;}
.sigil-canvas-match-bar [data-removed] {color:#be123c;}
.sigil-theme-dark .sigil-canvas-match-bar [data-added] {color:#6ee7b7;}
.sigil-theme-dark .sigil-canvas-match-bar [data-removed] {color:#fda4af;}
.sigil-canvas-match-bar:has([data-next-count]:not([hidden])) span {display:none;}
.sigil-canvas-match-bar button.sigil-btn[data-review]:not([hidden]) {
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  color:var(--match-accent);background:var(--match-tint);border-color:transparent;
  font-variant-numeric:tabular-nums;white-space:nowrap;
}
.sigil-canvas-match-bar button[data-review]::after {
  content:'';width:5px;height:5px;border:solid currentColor;border-width:1.5px 1.5px 0 0;
  transform:rotate(45deg);margin-inline-end:2px;
}
.sigil-canvas-match-bar button[data-box-toggle]::before {
  content:'';width:13px;height:11px;border:1.5px dashed currentColor;border-radius:2px;
}
.sigil-canvas-match-bar button.sigil-btn[data-edit] {
  background:var(--match-accent);color:var(--chrome-on-accent,#fff);border-color:transparent;
}
.sigil-theme-dark .sigil-canvas-match-bar button.sigil-btn[data-edit] {color:var(--chrome-on-accent,#10182a);}
.sigil-canvas-match-bar button[data-edit]::after {
  content:'';width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;
  transform:translateY(-2px) rotate(45deg);
}
.sigil-canvas-match-bar button[data-edit][aria-expanded=true]::after {transform:translateY(2px) rotate(225deg);}
.sigil-canvas-match-bar button[data-edit][aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-canvas-match-bar button em {font-style:normal;}
.sigil-canvas-match-bar button[data-view] em:last-child {display:none;}
.sigil-canvas-match-bar button[hidden],.sigil-canvas-match-bar [hidden],
.sigil-canvas-match-bar[data-box] :is(span,button[data-box-toggle],[data-done],[data-view],[data-edit]) {display:none;}
.sigil-canvas-match-bar [data-box-controls]:not([hidden]) {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-inline-start:auto;
}
.sigil-canvas-match-bar button.sigil-btn[aria-pressed=true] {
  color:var(--match-accent);background:var(--match-tint);border-color:currentColor;
}
.sigil-canvas-match-bar button[data-box-cancel] {margin-inline-start:6px;}
.sigil-canvas-match-bar [data-feedback]:has(small:not(:empty)) {
  display:flex;align-items:center;gap:8px;flex-basis:100%;min-width:0;
}
.sigil-canvas-match-bar [data-feedback]:has(small:empty) {position:absolute;}
.sigil-canvas-match-bar [data-feedback] button {color:var(--match-accent);}
.sigil-canvas-match-bar small:not(:empty) {font-size:12px;overflow-wrap:anywhere;}
.sigil-canvas-match-bar small:empty {position:absolute;width:1px;height:1px;overflow:hidden;}
.sigil-canvas-match-bar button.sigil-btn:is(:hover:not([aria-disabled=true]),:focus-visible) {
  outline:2px solid var(--match-accent);outline-offset:2px;
}
@media(pointer:coarse), (max-width:480px) { .sigil-canvas-match-bar button.sigil-btn {min-block-size:44px;} }
@container (width >= 560px) {
  .sigil-canvas-match-bar:has(small:not(:empty)) :is(b,span,[data-next-count]) {display:none;}
  .sigil-canvas-match-bar:has(small:not(:empty)) > :is(strong,[data-review]) {order:-2;}
  .sigil-canvas-match-bar [data-feedback]:has(small:not(:empty)) {order:-1;flex:1;}
}
@media(pointer:coarse) {
  .sigil-canvas-match-bar .sigil-layer-pick-history button.sigil-btn {min-inline-size:44px;}
}
@container (width < 840px) { .sigil-canvas-match-bar span {display:none;} }
@container (width < 765px) { .sigil-canvas-match-bar button[data-review] em {display:none;} }
@container (width < 700px) { .sigil-canvas-match-bar b {display:none;} }
@container sigil-history-preview (width < 245px) {
  .sigil-canvas-match-bar [data-next-count][data-wide] :is([data-added],[data-removed]) {display:none;}
}
@container sigil-history-preview (width < 185px) {
  .sigil-canvas-match-bar [data-next-count] :is([data-added],[data-removed]) {display:none;}
}
@container sigil-history-preview (width < 60px) { .sigil-canvas-match-bar [data-next-count] em {display:none;} }
@container (width < 620px) { .sigil-canvas-match-bar [data-next-count]:not([hidden]) {display:none;} }
@container (width < 545px) {
  .sigil-canvas-match-bar:not([data-box]) .sigil-layer-pick-history:not([hidden]) {display:none;}
}
@container (width < 460px) {
  .sigil-canvas-match-bar button[data-box-toggle] em,.sigil-canvas-match-bar[data-box] strong {display:none;}
  .sigil-canvas-match-bar [data-box-controls] {flex:1;}
  .sigil-canvas-match-bar [data-box-controls] button {flex:auto;}
  .sigil-canvas-match-bar button.sigil-btn {padding-inline:6px;}
}
@container (width < 360px) {
  .sigil-canvas-match-bar > strong,.sigil-canvas-match-bar button.sigil-btn[data-review] {font-size:12px;padding-inline:3px;}
  .sigil-canvas-match-bar button[data-review][data-wide]::after {display:none;}
  .sigil-canvas-match-bar button[data-view] em:first-child {display:none;}
  .sigil-canvas-match-bar button[data-view] em:last-child {display:inline;}
}
`

export function createCanvasLayerMatches(
  mount: HTMLElement,
  viewport: HTMLElement,
  frame: HTMLIFrameElement,
  overlay: HTMLElement,
  suppressClick: () => void,
  i18n?: I18n,
) {
  const doc = mount.ownerDocument
  const bar = doc.createElement('div')
  bar.className = 'sigil-canvas-match-bar'
  bar.hidden = true
  bar.setAttribute('role', 'group')
  const style = doc.createElement('style')
  style.textContent = styles
  const hint = doc.createElement('b')
  const count = doc.createElement('strong')
  const review = doc.createElement('button')
  review.className = 'sigil-btn'
  review.type = 'button'
  review.dataset.review = ''
  review.setAttribute('aria-haspopup', 'dialog')
  const reviewLabel = doc.createElement('em')
  review.append(reviewLabel)
  review.hidden = true
  review.addEventListener('click', () => {
    if (armed || box.active || !current?.review) return
    hover(null)
    current.review(review)
  })
  const included = doc.createElement('span')
  const excluded = doc.createElement('span')
  const selection = createLayerPickControls(doc, text, previewHistory)
  const nextCount = doc.createElement('bdi')
  nextCount.dataset.nextCount = ''
  nextCount.hidden = true
  nextCount.setAttribute('aria-live', 'polite')
  nextCount.setAttribute('aria-atomic', 'true')
  const added = doc.createElement('em')
  added.dataset.added = ''
  const removed = doc.createElement('em')
  removed.dataset.removed = ''
  const total = doc.createElement('em')
  nextCount.append(added, removed, total)
  const feedback = doc.createElement('small')
  feedback.setAttribute('role', 'status')
  const undo = doc.createElement('button')
  undo.type = 'button'
  undo.className = 'sigil-btn'
  undo.hidden = true
  undo.addEventListener('click', () => {
    if (undo.hidden || armed || box.active) return
    current?.undo?.()
    if (current && undo.hidden) edit.focus({ preventScroll: true })
  })
  const message = doc.createElement('div')
  message.dataset.feedback = ''
  message.append(feedback, undo)
  const boxToggle = doc.createElement('button')
  boxToggle.type = 'button'
  boxToggle.className = 'sigil-btn'
  boxToggle.dataset.boxToggle = ''
  const boxTitle = doc.createElement('em')
  boxToggle.append(boxTitle)
  const boxControls = doc.createElement('div')
  boxControls.dataset.boxControls = ''
  boxControls.setAttribute('role', 'group')
  boxControls.hidden = true
  const modes = ['replace', 'add', 'remove'] as const
  const modeButtons = modes.map((mode) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    button.addEventListener('click', () => armBox(mode))
    boxControls.append(button)
    return button
  })
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn'
  cancel.dataset.boxCancel = ''
  cancel.setAttribute('aria-keyshortcuts', 'Escape')
  cancel.addEventListener('click', cancelBox)
  boxControls.append(cancel)
  boxToggle.addEventListener('click', () => {
    armBox('replace')
    modeButtons[0]?.focus({ preventScroll: true })
  })
  const inView = doc.createElement('button')
  inView.dataset.view = ''
  inView.type = 'button'
  inView.className = 'sigil-btn'
  const viewTitle = doc.createElement('em')
  const compactViewTitle = doc.createElement('em')
  inView.append(viewTitle, compactViewTitle)
  inView.addEventListener('click', () => {
    if (!current) return
    const ids = layersInCanvasBounds(viewport, frame, current.eligible)
    if (ids.length) {
      if (undo.hidden) feedback.textContent = ''
      current.selectOnly(ids)
    } else {
      undo.hidden = true
      feedback.textContent = text(
        'empty',
        '畫面內沒有相符圖層，已保留勾選。',
        'No matches in view. Selection unchanged.',
      )
    }
  })
  const done = doc.createElement('button')
  done.dataset.done = ''
  done.type = 'button'
  done.className = 'sigil-btn'
  done.setAttribute('aria-keyshortcuts', 'Escape')
  done.addEventListener('click', () => current?.finish())
  const edit = doc.createElement('button')
  edit.type = 'button'
  edit.className = 'sigil-btn'
  edit.dataset.edit = ''
  edit.setAttribute('aria-haspopup', 'menu')
  edit.setAttribute('aria-expanded', 'false')
  edit.setAttribute('aria-keyshortcuts', 'Shift+F10')
  edit.addEventListener('click', () => openActions())
  edit.addEventListener('keydown', (event) => {
    const contextKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)
    if ((event.key !== 'ArrowDown' && !contextKey) || event.isComposing) return
    event.preventDefault()
    if (edit.getAttribute('aria-expanded') !== 'true') openActions()
  })
  bar.addEventListener('keydown', (event) => {
    if (historyKey(event)) return
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (!cancelBox()) current?.finish()
  })
  bar.append(
    style,
    hint,
    review,
    count,
    selection.element,
    nextCount,
    included,
    excluded,
    boxToggle,
    boxControls,
    inView,
    done,
    edit,
    message,
  )
  mount.append(bar)

  let current: CanvasLayerMatches | null = null
  const marked = new Map<string, Element>()
  let hovered: string | null = null
  let armed: MatchBoxMode | undefined
  const previewed = new Set<string>()
  const dimmed: Element[] = []
  const historyHighlights: Element[] = []
  function historyKey(event: KeyboardEvent) {
    if (!current?.selectionHistory || armed || box.active) return false
    return handlePickShortcut(event, current.selectionHistory.step)
  }

  function previewHistory(direction?: PickDirection) {
    for (const element of historyHighlights) element.removeAttribute('data-sigil-match-box-hit')
    historyHighlights.length = 0
    if (!nextCount.hidden) current?.previewSelection?.(null)
    nextCount.hidden = true
    if (!direction || !current || armed || box.active) return
    const target = current.selectionHistory?.[direction]
    if (!target) return
    const retained = target.retained ?? current.eligible
    current.previewSelection?.(retained)
    let additions = 0
    let removals = 0
    for (const id of current.eligible) {
      const add = current.excluded.has(id)
      if (retained.has(id) !== add) continue
      if (add) additions++
      else removals++
      const element = marked.get(id)
      if (!element) continue
      element.setAttribute('data-sigil-match-box-hit', add ? 'add' : 'remove')
      historyHighlights.push(element)
    }
    added.hidden = !additions
    removed.hidden = !removals
    added.textContent = text('add_count', '加回 {count}', 'Add {count}').replace(
      '{count}',
      String(additions),
    )
    removed.textContent = text('remove_count', '排除 {count}', 'Remove {count}').replace(
      '{count}',
      String(removals),
    )
    total.textContent = '→ ' + target.count
    nextCount.toggleAttribute('data-wide', current.eligible.size >= 100)
    nextCount.hidden = false
  }

  function openActions(id?: string | null) {
    if (!current?.actions || current.actions.disabled || armed || box.active) return
    if (id !== undefined && (!id || !marked.has(id) || current.excluded.has(id))) return
    hover(null)
    current.actions.open(edit)
  }

  function changes(id: string, mode: MatchBoxMode) {
    return mode === 'replace' || current?.excluded.has(id) === (mode === 'add')
  }

  function previewBox(
    hits: ReadonlySet<string>,
    mode: MatchBoxMode,
    visible: readonly { element: Element }[] = [],
  ) {
    if (hits.size === previewed.size && [...hits].every((id) => previewed.has(id))) return
    for (const id of previewed) {
      if (hits.has(id)) continue
      marked.get(id)?.removeAttribute('data-sigil-match-box-hit')
      previewed.delete(id)
    }
    for (const id of hits) {
      if (previewed.has(id)) continue
      marked.get(id)?.setAttribute('data-sigil-match-box-hit', mode)
      previewed.add(id)
    }
    if (mode === 'replace' && hits.size && !dimmed.length) {
      for (const { element } of visible) {
        dimmed.push(element)
        element.setAttribute('data-sigil-match-replacing', '')
      }
    } else if (!hits.size) {
      for (const element of dimmed) element.removeAttribute('data-sigil-match-replacing')
      dimmed.length = 0
    }
    current?.previewBox?.(hits, mode)
  }

  const box = createMatchBox(viewport, frame, overlay, {
    suppressClick,
    preview(ids, mode, candidates) {
      hover(null)
      const hits = new Set(ids.filter((id) => changes(id, mode)))
      previewBox(hits, mode, candidates)
      return modeLabel(mode) + ' · ' + hits.size
    },
    finish(ids, mode) {
      previewBox(new Set(), mode)
      armBox(undefined)
      if (!current || !ids) return
      undo.hidden = true
      if (!ids.length) {
        feedback.textContent = text(
          'box_empty',
          '框內沒有相符圖層，已保留勾選。',
          'No matches in the box. Selection unchanged.',
        )
        return
      }
      if (!ids.some((id) => changes(id, mode))) {
        feedback.textContent =
          mode === 'add'
            ? text(
                'box_included',
                '框內的相符圖層都已勾選。',
                'All matches in the box are already selected.',
              )
            : text(
                'box_excluded',
                '框內的相符圖層都已排除。',
                'All matches in the box are already excluded.',
              )
        return
      }
      if (mode === 'replace') current.selectOnly(ids)
      else {
        const { eligible, excluded } = current
        const hits = new Set(ids)
        current.selectOnly(
          [...eligible].filter((id) => (hits.has(id) ? mode === 'add' : !excluded.has(id))),
        )
      }
    },
  })

  function modeLabel(mode: MatchBoxMode) {
    if (mode === 'add') return text('box_add', '加選', 'Add')
    if (mode === 'remove') return text('box_remove', '排除', 'Remove')
    return text('box_replace', '重選', 'Replace')
  }

  function armBox(mode?: MatchBoxMode) {
    previewHistory()
    armed = mode
    syncReview()
    bar.toggleAttribute('data-box', !!mode)
    overlay.toggleAttribute('data-match-box', !!mode)
    boxControls.hidden = !mode
    modeButtons.forEach((button, index) =>
      button.setAttribute('aria-pressed', String(mode === modes[index])),
    )
    hint.textContent = mode
      ? text('box_hint', '在畫布上拖曳框選', 'Drag a box on the canvas')
      : text('hint', '點選或拖曳框選', 'Click or drag to select')
    if (mode) {
      undo.hidden = true
      feedback.textContent = ''
      hover(null)
    }
  }

  function cancelBox() {
    const explicit = !!armed
    if (!box.active && !explicit) return false
    if (box.active) box.cancel()
    else armBox(undefined)
    if (explicit) boxToggle.focus({ preventScroll: true })
    return true
  }

  function text(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.matches_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function translate() {
    selection.translate()
    selection.update(current?.selectionHistory, current?.eligible.size ?? 0)
    undo.hidden = true
    feedback.textContent = ''
    undo.textContent = text('undo', '復原', 'Undo')
    undo.setAttribute('aria-label', text('undo_title', '復原這次批次編輯', 'Undo batch edit'))
    bar.setAttribute('aria-label', text('title', '在畫布上勾選圖層', 'Choose layers on canvas'))
    reviewLabel.textContent = text('review', '核對', 'Review')
    review.title = text('review_title', '核對勾選範圍', 'Review selection')
    const title = text('box', '框選', 'Box select')
    boxToggle.setAttribute('aria-label', title)
    boxControls.setAttribute('aria-label', title)
    boxTitle.textContent = title
    boxToggle.title = text(
      'box_title',
      '拖曳框選，Shift 加選，Alt 排除',
      'Drag to select. Shift adds, Alt removes.',
    )
    cancel.textContent = text('box_cancel', '取消', 'Cancel')
    modeButtons.forEach((button, index) => (button.textContent = modeLabel(modes[index]!)))
    armBox(armed)
    included.textContent = text('included', '已勾選', 'Selected')
    excluded.textContent = text('excluded', '已排除', 'Excluded')
    viewTitle.textContent = text('in_view', '只選畫面內', 'In view only')
    compactViewTitle.textContent = text('in_view_short', '畫面內', 'In view')
    inView.setAttribute('aria-label', viewTitle.textContent)
    inView.title = text(
      'in_view_hint',
      '只勾選目前畫布內可見的相符圖層',
      'Select only matching layers visible in the canvas',
    )
    done.textContent = text('done', '完成', 'Done')
    done.title = text(
      'done_hint',
      '保留勾選並返回搜尋結果 (Esc)',
      'Keep selection and return to results (Esc)',
    )
    edit.textContent = text('edit', '編輯', 'Edit')
    const editTitle = text('edit_title', '編輯勾選圖層', 'Edit selected layers')
    edit.setAttribute('aria-label', editTitle)
    edit.title = editTitle + ' (Shift+F10)'
  }

  function hover(id: string | null) {
    const next = id && marked.has(id) ? id : null
    if (next !== hovered) {
      if (hovered) marked.get(hovered)?.removeAttribute('data-sigil-match-hover')
      hovered = next
      if (next) marked.get(next)?.setAttribute('data-sigil-match-hover', '')
      current?.hover(next)
    }
    return !!next
  }

  function syncReview() {
    review.hidden = !current?.review || !!armed
    if (review.hidden) {
      if (review.contains(count)) review.after(count)
      return
    }
    if (!review.contains(count)) review.append(count)
    review.toggleAttribute('data-wide', count.textContent.length > 8)
    review.setAttribute('aria-label', review.title + ' · ' + count.textContent)
  }

  function paint() {
    if (!current) return
    feedback.textContent = current.notice ?? ''
    undo.hidden = !current.notice || !current.undo
    edit.hidden = !current.actions
    // Keep focus on the toolbar when an edit removes every selected match.
    edit.setAttribute('aria-disabled', String(!current.actions || current.actions.disabled))
    count.textContent = `${current.eligible.size - current.excluded.size} / ${current.eligible.size}`
    syncReview()
    for (const [id, element] of marked) {
      const value = current.excluded.has(id) ? 'excluded' : 'included'
      if (element.getAttribute('data-sigil-layer-match') !== value)
        element.setAttribute('data-sigil-layer-match', value)
    }
  }

  function refresh() {
    previewHistory()
    box.cancel()
    if (armed) armBox(undefined)
    hover(null)
    for (const element of marked.values()) element.removeAttribute('data-sigil-layer-match')
    marked.clear()
    const doc = frame.contentDocument
    if (!current || !doc) return
    // Reuse this index while the user changes only the checked state.
    for (const element of doc.querySelectorAll('[data-sigil-id]')) {
      const id = element.getAttribute('data-sigil-id')!
      if (current.eligible.has(id) && !marked.has(id)) marked.set(id, element)
    }
    paint()
  }

  translate()
  return {
    get active() {
      return !!current
    },
    set(next: CanvasLayerMatches | null) {
      previewHistory()
      if (current !== next) box.cancel()
      const changed = current?.eligible !== next?.eligible
      if (changed) hover(null)
      current?.selectionHistory?.setPreview?.(undefined)
      current = next
      next?.selectionHistory?.setPreview?.(previewHistory)
      selection.update(next?.selectionHistory, next?.eligible.size ?? 0)
      if (changed) {
        viewport.toggleAttribute('data-picking-layer-matches', !!next)
        bar.hidden = !next
        refresh()
      } else paint()
    },
    hover,
    historyKey,
    openActions,
    get dragging() {
      return box.active
    },
    get armed() {
      return !!armed
    },
    startBox(event: PointerEvent) {
      if (!current) return
      previewHistory()
      box.start(event, current.eligible, armed)
    },
    cancelBox,
    cancelDrag: box.cancel,
    toggle(id: string | null, extend: boolean) {
      if (id && marked.has(id)) current?.toggle(id, extend)
    },
    finish: () => current?.finish(),
    translate,
    refresh,
    destroy() {
      previewHistory()
      current?.selectionHistory?.setPreview?.(undefined)
      selection.update(undefined, 0)
      current = null
      viewport.removeAttribute('data-picking-layer-matches')
      refresh()
      bar.remove()
    },
  }
}
