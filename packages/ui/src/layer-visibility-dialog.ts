import {
  createId,
  findComponentPath,
  isHiddenOnDevice,
  planLayerVisibility,
  type ComponentNode,
  type Engine,
  type I18n,
  type LayerVisibilityEdit,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { pageDevices } from './component-path.js'
import {
  deviceVisibilityBlocker,
  visibilityEffect,
  visibilityForChildren,
  type AncestorVisibility,
} from './device-visibility.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'
import type { SiblingBatch } from './sibling-transfer.js'

const styles = `
.sigil-layer-visibility-dialog {
  --visibility-padding:16px;
  --visibility-bg:var(--sigil-color-surface,#fff);
  --visibility-ink:var(--sigil-color-text,#0f172a);
  --visibility-muted:var(--sigil-color-muted,#475569);
  --visibility-accent:var(--sigil-color-accent,#4338ca);
  --visibility-on-accent:var(--sigil-color-on-accent,#fff);
  box-sizing:border-box; width:min(29rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:var(--visibility-padding); border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  overflow:auto;overscroll-behavior:contain;scroll-padding-block:3.75rem 6rem;
  color:var(--visibility-ink); background:var(--visibility-bg);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-visibility-dialog.sigil-theme-dark {
  --visibility-bg:var(--sigil-color-surface,#1e293b);
  --visibility-ink:var(--sigil-color-text,#f1f5f9);
  --visibility-muted:var(--sigil-color-muted,#cbd5e1);
  --visibility-accent:var(--sigil-color-accent,#a5b4fc);
  --visibility-on-accent:var(--sigil-color-on-accent,#111827);
  color-scheme:dark;
}
.sigil-layer-visibility-dialog::backdrop { background:#0f172a70; }
.sigil-layer-visibility-dialog > form [hidden] { display:none; }
.sigil-layer-visibility-dialog > form:not([hidden]),
.sigil-layer-visibility-settings:not([hidden]) { display:grid; gap:12px; }
.sigil-layer-visibility-dialog > form :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-visibility-dialog > form > h2 { font-size:1.125rem; }
.sigil-layer-visibility-dialog[data-single] .sigil-layer-visibility-name { font-weight:600; }
.sigil-layer-visibility-fields { display:grid; gap:8px; }
.sigil-layer-visibility-row {
  display:grid; grid-template-columns:minmax(0,1fr) minmax(7em,1fr);
  gap:8px; align-items:center; padding:8px 10px;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px;
}
.sigil-layer-visibility-row label { display:block; font-weight:600; }
.sigil-layer-visibility-row p { color:var(--visibility-muted); font-size:.875em; }
.sigil-layer-visibility-row [data-blocked] { grid-column:1/-1; }
.sigil-layer-visibility-row [data-blocked]:not([hidden]):has(button) {
  display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; align-items:center;
}
.sigil-layer-visibility-dialog > form :is(select,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:4px 8px; font:inherit; color:inherit;
  background:var(--sigil-color-surface,#fff); border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-visibility-row > select {
  appearance:none; grid-area:1/2; inline-size:100%; padding-inline-end:1.8em;
}
.sigil-layer-visibility-row::after {
  content:''; grid-area:1/2; place-self:center end; inline-size:.4em; block-size:.4em;
  margin-inline-end:.85em; border:solid currentColor; border-width:0 1.5px 1.5px 0;
  transform:translateY(-.15em) rotate(45deg); pointer-events:none;
}
.sigil-layer-visibility-dialog.sigil-theme-dark > form :is(select,button) { background:var(--visibility-bg); }
.sigil-layer-visibility-dialog > form :is(select,button):focus-visible { outline:2px solid var(--sigil-color-focus,var(--visibility-accent)); outline-offset:1px; }
.sigil-layer-visibility-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-visibility-dialog > form > :is(h2,.sigil-layer-visibility-footer) {
  position:sticky;z-index:1;background:var(--visibility-bg);
}
.sigil-layer-visibility-dialog > form > h2 {
  inset-block-start:calc(-1 * var(--visibility-padding));margin-block-start:calc(-1 * var(--visibility-padding));
  padding-block:var(--visibility-padding) 6px;
}
.sigil-layer-visibility-footer {
  display:grid;gap:6px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);
  inset-block-end:calc(-1 * var(--visibility-padding));margin-block-end:calc(-1 * var(--visibility-padding));
  padding-block:6px var(--visibility-padding);
}
.sigil-layer-visibility-targets summary {min-block-size:44px;box-sizing:border-box;padding:10px 6px;cursor:pointer;}
.sigil-layer-visibility-targets ol {max-block-size:min(28dvh,12rem);overflow:auto;overscroll-behavior:contain;
  margin:0;padding-inline-start:24px;overflow-wrap:anywhere;}
.sigil-layer-visibility-targets li {padding-block:3px;}
.sigil-layer-visibility-targets small {display:block;color:var(--visibility-muted);}
.sigil-layer-visibility-targets button {margin-block-start:6px;}
.sigil-layer-visibility-targets :is(summary,ol):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--visibility-accent));outline-offset:1px;
}
.sigil-layer-visibility-dialog > form button[type=submit]:not(:disabled) {
  background:var(--visibility-accent); color:var(--visibility-on-accent); border-color:transparent;
}
.sigil-layer-visibility-dialog > form button:disabled { opacity:.55; }
${styleChangesPreviewStyles}
.sigil-layer-visibility-dialog[data-preview] {
  inline-size:min(68rem,calc(100% - 16px));block-size:min(46rem,calc(100dvh - 24px));
}
.sigil-layer-visibility-dialog[data-preview] > form:not([hidden]) {display:flex;flex-direction:column;height:100%;}
.sigil-layer-visibility-dialog[data-preview] > form:not([hidden]):has(> .sigil-layer-visibility-preview .sigil-style-preview-panes[data-comparing]) {
  min-block-size:0;
}
.sigil-layer-visibility-preview {
  --st-bg:var(--visibility-bg);--st-text:var(--visibility-ink);
  --st-line:var(--sigil-color-border,#cbd5e1);--st-accent:var(--visibility-accent);
  --st-muted:var(--visibility-muted);--st-soft:var(--sigil-color-surface-2,#64748b1a);
}
.sigil-layer-visibility-dialog .sigil-layer-visibility-preview:not([hidden]) {flex:1 1 0;min-block-size:8rem;}
.sigil-layer-visibility-dialog[data-single] .sigil-style-preview-location strong {display:none;}
.sigil-layer-visibility-preview .sigil-style-preview-switch button {white-space:nowrap;}
.sigil-layer-visibility-preview .sigil-style-preview-viewport {background:var(--visibility-bg);}
.sigil-layer-visibility-preview input[type=search] {inline-size:100%;font-size:16px;}
.sigil-layer-visibility-actions [data-visibility-back] {margin-inline-end:auto;}
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-visibility-dialog > form :is(select,button) { min-height:44px; }
}
@media (max-width:520px) {
  .sigil-layer-visibility-dialog[data-preview] {--visibility-padding:8px;}
  .sigil-layer-visibility-dialog[data-preview] > form {gap:6px;}
  .sigil-layer-visibility-dialog[data-preview] > form > h2 {
    padding-block-end:4px;
  }
  .sigil-layer-visibility-dialog[data-preview] .sigil-layer-visibility-footer {
    padding-block-start:4px;
  }
  .sigil-layer-visibility-preview .sigil-style-preview-toolbar {padding-inline:4px;}
  .sigil-layer-visibility-preview .sigil-style-preview-device > label {display:flex;}
  .sigil-layer-visibility-preview .sigil-style-preview-device select {text-overflow:ellipsis;}
}
@media (max-width:480px) {
  .sigil-layer-visibility-row:not(.sigil-layer-visibility-preset) { grid-template-columns:minmax(0,1fr); gap:6px; }
  .sigil-layer-visibility-row:not(.sigil-layer-visibility-preset) > select,
  .sigil-layer-visibility-row:not(.sigil-layer-visibility-preset)::after { grid-area:2/1; }
  .sigil-layer-visibility-row select { font-size:16px; }
  .sigil-layer-visibility-dialog[data-single]:not([data-preview]) { --visibility-padding:12px; }
  .sigil-layer-visibility-dialog[data-single]:not([data-preview]) > form { gap:8px; }
  .sigil-layer-visibility-dialog[data-single] .sigil-layer-visibility-row {
    grid-template-columns:minmax(0,1fr) minmax(7em,1fr);
  }
  .sigil-layer-visibility-dialog[data-single] .sigil-layer-visibility-row > select,
  .sigil-layer-visibility-dialog[data-single] .sigil-layer-visibility-row::after {
    grid-area:1/2;
  }
}
`

const deviceNames = {
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

function createSearchProjection(root: ComponentNode, members: readonly ComponentNode[]) {
  const ids = new Set(members.map((node) => node.id))
  const branches = new Set<ComponentNode>()
  function mark(node: ComponentNode): boolean {
    let included = ids.has(node.id)
    for (const child of node.children ?? []) if (mark(child)) included = true
    if (included) branches.add(node)
    return included
  }
  mark(root)
  return (projected: ReadonlyMap<string, ComponentNode>, device: ResponsiveDevice) => {
    let shown = 0
    let blocked = 0
    function visit(node: ComponentNode, ancestors: AncestorVisibility) {
      if (!branches.has(node)) return
      const visibleNode = projected.get(node.id) ?? node
      const next = ancestors.blocked
        ? ancestors
        : visibilityForChildren(ancestors, visibleNode, visibilityEffect(visibleNode, device))
      if (ids.has(node.id) && !isHiddenOnDevice(visibleNode, device)) {
        if (next.blocked || next.hidden) blocked++
        else shown++
      }
      for (const child of node.children ?? []) visit(child, next)
    }
    visit(root, {})
    return { shown, blocked }
  }
}

export function openLayerVisibilityDialog(
  options: {
    engine: Engine
    members: readonly ComponentNode[]
    trigger: HTMLElement
    i18n?: I18n
    preview?: { canvasFrame: HTMLIFrameElement; device: ResponsiveDevice }
    onClose(count: number): void
  } & (
    | {
        batch: SiblingBatch
        search?: undefined
        selection?: {
          getDevice(): ResponsiveDevice
          subscribeDevice(listener: (device: ResponsiveDevice) => void): () => void
        }
        onRevealSource?(id: string): void
      }
    | {
        batch?: undefined
        search: { paths: ReadonlyMap<string, string>; lockedCount: number; isCurrent(): boolean }
        selection?: undefined
        onRevealSource?: undefined
      }
  ),
): () => void {
  const { engine, batch, members, trigger, i18n, selection, search } = options
  const selected = selection ? members[0] : undefined
  const expected = engine.getTree()
  const parentPath = batch ? findComponentPath(expected, batch.parentId) : []
  const readProjection = search && createSearchProjection(expected, members)
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-visibility-dialog'
  dialog.toggleAttribute('data-single', !!selected)
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-visibility-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  summary.className = 'sigil-layer-visibility-name'
  const fields = doc.createElement('div')
  fields.className = 'sigil-layer-visibility-fields'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const targets = doc.createElement('details')
  targets.className = 'sigil-layer-visibility-targets'
  targets.hidden = !search
  const targetsSummary = doc.createElement('summary')
  const targetList = doc.createElement('ol')
  targetList.tabIndex = 0
  const moreTargets = doc.createElement('button')
  moreTargets.type = 'button'
  moreTargets.hidden = true
  targets.append(targetsSummary, targetList, moreTargets)
  let targetLimit = 24
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-visibility-actions'
  const showPreview = doc.createElement('button')
  showPreview.type = 'button'
  showPreview.hidden = !options.preview
  const back = doc.createElement('button')
  back.type = 'button'
  back.dataset.visibilityBack = ''
  back.hidden = true
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(showPreview, back, cancel, apply)
  const settings = doc.createElement('div')
  settings.className = 'sigil-layer-visibility-settings'
  settings.append(summary, fields, targets)
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-layer-visibility-preview sigil-style-target-preview'
  previewMount.hidden = true
  const footer = doc.createElement('div')
  footer.className = 'sigil-layer-visibility-footer'
  footer.append(status, actions)
  form.append(title, settings, previewMount, footer)
  dialog.append(style, form)

  let closed = false
  let stale = false
  let applying = false
  let preview:
    | { panel: ReturnType<typeof createStyleChangesPreviewPanel>; choices: LayerVisibilityEdit }
    | undefined
  let savedView: StylePreviewView | undefined
  let settingsScroll = 0
  let previewFailed = false
  const applyLayerVisibility = engine.updateLayerVisibility?.bind(engine)
  function text(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'visibility.batch_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function renderTargets() {
    if (!search || !targets.open) return
    const rows = members.slice(targetList.children.length, targetLimit).map((node) => {
      const item = doc.createElement('li')
      const path = doc.createElement('small')
      path.textContent = search.paths.get(node.id) ?? ''
      path.hidden = !path.textContent
      item.append(componentDisplayName(node, { i18n }), path)
      return item
    })
    targetList.append(...rows)
    moreTargets.hidden = targetList.children.length >= members.length
    return rows[0]
  }
  targets.addEventListener('toggle', renderTargets)
  moreTargets.addEventListener('click', () => {
    targetLimit += 24
    const first = renderTargets()
    if (first) {
      first.tabIndex = -1
      first.focus()
    }
  })
  const presetRow = doc.createElement('div')
  presetRow.className = 'sigil-layer-visibility-row sigil-layer-visibility-preset'
  const presetLabel = doc.createElement('label')
  const preset = doc.createElement('select')
  preset.id = title.id + '-preset'
  presetLabel.htmlFor = preset.id
  const presetOptions = new Map(
    (['custom', 'all', ...pageDevices] as const).map((value) => {
      const option = doc.createElement('option')
      option.value = value
      option.disabled = value === 'custom'
      return [value, option]
    }),
  )
  preset.append(...presetOptions.values())
  presetRow.append(presetLabel, preset)
  fields.append(presetRow)

  function createRow(key: string) {
    const row = doc.createElement('div')
    row.className = 'sigil-layer-visibility-row'
    const description = doc.createElement('div')
    const label = doc.createElement('label')
    const count = doc.createElement('p')
    const select = doc.createElement('select')
    select.id = title.id + '-' + key
    count.id = select.id + '-count'
    select.setAttribute('aria-describedby', count.id)
    label.htmlFor = select.id
    const choices = ['keep', 'show', 'hide'].map((value) => {
      const option = doc.createElement('option')
      option.value = value
      option.hidden = !!selected && value === 'keep'
      return option
    })
    select.append(...choices)
    description.append(label, count)
    row.append(description, select)
    fields.append(row)
    select.addEventListener('change', () => {
      previewFailed = false
      paint()
    })
    return { row, select, label, count, choices }
  }
  const overall = search || applyLayerVisibility ? createRow('overall') : undefined
  if (selected && overall) overall.select.value = selected.hidden ? 'hide' : 'show'
  const controls = pageDevices.map((device) => {
    const control = createRow(device)
    if (selected) control.select.value = selected.hiddenOn?.includes(device) ? 'hide' : 'show'
    const blocked = doc.createElement('div')
    blocked.dataset.blocked = ''
    const warning = doc.createElement('p')
    warning.id = control.select.id + '-blocked'
    blocked.append(warning)
    control.row.append(blocked)
    const blockers = new Map<string, ComponentNode>()
    if (!search)
      for (const node of members) {
        const blocker = deviceVisibilityBlocker([...parentPath, { ...node, hidden: false }], device)
        if (blocker) blockers.set(node.id, blocker)
      }
    const blocker = selected && blockers.get(selected.id)
    const source = blocker && blocker.id !== selected?.id ? blocker : undefined
    const onRevealSource = options.onRevealSource
    let locate: HTMLButtonElement | undefined
    if (selected && source && onRevealSource) {
      locate = doc.createElement('button')
      locate.type = 'button'
      blocked.append(locate)
      locate.addEventListener('click', () => {
        if (!isCurrent()) return invalidate()
        if (stale || planLayerVisibility(selected, draft())) return
        finish()
        onRevealSource(source.id)
      })
    }
    return { ...control, device, blockers, blocked, warning, source, locate }
  })
  preset.addEventListener('change', () => {
    if (stale) return
    const target = pageDevices.find((device) => device === preset.value)
    if (!target && preset.value !== 'all') return
    if (overall) overall.select.value = 'show'
    for (const { device, select } of controls)
      select.value = !target || target === device ? 'show' : 'hide'
    if (target && savedView) savedView = { ...savedView, device: target }
    previewFailed = false
    paint()
  })
  function draft(): LayerVisibilityEdit {
    const devices: Partial<Record<ResponsiveDevice, boolean>> = {}
    for (const { device, select } of controls) {
      if (select.value !== 'keep') devices[device] = select.value === 'show'
    }
    const choice = overall?.select.value
    return {
      ...(choice && choice !== 'keep' ? { hidden: choice === 'hide' } : {}),
      ...(Object.keys(devices).length ? { devices } : {}),
    }
  }
  function previewTargets(choices: LayerVisibilityEdit) {
    const updates = new Map<string, NonNullable<ReturnType<typeof planLayerVisibility>>>()
    for (const node of members) {
      const edit = planLayerVisibility(node, choices)
      if (edit) updates.set(node.id, edit)
    }
    return updates
  }
  function targetLabels(updates: ReadonlyMap<string, unknown>) {
    return members
      .filter(({ id }) => updates.has(id))
      .map((node) => ({
        id: node.id,
        path: [search?.paths.get(node.id), componentDisplayName(node, { i18n })]
          .filter(Boolean)
          .join(' › '),
      }))
  }
  function setPreviewLayout(open: boolean) {
    previewMount.hidden = back.hidden = !open
    settings.hidden = open
    showPreview.hidden = open || !options.preview
    dialog.toggleAttribute('data-preview', open)
  }
  function closePreview(restoreFocus = true) {
    if (preview) savedView = preview.panel.captureView()
    preview?.panel.destroy()
    preview = undefined
    setPreviewLayout(false)
    dialog.scrollTop = settingsScroll
    if (restoreFocus) showPreview.focus({ preventScroll: true })
  }
  function openPreview() {
    const context = options.preview
    if (!context?.canvasFrame.isConnected || showPreview.disabled || preview) return
    if (!isCurrent()) return invalidate()
    const choices = draft()
    const updates = previewTargets(choices)
    if (!updates.size) return
    const canvasDevice = selection?.getDevice() ?? context.device
    const affectedDevices = pageDevices.filter((device) =>
      members.some((node) => {
        const change = updates.get(node.id)
        return change && isHiddenOnDevice(change, device) !== isHiddenOnDevice(node, device)
      }),
    )
    const initialDevice =
      pageDevices.find((device) => device === preset.value) ??
      (affectedDevices.includes(canvasDevice) ? canvasDevice : (affectedDevices[0] ?? canvasDevice))
    previewFailed = false
    settingsScroll = dialog.scrollTop
    setPreviewLayout(true)
    dialog.scrollTop = 0
    try {
      const panel = createStyleChangesPreviewPanel(previewMount, {
        root: expected,
        canvasFrame: context.canvasFrame,
        device: canvasDevice,
        stylesheets: engine.toJSON().stylesheets,
        draftVisibility: updates,
        previewDeviceLabel(device) {
          const [zh, en] = deviceNames[device]
          return text(device, zh, en)
        },
        widthControl: {
          mount: dialog,
          i18n,
          getReferenceWidth: () => context.canvasFrame.contentWindow?.innerWidth ?? null,
        },
        initialView: savedView ?? {
          index: 0,
          device: initialDevice,
          after: false,
          actualSize: false,
        },
        targets: targetLabels(updates),
        text(key) {
          if (key === 'editing_device') return ''
          if (key === 'preview_device') return text('preview_device_short', '裝置', 'Device')
          if (key === 'frame') return text('preview_frame', '顯示預覽', 'Visibility preview')
          if (key === 'size_unavailable')
            return text('preview_no_box', '無可見尺寸', 'No visible size')
          if (key === 'previous') return text('preview_previous', '上一個', 'Previous')
          if (key === 'next') return text('preview_next', '下一個', 'Next')
          const [zh, en] = previewCaptions[key]
          return text('preview_' + key, zh, en)
        },
        onEscape: () => closePreview(),
      })
      preview = { panel, choices }
      panel.focus()
    } catch {
      previewMount.replaceChildren()
      closePreview()
      previewFailed = true
    }
    paint()
  }
  function paint() {
    const selectedDevice = selection?.getDevice()
    const choices = draft()
    const shownDevices = pageDevices.filter((device) => choices.devices?.[device])
    const hasExplicitDeviceSettings =
      (!overall || choices.hidden === false) &&
      pageDevices.every((device) => choices.devices?.[device] !== undefined)
    preset.value = 'custom'
    if (hasExplicitDeviceSettings && shownDevices.length === pageDevices.length)
      preset.value = 'all'
    if (hasExplicitDeviceSettings && shownDevices.length === 1) preset.value = shownDevices[0]!
    preset.disabled = stale
    const planned = members.map((node) => planLayerVisibility(node, choices))
    const applies = planned.filter(Boolean).length
    const projected = new Map<string, ComponentNode>()
    if (readProjection)
      members.forEach((node, index) => {
        const change = planned[index]
        if (change) projected.set(node.id, { ...node, ...change })
      })
    const hideOverall = !!selected && overall?.select.value === 'hide'
    if (overall) {
      const hidden = members.filter((node, index) => planned[index]?.hidden ?? node.hidden).length
      overall.count.textContent = selected
        ? text('overall_detail', '可暫時隱藏此元件', 'Temporarily hide this component')
        : text(
            'overall_counts',
            '依裝置設定 {devices} · 整體隱藏 {hidden}',
            '{devices} follow devices · {hidden} hidden overall',
          )
            .replace('{devices}', String(members.length - hidden))
            .replace('{hidden}', String(hidden))
      overall.select.disabled = stale
    }
    for (const control of controls) {
      const { device, select, count, blocked, warning, blockers, source, locate } = control
      let shown = 0
      let blockedCount = 0
      const showing = choices.devices?.[device] === true || choices.hidden === false
      if (readProjection) {
        const result = readProjection(projected, device)
        shown = result.shown
        if (showing) blockedCount = result.blocked
      } else {
        for (const [index, node] of members.entries()) {
          if (isHiddenOnDevice(planned[index] ?? node, device)) continue
          shown++
          if (showing && blockers.has(node.id)) blockedCount++
        }
      }
      count.textContent = selected
        ? [
            !source &&
              (shown && !blockedCount
                ? text('projected_show', '會顯示', 'Visible')
                : text('projected_hide', '會隱藏', 'Hidden')),
            device === selectedDevice && text('current_canvas', '目前畫布', 'Current canvas'),
          ]
            .filter(Boolean)
            .join(' · ')
        : text('counts', '顯示 {show} · 隱藏 {hide}', '{show} shown · {hide} hidden')
            .replace('{show}', String(shown))
            .replace('{hide}', String(members.length - shown))
      blocked.hidden = !source && blockedCount === 0
      if (source) {
        const name = componentDisplayName(source, { i18n, root: source === expected })
        warning.textContent = text(
          'selection_blocked_by',
          '受上層「{name}」隱藏。',
          'Hidden by “{name}”.',
        ).replace('{name}', () => name)
        if (locate) {
          locate.textContent = text('locate_source', '定位來源', 'Locate source')
          locate.setAttribute(
            'aria-label',
            text(
              'locate_device_source',
              '定位{device}的隱藏來源',
              'Locate the {device} visibility source',
            ).replace('{device}', control.label.textContent ?? ''),
          )
          locate.setAttribute('aria-describedby', warning.id)
          locate.disabled = stale || !!applies
        }
      } else if (!blocked.hidden) {
        warning.textContent = selected
          ? text(
              'selection_style_blocked',
              '元件本身的屬性或樣式會使它保持隱藏。',
              'This component’s attributes or styles keep it hidden.',
            )
          : text(
              'blocked',
              '其中 {count} 個仍受上層或樣式隱藏。',
              '{count} still hidden by a parent or style.',
            ).replace('{count}', String(blockedCount))
      }
      select.setAttribute(
        'aria-describedby',
        [count.textContent && count.id, !blocked.hidden && warning.id].filter(Boolean).join(' '),
      )
      select.disabled = stale || hideOverall
    }
    status.textContent = stale
      ? text(
          'stale',
          '頁面或選取已變更，請關閉後重新檢查。',
          'The page or selection changed. Close the dialog and review the selection again.',
        )
      : previewFailed
        ? text('preview_failed', '目前無法開啟版面預覽。', 'The layout preview is unavailable.')
        : applies
          ? selected
            ? !preview && controls.some(({ locate }) => locate)
              ? text(
                  'selection_changes_before_locate',
                  '請先套用或還原目前的變更，再定位來源。',
                  'Apply or revert your changes before locating the source.',
                )
              : text(
                  'selection_changes',
                  '將更新此元件的顯示設定。',
                  'This component’s visibility will update.',
                )
            : text('changes', '將更新 {count} 個圖層', '{count} layers will change').replace(
                '{count}',
                String(applies),
              )
          : !selected && Object.keys(choices).length
            ? text(
                'unchanged',
                '所選圖層已符合這些設定。',
                'The selected layers already match these settings.',
              )
            : ''
    status.hidden = !status.textContent
    apply.disabled = stale || !applies
    showPreview.disabled = apply.disabled
  }
  function translate() {
    title.textContent = search
      ? text('search_title', '相符圖層的裝置顯示', 'Visibility of matching layers')
      : uiText(i18n, 'visibility.title', text('title', '裝置顯示', 'Device visibility'))
    summary.textContent = selected
      ? componentDisplayName(selected, { i18n })
      : (overall
          ? text(
              'overall_summary',
              '調整 {count} 個圖層的顯示。整體隱藏會保留各裝置設定。',
              'Set visibility for {count} layers. Hiding on all devices keeps individual device settings.',
            )
          : text(
              'summary',
              '為 {count} 個圖層設定各裝置的顯示方式。',
              'Set visibility for {count} selected layers.',
            )
        ).replace('{count}', String(members.length))
    if (search) {
      if (search.lockedCount)
        summary.textContent +=
          ' ' +
          text(
            'search_locked',
            '略過 {count} 個鎖定圖層。',
            'Skipped locked layers: {count}.',
          ).replace('{count}', String(search.lockedCount))
      targetsSummary.textContent = text(
        'search_targets',
        '查看圖層（{count}）',
        'View layers ({count})',
      ).replace('{count}', String(members.length))
      moreTargets.textContent = text('more_targets', '顯示更多圖層', 'Show more layers')
      targetList.replaceChildren()
      renderTargets()
    }
    if (overall) {
      overall.label.textContent = text('overall', '整體顯示', 'Overall visibility')
      overall.choices[0]!.textContent = text(
        'overall_keep',
        '保留整體設定',
        'Keep overall settings',
      )
      overall.choices[1]!.textContent = selected
        ? text('selection_by_device', '依裝置', 'By device')
        : text('overall_show', '依裝置設定', 'Use device settings')
      overall.choices[2]!.textContent = selected
        ? text('selection_hide_overall', '整體隱藏', 'Hide all')
        : text('overall_hide', '在所有裝置隱藏', 'Hide on all devices')
    }
    presetLabel.textContent = text('preset', '顯示預設', 'Visibility preset')
    presetOptions.get('custom')!.textContent = text('preset_custom', '逐一設定', 'Custom')
    presetOptions.get('all')!.textContent = text('preset_all', '所有裝置', 'All devices')
    for (const { device, label, choices } of controls) {
      const [zh, en] = deviceNames[device]
      label.textContent = uiText(i18n, 'device.' + device, text(device, zh, en))
      presetOptions.get(device)!.textContent = text(
        'preset_only',
        '僅限{device}',
        '{device} only',
      ).replace('{device}', () => label.textContent ?? '')
      choices[0]!.textContent = text('keep', '保留原設定', 'Keep individual settings')
      choices[1]!.textContent = selected
        ? text('selection_show', '顯示', 'Show')
        : text('show', '全部顯示', 'Show all')
      choices[2]!.textContent = selected
        ? text('selection_hide', '隱藏', 'Hide')
        : text('hide', '全部隱藏', 'Hide all')
    }
    cancel.textContent = text('cancel', '取消', 'Cancel')
    apply.textContent = text('apply', '套用', 'Apply')
    showPreview.textContent = text('preview', '預覽版面', 'Preview layout')
    back.textContent = text('preview_back_short', '返回', 'Back')
    back.setAttribute('aria-label', text('preview_back', '返回設定', 'Back to settings'))
    if (preview) preview.panel.translate(targetLabels(previewTargets(preview.choices)))
    paint()
  }
  function invalidate() {
    stale = true
    if (preview) closePreview(false)
    paint()
    cancel.focus({ preventScroll: true })
  }
  function isCurrent(): boolean {
    return (
      engine.getTree() === expected &&
      (search ? search.isCurrent() : engine.getSelection() === batch.anchorId) &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]')
    )
  }
  const unsubscribe = engine.subscribe(() => {
    if (applying || stale) return
    if (!isCurrent()) invalidate()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  const stopDevice = selection?.subscribeDevice(paint)
  function finish(count = 0) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    stopDevice?.()
    preview?.panel.destroy()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }
  cancel.addEventListener('click', () => finish())
  showPreview.addEventListener('click', openPreview)
  back.addEventListener('click', () => closePreview())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) closePreview()
    else finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || applying) return
    if (!isCurrent()) return invalidate()
    applying = true
    let count = 0
    try {
      const choices = preview?.choices ?? draft()
      count = search
        ? (engine.updateLayersVisibility?.(
            expected,
            members.map(({ id }) => id),
            choices,
          ) ?? 0)
        : applyLayerVisibility
          ? applyLayerVisibility(expected, batch.parentId, batch.ids, choices)
          : (engine.updateDeviceVisibility?.(
              expected,
              batch.parentId,
              batch.ids,
              choices.devices ?? {},
            ) ?? 0)
    } catch {
      // A host callback may change the page before returning control to the dialog.
    } finally {
      applying = false
    }
    if (count) finish(count)
    else invalidate()
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  const current = controls.find((control) => control.device === selection?.getDevice())?.select
  ;((current && !current.disabled ? current : overall?.select) ?? controls[0]?.select)?.focus()
  return () => finish()
}
