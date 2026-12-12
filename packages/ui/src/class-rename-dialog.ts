import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { planClassRename, readClassRenameScope } from './class-rename.js'
import {
  createClassRenameRuleReview,
  ruleReviewCss,
  ruleReviewLabels,
} from './class-rename-rule-review.js'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { createReadOnlyPagePreview } from './read-only-page-preview.js'
import { deviceLabel } from './style-device.js'
import { createStylePreviewJump, jumpCaptions } from './style-preview-jump.js'

const labels = {
  ...jumpCaptions,
  ...ruleReviewLabels,
  title: ['重新命名 CSS 類別', 'Rename CSS class'],
  current: ['目前的類別', 'Current class'],
  name: ['新的類別名稱', 'New class name'],
  scope: ['本頁有 {count} 個元件使用此類別。', '{count} components on this page use this class.'],
  scopeOne: ['本頁有 1 個元件使用此類別。', '1 component on this page uses this class.'],
  summary: [
    '將更新 {selectors} 處選擇器，分布於 {sheets} 份樣式表。',
    '{selectors} selector references in {sheets} stylesheets will be updated.',
  ],
  layers: ['用到此類別的元件', 'Components using this class'],
  showMore: ['顯示更多', 'Show more'],
  empty: ['輸入新名稱以核對改名的範圍。', 'Enter a new name to review the rename.'],
  invalid: ['請輸入單一類別名稱。', 'Enter a single class name.'],
  used: [
    '此名稱已被本頁的元件或選擇器使用。請選擇其他名稱。',
    'A component or selector already uses this name. Choose a different name.',
  ],
  locked: [
    '有元件受鎖定保護。請先解鎖所列元件或其容器。',
    'Unlock the listed components or their containers before renaming.',
  ],
  protected: ['已鎖定', 'Locked'],
  missing: ['本頁已沒有使用此類別的元件。', 'This class is no longer assigned to a component.'],
  attribute: [
    '「{sheet}」內有依賴原類別值的屬性選擇器。請先在文件樣式表中核對該規則。',
    'An attribute selector in “{sheet}” relies on the current class value. Review the rule in Document stylesheets first.',
  ],
  stale: [
    '文件已更新。請重新開啟此功能以核對最新版本。',
    'The page changed. Reopen this action to review the latest version.',
  ],
  rejected: [
    '改名後的樣式表不符合此網站允許的規則。',
    'The renamed stylesheets do not match this site’s CSS rules.',
  ],
  failed: ['無法套用類別改名。', 'The class could not be renamed.'],
  previewFailed: ['無法產生此次改名的預覽。', 'The rename preview could not be opened.'],
  preview: ['預覽版面', 'Preview layout'],
  before: ['改名前', 'Before'],
  after: ['改名後', 'Renamed'],
  device: ['預覽裝置', 'Preview device'],
  findComponent: ['搜尋受影響的元件', 'Search affected components'],
  findHint: ['名稱、路徑或 ID', 'Name, path or ID'],
  previewLocations: ['預覽受影響的元件', 'Preview affected components'],
  targetPosition: ['第 {index} 個，共 {total} 個元件', 'Component {index} of {total}'],
  previous: ['上一個', 'Previous'],
  previousTarget: ['預覽上一個元件', 'Preview previous component'],
  next: ['下一個', 'Next'],
  nextTarget: ['預覽下一個元件', 'Preview next component'],
  targetHidden: [
    '這個元件在目前的裝置預覽中未顯示。',
    'This component is not visible in this device preview.',
  ],
  back: ['返回改名設定', 'Back to rename settings'],
  apply: ['套用改名', 'Apply rename'],
  cancel: ['取消', 'Cancel'],
} as const

