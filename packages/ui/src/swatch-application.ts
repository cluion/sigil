import {
  findNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import type { CanvasHandle } from './canvas.js'
import { componentDisplayName } from './component-name.js'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

const properties = ['color', 'background-color'] as const
type Property = (typeof properties)[number]
export type SwatchPair = Record<Property, { value: string; computed: string }>

export interface SwatchApplicationOptions {
  engine: Engine
  canvas: Pick<
    CanvasHandle,
    'iframe' | 'getDevice' | 'subscribeDevice' | 'canAdjustTextColor' | 'canAdjustBackgroundColor'
  >
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsColorValue?: (value: string) => boolean
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  onApplied(values: readonly string[]): void
}

const captions = {
  title: ['預覽套用配色', 'Preview color application'],
  target: ['{name} · {device}', '{name} · {device}'],
  inherit: [
    '桌面是基礎樣式。較窄裝置未覆寫的顏色也會沿用。',
    'Desktop is the base style. Narrower devices inherit colors they do not override.',
  ],
  inheritTablet: [
    '手機未覆寫的顏色也會沿用平板樣式。',
    'Mobile inherits tablet colors it does not override.',
  ],
  color: ['文字色', 'Text color'],
  'background-color': ['底色', 'Background color'],
  unavailable: ['此顏色無法套用', 'Color cannot be applied'],
  choose: ['要套用的顏色', 'Colors to apply'],
  back: ['返回配色檢查', 'Back to contrast check'],
  original: ['套用前', 'Before'],
  candidate: ['套用後', 'After'],
  frame: ['所選元件的配色預覽', 'Selected component color preview'],
  apply: ['套用配色', 'Apply colors'],
  loading: ['正在載入元件預覽…', 'Loading component preview…'],
  failed: [
    '無法套用這組配色。請檢查元件樣式。',
    'Could not apply these colors. Check the component styles.',
  ],
  stale: [
    '元件或裝置已變更。請返回並重開預覽。',
    'The component or device changed. Return and reopen the preview.',
  ],
  blocked: ['所選色彩未能顯示在預覽中。', 'The selected colors could not be shown in the preview.'],
  unchanged: ['目前沒有要套用的色彩變更。', 'There are no color changes to apply.'],
} as const
type Caption = keyof typeof captions

export const swatchApplicationStyles = `
.sigil-swatch-application {display:grid;gap:10px;min-inline-size:0;}
.sigil-swatch-application > button {justify-self:start;}
.sigil-swatch-application p {margin:0;overflow-wrap:anywhere;}
.sigil-swatch-application-target {font-weight:650;}
.sigil-swatch-application-options {display:grid;gap:4px;min-inline-size:0;margin:0;padding:6px 8px;
  border:1px solid var(--swatch-line);border-radius:6px;}
.sigil-swatch-application-options label {display:flex;align-items:center;gap:6px;min-block-size:44px;overflow-wrap:anywhere;}
.sigil-workspace-swatch-dialog .sigil-swatch-application-options input {width:18px;height:18px;min-height:0;padding:0;flex:none;}
.sigil-swatch-application-preview {height:clamp(160px,32dvh,320px);min-inline-size:0;overflow:hidden;
  border:1px solid var(--swatch-line);border-radius:8px;}
.sigil-swatch-application-preview :focus-visible {outline:2px solid var(--swatch-accent);outline-offset:-2px;}
.sigil-swatch-application [aria-pressed=true] {outline:1px solid var(--swatch-accent);outline-offset:-2px;}
`

function supported(options: SwatchApplicationOptions, property: Property) {
  const { canvas } = options
  return property === 'color' ? canvas.canAdjustTextColor?.() : canvas.canAdjustBackgroundColor?.()
}

export function canPreviewSwatchApplication(options: SwatchApplicationOptions) {
  return properties.some((property) => supported(options, property))
}

export function openSwatchApplication(
  mount: HTMLElement,
  options: SwatchApplicationOptions,
  pair: SwatchPair,
  i18n: I18n | undefined,
  onBack: () => void,
) {
  const { engine, canvas } = options
  const doc = mount.ownerDocument
  const root = engine.getTree()
  const selection = engine.getSelection()
  const device = canvas.getDevice()
  const canvasDocument = canvas.iframe.contentDocument
  if (!canvasDocument) return
  const inner = canvasDocument
  const width = inner.defaultView?.innerWidth
  const target = inner.querySelector<HTMLElement>('[data-sigil-selected="1"]')
  const node = selection && findNode(root, selection)
  if (!selection || !node || !width || target?.dataset.sigilId !== selection) return
  const id = selection
  const allowed = new Set(properties.filter((property) => supported(options, property)))
  if (!allowed.size) return
  const canContinue = () =>
    canvas.getDevice() === device &&
    engine.getSelection() === id &&
    canvas.iframe.contentDocument === inner &&
    inner.defaultView?.innerWidth === width
  const prepared = createLayoutStylePreview(
    { engine, device, element: target, canContinue },
    {
      color: ['#17436b', '#d19722'],
      'background-color': ['#17436b', '#d19722'],
    },
  )
  if (!prepared) return
  const draft = prepared

  const section = doc.createElement('section')
  section.className = 'sigil-swatch-application'
  const back = button('back', onBack)
  const targetLabel = doc.createElement('p')
  targetLabel.className = 'sigil-swatch-application-target'
  const inherited = doc.createElement('p')
  inherited.hidden = device === 'mobile'
  const fieldset = doc.createElement('fieldset')
  fieldset.className = 'sigil-swatch-application-options'
  const legend = doc.createElement('legend')
  fieldset.append(legend)
  const fields = properties.map((property) => {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    const caption = doc.createElement('span')
    label.append(input, caption)
    input.addEventListener('change', () => render())
    fieldset.append(label)
    return { property, input, caption }
  })
  const toggles = doc.createElement('div')
  toggles.className = 'sigil-swatch-contrast-actions'
  const original = button('original', () => compare(true))
  const candidate = button('candidate', () => compare(false))
  toggles.append(original, candidate)
  const preview = doc.createElement('div')
  preview.className = 'sigil-swatch-application-preview'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const apply = button('apply', commit)
  section.append(back, targetLabel, inherited, fieldset, toggles, preview, status, apply)
  let frame: ReturnType<typeof createDeviceCompareFrame> | undefined
  let displayingOriginal = false
  let ready = false
  let disposed = false
  let applying = false
  let located = false
  let failure: Caption | undefined
  let stopEngine: (() => void) | undefined
  let stopDevice: (() => void) | undefined
  const events = new AbortController()

  function t(key: Caption) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'workspace_swatch.apply_' + key,
      captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function button(key: Caption, run: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = t(key)
    button.addEventListener('click', run)
    return button
  }

  function accepts(property: Property) {
    const { value } = pair[property]
    try {
      return Boolean(
        supported(options, property) &&
        !draft.protectedProperties.has(property) &&
        options.acceptsColorValue?.(value) !== false &&
        options.acceptsStyleDeclaration?.(property, value) !== false,
      )
    } catch {
      return false
    }
  }

  function checkedProperties() {
    return fields
      .filter(({ input }) => input.checked && !input.disabled)
      .map(({ property }) => property)
  }

  function changes() {
    return Object.fromEntries(
      checkedProperties()
        .filter((property) => draft.initial[property] !== pair[property].computed)
        .map((property) => [property, pair[property].value]),
    ) as Partial<Record<Property, string>>
  }

  function compare(original: boolean) {
    displayingOriginal = original
    render()
  }

  function render() {
    if (disposed || applying) return
    const valid = draft.valid()
    const edits = changes()
    const changed = properties.filter((property) => edits[property])
    original.setAttribute('aria-pressed', String(displayingOriginal))
    candidate.setAttribute('aria-pressed', String(!displayingOriginal))
    original.disabled = candidate.disabled = !valid || !ready
    fieldset.disabled = !valid
    apply.disabled = true
    let message: Caption | undefined
    if (!valid) message = 'stale'
    else if (failure) message = failure
    else if (!ready || !frame) message = 'loading'
    else {
      frame.setComparedStyles(id, displayingOriginal ? undefined : draft.projectStyles(edits))
      if (!located) located = frame.locateStyleTarget(id, { fitTarget: true })
      if (!changed.length) message = 'unchanged'
      else if (!displayingOriginal) {
        const rendered = frame.readComponentStyles(id, changed)
        if (!rendered || rendered.some((value, index) => value !== pair[changed[index]!].computed))
          message = 'blocked'
        else apply.disabled = false
      }
    }
    const text = message ? t(message) : ''
    if (status.textContent !== text) status.textContent = text
  }

  function commit() {
    if (disposed || apply.disabled || !draft.valid()) return
    const edits = changes()
    if (properties.some((property) => edits[property] && !accepts(property))) {
      failure = 'failed'
      render()
      return
    }
    applying = true
    let result
    try {
      result = draft.apply(edits)
    } catch {
      result = 'failed'
    } finally {
      applying = false
    }
    if (result === 'applied') options.onApplied(Object.values(edits))
    else {
      failure = 'failed'
      render()
    }
  }

  function frameReady() {
    const body = frame?.frame.contentDocument?.body
    if (disposed || !body || !inner.body || !inner.defaultView) return
    const from = inner.defaultView.getComputedStyle(inner.body)
    for (const property of ['font-family', 'font-size', 'line-height', 'color']) {
      body.style.setProperty(property, from.getPropertyValue(property))
    }
    ready = true
    render()
  }

  const name = componentDisplayName(node, { i18n, richText: options.richText })
  targetLabel.textContent = t('target')
    .replace('{name}', () => name)
    .replace('{device}', () => deviceLabel(device, i18n))
  inherited.textContent = t(device === 'tablet' ? 'inheritTablet' : 'inherit')
  legend.textContent = t('choose')
  section.setAttribute('aria-label', t('title'))
  for (const { property, input, caption } of fields) {
    const editable = allowed.has(property) && accepts(property)
    input.disabled = !editable
    input.checked = editable
    caption.textContent = [
      t(property),
      pair[property].value,
      ...(!editable ? [t('unavailable')] : []),
    ].join(' · ')
  }
  mount.append(section)
  try {
    frame = createDeviceCompareFrame(preview, {
      canvasFrame: canvas.iframe,
      root,
      device,
      viewportWidth: width,
      richText: options.richText,
      stylesheets: engine.toJSON().stylesheets,
      draftStyleLayers: new Map([[id, {}]]),
      title: t('frame'),
      onReady() {
        queueMicrotask(frameReady)
      },
    })
    stopEngine = engine.subscribe(render)
    stopDevice = canvas.subscribeDevice(render)
    inner.defaultView?.addEventListener('resize', render, { signal: events.signal })
    render()
  } catch {
    failure = 'blocked'
    render()
  }
  back.focus()
  return () => {
    if (disposed) return
    disposed = true
    events.abort()
    stopEngine?.()
    stopDevice?.()
    frame?.destroy()
    draft.destroy()
    section.remove()
  }
}
