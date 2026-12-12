import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { boxSides, type BoxSide } from './box-spacing.js'
import { canvasComputedStylesCss, createCanvasComputedStyles } from './canvas-computed-styles.js'
import type { LayoutAction } from './canvas-layout-edit.js'
import type { TextSpacingScope } from './canvas-text-spacing-grips.js'
import { subscribeLocale, uiText } from './i18n.js'

const rows = ['margin', 'border', 'padding'] as const
export type BoxModelRow = (typeof rows)[number]

const labels = {
  title: ['檢查盒模型', 'Inspect box model'],
  close: ['關閉', 'Close'],
  refresh: ['重新量測', 'Measure again'],
  refreshStyles: ['更新樣式值', 'Refresh style values'],
  box: ['盒模型', 'Box model'],
  computed: ['生效樣式', 'Computed styles'],
  margin: ['外距', 'Margin'],
  border: ['邊框', 'Border'],
  padding: ['內距', 'Padding'],
  top: ['上', 'Top'],
  right: ['右', 'Right'],
  bottom: ['下', 'Bottom'],
  left: ['左', 'Left'],
  widthHeight: ['CSS 寬 × 高', 'CSS width × height'],
  contentSizing: ['以內容盒計算', 'Content-box sizing'],
  borderSizing: ['以邊框盒計算', 'Border-box sizing'],
  values: ['四邊的 CSS 數值', 'CSS values by side'],
  hint: ['點選數值可調整該邊。', 'Choose a value to adjust that side.'],
  edit: ['調整{side}側{row}（{value}）', 'Adjust {side} {row} ({value})'],
  unavailable: [
    '目前畫布上的元件沒有可量測的盒。',
    'This component has no measurable box on the canvas.',
  ],
} as const

const styles = `
.sigil-box-model {
  --box-margin:#b86d1d;--box-border:#8a689f;--box-padding:#227a6b;
  box-sizing:border-box;inline-size:min(32rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);
  padding:12px;overflow:auto;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a35;color-scheme:light;
}
.sigil-box-model.sigil-theme-dark {
  --box-margin:#f6bc76;--box-border:#c4a9df;--box-padding:#78d6c6;
  background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);color-scheme:dark;
}
.sigil-box-model::backdrop {background:#0f172a70;}
.sigil-box-model[open] {display:grid;gap:10px;}
.sigil-box-model > [hidden] {display:none;}
.sigil-box-model header,.sigil-box-model footer {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-box-model header > div {min-inline-size:0;}
.sigil-box-model :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-box-model h2 {font-size:1.125rem;}
.sigil-box-model small {color:var(--sigil-color-muted,#475569);}
.sigil-box-model.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-box-model button {
  box-sizing:border-box;min-inline-size:44px;min-block-size:44px;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:6px;padding:4px 8px;background:transparent;color:inherit;font:inherit;cursor:pointer;
}
.sigil-box-model button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-box-model button:active {background:var(--sigil-color-accent-soft,#818cf833);}
.sigil-box-model :is(header,footer) button {flex:none;white-space:nowrap;}
.sigil-box-model footer small {margin-inline-end:auto;}
.sigil-box-model .sigil-box-model-context {display:flex;flex-wrap:wrap;align-items:baseline;column-gap:8px;}
.sigil-box-model .sigil-box-model-viewport {white-space:nowrap;}
.sigil-box-model [data-band=margin] {--box-band:var(--box-margin);}
.sigil-box-model [data-band=border] {--box-band:var(--box-border);}
.sigil-box-model [data-band=padding] {--box-band:var(--box-padding);}
.sigil-box-model .sigil-box-band {
  padding:clamp(5px,1.6vw,9px);border:1px solid var(--box-band);border-radius:5px;
  background:color-mix(in srgb,var(--box-band) 15%,var(--sigil-color-surface,#fff));
}
.sigil-box-model.sigil-theme-dark .sigil-box-band {
  background:color-mix(in srgb,var(--box-band) 17%,var(--sigil-color-surface,#1e293b));
}
.sigil-box-model .sigil-box-content {text-align:center;padding:4px;}
.sigil-box-model .sigil-box-value {font:600 16px/1.35 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-box-model table {width:100%;table-layout:fixed;border-spacing:4px 5px;}
.sigil-box-model th {font-weight:600;padding:0;}
.sigil-box-model thead td:first-child {width:4rem;}
.sigil-box-model tbody th {text-align:start;border-inline-start:3px solid var(--box-band);padding-inline-start:4px;}
.sigil-box-model td {text-align:center;padding:0;}
.sigil-box-model td button {padding-inline:2px;inline-size:100%;}
.sigil-box-model :is(td,button,.sigil-box-value) {font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
.sigil-box-model footer {justify-content:flex-end;}
@media (max-width:420px) {
  .sigil-box-model th {font-size:12px;}
}
`

