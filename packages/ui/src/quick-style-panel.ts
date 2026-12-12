import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import type { LayoutAction } from './canvas-layout-edit.js'
import { observeLayoutPreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

const sections = {
  appearance: ['外觀', 'Appearance'],
  layout: ['版面', 'Layout'],
  type: ['文字', 'Text'],
} as const
type Section = keyof typeof sections

const controls = {
  'adjust-background-color': ['appearance', '底色', 'Fill', 'background-color', ''],
  'adjust-opacity': [
    'appearance',
    '不透明度',
    'Opacity',
    'opacity',
    'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18ZM12 3v18M12 9l4-4m-4 9 7-7m-7 12 8-8',
  ],
  'adjust-radius': [
    'appearance',
    '圓角',
    'Corners',
    'border-radius',
    'M4 19V12a8 8 0 0 1 8-8h8M4 4h1M20 18v2h-2M4 4v1',
  ],
  'adjust-border': ['appearance', '邊框', 'Border', 'border', 'M4 4h16v16H4zM8 8h8v8H8z'],
  'adjust-shadow': ['appearance', '陰影', 'Shadow', 'box-shadow', 'M3 3h14v14H3zM8 20h12V8'],
  'adjust-gradient': [
    'appearance',
    '漸層',
    'Gradient',
    'background-image',
    'M3 5h18v14H3zM6 6v12M9 6v12M13 6v12M18 6v12',
  ],
  'adjust-padding': [
    'layout',
    '內距',
    'Padding',
    'padding',
    'M3 3h18v18H3zM8 8h8v8H8zM3 12h5m8 0h5',
  ],
  'adjust-margin': [
    'layout',
    '外距',
    'Margin',
    'margin',
    'M7 7h10v10H7zM3 3h5M3 3v5M21 3h-5m5 0v5M3 21h5m-5 0v-5m18 5h-5m5 0v-5',
  ],
  'adjust-max-width': [
    'layout',
    '最大寬度',
    'Max width',
    'max-width',
    'M3 4v16M21 4v16M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3',
  ],
  'adjust-min-height': [
    'layout',
    '最小高度',
    'Min height',
    'min-height',
    'M4 3h16M4 21h16M12 6v12m-3-9 3-3 3 3m-6 6 3 3 3-3',
  ],
  'adjust-position': [
    'layout',
    '定位',
    'Position',
    'position',
    'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 1v6m0 10v6M1 12h6m10 0h6',
  ],
  'adjust-overflow': [
    'layout',
    '內容溢出',
    'Overflow',
    'overflow',
    'M15 7V4H3v16h12v-3M8 12h13l-4-4m4 4-4 4',
  ],
  'adjust-text-color': ['type', '文字顏色', 'Text color', 'color', ''],
  'adjust-font-size': [
    'type',
    '字級',
    'Font size',
    'font-size',
    'M3 7V4h13v3M9.5 4v16M6 20h7M16 12h6m-3 0v8',
  ],
  'adjust-text-spacing': [
    'type',
    '行高',
    'Line height',
    'line-height',
    'M10 5h11M10 12h11M10 19h11M5 4v16M2 7l3-3 3 3M2 17l3 3 3-3',
  ],
  'adjust-letter-spacing': [
    'type',
    '字距',
    'Letter spacing',
    'letter-spacing',
    'M7 13l5-10 5 10M9 10h6M2 18h20M5 15l-3 3 3 3M19 15l3 3-3 3',
  ],
  'adjust-text-alignment': [
    'type',
    '對齊',
    'Alignment',
    'text-align',
    'M3 5h18M3 10h12M3 15h18M3 20h10',
  ],
  'adjust-text-wrap': [
    'type',
    '換行',
    'Wrapping',
    'white-space',
    'M3 5h18M3 11h14a4 4 0 0 1 0 8h-4m3-3-3 3 3 3M3 18h5',
  ],
  'adjust-typeface': ['type', '字型與排版', 'Typography', 'font-family', ''],
} as const satisfies Partial<
  Record<LayoutAction | 'adjust-letter-spacing', readonly [Section, string, string, string, string]>
>

export type CanvasStyleAction = keyof typeof controls
export function isCanvasStyleAction(value: unknown): value is CanvasStyleAction {
  return typeof value === 'string' && Object.hasOwn(controls, value)
}

export interface CanvasStyleTools {
  inspect(
    id: string,
    device: ResponsiveDevice,
  ):
    | {
        target: HTMLElement
        busy: boolean
        available(action: CanvasStyleAction): boolean
      }
    | undefined
  open(
    id: string,
    device: ResponsiveDevice,
    action: CanvasStyleAction,
    finish: (restoreFocus: boolean) => boolean,
  ): boolean
  subscribe(listener: () => void): () => void
}

const copy = {
  title: ['畫布快調', 'Quick styles'],
  textAppearance: ['文字外觀', 'Text appearance'],
  start: ['起始側', 'Start'],
  end: ['結束側', 'End'],
  left: ['靠左', 'Left'],
  right: ['靠右', 'Right'],
  center: ['置中', 'Center'],
  justify: ['左右對齊', 'Justify'],
  normal: ['自動', 'Auto'],
  nowrap: ['不換行', 'No wrap'],
  balance: ['平衡', 'Balanced'],
  pretty: ['改善斷行', 'Pretty'],
  anywhere: ['長字換行', 'Break words'],
  preserve: ['保留換行', 'Keep breaks'],
  edit: ['在畫布調整{field}', 'Edit {field} on canvas'],
  preview: ['試排', 'Preview'],
  group: ['快調{section}', 'Quick {section}'],
  empty: ['無', 'None'],
  mixed: ['各邊不同', 'Mixed'],
  transparent: ['透明', 'Clear'],
  gradient: ['已套用', 'Applied'],
  shadow: ['{n} 層', '{n} layers'],
  oneShadow: ['1 層', '1 layer'],
  failed: [
    '無法開啟此工具，請確認元件可編輯。',
    'This tool is unavailable. Check that the component is editable.',
  ],
} as const

const css = `
.sigil-quick-styles {
  --quick-line:var(--sigil-color-border,var(--chrome-line,#d6deeb));
  --quick-muted:var(--sigil-color-muted,var(--chrome-muted,#52647a));
  --quick-accent:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  --quick-tint:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));
  --quick-paper:var(--sigil-color-surface,var(--chrome-surface,#fff));
  --quick-subtle:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
  font:12px/1.35 var(--sigil-font-sans,system-ui,sans-serif);min-inline-size:0;
  margin-block:0 10px;border:1px solid var(--quick-line);border-radius:8px;overflow:hidden;background:var(--quick-paper);
}
.sigil-quick-styles[hidden],.sigil-quick-styles [hidden]{display:none!important;}
.sigil-quick-styles summary {display:flex;align-items:center;gap:6px;min-height:34px;cursor:pointer;padding:0 9px;list-style:none;font-weight:600;}
.sigil-quick-styles summary::-webkit-details-marker {display:none;}
.sigil-quick-styles summary::before {content:'';border:solid currentColor;border-width:0 1.5px 1.5px 0;
  width:5px;height:5px;transform:rotate(-45deg);margin-inline-end:3px;}
.sigil-quick-styles[open] summary::before {transform:rotate(45deg) translateY(-1px);}
.sigil-quick-styles summary small {margin-inline-start:auto;color:var(--quick-muted);font-weight:500;font-size:11px;font-variant-numeric:tabular-nums;}
.sigil-quick-styles .sigil-quick-categories {display:flex;border-radius:6px;background:var(--quick-subtle);margin:0 7px 5px;padding:2px;}
.sigil-quick-styles .sigil-quick-categories button,.sigil-quick-styles .sigil-quick-grid button {
  font:inherit;cursor:pointer;color:inherit;background:none;min-inline-size:0;border:1px solid transparent;border-radius:5px;box-sizing:border-box;
}
.sigil-quick-styles .sigil-quick-categories button {flex:1 1 auto;min-block-size:28px;padding:3px;color:var(--quick-muted);}
.sigil-quick-styles .sigil-quick-categories button[aria-pressed=true] {background:var(--quick-paper);border-color:var(--quick-line);color:var(--quick-accent);font-weight:600;box-shadow:0 1px 2px #0f172a0a;}
.sigil-quick-styles .sigil-quick-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;padding:0 5px 5px;}
.sigil-quick-styles .sigil-quick-grid button {display:grid;grid-template-columns:20px minmax(0,1fr);align-items:center;gap:0 7px;
  text-align:start;min-block-size:43px;padding:3px 6px;}
.sigil-quick-grid button > :first-child {grid-row:1/3;align-self:center;inline-size:18px;block-size:18px;color:var(--quick-muted);}
.sigil-quick-grid button > small,.sigil-quick-grid button > strong {overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.sigil-quick-grid button > small {color:var(--quick-muted);font-size:11px;align-self:end;}
.sigil-quick-grid button > strong {align-self:start;font-weight:550;font-variant-numeric:tabular-nums;}
.sigil-quick-grid button > i {display:grid;border-radius:5px;border:1px solid var(--quick-line);box-sizing:border-box;
  background:repeating-conic-gradient(#fff 0 25%,#cbd5e1 25% 50%) 0 0/8px 8px;}
.sigil-quick-grid button > i::after {content:'';background:var(--swatch);border-radius:4px;}
.sigil-quick-styles .sigil-quick-grid [data-quick-style=adjust-typeface] {
  grid-column:1/-1;grid-template-columns:40px minmax(0,1fr) 10px;background:var(--quick-subtle);
  min-block-size:52px;gap:1px 9px;padding:5px 9px 5px 6px;
}
.sigil-quick-grid [data-quick-style=adjust-typeface] > b {
  display:grid;place-items:center;font-size:22px;inline-size:40px;block-size:38px;
  color:var(--quick-accent);background:var(--quick-paper);border:1px solid var(--quick-line);border-radius:5px;
}
.sigil-quick-grid [data-quick-style=adjust-typeface]::after {
  content:'';grid-row:1/3;grid-column:3;inline-size:6px;block-size:6px;transform:rotate(-45deg);
  border:solid var(--quick-muted);border-width:0 1.5px 1.5px 0;
}
.sigil-quick-styles .sigil-quick-grid button:disabled {cursor:default;opacity:1;}
.sigil-quick-styles[data-preview] summary small {color:var(--quick-accent);}
.sigil-quick-styles .sigil-quick-grid button:enabled:hover,.sigil-quick-styles summary:hover,
.sigil-quick-styles .sigil-quick-categories button[aria-pressed=false]:hover {background:var(--quick-tint);color:var(--quick-accent);}
.sigil-quick-styles :is(summary,button):focus-visible {outline:2px solid var(--quick-accent);outline-offset:-2px;}
.sigil-quick-styles [role=status]:not(:empty) {margin:0 8px 6px;color:var(--quick-muted);}
@media (pointer:coarse),(max-width:760px) {
  .sigil-quick-styles summary,.sigil-quick-styles .sigil-quick-grid button,.sigil-quick-styles .sigil-quick-categories button {min-block-size:46px;}
}
`

function icon(doc: Document, path: string) {
  if (!path) return doc.createElement('i')
  const ns = 'http://www.w3.org/2000/svg'
  const svg = doc.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.6')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('stroke-linecap', 'round')
  const line = doc.createElementNS(ns, 'path')
  line.setAttribute('d', path)
  svg.append(line)
  return svg
}

export function quickWrapScope(style: CSSStyleDeclaration) {
  if (
    /^(pre|nowrap|pre-wrap|pre-line|break-spaces)$/.test(style.whiteSpace) ||
    style.getPropertyValue('text-wrap-mode') === 'nowrap'
  )
    return 'white-space'
  if (/^(balance|pretty)$/.test(style.getPropertyValue('text-wrap-style'))) return 'text-wrap-style'
  if (style.overflowWrap === 'anywhere' || style.overflowWrap === 'break-word')
    return 'overflow-wrap'
  return 'text-wrap-style'
}

function displayValue(
  property: string,
  value: string,
  style: CSSStyleDeclaration,
  text: (key: keyof typeof copy) => string,
) {
  if (property === 'background-color' || property === 'color') {
    if (value === 'rgba(0, 0, 0, 0)' || value === 'transparent') return text('transparent')
    if (value.startsWith('#')) return value.toUpperCase()
    const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value)
    if (rgb)
      return (
        '#' +
        rgb
          .slice(1)
          .map((v) => Number(v).toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()
      )
  }
  if (property === 'opacity' && value) return Number((Number(value) * 100).toFixed(2)) + '%'
  if (
    property === 'text-align' &&
    (value === 'start' ||
      value === 'end' ||
      value === 'left' ||
      value === 'right' ||
      value === 'center' ||
      value === 'justify')
  )
    return text(value)
  if (property === 'white-space') {
    switch (quickWrapScope(style)) {
      case 'white-space':
        return text(
          value === 'pre' ||
            value === 'nowrap' ||
            style.getPropertyValue('text-wrap-mode') === 'nowrap'
            ? 'nowrap'
            : 'preserve',
        )
      case 'overflow-wrap':
        return text('anywhere')
      case 'text-wrap-style': {
        const mode = style.getPropertyValue('text-wrap-style')
        return text(mode === 'balance' || mode === 'pretty' ? mode : 'normal')
      }
    }
  }
  if ((property === 'letter-spacing' || property === 'line-height') && value === 'normal')
    return text('normal')
  if (
    (property === 'font-size' || property === 'line-height' || property === 'letter-spacing') &&
    /^-?\d+\.\d+px$/.test(value)
  )
    return Number(parseFloat(value).toFixed(2)) + 'px'
  if (property === 'font-family')
    return [value.split(',')[0]?.replace(/["']/g, ''), style.fontWeight].filter(Boolean).join(' · ')
  if (property === 'border') {
    if (!value) return text('mixed')
    return style.borderTopStyle === 'none'
      ? text('empty')
      : style.borderTopWidth + ' ' + style.borderTopStyle
  }
  if (property === 'background-image')
    return /gradient\(/.test(value) ? text('gradient') : text('empty')
  if (property === 'box-shadow' && value && value !== 'none') {
    const count = value.split(/,(?![^()]*\))/).length
    return count === 1 ? text('oneShadow') : text('shadow').replace('{n}', String(count))
  }
  return value && value !== 'none' ? value : text('empty')
}

export function mountQuickStylePanel(
  container: HTMLElement,
  engine: Engine,
  id: string,
  device: ResponsiveDevice,
  tools: CanvasStyleTools,
  expanded: Set<string>,
  signal: AbortSignal,
  i18n?: I18n,
  { beforeFields, textOnly }: { beforeFields?: HTMLElement; textOnly?: boolean } = {},
) {
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const lang =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const en = /^en(?:-|$)/i.test(lang)
  const text = (key: keyof typeof copy) => uiText(i18n, 'style.quick.' + key, copy[key][en ? 1 : 0])
  const style = doc.createElement('style')
  style.textContent = css
  const root = doc.createElement('details')
  root.className = 'sigil-quick-styles'
  root.hidden = true
  root.open = !expanded.has('quick-style-closed')
  const summary = doc.createElement('summary')
  const measure = doc.createElement('small')
  const title = text(textOnly ? 'textAppearance' : 'title')
  summary.setAttribute('aria-label', title)
  measure.id = 'quick-measure-' + createId()
  summary.setAttribute('aria-describedby', measure.id)
  summary.append(title, measure)
  const categories = doc.createElement('div')
  categories.className = 'sigil-quick-categories'
  categories.setAttribute('role', 'group')
  categories.setAttribute('aria-label', text('title'))
  const grid = doc.createElement('div')
  grid.className = 'sigil-quick-grid'
  grid.id = 'quick-grid-' + createId()
  const status = doc.createElement('div')
  status.setAttribute('role', 'status')
  root.append(summary, categories, grid, status)
  if (beforeFields) beforeFields.before(style, root)
  else container.append(style, root)

  const groups = (Object.keys(sections) as Section[]).map((section) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = uiText(i18n, 'style.quick.' + section, sections[section][en ? 1 : 0])
    button.setAttribute('aria-label', text('group').replace('{section}', button.textContent))
    button.setAttribute('aria-controls', grid.id)
    button.addEventListener(
      'click',
      () => {
        for (const key of Object.keys(sections)) expanded.delete('quick-style-' + key)
        expanded.add('quick-style-' + section)
        status.textContent = ''
        render()
      },
      { signal },
    )
    categories.append(button)
    return { section, button }
  })

  function createItem(action: CanvasStyleAction) {
    const [section, zh, english, property, path] = controls[action]
    const caption = uiText(i18n, 'style.quick.' + property, en ? english : zh)
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.quickStyle = action
    button.hidden = true
    const label = doc.createElement('small')
    label.textContent = caption
    const value = doc.createElement('strong')
    value.id = 'quick-value-' + createId()
    const glyph = action === 'adjust-typeface' ? doc.createElement('b') : icon(doc, path)
    if (action === 'adjust-typeface') glyph.textContent = 'Aa'
    glyph.setAttribute('aria-hidden', 'true')
    button.setAttribute('aria-label', text('edit').replace('{field}', caption))
    button.setAttribute('aria-describedby', value.id)
    button.append(glyph, label, value)
    button.addEventListener(
      'click',
      () => {
        if (signal.aborted || button.disabled || !root.open || button.hidden) return
        status.textContent = ''
        if (
          !tools.open(id, device, action, (restoreFocus) => {
            if (!restoreFocus || engine.getSelection() !== id) return false
            const live = container.querySelector<HTMLButtonElement>(
              '[data-quick-style="' + action + '"]',
            )
            if (!live || !live.isConnected || live.closest('[inert],[hidden],details:not([open])'))
              return false
            if (!signal.aborted) render()
            if (live.disabled || live.hidden) return false
            live.focus({ preventScroll: true })
            live.scrollIntoView({ block: 'nearest', inline: 'nearest' })
            return doc.activeElement === live
          })
        ) {
          status.textContent = text('failed')
          button.focus({ preventScroll: true })
        }
      },
      { signal },
    )
    grid.append(button)
    return { section, property, action, button, value, glyph }
  }
  let items: ReturnType<typeof createItem>[] | undefined
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
        return
      const current = doc.activeElement
      if (!(current instanceof win.HTMLButtonElement) || !root.contains(current)) return
      const category = categories.contains(current)
      const buttons = Array.from(
        (category ? categories : grid).querySelectorAll<HTMLButtonElement>(
          'button:not([hidden]):enabled',
        ),
      )
      const index = buttons.indexOf(current)
      if (index < 0) return
      const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }
      if (!category) {
        arrows.ArrowUp = -2
        arrows.ArrowDown = buttons[index + 1]?.dataset.quickStyle === 'adjust-typeface' ? 1 : 2
      }
      let next: number
      if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = buttons.length - 1
      else if (Object.hasOwn(arrows, event.key)) next = index + arrows[event.key]!
      else return
      event.preventDefault()
      event.stopPropagation()
      const button = buttons[next]
      button?.focus()
      if (category) button?.click()
    },
    { signal },
  )
  let observed: HTMLElement | undefined
  let stopPreview: (() => void) | undefined
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
  let scheduled = 0
  function render() {
    if (signal.aborted) return
    const snapshot = tools.inspect(id, device)
    const target = snapshot?.target
    if (target !== observed) {
      observer?.disconnect()
      stopPreview?.()
      observed = target
      if (target) {
        stopPreview = observeLayoutPreview(target, schedule)
        observer?.observe(target)
        const frame = target.ownerDocument.defaultView?.frameElement
        if (frame) observer?.observe(frame)
      }
    }
    root.hidden = !target
    if (!snapshot || !target) return
    const label = target.offsetWidth + ' × ' + target.offsetHeight
    root.toggleAttribute('data-preview', snapshot.busy)
    const prefix = snapshot.busy
      ? text('preview')
      : beforeFields || textOnly
        ? deviceLabel(device, i18n)
        : ''
    measure.textContent = prefix ? prefix + ' · ' + label : label
    if (!root.open) return
    const computed = target.ownerDocument.defaultView!.getComputedStyle(target)
    items ??= (Object.keys(controls) as CanvasStyleAction[])
      .filter((action) => !textOnly || controls[action][0] === 'type')
      .map(createItem)
    const available = items.filter((item) => snapshot.available(item.action))
    const preferred = groups.find((group) => expanded.has('quick-style-' + group.section))?.section
    const enabled = groups.filter((group) =>
      available.some((item) => item.section === group.section),
    )
    const section =
      enabled.find((group) => group.section === preferred)?.section ??
      (available.some((item) => item.action === 'adjust-font-size') ? 'type' : enabled[0]?.section)
    root.hidden = !section
    categories.hidden = enabled.length < 2
    for (const group of groups) {
      group.button.hidden = !enabled.includes(group)
      group.button.setAttribute('aria-pressed', String(group.section === section))
    }
    for (const item of items) {
      const { button, property, value, glyph } = item
      button.hidden = item.section !== section || !available.includes(item)
      if (button.hidden) continue
      button.disabled = snapshot.busy
      const actual = computed.getPropertyValue(property)
      value.textContent = displayValue(property, actual, computed, text)
      const source = property === 'white-space' ? quickWrapScope(computed) : property
      button.title =
        source +
        ' · ' +
        (property === 'background-image'
          ? value.textContent
          : computed.getPropertyValue(source) || value.textContent)
      if (glyph.localName === 'i') glyph.style.setProperty('--swatch', actual)
      if (item.action === 'adjust-typeface') {
        glyph.style.fontFamily = actual
        glyph.style.fontWeight = computed.fontWeight
      }
    }
  }
  function schedule() {
    if (signal.aborted || scheduled) return
    scheduled = win.requestAnimationFrame(() => {
      scheduled = 0
      render()
    })
  }
  root.addEventListener(
    'toggle',
    () => {
      const opening = root.open && expanded.has('quick-style-closed')
      if (root.open) expanded.delete('quick-style-closed')
      else expanded.add('quick-style-closed')
      render()
      if (opening && !root.hidden) root.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    },
    { signal },
  )
  const stop = tools.subscribe(schedule)
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'stylesheets' || event.type === 'metadata')
      schedule()
  })
  signal.addEventListener(
    'abort',
    () => {
      stop()
      stopPreview?.()
      unsubscribe()
      observer?.disconnect()
      win.cancelAnimationFrame(scheduled)
    },
    { once: true },
  )
  schedule()
}
