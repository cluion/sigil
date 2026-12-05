import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
} from './style-transfer-preview-panel.js'
import {
  applyStyleTransferTargets,
  collectStyleTransferTargets,
  collectStyleTransferUpdates,
  filterStyleTransferTargets,
  type StyleTransferSnapshot,
  type StyleTransferTarget,
} from './style-transfer-targets.js'
import { styleTransferGroups } from './style-transfer-values.js'

interface StyleTransferDialogOptions {
  mount: HTMLElement
  engine: Engine
  device: ResponsiveDevice
  snapshot: StyleTransferSnapshot
  trigger: HTMLElement
  canvasFrame?: HTMLIFrameElement
  getTrigger?: () => HTMLElement | undefined
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  canApply?: () => boolean
  onApplied?: (count: number) => void
  onClose?: () => void
}

const captions = {
  ...previewCaptions,
  title: ['批次套用樣式', 'Apply styles to multiple components'],
  origin: ['複製自「{name}」的{device}樣式', 'Copied from {name} on {device}'],
  preset: ['樣式預設「{name}」 · {device}', 'Style preset “{name}” · {device}'],
  scope: ['套用至{device} · {groups}', 'Apply on {device} · {groups}'],
  search: ['搜尋元件', 'Search components'],
  hint: ['名稱、類型或路徑', 'Name, type or path'],
  review: ['查看已選（{count}）', 'Review selected ({count})'],
  match: ['勾選相符元件（{count}）', 'Select matches ({count})'],
  unmatch: ['取消勾選相符元件（{count}）', 'Deselect matches ({count})'],
  results: ['{count} 個結果', '{count} results'],
  empty: ['沒有符合的元件', 'No matching components'],
  none: ['尚未勾選元件', 'No components selected'],
  more: ['顯示更多元件', 'Show more components'],
  source: ['樣式來源', 'Style source'],
  locked: ['已鎖定', 'Locked'],
  same: ['樣式已相同', 'Already matches'],
  stale: [
    '部分元件已無法套用，已更新選取範圍。',
    'Some components are no longer eligible. Your selection has been updated.',
  ],
  failed: [
    '暫時無法套用樣式，請確認目前選取的元件。',
    'Could not apply styles. Check the selected components.',
  ],
  preview: ['預覽變更', 'Preview changes'],
  back: ['返回選取', 'Back to selection'],
  changed: [
    '頁面已更新，請重新預覽。',
    'The page changed. Preview again to see the latest styles.',
  ],
  previewFailed: ['無法開啟樣式預覽。', 'Could not open the style preview.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用至 {count} 個元件', 'Apply to {count} components'],
  applyOne: ['套用至 1 個元件', 'Apply to 1 component'],
} as const

const deviceNames = {
  desktop: ['桌面', 'desktop'],
  tablet: ['平板', 'tablet'],
  mobile: ['手機', 'mobile'],
} as const
const groupNames = {
  appearance: ['外觀', 'Appearance'],
  typography: ['文字排版', 'Typography'],
  spacing: ['內外距', 'Spacing'],
  layout: ['版面配置', 'Layout'],
  other: ['其他樣式', 'Other styles'],
} as const
const pageSize = 40

