import { findNode, updateNode, type ReactiveI18n, type Style } from '@cluion/sigil-core'
import {
  type CanvasLayoutEditorOptions,
  keepLayoutPreviewInFrame,
} from './canvas-layout-preview.js'
import { keepsInlinePriority } from './canvas-padding-draft.js'
import { inheritedStylePreview } from './canvas-style-preview.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

const equalWidth = {
  'flex-grow': '1',
  'flex-shrink': '1',
  'min-width': '0px',
  'box-sizing': 'border-box',
} satisfies Style
const equalFields = Object.entries(equalWidth)
const basisProperty = 'flex-basis'

const copy = {
  title: ['同列等寬', 'Equal card widths'],
  preview: ['{count} 個項目平分此列的空間。', '{count} items share the space in this row.'],
  unavailable: [
    '等寬需要至少兩個尺寸可調的項目。請檢查鎖定狀態與頁面樣式。',
    'Equal widths require at least two resizable items. Check their locks and page styles.',
  ],
  failed: ['目前無法套用等寬。', 'Equal widths could not be applied.'],
  inherit: ['預覽沿用上層', 'Preview inherited widths'],
  back: ['返回等寬試排', 'Back to equal widths'],
  inherited: [
    '套用後會移除目前裝置的整列等寬設定。',
    'Applying clears this row’s equal-width overrides for the current device.',
  ],
  inheritedStatus: ['{device} · 上層寬度', '{device} · Inherited widths'],
  inheritUnavailable: ['目前無法預覽沿用上層。', 'Inherited widths are unavailable for this row.'],
  inheritFailed: ['目前無法還原上層寬度。', 'Inherited widths could not be applied.'],
  applyInherited: ['套用上層寬度', 'Apply inherited widths'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用等寬', 'Apply equal widths'],
} as const

export const equalWidthEditorCss = `
.sigil-guide-equal-width { display:grid; gap:8px; pointer-events:auto; }
.sigil-guide-equal-width [role=alert] { color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-equal-width footer { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:6px; }
.sigil-guide-equal-width footer button:first-child:not([hidden]) { margin-inline-end:auto; }
.sigil-canvas-host:has(> .sigil-layout-guides > .sigil-guide-equal-width)
  > .sigil-canvas-viewport > :is(.sigil-insert-line,.sigil-insert-button) { display:none; }
`

const hiddenItem = '[data-sigil-hidden="1"]'
export const equalWidthFrameCss = `
@layer sigil-device-visibility {
  [data-sigil-equal-width-preview] > ${hiddenItem} { display:none!important; }
}
`

export function isSingleFlexRow(element: Element): boolean {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  return (
    !!style &&
    /(?:^|[\s-])flex$/.test(style.display) &&
    style.flexDirection.startsWith('row') &&
    style.flexWrap === 'nowrap' &&
    !/^(vertical|sideways)-/.test(style.writingMode)
  )
}

function flexRowItems(element: Element, view: Window) {
  const items = []
  for (const item of element.children) {
    if (item.matches(hiddenItem)) continue
    const style = view.getComputedStyle(item)
    if (style.display !== 'none' && !/^(absolute|fixed)$/.test(style.position))
      items.push({ item, style })
  }
  return items
}

function prepareRow(options: CanvasLayoutEditorOptions) {
  const { engine, element, device } = options
  const tree = engine.getTree()
  const node = findNode(tree, element.dataset.sigilId ?? '')
  const view = element.ownerDocument.defaultView
  if (!view || !node?.children?.length || !engine.updateStyles || !isSingleFlexRow(element)) return
  if (
    Array.from(element.childNodes).some(
      (child) => child.nodeType === 3 && child.textContent?.trim(),
    )
  )
    return
  const items = flexRowItems(element, view)
  if (items.length < 2) return
  const children = new Map(node.children.map((child) => [child.id, child]))
  const editable = []
  for (const { item: child, style } of items) {
    if (!('dataset' in child) || style.display === 'contents' || style.visibility !== 'visible')
      return
    const item = child as HTMLElement
    const id = item.dataset.sigilId
    const source = id ? children.get(id) : undefined
    if (!source || source.locked || source.shortcode || source.type === 'shortcode') return
    const layer = device === 'desktop' ? source.style : source.responsiveStyles?.[device]
    editable.push({ item, source, layer: layer ?? {}, style })
  }
  return { tree, device, items: editable, view }
}

type FlexRow = NonNullable<ReturnType<typeof prepareRow>>

function planRow(row: FlexRow, values: Style) {
  const { device } = row
  const updates = new Map<string, Style>()
  const projections = []
  for (const { item, source, layer } of row.items) {
    const declarations: Style = { ...values }
    for (const key of Object.keys(layer)) {
      const name = key.toLowerCase()
      if (key !== name && values[name]) declarations[key] = ''
    }
    const next = updateNode(source, source.id, {
      ...(device === 'desktop'
        ? { style: declarations }
        : { responsiveStyles: { [device]: declarations } }),
      appendStyleDeclarations: true,
    })
    if (!keepsInlinePriority(item, next, device)) return
    const projection = inheritedStylePreview(item, source, next, device)
    if (!projection) return
    updates.set(source.id, declarations)
    projections.push({ item, source, projection })
  }
  return { updates, projections }
}

function planEqualWidths(row: FlexRow, accepts?: (name: string, value: string) => boolean) {
  const decorations = row.items.map(({ style }) =>
    [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth].reduce(
      (width, part) => width + (Number.parseFloat(part) || 0),
      0,
    ),
  )
  // A shared basis large enough for every border box leaves equal amounts of space to grow.
  const values = { ...equalWidth, [basisProperty]: `${Math.ceil(Math.max(...decorations))}px` }
  const expected = Object.entries(values)
  if (expected.some(([name, value]) => accepts?.(name, value) === false)) return
  const plan = planRow(row, values)
  return plan && { ...plan, expected }
}

function planInheritedWidths(row: FlexRow) {
  if (row.device === 'desktop') return
  const basis = row.items[0]!.layer[basisProperty]
  if (
    !basis ||
    !/^\d+px$/.test(basis) ||
    !row.items.every(
      ({ layer }) =>
        layer[basisProperty] === basis &&
        equalFields.every(([name, value]) => layer[name] === value),
    )
  )
    return
  return planRow(
    row,
    Object.fromEntries([...Object.keys(equalWidth), basisProperty].map((name) => [name, ''])),
  )
}

export function openCanvasFlexEqualize(
  options: CanvasLayoutEditorOptions,
  accepts?: (property: string, value: string) => boolean,
) {
  const { mount, element, engine, device, i18n } = options
  const row = prepareRow(options)
  const equalPlan = row && planEqualWidths(row, accepts)
  const inheritedPlan = row && planInheritedWidths(row)
  const doc = mount.ownerDocument
  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
  )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layout_guides.equal_width_' + key, copy[key][english ? 1 : 0])
  const form = doc.createElement('form')
  form.className = 'sigil-guide-equal-width'
  form.setAttribute('aria-label', t('title'))
  const message = doc.createElement('p')
  const footer = doc.createElement('footer')
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-btn sigil-btn--ghost'
  inherit.hidden = !inheritedPlan
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn sigil-btn--ghost'
  cancel.textContent = t('cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  footer.append(inherit, cancel, apply)
  form.append(message, footer)

  let projected = false
  let previewAvailable = false
  let inheriting = false
  let plan: ReturnType<typeof planRow> = equalPlan
  let closed = false
  const baseline = row?.tree ?? engine.getTree()
  function valid() {
    return (
      !closed &&
      engine.getTree() === baseline &&
      options.canContinue() &&
      isSingleFlexRow(element) &&
      (!plan ||
        plan.projections.every(
          ({ item, projection }) =>
            item.parentElement === element &&
            (projected ? projection.intact() : projection.atBaseline()),
        ))
    )
  }
  function show() {
    if (!plan) return
    element.dataset.sigilEqualWidthPreview = ''
    for (const { projection } of plan.projections) projection.show()
    projected = true
    keepLayoutPreviewInFrame(element)
  }
  function restore() {
    if (!plan || !projected) return
    delete element.dataset.sigilEqualWidthPreview
    const root = engine.getTree()
    const live = root === baseline ? undefined : findNode(root, element.dataset.sigilId ?? '')
    for (const { source, projection } of plan.projections) {
      projection.restore(
        root === baseline
          ? source
          : (live?.children?.find((child) => child.id === source.id) ?? null),
      )
    }
    projected = false
  }
  function fits() {
    if (!plan || !row) return false
    if (
      Array.from(element.children).some(
        (item) => item.matches(hiddenItem) && row.view.getComputedStyle(item).display !== 'none',
      )
    )
      return false
    const items = flexRowItems(element, row.view)
    if (items.length !== plan.projections.length) return false
    let narrowest = Infinity
    let widest = 0
    for (const [index, { item, style }] of items.entries()) {
      if (item !== plan.projections[index]?.item) return false
      if (inheriting) continue
      if (equalPlan?.expected.some(([name, value]) => style.getPropertyValue(name) !== value))
        return false
      const { width } = item.getBoundingClientRect()
      narrowest = Math.min(narrowest, width)
      widest = Math.max(widest, width)
    }
    return inheriting || (narrowest > 0 && widest - narrowest <= 1)
  }
  function report(error: 'unavailable' | 'failed') {
    restore()
    message.setAttribute('role', 'alert')
    message.textContent = t(
      inheriting ? (error === 'failed' ? 'inheritFailed' : 'inheritUnavailable') : error,
    )
    apply.disabled = true
    previewAvailable = false
  }
  function preview() {
    inherit.textContent = t(inheriting ? 'back' : 'inherit')
    apply.textContent = t(inheriting ? 'applyInherited' : 'apply')
    if (!plan || !valid()) return report('unavailable')
    show()
    if (!fits()) return report('unavailable')
    message.removeAttribute('role')
    message.textContent = inheriting
      ? t('inherited')
      : t('preview').replace('{count}', String(plan.updates.size))
    apply.disabled = false
    previewAvailable = true
  }
  function close(restoreFocus = false) {
    if (closed) return
    restore()
    closed = true
    form.remove()
    options.onClose(restoreFocus)
  }
  const comparison = {
    available: () => previewAvailable,
    get showingOriginal() {
      return previewAvailable && !projected
    },
    toggle() {
      if (!previewAvailable || !valid()) return false
      if (projected) restore()
      else {
        show()
        if (!fits()) report('unavailable')
      }
      return true
    },
  }
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  })
  cancel.addEventListener('click', () => close(true))
  inherit.addEventListener('click', () => {
    if (!valid()) return close()
    restore()
    inheriting = !inheriting
    plan = inheriting ? inheritedPlan : equalPlan
    preview()
    inherit.focus({ preventScroll: true })
    options.onPreview()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || !projected || !plan) return
    if (!valid()) return close()
    if (!fits()) {
      report('unavailable')
      options.onPreview()
      return
    }
    restore()
    try {
      engine.updateStyles!(plan.updates, device)
    } catch {
      report('failed')
      options.onPreview()
      return
    }
    close(true)
  })
  preview()
  mount.append(form)
  cancel.focus({ preventScroll: true })
  return {
    form,
    valid,
    close,
    comparison,
    get previewStatus() {
      return inheriting
        ? t('inheritedStatus').replace('{device}', () => deviceLabel(device, i18n))
        : undefined
    },
  }
}
