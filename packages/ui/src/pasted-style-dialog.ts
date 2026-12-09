import {
  createId,
  findComponentPath,
  getStyleSource,
  mergeStyle,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { cssDeclarationDialogStyles } from './css-declaration-dialog-styles.js'
import { ownDeviceStyle } from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import {
  parsePastedStyle,
  type PastedStyleDeclaration,
  type StylePasteIssue,
} from './pasted-style-declarations.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
} from './style-transfer-preview-panel.js'

const labels = {
  title: ['貼上 CSS 宣告', 'Paste CSS declarations'],
  editTitle: ['編輯 CSS 宣告', 'Edit CSS declaration'],
  overrideTitle: ['建立 CSS 覆寫', 'Create CSS override'],
  source: ['CSS 宣告', 'CSS declarations'],
  value: ['CSS 值', 'CSS value'],
  review: ['核對宣告', 'Review declarations'],
  edit: ['編輯 CSS', 'Edit CSS'],
  editValue: ['編輯值', 'Edit value'],
  preview: ['預覽版面', 'Preview layout'],
  back: ['返回核對', 'Back to review'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用宣告', 'Apply declarations'],
  current: ['目前值', 'Current value'],
  pending: ['將套用的值', 'Value to apply'],
  unset: ['未設定', 'Not set'],
  inherited: ['沿用{device}的 {value}', 'Inheriting {value} from {device}'],
  inheritedFrom: ['沿用{device}', 'From {device}'],
  empty: ['請輸入至少一項 CSS 宣告。', 'Enter at least one CSS declaration.'],
  single: ['請只輸入 {property} 的值。', 'Enter only the value for {property}.'],
  syntax: [
    '第 {line} 行的宣告格式有誤。請貼上屬性和值。',
    'Line {line} is not a complete declaration. Paste properties and their values.',
  ],
  duplicate: [
    '第 {line} 行重複指定 {property}。請保留一組值。',
    'Line {line} repeats {property}. Keep one value per property.',
  ],
  invalid: [
    '第 {line} 行的 {property} 或其值無效。',
    'Line {line} has an invalid {property} declaration.',
  ],
  rejected: [
    '目前工作區不接受第 {line} 行的 {property}。',
    'This workspace does not accept {property} on line {line}.',
  ],
  unchanged: [
    '這一層已使用相同的宣告與順序。',
    'This layer already uses these declarations in the same order.',
  ],
  unchangedValue: ['目前已使用相同的值。', 'This declaration already has that value.'],
  removed: ['這筆宣告已移除。', 'This declaration has been removed.'],
  overrideExists: [
    '這個裝置已有覆寫。請回到對照表編輯新值。',
    'This device now has an override. Return to the comparison to edit it.',
  ],
  inheritedRemoved: ['上層宣告已移除。', 'The inherited declaration has been removed.'],
  stale: [
    '頁面已更新。請按「核對宣告」重新確認。',
    'The page changed. Review the declarations again.',
  ],
  unavailable: ['目前無法編輯此元件。', 'This component cannot be edited right now.'],
  previewFailed: ['目前無法顯示預覽。', 'Could not open the preview.'],
  applyFailed: [
    '無法套用宣告，已保留輸入的 CSS。',
    'Could not apply the declarations. Your CSS is still here.',
  ],
} as const

const styles = `
${cssDeclarationDialogStyles}
${styleChangesPreviewStyles}
.sigil-css-paste-dialog[data-previewing] {inline-size:min(52rem,calc(100% - 20px));}
.sigil-css-paste-dialog[data-editing-value] textarea {min-block-size:4rem;}
.sigil-css-paste-dialog ul {padding:0;margin:0;max-block-size:min(44dvh,22rem);overflow:auto;list-style:none;border:1px solid var(--st-line);border-radius:7px;}
.sigil-css-paste-dialog li {padding:8px 10px;overflow-wrap:anywhere;}
.sigil-css-paste-dialog li + li {border-block-start:1px solid var(--st-line);}
.sigil-css-paste-dialog dl {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 8px;margin:4px 0 0;}
.sigil-css-paste-dialog dt {color:var(--st-muted);font-size:.875em;}
.sigil-css-paste-dialog dd {margin:0;}
.sigil-css-paste-dialog .sigil-style-target-preview {block-size:clamp(180px,50dvh,440px);}
`

export function openPastedStyleDialog(options: {
  engine: Engine
  nodeId: string
  device: ResponsiveDevice
  trigger: HTMLButtonElement
  signal: AbortSignal
  canvasFrame?: HTMLIFrameElement
  previewWidth?: number
  i18n?: I18n
  property?: string
  createOverride?: boolean
  fallbackFocus?(): HTMLElement | undefined
  accepts?(property: string, value: string): boolean
  onClose?(applied: boolean): void
}): { close(restoreFocus?: boolean): void } | undefined {
  const { engine, nodeId, device, trigger, signal, canvasFrame, i18n, property } = options
  const creating = options.createOverride === true
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const rootId = engine.getTree().id
  function target(root = engine.getTree()) {
    if (signal.aborted || root.id !== rootId || engine.getSelection() !== nodeId) return
    const path = findComponentPath(root, nodeId)
    if (!path.some((node) => node.locked)) return path.at(-1)
  }
  const initial = target()
  if (
    !initial ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector('.sigil-css-paste-dialog[open]')
  )
    return
  function inherited(node: ComponentNode) {
    if (!creating || !property) return
    const source = getStyleSource(node, device, property)
    if (!source || source === device) return
    const value = ownDeviceStyle(node, source)?.[property]
    if (value) return { source, value }
  }
  const initialStored = property && ownDeviceStyle(initial, device)?.[property]
  const initialFallback = inherited(initial)
  if (creating ? !property || !!initialStored || !initialFallback : property && !initialStored)
    return

  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const t = (key: keyof typeof labels) => uiText(i18n, 'style.paste_' + key, labels[key][language])
  const id = 'sigil-css-paste-' + createId()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-css-declaration-dialog sigil-css-paste-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  dialog.toggleAttribute('data-editing-value', !!property)
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = id + '-title'
  title.textContent = t(creating ? 'overrideTitle' : property ? 'editTitle' : 'title')
  const context = doc.createElement('p')
  context.id = id + '-scope'
  context.setAttribute('data-css-dialog-scope', '')
  context.textContent = [
    componentDisplayName(initial, { i18n, root: nodeId === rootId }),
    deviceLabel(device, i18n),
    property,
  ]
    .filter(Boolean)
    .join(' · ')
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-describedby', context.id)
  const entry = doc.createElement('label')
  const caption = doc.createElement('span')
  caption.textContent = t(property ? 'value' : 'source')
  const field = doc.createElement('textarea')
  field.spellcheck = false
  if (property) {
    field.rows = 2
    field.value = initialFallback?.value ?? initialStored ?? ''
  } else field.placeholder = 'padding: 12px;\nborder-radius: 8px;'
  const origin = doc.createElement('small')
  origin.id = id + '-origin'
  origin.hidden = true
  const error = doc.createElement('p')
  error.id = id + '-error'
  error.setAttribute('role', 'alert')
  field.setAttribute('aria-describedby', creating ? `${origin.id} ${error.id}` : error.id)
  entry.append(caption, field, origin)
  const list = doc.createElement('ul')
  list.setAttribute('aria-label', t('review'))
  list.tabIndex = 0
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview'
  const footer = doc.createElement('footer')
  function button(key: keyof typeof labels, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.textContent = t(key)
    control.addEventListener('click', action)
    footer.append(control)
    return control
  }
  const edit = button(property ? 'editValue' : 'edit', () => showSource())
  const back = button('back', () => stopPreview())
  const previewAction = button('preview', openPreview)
  button('cancel', () => finish())
  const review = button('review', reviewSource)
  const apply = button('apply', applyPlan)
  for (const primary of [review, apply]) primary.setAttribute('data-css-dialog-primary', '')
  dialog.append(style, title, context, entry, list, previewMount, error, footer)

  let plan:
    | {
        root: ComponentNode
        declarations: PastedStyleDeclaration[]
        update: ComponentUpdate
        expected: Style
      }
    | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let applying = false
  let closed = false

  function setError(message = '', issue?: StylePasteIssue) {
    error.textContent = message
    error.hidden = !message
    if (issue) field.setAttribute('aria-invalid', 'true')
    else field.removeAttribute('aria-invalid')
  }

  function render() {
    dialog.toggleAttribute('data-previewing', !!preview)
    entry.hidden = review.hidden = !!plan
    list.hidden = !plan || !!preview
    previewMount.hidden = !preview
    edit.hidden = !plan || !!preview
    apply.hidden = !plan
    back.hidden = !preview
    previewAction.hidden = !plan || !!preview || !canvasFrame
  }

  function stopPreview(restoreFocus = true) {
    preview?.destroy()
    preview = undefined
    render()
    if (restoreFocus) previewAction.focus({ preventScroll: true })
  }

  function showSource(message = '') {
    plan = undefined
    stopPreview(false)
    setError(message)
    field.focus({ preventScroll: true })
  }

  function reportIssue(issue: StylePasteIssue) {
    showSource()
    const name = 'property' in issue ? issue.property : ''
    setError(
      t(issue.reason).replace('{line}', String(issue.line)).replace('{property}', name),
      issue,
    )
    const lines = field.value.split('\n')
    const from = lines.slice(0, issue.line - 1).reduce((count, line) => count + line.length + 1, 0)
    field.setSelectionRange(from, from + (lines[issue.line - 1]?.length ?? 0))
  }

  function layerPatch(values: Style): ComponentUpdate {
    return device === 'desktop' ? { style: values } : { responsiveStyles: { [device]: values } }
  }

  function syncOrigin(value: ReturnType<typeof inherited>) {
    origin.hidden = !value
    const message = value
      ? t('inherited')
          .replace('{device}', () => deviceLabel(value.source, i18n))
          .replace('{value}', () => value.value)
      : ''
    if (origin.textContent !== message) origin.textContent = message
  }

  function blocked(node: ComponentNode | undefined, fallback: ReturnType<typeof inherited>) {
    if (!node) return 'unavailable'
    if (!property) return
    const stored = ownDeviceStyle(node, device)?.[property]
    if (creating) return stored ? 'overrideExists' : fallback ? undefined : 'inheritedRemoved'
    if (!stored) return 'removed'
  }

  function rejected(declarations: PastedStyleDeclaration[]): StylePasteIssue | undefined {
    for (const item of declarations) {
      try {
        if (options.accepts?.(item.property, item.value) !== false) continue
      } catch {
        // Keep the CSS in the editor when the host rejects a declaration.
      }
      return { reason: 'rejected', line: item.line, property: item.property }
    }
  }

  function reviewSource() {
    const root = engine.getTree()
    const node = target(root)
    if (!node) return setError(t('unavailable'))
    const fallback = inherited(node)
    const unavailable = blocked(node, fallback)
    if (unavailable) return setError(t(unavailable))
    const before = ownDeviceStyle(node, device) ?? {}
    const parsed = parsePastedStyle(
      property ? property + ': ' + field.value : field.value,
      (property, value) => doc.defaultView?.CSS?.supports(property, value) === true,
    )
    if ('reason' in parsed) return reportIssue(parsed)
    const chosen = parsed.declarations[0]!
    const normalized = property?.startsWith('--') ? property : property?.toLowerCase()
    if (property && (parsed.declarations.length !== 1 || chosen.property !== normalized)) {
      showSource()
      setError(
        t('single').replace('{property}', () => property),
        { reason: 'syntax', line: 1 },
      )
      return
    }
    const declarations = parsed.declarations
    const values = property ? { [property]: chosen.value } : parsed.values
    const issue = rejected(declarations)
    if (issue) return reportIssue(issue)
    if (closed || !dialog.open) return
    if (engine.getTree() !== root || !target(root)) return showSource(t('stale'))
    const append = !property || creating
    const expected = mergeStyle(before, values, append)
    if (JSON.stringify(expected) === JSON.stringify(before))
      return setError(t(property ? 'unchangedValue' : 'unchanged'))
    const update = layerPatch(values)
    if (append) update.appendStyleDeclarations = true
    plan = { root, declarations, update, expected }
    list.replaceChildren(
      ...declarations.map(({ property: name, value }) => {
        const key = property ?? name
        const row = doc.createElement('li')
        const heading = doc.createElement('strong')
        const propertyName = doc.createElement('code')
        propertyName.textContent = key
        heading.append(propertyName)
        const comparison = doc.createElement('dl')
        for (const [label, text] of [
          [
            fallback
              ? t('inheritedFrom').replace('{device}', () => deviceLabel(fallback.source, i18n))
              : t('current'),
            fallback?.value ?? before[key] ?? t('unset'),
          ],
          [t('pending'), value],
        ] as const) {
          const column = doc.createElement('div')
          const term = doc.createElement('dt')
          const description = doc.createElement('dd')
          const code = doc.createElement('code')
          term.textContent = label
          code.textContent = text
          description.append(code)
          column.append(term, description)
          comparison.append(column)
        }
        row.append(heading, comparison)
        return row
      }),
    )
    setError()
    render()
    list.focus({ preventScroll: true })
  }

  function currentPlan() {
    const staged = plan
    if (!staged || closed || !dialog.open) return
    const issue = rejected(staged.declarations)
    if (closed || plan !== staged) return
    if (issue) reportIssue(issue)
    else if (engine.getTree() !== staged.root || !target()) showSource(t('stale'))
    else return staged
  }

  function openPreview() {
    if (!canvasFrame || preview) return
    const staged = currentPlan()
    if (!staged) return
    const { style, responsiveStyles } =
      property && !creating ? layerPatch(staged.expected) : staged.update
    previewMount.hidden = false
    dialog.setAttribute('data-previewing', '')
    try {
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame,
        root: staged.root,
        stylesheets: engine.toJSON().stylesheets,
        device,
        viewportWidth: options.previewWidth,
        styleLayers: new Map([[nodeId, { style, responsiveStyles }]]),
        targets: [{ id: nodeId, path: context.textContent ?? '' }],
        text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][language]),
        onEscape: () => stopPreview(),
      })
      setError()
      render()
      preview.focus()
    } catch {
      previewMount.replaceChildren()
      stopPreview()
      setError(t('previewFailed'))
    }
  }

  function applyPlan() {
    if (applying) return
    const staged = currentPlan()
    if (!staged) return
    applying = true
    try {
      engine.update(nodeId, staged.update)
    } catch {
      // Check the current document before deciding whether the author can retry.
    } finally {
      applying = false
    }
    const latest = target()
    if (closed) return
    if (
      latest &&
      JSON.stringify(ownDeviceStyle(latest, device)) === JSON.stringify(staged.expected)
    )
      finish(true, true)
    else showSource(t('applyFailed'))
  }

  let observedValue = initialStored
  let observedFallback = initialFallback
  syncOrigin(observedFallback)
  const unsubscribe = engine.subscribe(() => {
    if (applying || closed) return
    const node = target()
    const fallback = node && inherited(node)
    const unavailable = blocked(node, fallback)
    if (plan && (engine.getTree() !== plan.root || !node)) showSource(t(unavailable ?? 'stale'))
    if (!property) return
    const value = node && ownDeviceStyle(node, device)?.[property]
    if (
      value !== observedValue ||
      fallback?.source !== observedFallback?.source ||
      fallback?.value !== observedFallback?.value
    )
      setError(t(unavailable ?? 'stale'))
    observedValue = value
    observedFallback = fallback
    if (creating) {
      syncOrigin(fallback)
      review.disabled = !!unavailable
    }
  })
  const abort = () => finish(false)
  function finish(restoreFocus = true, applied = false) {
    if (closed) return
    closed = true
    preview?.destroy()
    unsubscribe()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose?.(applied)
    if (!restoreFocus || signal.aborted) return
    const focus = trigger.isConnected && !trigger.disabled ? trigger : options.fallbackFocus?.()
    if (focus?.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
  }
  signal.addEventListener('abort', abort, { once: true })
  field.addEventListener('input', () => {
    if (!creating || !review.disabled) setError()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) stopPreview()
    else if (plan) showSource()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  setError()
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    field.focus({ preventScroll: true })
    if (property) field.select()
  } catch {
    finish()
    return
  }
  return { close: finish }
}