const styles = `
.sigil-style-target-dialog {
  --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#172033);--st-muted:var(--sigil-color-muted,#475569);
  --st-line:var(--sigil-color-border,#cbd5e1);--st-accent:var(--sigil-color-accent,#4338ca);
  --st-soft:var(--sigil-color-accent-soft,#eef2ff);--st-on-accent:#fff;
  color-scheme:light;box-sizing:border-box;inline-size:min(34rem,calc(100% - 20px));max-inline-size:100%;
  max-block-size:calc(100dvh - 20px);padding:0;margin:auto;border:1px solid var(--st-line);border-radius:10px;
  overflow:auto;overscroll-behavior:contain;background:var(--st-bg);color:var(--st-text);
  box-shadow:0 16px 48px #0f172a42;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-style-target-dialog,.sigil-style-target-dialog.sigil-theme-dark {
  color-scheme:dark;--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);
  --st-muted:var(--sigil-color-muted,#bac7d7);--st-line:var(--sigil-color-border-strong,#64748b);
  --st-accent:var(--sigil-color-accent,#a5b4fc);--st-soft:var(--sigil-color-accent-soft,#343557);--st-on-accent:#111827;
}
.sigil-style-target-dialog::backdrop {background:#0f172a70;}
.sigil-style-target-dialog [hidden] {display:none;}
.sigil-style-target-dialog[open] {display:flex;flex-direction:column;}
.sigil-style-target-head,.sigil-style-target-tools,.sigil-style-target-foot {flex:none;padding:12px 16px;}
.sigil-style-target-head {border-bottom:1px solid var(--st-line);}
.sigil-style-target-dialog h2 {margin:0 0 6px;font-size:1.125rem;}
.sigil-style-target-dialog p {margin:0;overflow-wrap:anywhere;}
.sigil-style-target-origin,.sigil-style-target-path,.sigil-style-target-results {color:var(--st-muted);}
.sigil-style-target-tools {display:grid;gap:8px;}
.sigil-style-target-dialog button,.sigil-style-target-dialog input[type=search] {
  box-sizing:border-box;min-height:44px;min-width:0;padding:5px 10px;border:1px solid var(--st-line);
  border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;
}
.sigil-style-target-dialog input[type=search] {width:100%;}
.sigil-style-target-dialog button {cursor:pointer;}
.sigil-style-target-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-style-target-dialog :is(input,button):focus-visible,.sigil-style-target-row:has(input:focus-visible) {
  outline:2px solid var(--st-accent);outline-offset:-2px;
}
.sigil-style-target-options,.sigil-style-target-actions {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-style-target-results {margin-inline-end:auto;font-size:.85rem;}
.sigil-style-target-options button {padding-inline:8px;}
.sigil-style-target-options [aria-pressed=true] {background:var(--st-soft);border-color:var(--st-accent);color:var(--st-accent);}
.sigil-style-target-scroll {min-block-size:4rem;max-block-size:46dvh;overflow-y:auto;overscroll-behavior:contain;
  border-block:1px solid var(--st-line);scrollbar-gutter:stable;}
.sigil-style-target-list {margin:0;padding:0;list-style:none;}
.sigil-style-target-list li + li {border-top:1px solid var(--st-line);}
.sigil-style-target-row {box-sizing:border-box;display:flex;align-items:center;min-block-size:48px;gap:10px;
  padding:6px 16px;cursor:pointer;}
.sigil-style-target-row:has(input:checked) {background:var(--st-soft);}
.sigil-style-target-row:has(input:disabled) {cursor:default;}
.sigil-style-target-row input {flex:none;inline-size:17px;block-size:17px;margin:0;accent-color:var(--st-accent);}
.sigil-style-target-label {flex:1;min-inline-size:0;overflow-wrap:anywhere;}
.sigil-style-target-label strong,.sigil-style-target-path {display:block;}
.sigil-style-target-path,.sigil-style-target-reason {font-size:.8125rem;color:var(--st-muted);}
.sigil-style-target-reason {max-inline-size:32%;text-align:end;overflow-wrap:anywhere;}
.sigil-style-target-more {margin:6px 16px;}
.sigil-style-target-empty {padding:16px;}
.sigil-style-target-foot {display:grid;gap:6px;}
.sigil-style-target-actions {justify-content:flex-end;}
.sigil-style-target-dialog .sigil-style-target-apply {background:var(--st-accent);border-color:var(--st-accent);color:var(--st-on-accent);font-weight:600;}
.sigil-style-target-dialog.sigil-style-preview-open {inline-size:min(71rem,calc(100% - 20px));block-size:min(52rem,calc(100dvh - 20px));}
${styleChangesPreviewStyles}
.sigil-style-target-actions .sigil-style-target-back {margin-inline-end:auto;}
@media (max-width:520px) {
  .sigil-style-target-dialog.sigil-style-preview-open {inline-size:calc(100% - 8px);block-size:calc(100dvh - 8px);max-block-size:calc(100dvh - 8px);}
  .sigil-style-target-dialog input[type=search] {font-size:16px;}
  .sigil-style-target-head,.sigil-style-target-tools,.sigil-style-target-foot {padding:8px 10px;}
  .sigil-style-target-row {padding-inline:10px;}
}
@media (orientation:landscape) and (max-height:440px) {
  .sigil-style-target-dialog.sigil-style-preview-open {inline-size:calc(100% - 8px);block-size:calc(100dvh - 8px);max-block-size:calc(100dvh - 8px);}
  .sigil-style-preview-open .sigil-style-target-head {display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 12px;padding:4px 10px;}
  .sigil-style-preview-open .sigil-style-target-head h2 {grid-row:span 2;margin:0;}
  .sigil-style-preview-open .sigil-style-target-head p {overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
  .sigil-style-preview-open .sigil-style-target-foot {padding:4px 10px;}
}
`

