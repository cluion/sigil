import {
  createId,
  findComponentPath,
  getEffectiveStyle,
  getStyleSource,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { openCommandPalette } from './command-palette.js'
import { componentDisplayName } from './component-name.js'
import { computedStyleProperties } from './computed-style-properties.js'
import {
  comparedComputedStylesCss,
  createComparedComputedStyles,
  readComparedStyleDeclarations,
  type ComparedComputedStyleView,
  type EditComparedDeclaration,
} from './device-compare-computed-styles.js'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openLayerWidthReview, readLayerComputedStyles } from './layer-width-review.js'
import { attribute } from './link-destination.js'
import { openPastedStyleDialog } from './pasted-style-dialog.js'
import { openResponsiveDeclarationEditor } from './responsive-declaration-editor.js'
import { deviceLabel } from './style-device.js'
import { openStyleTransferDialog } from './style-transfer-dialog.js'
import {
  previewSelectedStyle,
  styleSnapshot,
  type StyleTransferSnapshot,
} from './style-transfer-targets.js'
import { styleTransferComparisonProperties } from './style-transfer-values.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import {
  COMPARE_DEVICE_WIDTHS,
  deviceForViewportWidth,
  formatViewportSize,
} from './viewport-width.js'

const styles = `
.sigil-layer-compare {
  --dc-bg:var(--sigil-color-surface,#fff);--dc-text:var(--sigil-color-text,#172033);
  --dc-line:var(--sigil-color-border-strong,#94a3b8);--dc-muted:var(--sigil-color-muted,#475569);
  --dc-accent:var(--sigil-color-focus,#6366f1);--dc-well:var(--sigil-color-surface-2,#f1f5f9);
  box-sizing:border-box;inline-size:min(42rem,calc(100% - 16px));max-block-size:calc(100dvh - 16px);
  padding:12px;overflow:auto;overscroll-behavior:contain;border:1px solid var(--dc-line);border-radius:10px;
  background:var(--dc-bg);color:var(--dc-text);color-scheme:light;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a40;
}
.sigil-layer-compare.sigil-theme-dark {
  --dc-bg:var(--sigil-color-surface,#1e293b);--dc-text:var(--sigil-color-text,#f1f5f9);
  --dc-line:var(--sigil-color-border-strong,#64748b);--dc-muted:var(--sigil-color-muted,#cbd5e1);
  --dc-accent:var(--sigil-color-focus,#a5b4fc);--dc-well:var(--sigil-color-surface-2,#334155);
  color-scheme:dark;
}
.sigil-layer-compare::backdrop {background:#0f172a70;}
.sigil-layer-compare header,.sigil-layer-compare-context {
  display:flex;align-items:center;justify-content:space-between;gap:8px;
}
.sigil-layer-compare header {margin-block-end:4px;}
.sigil-layer-compare-context {margin-block-end:8px;align-items:end;flex-wrap:wrap;}
.sigil-layer-compare-actions {display:flex;gap:6px;flex-wrap:wrap;margin-inline-start:auto;}
.sigil-layer-compare-device {display:flex;align-items:end;gap:8px;flex-wrap:wrap;}
.sigil-layer-compare-device label,.sigil-layer-compare-width {display:grid;gap:2px;}
.sigil-layer-compare-width button {white-space:nowrap;}
.sigil-layer-compare-viewport-description {
  position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);
}
.sigil-layer-compare-device select {
  min-block-size:44px;padding:4px 8px;border:1px solid var(--dc-line);border-radius:6px;
  background:var(--dc-bg);color:inherit;font:inherit;
}
@media (max-width:420px) {
  .sigil-layer-compare-device select {font-size:16px;}
  .sigil-layer-compare-context .sigil-layer-compare-actions {
    inline-size:100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-layer-compare-context[data-reference-choice] .sigil-layer-compare-actions {
    grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);
  }
  .sigil-layer-compare-context[data-reference-choice] .sigil-layer-compare-review-trigger {grid-column:1/-1;}
}
.sigil-layer-compare h2 {margin:0;font-size:1.125rem;}
.sigil-layer-compare p {margin:0;overflow-wrap:anywhere;}
.sigil-layer-compare-context span,.sigil-layer-compare small {color:var(--dc-muted);}
.sigil-layer-compare button {
  flex:none;min-block-size:44px;padding:4px 8px;border:1px solid var(--dc-line);border-radius:6px;
  background:var(--dc-bg);color:inherit;font:inherit;cursor:pointer;
}
.sigil-layer-compare button:disabled {opacity:.55;cursor:default;}
.sigil-layer-compare :is(button,input,select):focus-visible {outline:2px solid var(--dc-accent);outline-offset:-2px;}
.sigil-layer-compare table {inline-size:100%;border-collapse:collapse;}
.sigil-layer-compare :is(th,td) {
  border-block-end:1px solid var(--dc-line);padding:6px;
}
.sigil-layer-compare th small {display:block;font-size:.86em;font-weight:400;}
.sigil-layer-compare :is([data-edit-computed-side],[data-compare-column-action]) {
  font-size:.875em;inline-size:100%;overflow-wrap:anywhere;
}
.sigil-layer-compare button[data-compare-property] {
  display:block;inline-size:100%;padding-inline:4px;text-align:start;overflow-wrap:anywhere;
  border-color:transparent;background:transparent;text-decoration:underline;
  text-decoration-color:var(--dc-accent);text-underline-offset:3px;
}
.sigil-layer-compare button[data-compare-property]:hover {background:var(--dc-well);}
.sigil-layer-compare-feedback:empty {display:none;}
.sigil-layer-compare-feedback {color:var(--sigil-color-danger,#b42318);}
.sigil-layer-compare.sigil-theme-dark .sigil-layer-compare-feedback {color:var(--sigil-color-danger,#fda29b);}
.sigil-layer-compare-preview {
  position:absolute;inset:0 auto auto 0;inline-size:1px;block-size:1px;
  overflow:hidden;clip-path:inset(50%);pointer-events:none;
}
.sigil-layer-compare-status:not(:empty) {padding:12px 0;color:var(--dc-muted);}
`

