import {
  createId,
  findComponentPath,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { ownDeviceStyle } from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import { parsePastedStyle } from './pasted-style-declarations.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'

const copy = {
  title: ['調整各裝置值', 'Edit values across devices'],
  clear: ['留空可移除該裝置的宣告。', 'Clear a field to remove that device’s declaration.'],
  widerValue: ['同名上層宣告 · {device} · {value}', 'Wider declaration · {device} · {value}'],
  noWiderValue: ['較寬裝置沒有同名宣告。', 'There is no matching declaration on a wider device.'],
  invalidWiderValue: [
    '請先修正上層裝置的 CSS 值。',
    'Correct the CSS value on the wider device first.',
  ],
  copyWider: ['帶入上層值', 'Use wider value'],
  copyForDevice: ['帶入{device}的上層值', 'Use wider value on {device}'],
  inherit: ['使用繼承', 'Use inheritance'],
  inheritForDevice: ['讓{device}使用繼承', 'Use inheritance on {device}'],
  share: ['共用一個宣告', 'Share one declaration'],
  sharedSource: ['共用值來源', 'Shared value source'],
  noSharedSource: ['沒有可共用的有效宣告。', 'Enter a valid declaration to share.'],
  shareHint: [
    '將所選值寫入桌面草稿，並清除平板與手機的同名覆寫。',
    'Use the selected value in the desktop draft and clear the tablet and mobile overrides for this property.',
  ],
  stageShared: ['設為共用草稿', 'Use as shared draft'],
  restoreShared: ['還原共用前的輸入', 'Restore previous inputs'],
  sharedStaged: ['已在草稿共用此宣告。', 'The declaration is shared in the draft.'],
  sharedRestored: ['已還原原先輸入。', 'Previous inputs restored.'],
  invalid: ['請輸入此屬性可用的 CSS 值。', 'Enter a valid CSS value for this property.'],
  rejected: ['目前頁面不允許這個樣式值。', 'This page does not allow that style value.'],
  unchanged: ['CSS 值維持原樣。', 'The CSS values are unchanged.'],
  stale: [
    '有裝置的值已變更。請載入目前值後再確認。',
    'A device value changed. Reload the current values before applying.',
  ],
  unavailable: ['此元件目前無法編輯。', 'This component cannot be edited right now.'],
  previewChanged: [
    '頁面已更新，請重新開啟預覽。',
    'The page changed. Open the preview again to check the new layout.',
  ],
  failed: ['無法套用這些值，請再試一次。', 'Could not apply these values. Try again.'],
  previewFailed: ['無法載入預覽。', 'Could not load the preview.'],
  reload: ['載入目前值', 'Reload current values'],
  preview: ['預覽版面', 'Preview layout'],
  back: ['返回調整', 'Back to values'],
  apply: ['套用各裝置值', 'Apply device values'],
  cancel: ['取消', 'Cancel'],
} as const

const styles = `
${styleChangesPreviewStyles}
.sigil-responsive-declaration-editor {
  --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#172033);
  --st-soft:var(--sigil-color-surface-2,#f1f5f9);--st-line:var(--sigil-color-border-strong,#94a3b8);
  --st-muted:var(--sigil-color-muted,#475569);--st-accent:var(--sigil-color-accent,#4338ca);
  box-sizing:border-box;inline-size:min(29rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;overflow:auto;border:1px solid var(--st-line);border-radius:12px;
  background:var(--st-bg);color:var(--st-text);box-shadow:0 16px 48px #0f172a40;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-responsive-declaration-editor.sigil-theme-dark {
  color-scheme:dark;--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);
  --st-soft:var(--sigil-color-surface-2,#27364a);--st-muted:var(--sigil-color-muted,#cbd5e1);
  --st-accent:var(--sigil-color-accent,#a5b4fc);
}
.sigil-responsive-declaration-editor[data-preview] {inline-size:min(54rem,calc(100% - 24px));}
.sigil-responsive-declaration-editor::backdrop {background:#0f172a60;}
.sigil-responsive-declaration-editor form {display:grid;gap:12px;padding:14px;}
.sigil-responsive-declaration-editor h2 {margin:0;font-size:1.125rem;}
.sigil-responsive-declaration-editor p {margin:0;color:var(--st-muted);overflow-wrap:anywhere;}
.sigil-responsive-declaration-editor [hidden] {display:none;}
.sigil-responsive-declaration-fields {display:grid;gap:8px;min-inline-size:0;}
.sigil-responsive-declaration-fields label {display:grid;gap:3px;font-weight:600;}
.sigil-responsive-declaration-source {display:flex;align-items:center;gap:6px 8px;margin-block-start:4px;}
.sigil-responsive-declaration-source small {flex:1;min-inline-size:0;color:var(--st-muted);overflow-wrap:anywhere;}
.sigil-responsive-declaration-source button {flex:none;max-inline-size:55%;overflow-wrap:anywhere;}
.sigil-responsive-declaration-shared {min-inline-size:0;border:1px solid var(--st-line);border-radius:6px;}
.sigil-responsive-declaration-shared > summary {padding:8px;cursor:pointer;font-weight:600;}
.sigil-responsive-declaration-shared > summary:focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-responsive-declaration-shared > div {display:grid;gap:8px;padding:0 8px 8px;}
.sigil-responsive-declaration-shared select {inline-size:100%;max-inline-size:100%;text-overflow:ellipsis;}
.sigil-responsive-declaration-shared-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-responsive-declaration-editor :is(button,input,select) {
  box-sizing:border-box;min-block-size:36px;min-inline-size:0;padding:5px 8px;border:1px solid var(--st-line);
  border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;
}
.sigil-responsive-declaration-editor input {font-weight:400;}
.sigil-responsive-declaration-editor [aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-responsive-declaration-editor :is(button,input,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--st-accent));outline-offset:2px;
}
.sigil-responsive-declaration-editor button {cursor:pointer;}
.sigil-responsive-declaration-editor button:disabled {opacity:.55;cursor:default;}
.sigil-responsive-declaration-editor footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;}
.sigil-responsive-declaration-editor .sigil-style-preview-viewport {
  block-size:clamp(156px,42dvh,410px);flex:none;
}
.sigil-responsive-declaration-editor .sigil-style-preview-location {display:none;}
@media(pointer:coarse),(max-width:480px) {
  .sigil-responsive-declaration-editor {scroll-padding-block-start:4rem;}
  .sigil-responsive-declaration-editor header {
    position:sticky;inset-block-start:0;z-index:1;padding-block:4px;background:var(--st-bg);
  }
  .sigil-responsive-declaration-editor[data-preview] footer {
    position:sticky;inset-block-end:0;z-index:1;padding-block:4px;background:var(--st-bg);
  }
  .sigil-responsive-declaration-editor :is(button,input,select) {min-block-size:44px;}
  .sigil-responsive-declaration-editor :is(input,select) {font-size:16px;}
  .sigil-responsive-declaration-shared > summary {box-sizing:border-box;min-block-size:44px;padding-block:12px;}
}
`

export function openResponsiveDeclarationEditor(options: {
  mount: Element
  engine: Engine
  nodeId: string
  property: string
  device: ResponsiveDevice
  layerName?: string
  canvasFrame?: HTMLIFrameElement
  previewViewportWidth?: number
  isTargetActive?(): boolean
  accepts?(property: string, value: string): boolean
  i18n?: I18n
  onClose(applied: boolean, restoreFocus: boolean): void
}): { close(restoreFocus?: boolean): void } | undefined {
  const { mount, engine, nodeId, property, device, canvasFrame, i18n, accepts, onClose } = options
  const doc = mount.ownerDocument
  const rootId = engine.getTree().id
  function target(root: ComponentNode) {
    if (root.id !== rootId || !(options.isTargetActive?.() ?? engine.getSelection() === nodeId))
      return
    const path = findComponentPath(root, nodeId)
    if (!path.some((node) => node.locked)) return path.at(-1)
  }
  const initial = target(engine.getTree())
  if (!initial) return
  const values = (node: ComponentNode) =>
    pageDevices.map((item) => ownDeviceStyle(node, item)?.[property] ?? '')
  let original = values(initial)
  let applying = false
  let composing = false
  let closed = false
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let previewView: StylePreviewView | undefined
  let previewRoot: ComponentNode | undefined
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'style.responsive_declaration_' + key, copy[key][language])
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-responsive-declaration-editor'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  form.noValidate = true
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-responsive-declaration-' + createId()
  title.textContent = t('title')
  const name = doc.createElement('code')
  name.id = title.id + '-property'
  name.textContent = property
  header.append(title, name)
  dialog.setAttribute('aria-labelledby', title.id)
  if (options.layerName) {
    const layerName = doc.createElement('p')
    layerName.id = title.id + '-layer'
    layerName.textContent = options.layerName
    header.append(layerName)
    dialog.setAttribute('aria-describedby', `${layerName.id} ${name.id}`)
  } else dialog.setAttribute('aria-describedby', name.id)
  const fields = doc.createElement('div')
  fields.className = 'sigil-responsive-declaration-fields'
  const hint = doc.createElement('p')
  hint.id = title.id + '-hint'
  hint.textContent = t('clear')
  let beforeShared: string[] | undefined
  const rows = pageDevices.map((item, index) => {
    const row = doc.createElement('div')
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'text'
    input.autocomplete = 'off'
    input.spellcheck = false
    input.value = original[index]!
    label.append(deviceLabel(item, i18n), input)
    row.append(label)
    fields.append(row)
    let source: { summary: HTMLElement; button: HTMLButtonElement; value?: string } | undefined
    if (item !== 'desktop') {
      const info = doc.createElement('div')
      info.className = 'sigil-responsive-declaration-source'
      const summary = doc.createElement('small')
      summary.id = title.id + '-source-' + item
      const button = doc.createElement('button')
      button.type = 'button'
      source = { summary, button }
      info.append(summary, button)
      row.append(info)
      const currentSource = source
      button.addEventListener('click', () => {
        if (composing || !refresh() || button.disabled || button.hidden) return
        beforeShared = undefined
        input.value = input.value.trim() ? '' : (currentSource.value ?? '')
        clearValidation()
        input.focus()
        if (input.value) input.select()
      })
    }
    const description = source ? `${hint.id} ${source.summary.id}` : hint.id
    input.setAttribute('aria-describedby', description)
    return { input, source, description }
  })
  const inputs = rows.map(({ input }) => input)
  const shown = inputs.map((input) => input.value.trim())
  const shared = doc.createElement('details')
  shared.className = 'sigil-responsive-declaration-shared'
  const sharedTitle = doc.createElement('summary')
  sharedTitle.textContent = t('share')
  const sharedBody = doc.createElement('div')
  const sharedHint = doc.createElement('p')
  sharedHint.id = title.id + '-share-hint'
  sharedHint.textContent = t('shareHint')
  const sharedLabel = doc.createElement('label')
  const sharedDevice = doc.createElement('select')
  sharedDevice.setAttribute('aria-describedby', sharedHint.id)
  sharedLabel.append(t('sharedSource'), sharedDevice)
  const emptySource = doc.createElement('option')
  emptySource.value = ''
  emptySource.textContent = t('noSharedSource')
  const sharedOptions = pageDevices.map((item) => {
    const option = doc.createElement('option')
    option.value = item
    return option
  })
  sharedDevice.append(emptySource, ...sharedOptions)
  let preferredSource = device
  let sharedValues: (string | undefined)[] = []
  const sharedActions = doc.createElement('div')
  sharedActions.className = 'sigil-responsive-declaration-shared-actions'
  const stageShared = doc.createElement('button')
  stageShared.type = 'button'
  stageShared.textContent = t('stageShared')
  const restoreShared = doc.createElement('button')
  restoreShared.type = 'button'
  restoreShared.textContent = t('restoreShared')
  restoreShared.hidden = true
  sharedActions.append(stageShared, restoreShared)
  sharedBody.append(sharedLabel, sharedHint, sharedActions)
  shared.append(sharedTitle, sharedBody)
  fields.append(hint, shared)
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview'
  previewMount.hidden = true
  const actions = doc.createElement('footer')
  function button(key: keyof typeof copy) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.textContent = t(key)
    actions.append(control)
    return control
  }
  const cancel = button('cancel')
  const reload = button('reload')
  const previewButton = button('preview')
  const back = button('back')
  const apply = button('apply')
  apply.type = 'submit'
  form.append(header, fields, previewMount, message, actions)
  dialog.append(style, form)

  function validatedValue(value: string) {
    const parsed = parsePastedStyle(
      property + ': ' + value,
      (name, source) => doc.defaultView?.CSS.supports(name, source) === true,
    )
    const canonical = property.startsWith('--') ? property : property.toLowerCase()
    const declaration =
      'declarations' in parsed && parsed.declarations.length === 1
        ? parsed.declarations[0]
        : undefined
    if (declaration?.property !== canonical) return { error: 'invalid' } as const
    try {
      if (accepts?.(property, declaration.value) === false) return { error: 'rejected' } as const
    } catch {
      return { error: 'rejected' } as const
    }
    return { value: declaration.value } as const
  }

  function refreshSources(enabled: boolean) {
    let wider: { device: ResponsiveDevice; value: string } | undefined
    let invalidWider = false
    for (const [index, { input, source }] of rows.entries()) {
      const item = pageDevices[index]!
      const draft = input.value.trim()
      if (source) {
        const inherited = wider
        source.value = inherited?.value
        source.summary.textContent = inherited
          ? t('widerValue')
              .replace('{device}', () => deviceLabel(inherited.device, i18n))
              .replace('{value}', () => inherited.value)
          : t(invalidWider ? 'invalidWiderValue' : 'noWiderValue')
        source.button.textContent = t(draft ? 'inherit' : 'copyWider')
        source.button.setAttribute(
          'aria-label',
          t(draft ? 'inheritForDevice' : 'copyForDevice').replace('{device}', () =>
            deviceLabel(item, i18n),
          ),
        )
        source.button.hidden = !draft && !wider
        source.button.disabled = !enabled
      }
      if (!draft || item === 'mobile') continue
      const value = draft === shown[index] ? draft : validatedValue(draft).value
      invalidWider = value === undefined
      wider = value === undefined ? undefined : { device: item, value }
    }
  }

  function refreshShared(enabled: boolean) {
    if (!shared.open) return
    sharedValues = inputs.map((input) => {
      const value = input.value.trim()
      return value ? validatedValue(value).value : undefined
    })
    const firstAvailable = sharedValues.findIndex((value) => value !== undefined)
    for (const [index, option] of sharedOptions.entries()) {
      const value = sharedValues[index]
      const label = deviceLabel(pageDevices[index]!, i18n)
      option.disabled = value === undefined
      option.textContent = value === undefined ? label : `${label} · ${value}`
    }
    emptySource.hidden = firstAvailable >= 0
    const requested = pageDevices.indexOf(preferredSource)
    sharedDevice.value = sharedValues[requested]
      ? preferredSource
      : (pageDevices[firstAvailable] ?? '')
    sharedDevice.disabled = !enabled || firstAvailable < 0
    const value = selectedSharedValue()
    const changed = inputs.some((input, index) => input.value.trim() !== (index === 0 ? value : ''))
    stageShared.disabled = !enabled || !value || !changed
    restoreShared.hidden = !beforeShared
    restoreShared.disabled = !enabled
  }

  function selectedSharedValue() {
    return sharedValues[sharedOptions.findIndex((option) => option.selected)]
  }

  function refresh(note = '') {
    const node = target(engine.getTree())
    const stale = node && values(node).some((value, index) => value !== original[index])
    const changed = inputs.some((input, index) => input.value.trim() !== shown[index])
    const text = !node ? t('unavailable') : stale ? t('stale') : note
    if (message.textContent !== text) message.textContent = text
    message.hidden = !text
    reload.hidden = !stale
    apply.disabled = previewButton.disabled = !node || !!stale || !changed
    previewButton.hidden = !canvasFrame || !!preview
    back.hidden = !preview
    fields.hidden = !!preview
    previewMount.hidden = !preview
    dialog.toggleAttribute('data-preview', !!preview)
    refreshSources(!!node && !stale && !composing)
    refreshShared(!!node && !stale && !composing)
    return node && !stale ? node : undefined
  }
  function plan() {
    if (composing) return
    const root = engine.getTree()
    if (!refresh()) return
    const patch: Pick<ComponentUpdate, 'style' | 'responsiveStyles' | 'appendStyleDeclarations'> = {
      appendStyleDeclarations: false,
    }
    const changed: ResponsiveDevice[] = []
    const expected = original.slice()
    for (const [index, item] of pageDevices.entries()) {
      const input = inputs[index]!
      const source = input.value.trim()
      if (source === shown[index]) continue
      if (source) {
        const result = validatedValue(source)
        if (result.error) return invalid(index, result.error)
        expected[index] = result.value
      } else expected[index] = ''
      if (expected[index] === original[index]) continue
      const layer = { [property]: expected[index]! }
      if (item === 'desktop') patch.style = layer
      else (patch.responsiveStyles ??= {})[item] = layer
      changed.push(item)
    }
    if (root !== engine.getTree() || !target(root)) {
      refresh()
      return
    }
    if (changed.length) return { root, patch, changed, expected }
    refresh(t('unchanged'))
  }
  function invalid(index: number, key: 'invalid' | 'rejected') {
    const { input, description } = rows[index]!
    stopPreview()
    refresh(t(key))
    input.setAttribute('aria-invalid', 'true')
    input.setAttribute('aria-describedby', description + ' ' + message.id)
    input.focus()
  }
  message.id = title.id + '-status'
  function stopPreview() {
    if (!preview) return
    previewView = preview.captureView()
    preview.destroy()
    preview = undefined
    previewRoot = undefined
  }
  function backToFields() {
    stopPreview()
    refresh()
    previewButton.focus()
  }
  previewButton.addEventListener('click', () => {
    const next = plan()
    if (!canvasFrame || !next) return
    previewMount.hidden = false
    try {
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame,
        root: next.root,
        stylesheets: engine.toJSON().stylesheets,
        device,
        viewportWidth: options.previewViewportWidth,
        initialPreviewDevice: next.changed[0],
        initialView: previewView,
        previewDeviceLabel: (item) => deviceLabel(item, i18n),
        applyingDevices: next.changed,
        widthControl: { mount: dialog, i18n },
        comparisonProperties: [property],
        styleLayers: new Map([[nodeId, next.patch]]),
        targets: [{ id: nodeId, path: property }],
        text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][language]),
        onEscape: backToFields,
      })
      previewRoot = next.root
      refresh()
      preview.focus()
    } catch {
      previewMount.replaceChildren()
      stopPreview()
      refresh(t('previewFailed'))
    }
  })
  back.addEventListener('click', backToFields)
  reload.addEventListener('click', () => {
    const node = target(engine.getTree())
    if (!node) return
    const latest = values(node)
    for (const [index, input] of inputs.entries()) {
      if (original[index] !== latest[index]) {
        input.value = latest[index]!
        shown[index] = input.value.trim()
      }
    }
    original = latest
    beforeShared = undefined
    clearValidation()
    inputs[0]?.focus()
  })
  function clearValidation(note = '') {
    for (const { input, description } of rows) {
      input.removeAttribute('aria-invalid')
      input.setAttribute('aria-describedby', description)
    }
    refresh(note)
  }
  shared.addEventListener('toggle', () => refresh())
  sharedDevice.addEventListener('change', () => {
    const chosen = sharedOptions.findIndex((option) => option.selected)
    if (chosen >= 0) preferredSource = pageDevices[chosen]!
    refresh()
  })
  stageShared.addEventListener('click', () => {
    if (composing || !refresh() || stageShared.disabled) return
    const value = selectedSharedValue()
    if (value === undefined) return
    beforeShared = inputs.map((input) => input.value)
    for (const [index, input] of inputs.entries()) input.value = index === 0 ? value : ''
    clearValidation(t('sharedStaged'))
    restoreShared.focus({ preventScroll: true })
  })
  restoreShared.addEventListener('click', () => {
    if (composing || !refresh() || !beforeShared) return
    for (const [index, input] of inputs.entries()) input.value = beforeShared[index]!
    beforeShared = undefined
    clearValidation(t('sharedRestored'))
    ;(sharedDevice.disabled ? sharedTitle : sharedDevice).focus({ preventScroll: true })
  })
  form.addEventListener('input', (event) => {
    if (inputs.some((input) => input === event.target)) beforeShared = undefined
    if (event.target !== sharedDevice) clearValidation()
  })
  fields.addEventListener('compositionstart', () => {
    composing = true
  })
  fields.addEventListener('compositionend', () => {
    composing = false
    beforeShared = undefined
    clearValidation()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (closed || applying) return
    const next = plan()
    if (!next) return
    applying = true
    try {
      engine.update(nodeId, next.patch)
    } catch {
      // Check whether the values were retained if a host listener failed.
    } finally {
      applying = false
    }
    const latest = target(engine.getTree())
    if (latest && values(latest).every((value, index) => value === next.expected[index]))
      close(true)
    else {
      stopPreview()
      refresh(t('failed'))
    }
  })
  const unsubscribe = engine.subscribe((event) => {
    if (applying || event.type === 'history') return
    const changed = preview && (engine.getTree() !== previewRoot || event.type === 'metadata')
    const restoreFocus =
      changed && (doc.activeElement === back || previewMount.contains(doc.activeElement))
    if (changed) stopPreview()
    refresh(changed ? t('previewChanged') : '')
    if (restoreFocus)
      (reload.hidden ? (previewButton.disabled ? cancel : previewButton) : reload).focus()
  })
  function close(applied = false, restoreFocus = true) {
    if (closed) return
    closed = true
    unsubscribe()
    stopPreview()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose(applied, restoreFocus)
  }
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) backToFields()
    else close()
  })
  dialog.addEventListener('close', () => close())
  mount.append(dialog)
  refresh()
  dialog.showModal()
  inputs[pageDevices.indexOf(device)]?.focus()
  return { close: (restoreFocus = true) => close(false, restoreFocus) }
}