export function openStyleTransferDialog(opts: StyleTransferDialogOptions): { close(): void } {
  const { mount, engine, device, snapshot, trigger, i18n } = opts
  const doc = mount.ownerDocument
  const sessionRoot = engine.getTree().id
  const events = new AbortController()
  const { signal } = events
  const id = 'sigil-style-targets-' + createId()
  function withClass<T extends HTMLElement>(el: T, part: string): T {
    el.className = 'sigil-style-target-' + part
    return el
  }
  function button(part?: string) {
    const el = doc.createElement('button')
    if (part) withClass(el, part)
    el.type = 'button'
    return el
  }
  const dialog = withClass(doc.createElement('dialog'), 'dialog')
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = styles
  const head = withClass(doc.createElement('header'), 'head')
  const title = doc.createElement('h2')
  title.id = id + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const origin = withClass(doc.createElement('p'), 'origin')
  const scope = doc.createElement('p')
  head.append(title, origin, scope)
  const tools = withClass(doc.createElement('div'), 'tools')
  const search = doc.createElement('input')
  search.type = 'search'
  const options = withClass(doc.createElement('div'), 'options')
  const count = withClass(doc.createElement('span'), 'results')
  count.setAttribute('role', 'status')
  const selectMatches = button()
  const review = button()
  options.append(count, selectMatches, review)
  tools.append(search, options)
  const scroll = withClass(doc.createElement('div'), 'scroll')
  const list = withClass(doc.createElement('ul'), 'list')
  list.id = id + '-list'
  search.setAttribute('aria-controls', list.id)
  review.setAttribute('aria-controls', list.id)
  const empty = withClass(doc.createElement('p'), 'empty')
  const more = button('more')
  scroll.append(list, empty, more)
  const foot = withClass(doc.createElement('footer'), 'foot')
  const previewMount = withClass(doc.createElement('div'), 'preview')
  previewMount.hidden = true
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const actions = withClass(doc.createElement('div'), 'actions')
  const cancel = button()
  const apply = button('apply')
  const showPreview = button()
  showPreview.hidden = !opts.canvasFrame
  const back = button('back')
  back.hidden = true
  actions.append(back, cancel, showPreview, apply)
  foot.append(message, actions)
  dialog.append(style, head, tools, scroll, previewMount, foot)
  const chosen = new Set<string>()
  let candidates: StyleTransferTarget[] = []
  let matches: readonly StyleTransferTarget[] = []
  let eligibleMatches: StyleTransferTarget[] = []
  let limit = pageSize
  let reviewing = false
  let closed = false
  let submitting = false
  let pending = false
  let composing = false
  let failure: 'stale' | 'failed' | 'changed' | 'previewFailed' | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let previewRoot: ReturnType<Engine['getTree']> | undefined
  let pageRevision = 0
  let previewRevision = 0
  let savedListScroll = 0
  let lang: 0 | 1 = 0
  const controls = new Map<string, HTMLInputElement>()
  const currentTrigger = () => (opts.getTrigger ? opts.getTrigger() : trigger)
  const watched = new Set<Node>()
  function hostPath(): Set<Node> | undefined {
    const active = currentTrigger()
    if (
      !active?.isConnected ||
      !dialog.isConnected ||
      dialog.parentNode !== mount ||
      opts.canApply?.() === false
    )
      return
    const path = new Set<Node>()
    for (const start of [mount, active]) {
      let node: Node | null = start
      while (node && !path.has(node)) {
        if (node.nodeType === 1 && (node as Element).matches('[hidden],[inert]')) return
        path.add(node)
        node = node.parentNode ?? (node as ShadowRoot).host ?? null
      }
    }
    return path
  }
  function watchHost() {
    const path = hostPath()
    if (!path) return close()
    if (path.size === watched.size && [...path].every((node) => watched.has(node))) return
    hostObserver.disconnect()
    watched.clear()
    for (const node of path) {
      watched.add(node)
      hostObserver.observe(node, { childList: true, attributeFilter: ['hidden', 'inert'] })
    }
  }
  const hostObserver = new MutationObserver((records) => {
    if (closed) return
    if (
      records.some(
        (record) =>
          record.type === 'attributes' ||
          Array.from(record.removedNodes).some((node) => node === dialog || watched.has(node)),
      )
    )
      watchHost()
  })

  function t(key: keyof typeof captions, n?: number) {
    const label = uiText(i18n, 'style.bulk_' + key, captions[key][lang])
    return n === undefined ? label : label.replaceAll('{count}', String(n))
  }
  function refreshActions() {
    review.textContent = t('review', chosen.size)
    review.disabled = !chosen.size && !reviewing
    review.setAttribute('aria-pressed', String(reviewing))
    selectMatches.hidden = reviewing || !search.value.trim() || !eligibleMatches.length
    const all =
      eligibleMatches.length > 0 && eligibleMatches.every((target) => chosen.has(target.id))
    selectMatches.textContent = t(all ? 'unmatch' : 'match', eligibleMatches.length)
    apply.textContent = chosen.size === 1 ? t('applyOne') : t('apply', chosen.size)
    apply.disabled = !chosen.size || submitting
    showPreview.disabled = !chosen.size || submitting
    message.hidden = !failure
    message.textContent = failure ? t(failure) : ''
  }
  function renderRows() {
    const focused = doc.activeElement as HTMLInputElement | null
    const focusedRow = focused && list.contains(focused) ? focused.closest('li') : null
    const focusCandidates = focusedRow
      ? [
          focused!.value,
          (focusedRow.nextElementSibling as HTMLElement | null)?.dataset.styleTarget,
          (focusedRow.previousElementSibling as HTMLElement | null)?.dataset.styleTarget,
        ]
      : []
    controls.clear()
    const rows = doc.createDocumentFragment()
    for (const target of matches.slice(0, limit)) {
      const item = doc.createElement('li')
      item.dataset.styleTarget = target.id
      const row = withClass(doc.createElement('label'), 'row')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.value = target.id
      check.checked = chosen.has(target.id)
      check.disabled = target.status !== 'ready'
      const label = withClass(doc.createElement('span'), 'label')
      const name = doc.createElement('strong')
      name.textContent = target.name
      const path = withClass(doc.createElement('span'), 'path')
      path.id = id + '-path-' + controls.size
      path.textContent = target.path
      label.append(name, path)
      check.setAttribute('aria-label', target.name)
      check.setAttribute('aria-describedby', path.id)
      row.append(check, label)
      if (target.status !== 'ready') {
        const reason = withClass(doc.createElement('span'), 'reason')
        reason.id = path.id + '-reason'
        reason.textContent = t(target.status)
        check.setAttribute('aria-describedby', path.id + ' ' + reason.id)
        row.append(reason)
      }
      controls.set(target.id, check)
      item.append(row)
      rows.append(item)
    }
    list.replaceChildren(rows)
    more.hidden = matches.length <= limit
    empty.hidden = matches.length > 0
    empty.textContent = t(reviewing ? 'none' : 'empty')
    count.textContent = t('results', matches.length)
    refreshActions()
    if (focusCandidates.length) {
      const next = focusCandidates
        .map((key) => key && controls.get(key))
        .find((input) => input && !input.disabled)
      if (next) next.focus({ preventScroll: true })
      else if (reviewing) review.focus({ preventScroll: true })
      else search.focus({ preventScroll: true })
    }
  }
  function filter() {
    matches = reviewing
      ? candidates.filter((target) => chosen.has(target.id))
      : filterStyleTransferTargets(candidates, search.value)
    eligibleMatches = matches.filter((target) => target.status === 'ready')
    search.disabled = reviewing
    search.hidden = reviewing
    renderRows()
  }
  const selectedTargets = () => candidates.filter((target) => chosen.has(target.id))
  function setPreviewLayout(open: boolean) {
    dialog.classList.toggle('sigil-style-preview-open', open)
    previewMount.hidden = !open
    back.hidden = !open
    showPreview.hidden = open || !opts.canvasFrame
    tools.hidden = open
    scroll.hidden = open
  }
  function focusSelection() {
    const control = chosen.size ? showPreview : reviewing ? review : search
    control.focus({ preventScroll: true })
  }
  function leavePreview(focus = true) {
    preview?.destroy()
    preview = undefined
    previewRoot = undefined
    setPreviewLayout(false)
    scroll.scrollTop = savedListScroll
    if (focus) focusSelection()
  }
  function openPreview() {
    if (preview || !opts.canvasFrame || !chosen.size) return
    if (engine.getTree().id !== sessionRoot || !hostPath()) return close()
    refresh()
    if (closed || !chosen.size) return
    const draft = engine.toJSON()
    previewRevision = pageRevision
    savedListScroll = scroll.scrollTop
    failure = undefined
    refreshActions()
    setPreviewLayout(true)
    try {
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame: opts.canvasFrame,
        root: draft.root,
        stylesheets: draft.stylesheets,
        device,
        changes: collectStyleTransferUpdates(draft.root, snapshot, device, chosen, {
          richText: opts.richText,
        }),
        targets: selectedTargets(),
        text: t,
        onEscape: () => leavePreview(),
      })
      previewRoot = draft.root
      preview.focus()
    } catch {
      previewMount.replaceChildren()
      leavePreview()
      failure = 'previewFailed'
      refreshActions()
    }
  }
  function refresh() {
    const root = engine.getTree()
    if (root.id !== sessionRoot || !mount.isConnected || mount.closest('[hidden],[inert]')) {
      close()
      return
    }
    let invalidated = !!preview && (previewRevision !== pageRevision || previewRoot !== root)
    if (invalidated) failure = 'changed'
    candidates = collectStyleTransferTargets(root, snapshot, device, {
      i18n,
      richText: opts.richText,
    })
    const ready = new Set(
      candidates.filter((target) => target.status === 'ready').map((target) => target.id),
    )
    for (const key of chosen)
      if (!ready.has(key)) {
        chosen.delete(key)
        failure = 'stale'
        if (preview) invalidated = true
      }
    if (invalidated) leavePreview(false)
    filter()
    if (invalidated) focusSelection()
    else if (preview) preview.translate(selectedTargets())
  }
  function translate() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    lang = /^en(?:-|$)/i.test(locale) ? 1 : 0
    const labelDevice = (key: ResponsiveDevice) =>
      uiText(i18n, 'device.' + key, deviceNames[key][lang])
    title.textContent = t('title')
    origin.textContent = t(snapshot.id === undefined ? 'preset' : 'origin').replace(
      /\{(name|device)\}/g,
      (_, key) => (key === 'name' ? snapshot.name : labelDevice(snapshot.device)),
    )
    const groups = styleTransferGroups
      .filter((group) => snapshot.selected.has(group))
      .map((group) => uiText(i18n, 'style.transfer_group.' + group, groupNames[group][lang]))
    scope.textContent = t('scope')
      .replace('{device}', labelDevice(device))
      .replace('{groups}', groups.join(lang ? ', ' : '、'))
    search.setAttribute('aria-label', t('search'))
    search.placeholder = t('hint')
    more.textContent = t('more')
    cancel.textContent = t('cancel')
    showPreview.textContent = t('preview')
    back.textContent = t('back')
    refresh()
  }
  function close() {
    if (closed) return
    closed = true
    events.abort()
    hostObserver.disconnect()
    watched.clear()
    stopEngine()
    stopLocale()
    const returnTo = currentTrigger()
    const restore =
      !!hostPath() &&
      (dialog.contains(doc.activeElement) ||
        doc.activeElement === doc.body ||
        doc.activeElement === returnTo)
    preview?.destroy()
    preview = undefined
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restore && returnTo?.isConnected && !returnTo.matches(':disabled'))
      returnTo.focus({ preventScroll: true })
    opts.onClose?.()
  }
  const stopEngine = engine.subscribe((event) => {
    if (closed || submitting || (event.type !== 'patch' && event.type !== 'tree')) return
    pageRevision++
    if (pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!closed) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function searchResults() {
    if (composing) return
    limit = pageSize
    filter()
    scroll.scrollTop = 0
  }
  search.addEventListener('input', searchResults, { signal })
  search.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  search.addEventListener(
    'compositionend',
    () => {
      composing = false
      searchResults()
    },
    { signal },
  )
  review.addEventListener(
    'click',
    () => {
      reviewing = !reviewing
      limit = pageSize
      filter()
      scroll.scrollTop = 0
      if (!reviewing) search.focus({ preventScroll: true })
    },
    { signal },
  )
  more.addEventListener(
    'click',
    () => {
      const firstNew = limit
      limit += pageSize
      renderRows()
      const next = matches.slice(firstNew, limit).find((target) => target.status === 'ready')
      if (next) controls.get(next.id)?.focus()
      else if (more.hidden) (reviewing ? review : search).focus()
    },
    { signal },
  )
  selectMatches.addEventListener(
    'click',
    () => {
      const remove = eligibleMatches.every((target) => chosen.has(target.id))
      for (const target of eligibleMatches) {
        if (remove) chosen.delete(target.id)
        else chosen.add(target.id)
        const check = controls.get(target.id)
        if (check) check.checked = !remove
      }
      failure = undefined
      refreshActions()
    },
    { signal },
  )
  list.addEventListener(
    'change',
    (e) => {
      const input = e.target as HTMLInputElement | null
      if (!input || controls.get(input.value) !== input || input.disabled) return
      if (input.checked) chosen.add(input.value)
      else chosen.delete(input.value)
      failure = undefined
      if (reviewing) filter()
      else refreshActions()
    },
    { signal },
  )
  cancel.addEventListener('click', close, { signal })
  showPreview.addEventListener('click', openPreview, { signal })
  back.addEventListener('click', () => leavePreview(), { signal })
  apply.addEventListener(
    'click',
    () => {
      if (closed || submitting || !chosen.size) return
      if (engine.getTree().id !== sessionRoot || !hostPath()) return close()
      if (preview && (previewRevision !== pageRevision || previewRoot !== engine.getTree()))
        return refresh()
      let changed: number
      submitting = true
      apply.disabled = true
      try {
        changed = applyStyleTransferTargets(engine, snapshot, device, chosen, {
          i18n,
          richText: opts.richText,
        })
      } catch {
        failure = 'failed'
        refresh()
        return
      } finally {
        submitting = false
        if (!closed) refreshActions()
      }
      if (closed) return
      if (!changed) {
        failure = 'stale'
        refresh()
        return
      }
      close()
      opts.onApplied?.(changed)
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) {
        if (preview) leavePreview()
        else close()
      }
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented || composing || event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (preview) leavePreview()
        else close()
      } else if (event.key === 'Tab') {
        const first = preview?.firstControl ?? (reviewing ? review : search)
        const last = apply.disabled ? cancel : apply
        if (
          (doc.activeElement === first && event.shiftKey) ||
          (doc.activeElement === last && !event.shiftKey)
        ) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      } else if (event.key === 'ArrowDown' && doc.activeElement === search) {
        const first = [...controls.values()].find((input) => !input.disabled)
        if (first) {
          event.preventDefault()
          first.focus()
        }
      }
    },
    { signal },
  )
  try {
    mount.append(dialog)
    translate()
    if (!closed) watchHost()
    if (!closed) {
      dialog.showModal()
      search.focus({ preventScroll: true })
    }
  } catch (error) {
    close()
    throw error
  }
  return { close }
}
