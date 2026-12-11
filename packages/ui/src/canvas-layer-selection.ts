import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { LayerSelectionState } from './layer-batch.js'

const styles = `
.sigil-canvas-layer-selection {
  --selection-bg:var(--sigil-color-surface,#fff); --selection-text:var(--sigil-color-text,#0f172a);
  --selection-line:var(--sigil-color-border,#cbd5e1); --selection-active:var(--sigil-color-accent-soft,#eef2ff);
  --selection-accent:var(--sigil-color-accent,#4338ca);
  box-sizing:border-box; display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px;
  padding:4px 8px; margin:0; min-width:0; color:var(--selection-text);
  background:var(--selection-bg); border:1px solid var(--selection-line);
  border-radius:var(--sigil-radius-sm,6px); font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-canvas-layer-selection {
  --selection-bg:var(--sigil-color-surface,#1e293b); --selection-text:var(--sigil-color-text,#f1f5f9);
  --selection-line:var(--sigil-color-border,#64748b); --selection-active:var(--sigil-color-accent-soft,#343d61);
  --selection-accent:var(--sigil-color-accent,#a5b4fc);
}
.sigil-canvas-layer-selection[hidden] { display:none; }
.sigil-canvas-layer-selection[data-floating] { position:absolute; inset:auto 8px 8px; z-index:3; }
.sigil-canvas-layer-selection-status { flex:1 1 7em; min-width:0; overflow-wrap:anywhere; }
.sigil-canvas-layer-selection[data-invalid] .sigil-canvas-layer-selection-status { flex-basis:100%; }
.sigil-canvas-layer-selection button {
  min-height:30px; max-inline-size:100%; padding:4px 8px; font:inherit;
  color:inherit; background:var(--selection-bg); border:1px solid var(--selection-line); border-radius:5px;
}
.sigil-canvas-layer-selection button:focus-visible { outline:2px solid var(--sigil-color-focus,var(--selection-accent)); outline-offset:-2px; }
.sigil-canvas-layer-selection [hidden] { display:none; }
.sigil-canvas-layer-selection-result {
  display:flex; flex:1 1 100%; flex-wrap:wrap; align-items:center; gap:4px 8px; min-width:0; padding-inline-start:6px;
  border-inline-start:2px solid #c026d3;
}
.sigil-canvas-layer-selection-readout { display:flex; flex:1 1 7rem; align-items:center; gap:4px; min-width:0; }
.sigil-canvas-layer-selection-result[data-pair] .sigil-canvas-layer-selection-readout { flex-basis:10.5rem; }
.sigil-canvas-layer-selection-gap { margin-inline-start:auto; }
.sigil-canvas-layer-selection-overview-short { display:none; }
.sigil-canvas-layer-selection-reading {
  display:grid; gap:2px; flex:1 1 0; min-width:0;
  font-variant-numeric:tabular-nums; line-height:1.2; overflow-wrap:anywhere;
}
.sigil-canvas-layer-selection-result button { min-width:30px; align-self:center; }
.sigil-canvas-layer-selection-result button[aria-disabled=true] { opacity:.5; }
.sigil-canvas-layer-selection-result button:dir(rtl) > span { display:inline-block; transform:scaleX(-1); }
.sigil-canvas-layer-selection-pair { color:var(--selection-accent); font-weight:600; }
.sigil-canvas-layer-selection button[aria-pressed=true] {
  color:var(--selection-accent); background:var(--selection-active);
  border-color:currentColor;
}
.sigil-canvas-select-toggle { min-height:44px; min-width:44px; white-space:nowrap; }
.sigil-canvas-select-toggle[aria-pressed=true] {
  color:var(--sigil-color-accent,#4338ca); background:var(--sigil-color-accent-soft,#eef2ff);
  border-color:currentColor; font-weight:600;
}
@media (pointer:coarse), (max-width:480px) {
  .sigil-canvas-layer-selection button { min-height:44px; min-width:44px; }
}
@media (max-width:480px) {
  .sigil-canvas-layer-selection-result[data-pair] {display:grid;grid-template-columns:minmax(0,1fr) auto auto;}
  .sigil-canvas-layer-selection-result[data-pair]:not(:has(.sigil-canvas-layer-selection-gap:not([hidden]))) {
    grid-template-columns:minmax(0,1fr) auto;
  }
  .sigil-canvas-layer-selection-pair {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .sigil-canvas-layer-selection-overview-long {display:none;}
  .sigil-canvas-layer-selection-overview-short {display:inline;}
}
`