export function openCanvasBoxModel(options: {
  trigger: HTMLElement
  iframe: HTMLIFrameElement
  engine: Engine
  i18n?: I18n
  context():
    | {
        name: string
        viewport: string
        target: Element | null
        node: ComponentNode
        device: ResponsiveDevice
      }
    | undefined
  canEdit(row: BoxModelRow): boolean
  edit(row: BoxModelRow, side: BoxSide): void
  canEditComputed(action: LayoutAction): boolean
  editComputed(
    action: LayoutAction,
    side: BoxSide | undefined,
    finish: (restoreFocus: boolean) => boolean,
    spacingScope?: TextSpacingScope,
  ): boolean
  onClose(): void
}) {
  const { trigger, iframe, engine, i18n } = options
  const doc = trigger.ownerDocument
  const win = doc.defaultView!
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-box-model'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles + canvasComputedStylesCss
  const title = doc.createElement('h2')
  title.id = 'sigil-box-model-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const header = doc.createElement('header')
  const caption = doc.createElement('div')
  const context = doc.createElement('div')
  context.className = 'sigil-box-model-context'
  const name = doc.createElement('p')
  const viewport = doc.createElement('small')
  viewport.className = 'sigil-box-model-viewport'
  context.append(name, viewport)
  caption.append(title, context)
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  header.append(caption, closeButton)

  const views = doc.createElement('div')
  views.className = 'sigil-box-model-views'
  const boxView = doc.createElement('button')
  const computedView = doc.createElement('button')
  boxView.type = computedView.type = 'button'
  views.append(boxView, computedView)
  const computedStyles = createCanvasComputedStyles(doc, i18n, translate, {
    canEdit: options.canEditComputed,
    edit(property, { action, side }) {
      if (closed || editingComputed || !options.context()) return refresh()
      editingComputed = true
      dialog.close()

      function resume(restoreFocus: boolean, unavailable = false) {
        if (closed) return false
        if (!restoreFocus || !options.context()) {
          close(false)
          return false
        }
        editingComputed = false
        dialog.showModal()
        render()
        computedStyles.focusEdit(property, unavailable)
        return true
      }

      const spacingScope =
        property === 'line-height' || property === 'letter-spacing' ? property : undefined
      if (
        !options.canEditComputed(action) ||
        !options.editComputed(action, side, resume, spacingScope)
      )
        resume(true, true)
    },
  })
  computedStyles.element.id = title.id + '-computed'
  computedView.setAttribute('aria-controls', computedStyles.element.id)

  const content = doc.createElement('div')
  content.className = 'sigil-box-content'
  const sizeLabel = doc.createElement('p')
  const size = doc.createElement('p')
  size.className = 'sigil-box-value'
  const sizing = doc.createElement('small')
  content.append(sizeLabel, size, sizing)
  const diagram = [...rows].reverse().reduce((inside, row) => {
    const band = doc.createElement('div')
    band.className = 'sigil-box-band'
    band.dataset.band = row
    band.append(inside)
    return band
  }, content)

  const table = doc.createElement('table')
  const sideLabels = boxSides.map((side) => ({ side, cell: doc.createElement('th') }))
  const tableHead = table.createTHead().insertRow()
  tableHead.append(doc.createElement('td'))
  for (const { cell } of sideLabels) {
    cell.scope = 'col'
    tableHead.append(cell)
  }
  const tbody = table.createTBody()
  const rowViews = rows.map((row) => {
    const tr = tbody.insertRow()
    tr.dataset.band = row
    const heading = doc.createElement('th')
    heading.scope = 'row'
    tr.append(heading)
    const values = boxSides.map((side) => {
      const cell = tr.insertCell()
      const text = doc.createElement('span')
      const button = doc.createElement('button')
      button.type = 'button'
      button.addEventListener('click', () => {
        if (!options.context() || !options.canEdit(row)) return refresh()
        close(false)
        options.edit(row, side)
      })
      cell.append(text, button)
      return { side, text, button }
    })
    return { row, heading, values }
  })
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const hint = doc.createElement('small')
  const measure = doc.createElement('button')
  measure.type = 'button'
  footer.append(hint, measure)
  dialog.append(style, header, views, diagram, table, status, computedStyles.element, footer)

  let pending: number | undefined
  let closed = false
  let editingComputed = false
  let showComputed = false
  let watched: Element | null = null
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : undefined
  function translate(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.box_model_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function t(key: keyof typeof labels) {
    const [zh, en] = labels[key]
    return translate(key, zh, en)
  }
  function selectView(computed: boolean) {
    if (showComputed === computed) return
    showComputed = computed
    render()
  }
  function render() {
    if (editingComputed) return
    const current = options.context()
    if (!current) return close()
    const { target } = current
    if (target !== watched) {
      if (watched) observer?.unobserve(watched)
      if (target) observer?.observe(target)
      watched = target
    }
    const computed = target?.ownerDocument.defaultView?.getComputedStyle(target)
    const active = doc.activeElement
    title.textContent = t('title')
    closeButton.textContent = t('close')
    name.textContent = current.name
    viewport.textContent = current.viewport
    boxView.textContent = t('box')
    boxView.setAttribute('aria-pressed', String(!showComputed))
    computedView.textContent = t('computed')
    computedView.setAttribute('aria-pressed', String(showComputed))
    computedStyles.element.hidden = !showComputed
    measure.textContent = t(showComputed ? 'refreshStyles' : 'refresh')
    if (showComputed) {
      diagram.hidden = table.hidden = status.hidden = hint.hidden = true
      computedStyles.update(computed, current.node, current.device)
      return
    }
    const measurable = computed && !!target?.getClientRects().length
    diagram.hidden = table.hidden = !measurable
    status.hidden = !!measurable
    status.textContent = measurable ? '' : t('unavailable')
    if (!measurable) {
      hint.hidden = true
      if (table.contains(active)) closeButton.focus({ preventScroll: true })
      return
    }
    sizeLabel.textContent = t('widthHeight')
    size.textContent = `${computed.width || '—'} × ${computed.height || '—'}`
    sizing.textContent = t(computed.boxSizing === 'border-box' ? 'borderSizing' : 'contentSizing')
    table.setAttribute('aria-label', t('values'))
    for (const { side, cell } of sideLabels) cell.textContent = t(side)
    let anyEditable = false
    for (const { row, heading, values } of rowViews) {
      const editable = options.canEdit(row)
      anyEditable ||= editable
      const rowLabel = t(row)
      heading.textContent = rowLabel
      for (const { side, text, button } of values) {
        const property = row === 'border' ? `border-${side}-width` : `${row}-${side}`
        const value = computed.getPropertyValue(property).trim() || '—'
        text.textContent = value
        button.textContent = value
        text.hidden = editable
        if (!editable && doc.activeElement === button) closeButton.focus({ preventScroll: true })
        button.hidden = !editable
        button.setAttribute(
          'aria-label',
          t('edit').replace('{side}', t(side)).replace('{row}', rowLabel).replace('{value}', value),
        )
      }
    }
    hint.textContent = t('hint')
    hint.hidden = !anyEditable
  }
  function refresh() {
    if (closed || editingComputed || pending !== undefined) return
    pending = win.requestAnimationFrame(() => {
      pending = undefined
      render()
    })
  }
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    if (pending !== undefined) win.cancelAnimationFrame(pending)
    observer?.disconnect()
    iframe.removeEventListener('load', refresh)
    stopEngine()
    stopLocale()
    dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  closeButton.addEventListener('click', () => close())
  boxView.addEventListener('click', () => selectView(false))
  computedView.addEventListener('click', () => selectView(true))
  measure.addEventListener('click', refresh)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => {
    if (!editingComputed && !dialog.open) close()
  })
  const stopEngine = engine.subscribe(refresh)
  const stopLocale = subscribeLocale(i18n, refresh)
  iframe.addEventListener('load', refresh)
  observer?.observe(iframe)
  doc.body.append(dialog)
  dialog.showModal()
  closeButton.focus({ preventScroll: true })
  render()
  return { close, refresh }
}