const captions = {
  title: ['比較圖層樣式', 'Compare layer styles'],
  close: ['關閉', 'Close'],
  swap: ['交換欄位', 'Swap columns'],
  choose: ['更換參照圖層', 'Change reference layer'],
  device: ['比較裝置', 'Comparison device'],
  width: ['比較寬度', 'Comparison width'],
  widthLabel: ['寬度', 'Width'],
  widthReview: ['跨寬度比較', 'Across widths'],
  live: ['目前畫布', 'Current canvas'],
  loading: ['正在讀取此裝置的樣式…', 'Reading styles for this device…'],
  unavailable: [
    '無法讀取此裝置的畫布。請選擇其他裝置。',
    'This device preview is unavailable. Choose another device.',
  ],
  use: ['沿用此欄', 'Use styles'],
  useNamed: ['沿用「{name}」的樣式', 'Use styles from “{name}”'],
  previewProperty: ['預覽沿用「{name}」的 {property}', 'Preview {property} from “{name}”'],
  useUnavailable: ['目前無法沿用這個圖層的樣式。', 'The styles from this layer are unavailable.'],
} as const
const presetDevices = Object.keys(COMPARE_DEVICE_WIDTHS) as ResponsiveDevice[]

const propertyPickerLabels = {
  title: ['選擇 CSS 屬性', 'Choose a CSS property'],
  search: ['搜尋 CSS 屬性', 'Search CSS properties'],
  results: ['CSS 屬性', 'CSS properties'],
  count: ['{count} 個屬性', '{count} properties'],
  one: ['1 個屬性', '1 property'],
  empty: ['沒有符合的 CSS 屬性', 'No matching CSS properties'],
  more: ['顯示更多屬性', 'Show more properties'],
  range: ['第 {start}–{end} 個，共 {count} 個屬性', '{start}–{end} of {count} properties'],
  keys: ['↑ ↓ 選擇 · Enter 調整', '↑ ↓ to select · Enter to edit'],
} as const