const css = `
.sigil-class-rename {
  --rename-bg:var(--sigil-color-surface,#fff);--rename-ink:var(--sigil-color-text,#172033);
  --rename-line:var(--sigil-color-border,#cbd5e1);--rename-accent:var(--sigil-color-accent,#4338ca);
  --rename-on:var(--sigil-color-on-accent,#fff);
  box-sizing:border-box;inline-size:min(42rem,calc(100% - 16px));max-block-size:calc(100dvh - 16px);
  padding:0;border:1px solid var(--rename-line);border-radius:12px;overflow:hidden;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);background:var(--rename-bg);color:var(--rename-ink);
}
.sigil-class-rename.sigil-theme-dark {
  --rename-bg:var(--sigil-color-surface,#1e293b);--rename-ink:var(--sigil-color-text,#f1f5f9);
  --rename-line:var(--sigil-color-border,#475569);--rename-accent:var(--sigil-color-accent,#a5b4fc);
  --rename-on:var(--sigil-color-on-accent,#172033);color-scheme:dark;
}
.sigil-class-rename[open],.sigil-class-rename form {display:flex;min-block-size:0;flex-direction:column;}
.sigil-class-rename::backdrop {background:#0f172a70;}
.sigil-class-rename [hidden] {display:none;}
.sigil-class-rename :is(h2,p,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-class-rename h2 {padding:12px;border-block-end:1px solid var(--rename-line);font-size:1.125rem;}
.sigil-class-rename :is(input,select,button,summary) {min-block-size:44px;box-sizing:border-box;min-inline-size:0;max-inline-size:100%;}
.sigil-class-rename :is(input,select,button) {
  padding:6px 8px;border:1px solid var(--rename-line);border-radius:6px;
  font:inherit;color:inherit;background:var(--rename-bg);white-space:normal;overflow-wrap:anywhere;
}
.sigil-class-rename :is(input,select) {inline-size:100%;font-size:16px;}
.sigil-class-rename button:disabled {opacity:.55;}
.sigil-class-rename button[aria-disabled=true] {opacity:.55;}
.sigil-class-rename button[type=submit]:enabled {background:var(--rename-accent);color:var(--rename-on);}
.sigil-class-rename button[aria-pressed=true] {border-color:var(--rename-accent);color:var(--rename-accent);}
.sigil-class-rename :is(input,select,button,summary):focus-visible {outline:2px solid var(--rename-accent);outline-offset:-2px;}
.sigil-class-rename-body {display:grid;gap:8px;}
.sigil-class-rename-body,.sigil-class-rename-preview {padding:12px;overflow:auto;overscroll-behavior:contain;min-block-size:0;}
.sigil-class-rename label {display:grid;gap:4px;min-inline-size:0;font-weight:600;}
.sigil-class-rename summary {align-content:center;cursor:pointer;font-weight:600;}
.sigil-class-rename ul {padding-inline-start:1.25rem;margin-block-end:6px;}
.sigil-class-rename li + li {margin-block-start:4px;}
.sigil-class-rename-status {padding:0 12px 8px;}
.sigil-class-rename-actions,.sigil-class-rename-comparison {display:flex;gap:6px;align-items:end;flex-wrap:wrap;}
.sigil-class-rename-actions {justify-content:flex-end;padding:8px 12px;border-block-start:1px solid var(--rename-line);}
.sigil-class-rename-comparison {margin-block-end:8px;}
.sigil-class-rename-comparison label {flex:1;}
.sigil-class-rename-locations {display:grid;gap:8px;margin-block-end:8px;}
.sigil-class-rename-position {display:flex;gap:8px;align-items:baseline;}
.sigil-class-rename-position small {flex:none;font-variant-numeric:tabular-nums;}
.sigil-class-rename-steps {display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;}
.sigil-class-rename-hidden-target {margin-block-end:8px !important;}
.sigil-class-rename .sigil-style-preview-jump:not([hidden]) {display:grid;gap:8px;padding:8px;border:1px solid var(--rename-line);border-radius:6px;}
.sigil-class-rename .sigil-style-preview-jump > div:first-child {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;}
.sigil-class-rename .sigil-style-preview-jump-results {display:grid;gap:6px;max-block-size:9rem;overflow:auto;overscroll-behavior:contain;}
.sigil-class-rename .sigil-style-preview-jump-results button {text-align:start;}
@media(max-width:420px) {
  .sigil-class-rename-body,.sigil-class-rename-preview,.sigil-class-rename-actions {padding-inline:8px;}
}
`