export function createCanvasLayerSelection(
  mount: HTMLElement,
  options: {
    floating: boolean
    i18n?: I18n
    toggleMount?: HTMLElement
    toggle(): void
    open(trigger: HTMLButtonElement): (() => void) | undefined
    align(trigger: HTMLButtonElement): void
    adjustGap(trigger: HTMLButtonElement): void
    measure(): void
    stepMeasurement(direction: -1 | 1): void
    openMeasurementOverview(trigger: HTMLButtonElement): void
    boxSelect(): void
    clear(): void
  },
) {
  const doc = mount.ownerDocument
  const bar = doc.createElement('div')
  bar.className = 'sigil-canvas-layer-selection'
  bar.setAttribute('role', 'group')
  bar.toggleAttribute('data-floating', options.floating)
  bar.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  const status = doc.createElement('span')
  status.className = 'sigil-canvas-layer-selection-status'
  status.setAttribute('role', 'status')
  function button() {
    const element = doc.createElement('button')
    element.type = 'button'
    element.className = 'sigil-btn'
    return element
  }
  const actions = button()
  const align = button()
  align.setAttribute('aria-haspopup', 'dialog')
  align.addEventListener('click', () => options.align(align))
  const measure = button()
  const result = doc.createElement('div')
  result.className = 'sigil-canvas-layer-selection-result'
  result.id = 'sigil-selection-measurement-' + createId()
  result.hidden = true
  const readout = doc.createElement('div')
  readout.className = 'sigil-canvas-layer-selection-readout'
  const reading = doc.createElement('div')
  reading.className = 'sigil-canvas-layer-selection-reading'
  reading.setAttribute('aria-live', 'polite')
  reading.setAttribute('aria-atomic', 'true')
  const pairLabel = doc.createElement('span')
  pairLabel.className = 'sigil-canvas-layer-selection-pair'
  const measurement = doc.createElement('span')
  measurement.className = 'sigil-canvas-layer-selection-measurement'
  function step(direction: -1 | 1) {
    const control = button()
    const arrow = doc.createElement('span')
    arrow.setAttribute('aria-hidden', 'true')
    arrow.textContent = direction < 0 ? '←' : '→'
    control.append(arrow)
    control.addEventListener('click', () => {
      if (!result.hidden && !control.hidden && control.getAttribute('aria-disabled') === 'false')
        options.stepMeasurement(direction)
    })
    return control
  }
  const previousPair = step(-1)
  const nextPair = step(1)
  const adjustGap = button()
  adjustGap.classList.add('sigil-canvas-layer-selection-gap')
  adjustGap.hidden = true
  adjustGap.addEventListener('click', () => options.adjustGap(adjustGap))
  const overview = button()
  overview.hidden = true
  overview.setAttribute('aria-haspopup', 'dialog')
  const overviewLabel = doc.createElement('span')
  overviewLabel.className = 'sigil-canvas-layer-selection-overview-long'
  const compactLabel = doc.createElement('span')
  compactLabel.className = 'sigil-canvas-layer-selection-overview-short'
  overview.append(overviewLabel, compactLabel)
  overview.addEventListener('click', () => options.openMeasurementOverview(overview))
  reading.append(pairLabel, measurement)
  readout.append(previousPair, reading, nextPair)
  result.append(readout, overview, adjustGap)
  measure.setAttribute('aria-controls', result.id)
  measure.addEventListener('click', options.measure)
  const clear = button()
  const box = button()
  box.hidden = true
  box.addEventListener('click', options.boxSelect)
  const toggle = options.toggleMount ? button() : undefined
  if (toggle) {
    toggle.classList.add('sigil-canvas-select-toggle')
    toggle.hidden = true
    toggle.addEventListener('click', options.toggle)
    options.toggleMount?.append(toggle)
  }
  let closeMenu: (() => void) | undefined
  let actionMode: 'menu' | 'reveal' | 'hidden' = 'hidden'
  const open = () => {
    closeMenu = options.open(actions)
  }
  actions.addEventListener('click', open)
  actions.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' || actions.getAttribute('aria-haspopup') !== 'menu') return
    event.preventDefault()
    open()
  })
  clear.addEventListener('click', options.clear)
  bar.append(style, status, actions, align, measure, box, clear, result)
  mount.append(bar)

  function text(key: string, zh: string, en: string) {
    const { i18n } = options
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.layer_selection_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  return {
    element: bar,
    toggle,
    showMeasurement(value: string) {
      if (measurement.textContent !== value) measurement.textContent = value
    },
    focusActions() {
      if (!bar.closest('[hidden],[inert]') && !actions.hidden && !actions.disabled)
        actions.focus({ preventScroll: true })
    },
    focusBox() {
      if (!box.closest('[hidden],[inert]')) box.focus({ preventScroll: true })
    },
    setActions(mode: 'menu' | 'reveal' | 'hidden') {
      closeMenu?.()
      closeMenu = undefined
      actionMode = mode
      actions.classList.toggle('sigil-layer-batch-actions', mode === 'menu')
      if (mode === 'menu') {
        actions.setAttribute('aria-haspopup', 'menu')
        actions.setAttribute('aria-expanded', 'false')
      } else {
        actions.removeAttribute('aria-haspopup')
        actions.removeAttribute('aria-expanded')
      }
    },
    update(
      state: LayerSelectionState,
      settings: {
        visible: boolean
        choosing: boolean
        canToggle: boolean
        announce: boolean
        canAlign: boolean
        canMeasure: boolean
        canAdjustGap: boolean
        measuring: boolean
        measurementPair?: { index: number; count: number; names: readonly string[] }
        canBoxSelect: boolean
        boxSelecting: boolean
        boxMissed: boolean
      },
    ) {
      const { visible, choosing, canToggle, announce, canBoxSelect, boxSelecting, boxMissed } =
        settings
      if (toggle) {
        toggle.hidden = !visible || !canToggle
        toggle.textContent = text('start', '多選', 'Select')
        toggle.setAttribute(
          'aria-label',
          text('start_label', '畫布多選', 'Select layers on canvas'),
        )
        toggle.setAttribute('aria-pressed', String(choosing))
      }
      const hasControls = !!state.ids.size || state.invalid || choosing
      bar.hidden = !visible || (!hasControls && !state.message)
      if (bar.hidden) {
        closeMenu?.()
        closeMenu = undefined
        return
      }
      bar.toggleAttribute('data-has-selection', state.ids.size > 0 || choosing)
      bar.toggleAttribute('data-invalid', state.invalid)
      status.setAttribute(
        'aria-live',
        announce || state.message || boxSelecting || boxMissed ? 'polite' : 'off',
      )
      bar.setAttribute('aria-label', text('label', '畫布多選', 'Canvas selection'))
      const count = state.ids.size
      const label = text(
        count === 1 ? 'count_one' : 'count',
        '已選 {count} 個元件',
        count === 1 ? '{count} layer selected' : '{count} layers selected',
      ).replace('{count}', String(count))
      const message = state.invalid
        ? (count ? label + '。' : '') +
          (state.message ??
            text(
              'invalid',
              '請選取同一容器內、未被鎖定元件隔開的圖層。',
              'Choose siblings on the same side of locked layers.',
            ))
        : (state.message ??
          (choosing && !count
            ? text('instruction', '點選畫布上的同層元件。', 'Tap sibling components on the canvas.')
            : label))
      const boxMessage = boxSelecting
        ? text(
            'box_instruction',
            '拖曳框住要選取的同層元件。',
            'Drag a rectangle over sibling layers.',
          )
        : boxMissed
          ? text(
              'box_empty',
              '範圍內沒有可選的同層元件。',
              'No selectable sibling layers in the rectangle.',
            )
          : message
      if (status.textContent !== boxMessage) status.textContent = boxMessage
      actions.textContent = text('actions', '圖層動作', 'Layer actions')
      actions.hidden =
        boxSelecting ||
        !!state.choosingRange ||
        (!count && choosing) ||
        !hasControls ||
        actionMode === 'hidden'
      actions.disabled = !count
      align.textContent = text('align', '對齊', 'Align')
      align.setAttribute('aria-label', text('align_label', '對齊所選圖層', 'Align selected layers'))
      align.hidden = boxSelecting || !settings.canAlign
      const hadPairFocus = doc.activeElement === previousPair || doc.activeElement === nextPair
      const hadGapFocus = doc.activeElement === adjustGap
      const hadOverviewFocus = doc.activeElement === overview
      measure.textContent = text('measure', '量測距離', 'Measure spacing')
      measure.hidden = boxSelecting || !settings.canMeasure
      measure.setAttribute('aria-pressed', String(settings.measuring))
      result.hidden = !settings.measuring
      const pair = settings.measurementPair
      result.toggleAttribute('data-pair', !!pair)
      overviewLabel.textContent = text('overview_short', '總覽', 'Overview')
      compactLabel.textContent = text('overview_compact', '總覽', 'All')
      overview.title = text('overview', '距離總覽', 'Spacing overview')
      overview.setAttribute('aria-label', overview.title)
      overview.hidden = !pair || result.hidden
      adjustGap.textContent = text('gap', '間距', 'Gaps')
      adjustGap.title = text('adjust_gap', '調整容器間距', 'Adjust container gaps')
      adjustGap.setAttribute('aria-label', adjustGap.title)
      adjustGap.hidden = !settings.measuring || !settings.canAdjustGap
      pairLabel.hidden = previousPair.hidden = nextPair.hidden = !pair
      if (pair) {
        const caption =
          text('measure_pair', '第 {index}／{count} 組', 'Pair {index} of {count}')
            .replace('{index}', String(pair.index + 1))
            .replace('{count}', String(pair.count)) +
          ' · ' +
          pair.names.join(' ↔ ')
        if (pairLabel.textContent !== caption) {
          pairLabel.textContent = caption
          pairLabel.title = caption
        }
        previousPair.title = text('measure_previous', '上一組距離', 'Previous pair')
        nextPair.title = text('measure_next', '下一組距離', 'Next pair')
        previousPair.setAttribute('aria-label', previousPair.title)
        nextPair.setAttribute('aria-label', nextPair.title)
        previousPair.setAttribute('aria-disabled', String(pair.index === 0))
        nextPair.setAttribute('aria-disabled', String(pair.index === pair.count - 1))
      }
      box.textContent = boxSelecting
        ? text('box_cancel', '取消框選', 'Cancel box selection')
        : text('box_start', '框選同層', 'Box select siblings')
      box.hidden = !canBoxSelect && !boxSelecting
      clear.textContent = state.choosingRange
        ? text('cancel_range', '取消連選', 'Cancel range')
        : text('clear', '取消多選', 'Clear multi-selection')
      clear.hidden = boxSelecting || !hasControls
      if (align.hidden && doc.activeElement === align) {
        const fallback = !actions.hidden && !actions.disabled ? actions : clear
        if (!fallback.hidden) fallback.focus({ preventScroll: true })
      }
      if (
        (!pair && hadPairFocus) ||
        (adjustGap.hidden && hadGapFocus) ||
        (overview.hidden && hadOverviewFocus)
      ) {
        const fallback = measure.hidden ? clear : measure
        if (!fallback.hidden) fallback.focus({ preventScroll: true })
      }
    },
    destroy() {
      closeMenu?.()
      bar.remove()
      toggle?.remove()
    },
  }
}