function declarationChoices(snapshot: StyleTransferSnapshot) {
  const choices = new Map<string, string[]>()
  for (const [key, value] of Object.entries(snapshot.values)) {
    if (key.toLowerCase() === 'all') continue
    const properties = styleTransferComparisonProperties({ [key]: value }, snapshot.selected)
    for (const property of new Set([key, ...properties])) {
      const selection = choices.get(property)
      if (selection) selection.push(key)
      else choices.set(property, [key])
    }
  }
  return choices
}

interface DevicePreview {
  device: ResponsiveDevice
  root: ComponentNode
  stylesheets: SigilDoc['stylesheets']
  width: number
  height: number
  state: 'loading' | 'ready' | 'unavailable'
  view?: ReturnType<typeof createDeviceCompareFrame>
}

export function openLayerCompareDialog(options: {
  trigger: HTMLElement
  engine: Engine
  frame: HTMLIFrameElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsStyleDeclaration?(property: string, value: string): boolean
  context():
    | {
        nodes: readonly [ComponentNode, ComponentNode]
        device: ResponsiveDevice
        locations?: readonly [string, string]
      }
    | undefined
  chooseReference?(trigger: HTMLElement, refresh: () => void): void
  onClose(): void
}): (() => void) | undefined {
  const { trigger, engine, frame, i18n, richText } = options
  const doc = trigger.ownerDocument
  const win = doc.defaultView!
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-compare'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles + comparedComputedStylesCss
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-compare-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const header = doc.createElement('header')
  const close = doc.createElement('button')
  close.type = 'button'
  header.append(title, close)
  const context = doc.createElement('div')
  context.className = 'sigil-layer-compare-context'
  context.toggleAttribute('data-reference-choice', !!options.chooseReference)
  const deviceField = doc.createElement('div')
  deviceField.className = 'sigil-layer-compare-device'
  const deviceLabelField = doc.createElement('label')
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = (['live', ...presetDevices] as const).map((mode) => {
    const option = doc.createElement('option')
    option.value = mode
    deviceSelect.append(option)
    return { mode, option }
  })
  deviceLabelField.append(deviceCaption, deviceSelect)
  const viewport = doc.createElement('span')
  viewport.id = title.id + '-viewport'
  viewport.className = 'sigil-layer-compare-viewport-description'
  dialog.setAttribute('aria-describedby', viewport.id)
  const widthField = doc.createElement('div')
  widthField.className = 'sigil-layer-compare-width'
  const widthCaption = doc.createElement('span')
  deviceField.append(deviceLabelField, widthField, viewport)
  const swap = doc.createElement('button')
  swap.type = 'button'
  const choose = doc.createElement('button')
  choose.type = 'button'
  choose.hidden = !options.chooseReference
  choose.setAttribute('aria-haspopup', 'dialog')
  const review = doc.createElement('button')
  review.type = 'button'
  review.className = 'sigil-layer-compare-review-trigger'
  review.setAttribute('aria-haspopup', 'dialog')
  const controls = doc.createElement('div')
  controls.className = 'sigil-layer-compare-actions'
  controls.append(choose, swap, review)
  context.append(deviceField, controls)
  const feedback = doc.createElement('p')
  feedback.className = 'sigil-layer-compare-feedback'
  feedback.setAttribute('role', 'status')
  const previewStatus = doc.createElement('p')
  previewStatus.className = 'sigil-layer-compare-status'
  previewStatus.setAttribute('role', 'status')
  const previewHost = doc.createElement('div')
  previewHost.className = 'sigil-layer-compare-preview'
  previewHost.inert = true
  previewHost.setAttribute('aria-hidden', 'true')
  const comparison = createComparedComputedStyles(dialog, i18n, undefined, editLayerStyles)
  dialog.append(style, header, context, feedback, previewStatus, comparison.element, previewHost)
  const mount = trigger.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  let reversed = false
  let closed = false
  let pending: number | undefined
  let preset: ResponsiveDevice | undefined
  const customWidths = new Map<ResponsiveDevice, number>()
  let preview: DevicePreview | undefined
  let transfer: { close(): void; canApply(): boolean } | undefined
  let propertyPicker: ReturnType<typeof openCommandPalette> | undefined
  let declarationEditor: ReturnType<typeof openResponsiveDeclarationEditor>
  const declarationEvents = new AbortController()
  let reviewSession:
    | {
        isCurrent(): boolean
        handle: ReturnType<typeof openLayerWidthReview>
      }
    | undefined

  function t(key: keyof typeof captions) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = captions[key]
    return uiText(i18n, 'layers.compare_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  const canvasWidth = () => frame.contentWindow?.innerWidth || frame.clientWidth
  const presetWidth = (device: ResponsiveDevice) =>
    customWidths.get(device) ?? COMPARE_DEVICE_WIDTHS[device]
  const widthControl = createViewportWidthControl({
    mount: dialog,
    i18n,
    observeWidthOf: frame,
    getTitle: () => t('width'),
    getTriggerLabel: () => t('widthLabel'),
    getViewportWidth: () => (preset ? (customWidths.get(preset) ?? null) : null),
    getCurrentWidth: () => (preset ? presetWidth(preset) : canvasWidth()),
    getReferenceWidth: canvasWidth,
    setViewportWidth: changeWidth,
    resetViewportWidth() {
      if (preset) customWidths.delete(preset)
      changeDevice(preset)
    },
  })
  widthField.append(widthCaption, widthControl.button)

  function changeWidth(width: number) {
    const device = deviceForViewportWidth(width)
    if (width === COMPARE_DEVICE_WIDTHS[device]) customWidths.delete(device)
    else customWidths.set(device, width)
    changeDevice(device)
  }

  function changeDevice(device: ResponsiveDevice | undefined) {
    preset = device
    deviceSelect.value = device ?? 'live'
    if (!preset) destroyPreview()
    feedback.textContent = ''
    refresh()
  }

  function destroyPreview() {
    preview?.view?.destroy()
    preview = undefined
  }

  function measurePreset(device: ResponsiveDevice, root: ComponentNode) {
    const { stylesheets } = engine.toJSON()
    const width = presetWidth(device)
    const height = Math.max(1, frame.contentWindow?.innerHeight || frame.clientHeight)
    if (
      preview?.device === device &&
      preview.width === width &&
      preview.root === root &&
      preview.stylesheets === stylesheets &&
      preview.height === height
    )
      return preview
    destroyPreview()
    const next: DevicePreview = { device, root, stylesheets, width, height, state: 'loading' }
    preview = next
    try {
      next.view = createDeviceCompareFrame(previewHost, {
        canvasFrame: frame,
        root,
        device,
        viewportWidth: width,
        viewportHeight: height,
        stylesheets,
        richText,
        title: t('title'),
        onReady() {
          if (preview !== next) return
          next.state = 'ready'
          schedule()
        },
        onUnavailable() {
          if (preview !== next) return
          next.state = 'unavailable'
          schedule()
        },
      })
    } catch {
      next.state = 'unavailable'
    }
    return next
  }

  function useStyles(
    source: ComponentNode,
    target: ComponentNode,
    targetName: string,
    snapshot: StyleTransferSnapshot,
    button: HTMLButtonElement,
    initialSelection?: readonly string[],
  ) {
    if (closed || transfer || declarationEditor || propertyPicker) return
    const initialPreset = preset
    const initialWidth = initialPreset ? presetWidth(initialPreset) : undefined
    function canApply() {
      const current = options.context()
      return (
        !closed &&
        dialog.open &&
        !!current &&
        preset === initialPreset &&
        (!preset || presetWidth(preset) === initialWidth) &&
        (preset ?? current.device) === snapshot.device &&
        current.nodes.includes(source) &&
        current.nodes.some(({ id }) => id === target.id)
      )
    }
    feedback.textContent = ''
    if (!canApply()) {
      feedback.textContent = t('useUnavailable')
      return
    }
    let finished = false
    try {
      const handle = openStyleTransferDialog({
        engine,
        mount,
        canvasFrame: frame,
        previewViewportWidth: initialWidth,
        device: snapshot.device,
        i18n,
        richText,
        trigger: button,
        snapshot,
        previewTargetId: target.id,
        chooseDeclarations: { targetName, initialSelection },
        canApply,
        onClose() {
          finished = true
          transfer = undefined
          schedule()
        },
      })
      if (!finished) transfer = { close: handle.close, canApply }
      else if (!closed) feedback.textContent = t('useUnavailable')
    } catch {
      feedback.textContent = t('useUnavailable')
    }
  }

  function editableLayer(id: string) {
    const path = findComponentPath(engine.getTree(), id)
    return path.length > 0 && !path.some(({ locked }) => locked)
  }

  function editComparedDeclaration(
    id: string,
    index: number,
    device: ResponsiveDevice,
    width: number,
    expectedRoot: ComponentNode,
  ): EditComparedDeclaration {
    return (property, declaration, button, fallbackFocus) => {
      function isTargetActive() {
        const next = options.context()
        if (!next || closed || !dialog.open || !editableLayer(id)) return false
        if (
          (preset ?? next.device) !== device ||
          (preset ? presetWidth(preset) : canvasWidth()) !== width
        )
          return false
        const node = comparisonColumns(next.nodes, next.locations)[index]?.node
        return node?.id === id && getStyleSource(node, device, property) === declaration.device
      }
      if (transfer || declarationEditor || propertyPicker || reviewSession || !isTargetActive())
        return false
      declarationEditor = openPastedStyleDialog({
        engine,
        nodeId: id,
        device: declaration.device,
        trigger: button,
        signal: declarationEvents.signal,
        canvasFrame: frame,
        canvasDevice: device,
        initialPreviewDevice: device,
        previewSize: { width },
        property,
        expectedRoot,
        isTargetActive,
        accepts: options.acceptsStyleDeclaration,
        i18n,
        fallbackFocus,
        onClose() {
          declarationEditor = undefined
          schedule()
        },
      })
      return !!declarationEditor
    }
  }

  function editLayerStyles(
    side: 'first' | 'second',
    _view: ComparedComputedStyleView,
    property: string | undefined,
    button: HTMLButtonElement,
  ): boolean {
    const current = options.context()
    if (closed || !current || transfer || declarationEditor || propertyPicker || reviewSession)
      return false
    const column = comparisonColumns(current.nodes, current.locations)[side === 'first' ? 0 : 1]!
    const { node, pane, location } = column
    if (!editableLayer(node.id)) return false
    const device = preset ?? current.device
    const width = preset && presetWidth(preset)
    const rootId = engine.getTree().id
    const ids = current.nodes.map(({ id }) => id)
    function isTargetActive() {
      const next = options.context()
      return (
        !closed &&
        dialog.open &&
        !!next &&
        engine.getTree().id === rootId &&
        (preset ?? next.device) === device &&
        (preset && presetWidth(preset)) === width &&
        next.nodes.every(({ id }, index) => id === ids[index])
      )
    }
    function openProperty(name: string) {
      if (!isTargetActive()) return false
      declarationEditor = openResponsiveDeclarationEditor({
        mount,
        engine,
        nodeId: node.id,
        property: name,
        device,
        layerName: location ? `${pane} · ${location}` : pane,
        canvasFrame: frame,
        previewViewportWidth: width,
        isTargetActive,
        accepts: options.acceptsStyleDeclaration,
        i18n,
        onClose(_applied, restoreFocus) {
          declarationEditor = undefined
          if (!closed && restoreFocus && button.isConnected) button.focus({ preventScroll: true })
          schedule()
        },
      })
      return !!declarationEditor
    }
    const authored = getEffectiveStyle(node, device)
    const source = styleSnapshot(pane, device, authored)
    const related = declarationChoices(source)
    const supported = (name: string) => win.CSS.supports(name, 'initial')
    if (property && supported(property) && !related.get(property)?.some((key) => key !== property))
      return openProperty(property)
    const properties = computedStyleProperties(
      presetDevices.flatMap((item) => Object.keys(getEffectiveStyle(node, item))),
    ).filter(supported)
    const commands = properties.map((name) => ({
      id: name,
      label: name,
      description: authored[name],
      keywords: [
        name.replaceAll('-', ' '),
        ...styleTransferComparisonProperties(
          Object.hasOwn(authored, name) ? { [name]: authored[name]! } : {},
          source.selected,
        ),
      ],
    }))
    propertyPicker = openCommandPalette({
      mount,
      trigger: button,
      i18n,
      initialQuery: property,
      initialResultId: property,
      label(key) {
        const caption = propertyPickerLabels[key as keyof typeof propertyPickerLabels]
        if (!caption) return
        const locale =
          (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
        return uiText(
          i18n,
          'layers.compare_edit_' + key,
          caption[/^en(?:-|$)/i.test(locale) ? 1 : 0],
        )
      },
      getCommands: () => (isTargetActive() && editableLayer(node.id) ? commands : []),
      run: openProperty,
      onClose() {
        propertyPicker = undefined
        schedule()
      },
    })
    return true
  }

  function refresh() {
    if (closed) return
    const current = options.context()
    if (!current) {
      finish()
      return
    }
    if (transfer) {
      if (!transfer.canApply()) transfer.close()
      return
    }
    if (propertyPicker) {
      propertyPicker.refresh()
      return
    }
    if (declarationEditor) return
    if (reviewSession) {
      if (!reviewSession.isCurrent()) reviewSession.handle.invalidate()
      return
    }
    const { nodes, locations } = current
    const device = preset ?? current.device
    const root = engine.getTree()
    const measured = preset ? measurePreset(preset, root) : undefined
    const canvas = measured ? (measured.view?.frame.contentDocument ?? null) : frame.contentDocument
    const width = preset ? presetWidth(preset) : canvasWidth()
    const size = width ? formatViewportSize(width) : ''
    widthCaption.textContent = preset ? t('widthLabel') : deviceLabel(device, i18n)
    widthControl.refresh()
    viewport.textContent = preset
      ? size
      : [deviceLabel(device, i18n), size].filter(Boolean).join(' · ')
    const status = measured && measured.state !== 'ready' ? t(measured.state) : ''
    if (previewStatus.textContent !== status) previewStatus.textContent = status
    if (status && comparison.element.contains(doc.activeElement))
      deviceSelect.focus({ preventScroll: true })
    comparison.element.hidden = !!status
    if (status) return
    const columns = comparisonColumns(nodes, locations)
    const describe = ({ pane, location }: (typeof columns)[number]) =>
      location ? `${pane} · ${location}` : pane
    const properties = computedStyleProperties(
      nodes.flatMap((node) => Object.keys(getEffectiveStyle(node, device))),
    )
    comparison.update(
      properties,
      columns.map((label, index) => {
        const { node } = label
        const { pane, location } = label
        const targetLabel = columns[index === 0 ? 1 : 0]!
        const target = targetLabel.node
        const source = styleSnapshot(
          describe(label),
          device,
          getEffectiveStyle(node, device),
          node.id,
        )
        const plan = previewSelectedStyle(root, target.id, source, device, { i18n, richText })
        const snapshot = plan && styleSnapshot(source.name, device, plan.changes, node.id)
        const choices = snapshot && declarationChoices(snapshot)
        const reading = readLayerComputedStyles(canvas, node.id, properties)
        return {
          side: index === 0 ? 'first' : 'second',
          pane,
          device,
          viewport: location,
          editable: editableLayer(node.id),
          ...reading,
          declarations: reading.values && readComparedStyleDeclarations(node, device, properties),
          editDeclaration:
            reading.values && editableLayer(node.id)
              ? editComparedDeclaration(node.id, index, device, width, root)
              : undefined,
          action: snapshot && {
            label: t('use'),
            accessibleName: t('useNamed').replace('{name}', () => source.name),
            activate: (button) => useStyles(node, target, describe(targetLabel), snapshot, button),
          },
          propertyAction:
            snapshot && choices
              ? (property) => {
                  const selection = choices.get(property)
                  if (!selection) return
                  return {
                    accessibleName: t('previewProperty')
                      .replace('{property}', () => property)
                      .replace('{name}', () => source.name),
                    activate: (button) =>
                      useStyles(node, target, describe(targetLabel), snapshot, button, selection),
                  }
                }
              : undefined,
        }
      }),
    )
  }
  function comparisonColumns(
    nodes: readonly [ComponentNode, ComponentNode],
    locations?: readonly [string, string],
  ) {
    const names = nodes.map((node) => componentDisplayName(node, { i18n, richText }))
    return (reversed ? [1, 0] : [0, 1]).map((index) => {
      const node = nodes[index]!
      const name = names[index]!
      const anchor = attribute(node, 'id')
      const pane = names[0] === names[1] ? `${name} (${index + 1}/2)` : name
      return { node, pane, location: locations?.[index] || (anchor ? '#' + anchor : undefined) }
    })
  }
  function openWidthReview() {
    const current = options.context()
    if (!current || reviewSession || closed || declarationEditor || propertyPicker) return
    const snapshot = engine.toJSON()
    const height = frame.contentWindow?.innerHeight
    function isCurrent() {
      const active = options.context()
      const doc = engine.toJSON()
      return (
        !closed &&
        doc.root === snapshot.root &&
        doc.stylesheets === snapshot.stylesheets &&
        frame.contentWindow?.innerHeight === height &&
        !!active &&
        active.nodes.every((node, index) => node === current?.nodes[index])
      )
    }
    const columns = comparisonColumns(current.nodes, current.locations).map(
      ({ node, pane, location }) => ({ id: node.id, pane, location }),
    )
    const properties = computedStyleProperties(
      current.nodes.flatMap((node) =>
        presetDevices.flatMap((device) => Object.keys(getEffectiveStyle(node, device))),
      ),
    )
    const handle = openLayerWidthReview({
      mount: dialog,
      trigger: review,
      canvasFrame: frame,
      snapshot,
      columns,
      properties,
      initialProperty: comparison.singleProperty(),
      activeWidth: preset ? presetWidth(preset) : undefined,
      i18n,
      richText,
      isCurrent,
      onClose() {
        reviewSession = undefined
        schedule()
      },
      onInspect(width, property) {
        changeWidth(width)
        if (property) comparison.showProperty(property)
      },
    })
    reviewSession = { isCurrent, handle }
  }
  function translate() {
    title.textContent = t('title')
    close.textContent = t('close')
    swap.textContent = t('swap')
    choose.textContent = t('choose')
    review.textContent = t('widthReview')
    deviceCaption.textContent = t('device')
    for (const { mode, option } of deviceOptions)
      option.textContent = mode === 'live' ? t('live') : deviceLabel(mode, i18n)
    refresh()
  }
  function schedule() {
    if (closed || pending !== undefined) return
    pending = win.requestAnimationFrame(() => {
      pending = undefined
      refresh()
    })
  }
  function finish() {
    if (closed) return
    closed = true
    transfer?.close()
    propertyPicker?.close()
    declarationEditor?.close(false)
    declarationEvents.abort()
    reviewSession?.handle.close(false)
    widthControl.destroy()
    destroyPreview()
    if (pending !== undefined) win.cancelAnimationFrame(pending)
    resize?.disconnect()
    frame.removeEventListener('load', canvasLoaded)
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }

  const resize =
    typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(schedule) : undefined
  resize?.observe(frame)
  function canvasLoaded() {
    destroyPreview()
    reviewSession?.handle.invalidate()
    schedule()
  }
  frame.addEventListener('load', canvasLoaded)
  const stopEngine = engine.subscribe((event) => {
    if (event.type !== 'history') schedule()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  close.addEventListener('click', finish)
  choose.addEventListener('click', () => options.chooseReference?.(choose, schedule))
  review.addEventListener('click', openWidthReview)
  deviceSelect.addEventListener('change', () => {
    changeDevice(presetDevices.find((device) => device === deviceSelect.value))
  })
  swap.addEventListener('click', () => {
    reversed = !reversed
    refresh()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  dialog.addEventListener('close', finish)
  mount.append(dialog)
  translate()
  if (closed) return
  dialog.showModal()
  comparison.focusSearch()
  return finish
}