export function openClassRenameDialog(options: {
  engine: Engine
  mount: HTMLElement
  trigger: HTMLElement
  className: string
  device: ResponsiveDevice
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  accepts?: (sheets: Readonly<NonNullable<SigilDoc['stylesheets']>>) => boolean
  onClose(applied: boolean): void
}) {
  const { engine, mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  const fallbackFocus = trigger.closest('details')?.querySelector<HTMLElement>(':scope > summary')
  const expected = engine.toJSON()
  const scope = readClassRenameScope(expected.root, options.className)
  const selected = engine.getSelection()
  let targetIndex = Math.max(
    0,
    scope.targets.findIndex(({ node }) => node.id === selected),
  )
  let targetVisible = true
  const displayNames = new Map<ComponentNode, string>()
  const texts = (key: keyof typeof labels) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'class_rename.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const title = doc.createElement('h2')
  title.id = 'sigil-class-rename-' + createId()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-class-rename'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-labelledby', title.id)
  const style = doc.createElement('style')
  style.textContent = css + ruleReviewCss
  const form = doc.createElement('form')
  const settings = doc.createElement('div')
  settings.className = 'sigil-class-rename-body'
  const currentClass = doc.createElement('p')
  const code = doc.createElement('code')
  code.textContent = options.className
  const currentLabel = doc.createTextNode('')
  currentClass.append(currentLabel, code)
  const nameLabel = doc.createElement('label')
  const nameCaption = doc.createElement('span')
  const name = doc.createElement('input')
  name.spellcheck = false
  name.autocapitalize = 'none'
  name.autocomplete = 'off'
  nameLabel.append(nameCaption, name)
  const scopeText = doc.createElement('p')
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  const layers = doc.createElement('details')
  const layerTitle = doc.createElement('summary')
  const layerList = doc.createElement('ul')
  const button = () => {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const more = button()
  layers.append(layerTitle, layerList, more)
  const ruleReview = createClassRenameRuleReview(doc, texts)
  settings.append(currentClass, nameLabel, scopeText, summary, ruleReview.element, layers)
  const previewArea = doc.createElement('div')
  previewArea.className = 'sigil-class-rename-preview'
  previewArea.hidden = true
  const comparison = doc.createElement('div')
  comparison.className = 'sigil-class-rename-comparison'
  const before = button()
  const after = button()
  const deviceLabelEl = doc.createElement('label')
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = (['desktop', 'tablet', 'mobile'] as const).map((value) => {
    const entry = doc.createElement('option')
    entry.value = value
    deviceSelect.append(entry)
    return { value, entry }
  })
  deviceLabelEl.append(deviceCaption, deviceSelect)
  comparison.append(before, after, deviceLabelEl)
  const locations = doc.createElement('div')
  locations.className = 'sigil-class-rename-locations'
  locations.setAttribute('role', 'group')
  locations.hidden = scope.targets.length < 2
  const position = doc.createElement('p')
  position.className = 'sigil-class-rename-position'
  position.setAttribute('role', 'status')
  position.setAttribute('aria-atomic', 'true')
  const counter = doc.createElement('small')
  const targetName = doc.createElement('strong')
  position.append(counter, ' ', targetName)
  const steps = doc.createElement('div')
  steps.className = 'sigil-class-rename-steps'
  const previous = button()
  const jumpTrigger = button()
  const next = button()
  steps.append(previous, jumpTrigger, next)
  locations.append(position, steps)
  const hiddenTarget = doc.createElement('p')
  hiddenTarget.className = 'sigil-class-rename-hidden-target'
  hiddenTarget.setAttribute('role', 'status')
  hiddenTarget.hidden = true
  const canvas = doc.createElement('div')
  previewArea.append(comparison, locations, hiddenTarget, canvas)
  const status = doc.createElement('p')
  status.className = 'sigil-class-rename-status'
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-class-rename-actions'
  const cancel = button()
  const view = button()
  const back = button()
  const apply = button()
  apply.type = 'submit'
  actions.append(cancel, view, back, apply)
  form.append(settings, previewArea, status, actions)
  dialog.append(style, title, form)
  const jump = createStylePreviewJump(locations, jumpTrigger, texts, locate, {
    minimumTargets: 2,
    compactClose: true,
    includeIds: true,
    placeholder: () => texts('findHint'),
  })
  let closed = false
  let applying = false
  let message: 'failed' | 'previewFailed' | 'rejected' | undefined
  let preview: ReturnType<typeof createReadOnlyPagePreview> | undefined
  let projection: SigilDoc | undefined
  const initialDevice = doc.defaultView?.matchMedia('(max-width: 480px)').matches
    ? 'mobile'
    : options.device
  let device = initialDevice
  let showAfter = true
  let shownLayers = 10
  const orderedTargets = [...scope.targets].sort((a, b) => Number(b.locked) - Number(a.locked))
  layers.open = orderedTargets.some(({ locked }) => locked)
  const escapeName = (token: string) => CSS.escape(token)
  let planned: { name: string; result: ReturnType<typeof planClassRename> } | undefined
  function plan() {
    const value = name.value
    if (planned?.name !== value)
      planned = {
        name: value,
        result: planClassRename(expected, scope, options.className, value, escapeName),
      }
    return planned.result
  }
  const isCurrent = () => {
    const live = engine.toJSON()
    return (
      live.root === expected.root &&
      live.meta === expected.meta &&
      live.stylesheets === expected.stylesheets
    )
  }

  function displayName(node: ComponentNode) {
    const cached = displayNames.get(node)
    if (cached !== undefined) return cached
    const name = componentDisplayName(node, { i18n, root: node === expected.root })
    displayNames.set(node, name)
    return name
  }

  function renderNavigation() {
    const target = scope.targets[targetIndex]
    if (!target) return
    counter.textContent = texts('targetPosition')
      .replace('{index}', String(targetIndex + 1))
      .replace('{total}', String(scope.targets.length))
    targetName.textContent = displayName(target.node)
    previous.setAttribute('aria-disabled', String(targetIndex === 0))
    next.setAttribute('aria-disabled', String(targetIndex === scope.targets.length - 1))
  }

  function renderJumpTargets() {
    if (scope.targets.length < 2) return
    const paths = scope.targets.map(({ node, path }) => ({
      id: node.id,
      path: path.map(displayName).join(' › '),
    }))
    const counts = new Map<string, number>()
    for (const { path } of paths) counts.set(path, (counts.get(path) ?? 0) + 1)
    jump.update(
      paths.map((target) =>
        counts.get(target.path) === 1
          ? target
          : { ...target, path: target.path + ' · ' + target.id },
      ),
    )
  }

  function showTargetVisibility(visible: boolean) {
    targetVisible = visible
    hiddenTarget.textContent = visible ? '' : texts('targetHidden')
    hiddenTarget.hidden = visible
  }

  function locate(index: number) {
    const target = scope.targets[index]
    if (!target || !preview) return
    targetIndex = index
    renderNavigation()
    preview.locateComponent?.(target.node.id)
  }

  function renderTargets() {
    layerList.replaceChildren(
      ...orderedTargets.slice(0, shownLayers).map(({ path, locked }) => {
        const row = doc.createElement('li')
        const label = path.map(displayName).join(' › ')
        row.textContent = locked ? label + ' · ' + texts('protected') : label
        return row
      }),
    )
    more.hidden = shownLayers >= orderedTargets.length
  }

  function render() {
    const fresh = isCurrent()
    if (!fresh) leavePreview(false)
    const result = plan()
    const issue = 'issue' in result ? result.issue : undefined
    name.readOnly = !fresh
    name.setAttribute('aria-invalid', String(issue === 'invalid' || issue === 'used'))
    apply.disabled = view.disabled = !fresh || !!issue
    view.hidden = !!projection
    back.hidden = !projection
    const feedback = !fresh
      ? texts('stale')
      : message
        ? texts(message)
        : issue
          ? texts(issue).replace('{sheet}', () => ('sheet' in result ? result.sheet : ''))
          : ''
    if (status.textContent !== feedback) status.textContent = feedback
    status.hidden = !feedback
    const countText =
      fresh && 'rules' in result
        ? texts('summary')
            .replace('{selectors}', String(result.count))
            .replace('{sheets}', String(result.rules.length))
        : ''
    if (summary.textContent !== countText) summary.textContent = countText
    summary.hidden = !countText
    ruleReview.update(fresh && 'rules' in result ? result.rules : undefined)
  }

  function accepted(result: Extract<ReturnType<typeof plan>, { edits: unknown }>) {
    try {
      const accepted =
        !result.edits.stylesheets || options.accepts?.(result.edits.stylesheets) !== false
      if (accepted) return isCurrent()
    } catch {
      // A host validator can reject a draft by throwing.
    }
    message = 'rejected'
    render()
    return false
  }

  function leavePreview(focus = true) {
    if (!projection) return
    preview?.destroy()
    preview = undefined
    projection = undefined
    jump.close()
    canvas.replaceChildren()
    previewArea.hidden = true
    settings.hidden = false
    if (focus) {
      render()
      view.focus({ preventScroll: true })
    }
  }

  function paintPreview() {
    if (!projection) return
    preview?.destroy()
    preview = undefined
    canvas.replaceChildren()
    try {
      preview = createReadOnlyPagePreview(canvas, showAfter ? projection : expected, {
        device,
        canvasFrame: options.canvasFrame,
        keepLocatedComponentInView: true,
        onComponentVisibility: showTargetVisibility,
      })
      locate(targetIndex)
      before.setAttribute('aria-pressed', String(!showAfter))
      after.setAttribute('aria-pressed', String(showAfter))
    } catch {
      leavePreview(false)
      message = 'previewFailed'
    }
    render()
  }

  function translate() {
    displayNames.clear()
    title.textContent = texts('title')
    currentLabel.data = texts('current') + ' '
    nameCaption.textContent = texts('name')
    const size = scope.targets.length
    scopeText.textContent =
      size === 1 ? texts('scopeOne') : texts('scope').replace('{count}', String(size))
    layerTitle.textContent = texts('layers')
    ruleReview.translate()
    deviceCaption.textContent = texts('device')
    locations.setAttribute('aria-label', texts('previewLocations'))
    previous.setAttribute('aria-label', texts('previousTarget'))
    next.setAttribute('aria-label', texts('nextTarget'))
    showTargetVisibility(targetVisible)
    for (const { value, entry } of deviceOptions) entry.textContent = deviceLabel(value, i18n)
    for (const [control, key] of [
      [more, 'showMore'],
      [before, 'before'],
      [after, 'after'],
      [previous, 'previous'],
      [next, 'next'],
      [view, 'preview'],
      [back, 'back'],
      [apply, 'apply'],
      [cancel, 'cancel'],
    ] as const)
      control.textContent = texts(key)
    renderTargets()
    if (projection) {
      renderNavigation()
      renderJumpTargets()
    }
    render()
  }
  more.addEventListener('click', () => {
    shownLayers += 10
    renderTargets()
    if (more.hidden) layerTitle.focus()
  })
  name.addEventListener('input', (event) => {
    if ((event as InputEvent).isComposing) return
    message = undefined
    render()
  })
  name.addEventListener('compositionend', () => {
    message = undefined
    render()
  })
  view.addEventListener('click', () => {
    const result = plan()
    if (!isCurrent() || 'issue' in result || !accepted(result)) return
    try {
      projection = engine.previewPageFields?.(expected, result.edits)
    } catch {
      projection = undefined
    }
    if (!projection) {
      message = 'previewFailed'
      render()
      return
    }
    message = undefined
    showAfter = true
    deviceSelect.value = device
    previewArea.hidden = false
    settings.hidden = true
    renderJumpTargets()
    paintPreview()
    if (projection) after.focus()
  })
  for (const [control, value] of [
    [before, false],
    [after, true],
  ] as const)
    control.addEventListener('click', () => {
      if (showAfter === value) return
      showAfter = value
      paintPreview()
    })
  deviceSelect.addEventListener('change', () => {
    device = deviceOptions.find(({ value }) => value === deviceSelect.value)?.value ?? initialDevice
    preview?.setDevice(device)
  })
  previous.addEventListener('click', () => locate(targetIndex - 1))
  next.addEventListener('click', () => locate(targetIndex + 1))
  back.addEventListener('click', () => leavePreview())

  const stop = engine.subscribe((event) => {
    if (!applying && event.type !== 'selection' && event.type !== 'history' && !isCurrent())
      render()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(applied = false) {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    jump.destroy()
    preview?.destroy()
    dialog.close()
    dialog.remove()
    const focus = trigger.isConnected ? trigger : fallbackFocus
    if (focus?.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
    options.onClose(applied)
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const result = plan()
    if (!isCurrent() || 'issue' in result || !accepted(result)) return
    applying = true
    let applied = false
    try {
      applied = engine.restorePageFields?.(expected, result.edits) ?? false
    } catch {
      message = 'failed'
    } finally {
      applying = false
    }
    if (applied) finish(true)
    else {
      message = 'failed'
      render()
    }
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (projection) leavePreview()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  mount.append(dialog)
  translate()
  try {
    dialog.showModal()
    name.focus({ preventScroll: true })
  } catch (error) {
    finish()
    throw error
  }
  return () => finish()
}
