import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { decorateStyleControl, getDeviceStyleValue, updateDeviceStyle } from './style-device.js'
import { bindStyleDraft } from './style-draft.js'
import type { StyleSearchField } from './style-search.js'

const labels = {
  width: ['寬度', 'Width'],
  height: ['高度', 'Height'],
  'min-width': ['最小寬度', 'Minimum width'],
  'max-width': ['最大寬度', 'Maximum width'],
  'min-height': ['最小高度', 'Minimum height'],
  'max-height': ['最大高度', 'Maximum height'],
} as const
type SizeProperty = keyof typeof labels
const limits = ['min-width', 'max-width', 'min-height', 'max-height'] as const

const css = `
.sigil-size-fields {display:grid;gap:8px;margin-block:8px;min-inline-size:0;}
.sigil-size-values {display:grid;gap:8px;grid-template-columns:minmax(0,1fr);}
.sigil-size-values:not(:has(.sigil-style-inherit)) {grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-size-fields .sigil-field {min-inline-size:0;margin:0;}
.sigil-size-fields .sigil-field-label {display:block;margin-block-end:4px;}
.sigil-size-fields .sigil-style-control-row {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px;
}
.sigil-size-fields .sigil-style-control-row input {grid-column:1/-1;}
.sigil-size-fields .sigil-style-source {font-size:.875em;overflow-wrap:anywhere;white-space:normal;}
.sigil-size-fields input,.sigil-size-fields summary {box-sizing:border-box;min-block-size:34px;}
.sigil-size-fields input {
  min-inline-size:0;inline-size:100%;padding:5px 8px;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:5px;background:var(--sigil-color-surface,Field);color:inherit;font:inherit;
}
.sigil-size-fields summary {padding-block:6px;cursor:pointer;}
.sigil-size-limits[open] summary {margin-block-end:6px;}
.sigil-size-fields input[aria-invalid="true"] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-size-error {overflow-wrap:anywhere;font-size:.875em;}
@media(pointer:coarse) {
  .sigil-size-fields :is(input,summary,.sigil-style-inherit) {min-block-size:44px;}
  .sigil-size-fields input {font-size:16px;}
}
`

export function isValidSizeValue(doc: Document, property: SizeProperty, value: string): boolean {
  const size = value.replace(/\s*!\s*important$/i, '').trim()
  const tokens = size.replace(/\/\*[\s\S]*?\*\//g, ' ').trim()
  if (!tokens || tokens.includes('/*') || /[;{}!]/.test(tokens)) return false
  let depth = 0
  for (const token of tokens) {
    if (token === '(') depth++
    if (token === ')' && --depth < 0) return false
  }
  if (depth) return false
  const css = doc.defaultView?.CSS
  if (css?.supports) return css.supports(property, size)
  const probe = doc.createElement('span').style
  probe.setProperty(property, size)
  return !!probe.getPropertyValue(property)
}

export function preserveSizeFocus(container: HTMLElement, id: string | null) {
  const active = container.ownerDocument.activeElement
  if (!(active instanceof HTMLElement) || !container.contains(active)) return
  const group = active.closest<HTMLElement>('.sigil-size-fields')
  if (!group || group.dataset.sizeNode !== id) return
  const property = active.dataset.styleProperty ?? active.dataset.styleReset
  if (!property || !Object.hasOwn(labels, property)) return
  return () => {
    const next = container.querySelector<HTMLElement>(
      `.sigil-size-fields [data-style-property="${property}"]`,
    )
    if (next && !next.matches(':disabled') && !next.closest('[hidden]'))
      next.focus({ preventScroll: true })
  }
}

export function createSizeFields(options: {
  engine: Engine
  node: ComponentNode
  device: ResponsiveDevice
  signal: AbortSignal
  expanded: Set<string>
  i18n?: I18n
  accepts?(property: string, value: string): boolean
  liveSize?: boolean
}) {
  const { engine, node, device, signal, expanded, i18n } = options
  const el = document.createElement('div')
  el.className = 'sigil-size-fields'
  el.dataset.sizeNode = node.id
  const style = document.createElement('style')
  style.textContent = css
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
  const en = /^en(?:-|$)/i.test(locale)
  const base = document.createElement('div')
  base.className = 'sigil-size-values'
  const details = document.createElement('details')
  details.className = 'sigil-size-limits'
  const key = 'size-limits'
  details.open = expanded.has(key)
  details.addEventListener(
    'toggle',
    () => {
      if (details.open) expanded.add(key)
      else expanded.delete(key)
    },
    { signal },
  )
  const summary = document.createElement('summary')
  summary.textContent = uiText(i18n, 'style.size_limits', en ? 'Size limits' : '尺寸限制')
  const bounds = document.createElement('div')
  bounds.className = 'sigil-size-values'
  details.append(summary, bounds)
  el.append(style, base, details)
  const searchFields: StyleSearchField[] = []
  const refreshers: ((current: ComponentNode) => void)[] = []

  function addField(parent: HTMLElement, property: SizeProperty) {
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'sigil-input'
    input.id = 'sigil-size-' + createId()
    input.dataset.styleProperty = property
    input.spellcheck = false
    input.autocomplete = 'off'
    if (property === 'max-width') input.placeholder = '100%'
    const caption = document.createElement('label')
    const label = uiText(i18n, 'style.property.' + property, labels[property][en ? 1 : 0])
    caption.className = 'sigil-field-label'
    caption.htmlFor = input.id
    caption.textContent = label
    const field = document.createElement('div')
    field.className = 'sigil-field'
    const write = (value: string) => updateDeviceStyle(engine, node.id, device, property, value)
    const draft = bindStyleDraft(input, signal, {
      live: options.liveSize === true && parent === base,
      errorClass: 'sigil-size-error',
      editable: () => engine.getSelection() === node.id,
      validate(value) {
        if (!isValidSizeValue(input.ownerDocument, property, value))
          return uiText(
            i18n,
            'style.invalid_size',
            en ? 'Enter a valid CSS size.' : '請輸入有效的 CSS 尺寸。',
          )
        return options.accepts?.(property, value) === false
          ? uiText(
              i18n,
              'style.unsupported_size',
              en ? 'This editor cannot save that size.' : '此編輯器無法儲存該尺寸。',
            )
          : ''
      },
      write,
    })
    let describe!: (value: ReturnType<typeof getDeviceStyleValue>) => void
    const control = decorateStyleControl(
      input,
      engine,
      node,
      device,
      property,
      getDeviceStyleValue(node, device, property),
      i18n,
      (refresh) => {
        describe = refresh
      },
      signal,
      () => {
        write('')
        draft.restore()
        input.focus({ preventScroll: true })
      },
    )
    field.append(caption, control)
    draft.appendError(field)
    parent.append(field)
    searchFields.push({
      element: input,
      property,
      label,
      reveal() {
        if (parent === bounds) {
          expanded.add(key)
          details.open = true
        }
        return input
      },
    })
    refreshers.push((current) => {
      const value = getDeviceStyleValue(current, device, property)
      input.disabled = !!current.locked
      describe(value)
      draft.sync(value.override ?? '', input.disabled)
    })
  }

  addField(base, 'width')
  addField(base, 'height')
  for (const property of limits) addField(bounds, property)
  function refresh(current: ComponentNode) {
    for (const update of refreshers) update(current)
  }
  refresh(node)
  return { el, refresh, searchFields }
}
