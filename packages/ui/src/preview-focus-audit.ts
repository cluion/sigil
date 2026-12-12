import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { downloadFile } from './download-file.js'
import { subscribeLocale, uiText } from './i18n.js'
import { focusLabelContent, focusText, openPreviewFocusFinder } from './preview-focus-finder.js'
import { findPreviewFocusCover } from './preview-focus-obstruction.js'
import { deviceLabel } from './style-device.js'

const historyLimit = 50

const css = `
.sigil-preview-focus-audit {
  --audit-line:var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  --audit-tint:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));
  --audit-accent:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  display:grid; gap:4px; min-inline-size:0; margin-block-start:6px;
  padding:8px 10px; border:1px solid var(--audit-line);
  border-radius:var(--sigil-radius-md,8px);
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  max-block-size: min(210px, 34dvh); overflow:auto; scrollbar-gutter:stable;
}
.sigil-preview-focus-audit-actions { display:flex; flex-wrap:wrap; gap:4px 8px; }
.sigil-preview-focus-audit-actions[hidden] { display:none; }
.sigil-preview-focus-audit :is(button,summary) { min-block-size:36px; }
.sigil-preview-focus-audit :is(.sigil-preview-focus-audit-actions,.sigil-preview-focus-audit-row) > button {
  padding-inline:9px; border:1px solid var(--audit-line); border-radius:5px;
  color:inherit; background:transparent; font:inherit; cursor:pointer;
}
.sigil-preview-focus-audit :is(.sigil-preview-focus-audit-actions,.sigil-preview-focus-audit-row) > button:hover {
  background:var(--audit-tint);
}
.sigil-preview-focus-audit .sigil-preview-focus-audit-actions > [aria-pressed='true'] {
  background:var(--audit-tint); border-color:var(--audit-accent); color:var(--audit-accent);
}
.sigil-preview-focus-audit .sigil-preview-focus-cover-actions > button:first-child {
  background:var(--audit-tint); border-color:var(--audit-accent);
}
.sigil-preview-focus-audit :is(button,summary):focus-visible {
  outline:2px solid var(--audit-accent); outline-offset:1px;
}
.sigil-preview-focus-audit summary { align-content:center; cursor:pointer; }
.sigil-preview-focus-audit details > .sigil-preview-focus-audit-actions { margin-block:2px 6px; }
@media (pointer:coarse), (max-width:480px) {
  .sigil-preview-focus-audit :is(button,summary) { min-block-size:44px; }
  .sigil-preview-focus-cover-actions { column-gap:4px; }
  .sigil-preview-focus-audit .sigil-preview-focus-cover-actions > button { padding-inline:6px; }
}
.sigil-preview-focus-audit p { margin:0; padding-block:2px; font-weight:550; }
.sigil-preview-focus-audit :is(p,li) { overflow-wrap:anywhere; }
.sigil-preview-focus-audit ol { margin:0; padding-inline-start:2.4em; }
.sigil-preview-focus-audit-row { display:flex; align-items:start; gap:4px; margin-block-end:4px; }
.sigil-preview-focus-audit-row > :first-child {
  flex:1; min-inline-size:0; overflow-wrap:anywhere; text-align:start;
}
.sigil-preview-focus-audit [aria-current='step'] .sigil-preview-focus-audit-row > :first-child {
  background:var(--audit-tint); font-weight:650;
}
.sigil-preview-focus-cover:not([hidden]),.sigil-preview-focus-priority:not([hidden]) {
  display:block; padding-inline-start:8px;
  border-inline-start:2px solid var(--sigil-color-warning,#b45309);
  color:var(--sigil-color-text,var(--chrome-text,#172033));
}
.sigil-preview-focus-audit li > .sigil-preview-focus-cover { margin-block-end:6px; font-size:12px; }
.sigil-preview-focus-audit-viewport { color:var(--sigil-color-muted,var(--chrome-muted,#475569)); }
.sigil-preview-focus-audit-viewport:not([hidden]) { display:block; margin-block:0 4px; }
`

function targetText(target: HTMLElement): string {
  const doc = target.ownerDocument
  const references = target.getAttribute('aria-labelledby')?.trim().split(/\s+/) ?? []
  const referencedText = references
    .map((id) => doc.getElementById(id))
    .map((element) => (element?.isContentEditable ? '' : focusLabelContent(element)))
    .filter(Boolean)
    .join(' ')
  const labels = (target as HTMLInputElement).labels
  const labelText = labels ? Array.from(labels, focusLabelContent).filter(Boolean).join(' ') : ''
  const controlText =
    !target.isContentEditable && target.matches('a,button,summary')
      ? focusLabelContent(target) || focusText(target.querySelector('img')?.alt)
      : ''
  return (
    referencedText ||
    focusText(target.getAttribute('aria-label')) ||
    labelText.trim() ||
    controlText ||
    focusText(target.getAttribute('title')) ||
    `<${target.localName}>`
  ).slice(0, 160)
}

interface FocusViewport {
  device: ResponsiveDevice
  width: number
  height?: number
}

function sameViewport(a: FocusViewport, b: FocusViewport) {
  return a.device === b.device && a.width === b.width && a.height === b.height
}

interface FocusCover {
  label: string
  atEdge: boolean
}

interface FocusStep {
  target: HTMLElement | string
  number: number
  text: string
  viewport: FocusViewport
  cover?: FocusCover
  priority?: number
}

export interface PreviewFocusAuditHistory {
  steps: readonly FocusStep[]
  count: number
  resumeNumber: number
  resumeTarget?: FocusStep['target']
  expanded: boolean
  scrollTop: number
  finderQuery?: string
  priorityOnly?: boolean
}

type FocusCoverEditTool = 'adjust-position' | 'adjust-stacking'

export function openPreviewFocusAudit(options: {
  frame: HTMLIFrameElement
  mount: HTMLElement
  trigger: HTMLElement
  i18n?: I18n
  viewport: () => FocusViewport
  markersEnabled: boolean
  onMarkerChange: (enabled: boolean) => void
  scrollToTop: () => void
  revealTarget: (target: HTMLElement) => boolean
  findComponentTarget: (id: string) => HTMLElement | undefined
  editableTargetId: (target: HTMLElement) => string | undefined
  canResetPriority: (target: HTMLElement) => boolean
  resetPriority: (target: HTMLElement) => HTMLElement | undefined
  coverEditTool: (id: string, target: HTMLElement) => FocusCoverEditTool | undefined
  editTarget: (
    id: string,
    target: HTMLElement,
    history: PreviewFocusAuditHistory,
    tool?: FocusCoverEditTool,
  ) => boolean
  resume?: PreviewFocusAuditHistory
  fromComponentSettings?: boolean
  onClose: (restoreFocus: boolean) => boolean | void
}) {
  const { frame, mount, trigger, i18n } = options
  const frameDoc = frame.contentDocument
  if (!frameDoc?.body) return
  const doc = frameDoc
  const root = doc.documentElement
  const host = mount.ownerDocument
  const view = host.defaultView!
  const panel = host.createElement('section')
  panel.className = 'sigil-preview-focus-audit'
  panel.id = `sigil-preview-focus-${createId()}`
  const style = host.createElement('style')
  style.textContent = css
  const frameStyle = doc.createElement('style')
  frameStyle.textContent = `:where([data-sigil-preview-focus-audit]):focus { outline:3px solid #0069e0 !important; outline-offset:2px !important; }`
  const status = host.createElement('p')
  status.setAttribute('role', 'status')
  const statusText = host.createTextNode('')
  const statusCover = host.createElement('span')
  statusCover.className = 'sigil-preview-focus-cover'
  statusCover.hidden = true
  const statusPriority = host.createElement('span')
  statusPriority.className = 'sigil-preview-focus-priority'
  statusPriority.hidden = true
  status.append(statusText, statusCover, statusPriority)
  const actions = host.createElement('div')
  actions.className = 'sigil-preview-focus-audit-actions'
  const markerToggle = host.createElement('button')
  markerToggle.setAttribute('aria-keyshortcuts', 'Shift+F8')
  const find = host.createElement('button')
  find.setAttribute('aria-haspopup', 'dialog')
  const restart = host.createElement('button')
  const dismiss = host.createElement('button')
  const resetPriority = host.createElement('button')
  resetPriority.hidden = true
  const retest = host.createElement('button')
  retest.hidden = true
  const editCover = host.createElement('button')
  const adjustCover = host.createElement('button')
  const coverActions = host.createElement('div')
  coverActions.className = 'sigil-preview-focus-audit-actions sigil-preview-focus-cover-actions'
  coverActions.hidden = true
  for (const button of [adjustCover, editCover]) {
    button.type = 'button'
    button.className = 'sigil-btn'
    coverActions.append(button)
  }
  for (const button of [retest, markerToggle, find, resetPriority, restart, dismiss]) {
    button.type = 'button'
    button.className = 'sigil-btn'
    actions.append(button)
  }
  const history = host.createElement('details')
  history.hidden = true
  const summary = host.createElement('summary')
  const list = host.createElement('ol')
  const exportActions = host.createElement('div')
  exportActions.className = 'sigil-preview-focus-audit-actions'
  const download = host.createElement('button')
  download.type = 'button'
  exportActions.append(download)
  history.append(summary, exportActions, list)
  panel.append(style, status, coverActions, actions, history)
  mount.append(panel)
  if (options.markersEnabled) doc.head.append(frameStyle)
  trigger.setAttribute('aria-expanded', 'true')
  trigger.setAttribute('aria-controls', panel.id)

  type Visit = {
    step: FocusStep
    item: HTMLLIElement
    cover: HTMLElement
    button: HTMLButtonElement
    viewport: HTMLElement
    edit?: { button: HTMLButtonElement; name: string }
  }
  const visits: Visit[] = []
  let current: Visit | undefined
  type Notice =
    | { kind: 'resumed' | 'priorityReset' | 'viewportChanged'; name: string }
    | { kind: 'visited' | 'unavailable' | 'restarted' | 'downloadFailed' | 'viewportStart' }
  let notice: Notice = { kind: 'visited' }
  let count = options.resume?.count ?? 0
  let markersEnabled = options.markersEnabled
  let pendingTab: KeyboardEvent | undefined
  let activeTarget: HTMLElement | undefined
  let lastTarget: FocusStep['target'] | undefined
  let lastTargetName = ''
  let viewport = options.viewport()
  let priorityTarget: { element: HTMLElement; value: number } | undefined
  let activeCover: (FocusCover & { target: HTMLElement; element: Element }) | undefined
  let pendingCoverCheck: number | undefined
  let clearHighlight: (() => void) | undefined
  let releaseStart: (() => void) | undefined
  let pendingResume: number | undefined
  let finder: ReturnType<typeof openPreviewFocusFinder> | undefined
  let finderQuery = options.resume?.finderQuery ?? ''
  let priorityOnly = options.resume?.priorityOnly ?? false
  const controller = new AbortController()
  const capture = { capture: true, signal: controller.signal }
  function t(key: string, fallback: string | readonly [string, string]) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? host.documentElement.lang
    const text =
      typeof fallback === 'string' ? fallback : fallback[/^en(?:-|$)/i.test(locale) ? 1 : 0]
    return uiText(i18n, `preview_focus.${key}`, text)
  }

  function coverMessage(cover: FocusCover) {
    const message = cover.atEdge
      ? t('may_be_partly_covered', [
          '「{cover}」可能遮住焦點元件的一部分',
          'Focus target may be partly covered by {cover}',
        ])
      : t('may_be_covered', '焦點可能被 {cover} 遮住')
    return message.replace('{cover}', () => cover.label)
  }

  function priorityMessage(value: number) {
    return t('priority', [
      '焦點優先值 tabindex="{value}"',
      'Focus priority tabindex="{value}"',
    ]).replace('{value}', String(value))
  }

  function describeCover(element: Element) {
    return (
      focusText(element.getAttribute('aria-label')) ||
      focusText(element.getAttribute('title')) ||
      focusLabelContent(element.querySelector(':scope > :is(h1,h2,h3,h4,h5,h6)')) ||
      `<${element.localName}>`
    ).slice(0, 120)
  }

  function renderCover(cover: FocusCover | undefined, element: HTMLElement) {
    element.hidden = !cover
    element.textContent = cover ? ` ${coverMessage(cover)}` : ''
  }

  function editableCover(element: Element) {
    const id = element.getAttribute('data-sigil-id')
    const target = id ? options.findComponentTarget(id) : undefined
    return id && target && target === element && options.editableTargetId(target) === id
      ? { id, target }
      : undefined
  }

  function refreshStatus() {
    retest.hidden = notice.kind !== 'viewportChanged'
    const priority = priorityTarget
    statusPriority.hidden = !priority
    statusPriority.textContent = priority ? ' ' + priorityMessage(priority.value) : ''
    resetPriority.hidden = !priority || !options.canResetPriority(priority.element)
    const cover = notice.kind === 'visited' || notice.kind === 'resumed' ? activeCover : undefined
    renderCover(cover, statusCover)
    const edit = cover && editableCover(cover.element)
    if (cover && edit) {
      editCover.setAttribute(
        'aria-label',
        t('edit_cover_label', ['編輯遮擋元件「{name}」', 'Edit covering component {name}']).replace(
          '{name}',
          () => cover.label,
        ),
      )
      const tool = options.coverEditTool(edit.id, edit.target)
      if (tool) {
        const stacking = tool === 'adjust-stacking'
        const name = stacking
          ? t('adjust_cover_stacking_label', [
              '調整堆疊順序 · {name}',
              'Adjust stacking order of {name}',
            ])
          : t('adjust_cover_label', ['調整位置 · {name}', 'Adjust position of {name}'])
        adjustCover.setAttribute(
          'aria-label',
          name.replace('{name}', () => cover.label),
        )
        adjustCover.textContent = stacking
          ? t('adjust_cover_stacking', ['調整堆疊順序', 'Stacking order'])
          : t('adjust_cover', ['調整位置', 'Adjust position'])
      }
      coverActions.hidden = false
      if (!tool && host.activeElement === adjustCover) editCover.focus({ preventScroll: true })
      adjustCover.hidden = !tool
    } else {
      if (coverActions.contains(host.activeElement))
        (retest.hidden ? find : retest).focus({ preventScroll: true })
      coverActions.hidden = true
    }
    switch (notice.kind) {
      case 'unavailable':
        statusText.data = t('unavailable', '這個元件目前無法前往。你可以選擇其他紀錄。')
        break
      case 'resumed':
        statusText.data = `${t('resumed', '從此處繼續')} · ${notice.name}`
        break
      case 'viewportChanged': {
        const { name } = notice
        statusText.data = t('viewport_changed', [
          '畫布尺寸已變更，可重測「{name}」。',
          'Canvas size changed. Retest {name}.',
        ]).replace('{name}', () => name)
        break
      }
      case 'viewportStart':
        statusText.data = t('viewport_start', [
          '畫布尺寸已變更，可從頁首開始檢查。',
          'Canvas size changed. Restart at the top to check this size.',
        ])
        break
      case 'priorityReset': {
        const { name } = notice
        statusText.data = t('priority_reset', [
          '已讓「{name}」依文件順序取得焦點。',
          '“{name}” now follows document order.',
        ]).replace('{name}', () => name)
        break
      }
      case 'restarted':
        statusText.data = t('restarted', '原元件目前無法取得焦點。按 Tab 從頁首開始。')
        break
      case 'downloadFailed':
        statusText.data = t('download_failed', '無法下載焦點紀錄，請再試一次。')
        break
      case 'visited':
        statusText.data = current
          ? `${current.step.number}. ${current.step.text}`
          : t('instructions', '按 Tab 前進，按 Shift+Tab 返回。')
        break
    }
  }

  function translateEdit(visit: Visit) {
    if (!visit.edit) return
    const { button, name } = visit.edit
    button.textContent = t('edit_short', '編輯')
    button.setAttribute('aria-label', `${t('edit', '編輯元件')} ${name}`)
  }

  function translate() {
    panel.setAttribute('aria-label', t('title', '鍵盤焦點檢查'))
    markerToggle.textContent = t('markers', '標示焦點')
    markerToggle.title = t('markers_hint', '切換焦點標示（Shift+F8）')
    markerToggle.setAttribute('aria-pressed', String(markersEnabled))
    find.textContent = t('finder_title', '尋找焦點元件')
    retest.textContent = t('retest_at_size', ['重測焦點', 'Retest focus'])
    resetPriority.textContent = t('reset_priority', ['改用文件順序', 'Use document order'])
    editCover.textContent = t('edit_cover', ['編輯遮擋元件', 'Edit covering component'])
    restart.textContent = t('restart', '從頁首重來')
    dismiss.textContent = options.fromComponentSettings
      ? t('back_to_component_settings', ['返回元件設定', 'Back to component settings'])
      : t('close', '關閉檢查')
    summary.textContent = t('history', '最近的焦點紀錄')
    download.textContent = t('download', '下載焦點紀錄')
    for (const visit of visits) {
      translateEdit(visit)
      renderCover(visit.step.cover, visit.cover)
      visit.viewport.textContent = formatViewport(visit.step.viewport)
    }
    refreshStatus()
  }

  function clearPendingTab() {
    pendingTab = undefined
  }

  function onKeydown(event: KeyboardEvent) {
    pendingTab =
      event.key === 'Tab' && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey
        ? event
        : undefined
  }

  function paintHighlight() {
    clearHighlight?.()
    const target = activeTarget
    if (!markersEnabled || !target) return
    const oldMarker = target.getAttribute('data-sigil-preview-focus-audit')
    target.setAttribute('data-sigil-preview-focus-audit', '')
    clearHighlight = () => {
      if (oldMarker === null) target.removeAttribute('data-sigil-preview-focus-audit')
      else target.setAttribute('data-sigil-preview-focus-audit', oldMarker)
      clearHighlight = undefined
    }
  }

  function highlight(target: HTMLElement | undefined) {
    if (pendingCoverCheck !== undefined) view.cancelAnimationFrame(pendingCoverCheck)
    pendingCoverCheck = undefined
    activeTarget = target
    paintHighlight()
  }

  function showFocusedTarget(target: HTMLElement, recordedVisit?: Visit) {
    lastTarget = targetReference(target)
    lastTargetName = targetText(target)
    activeCover = undefined
    priorityTarget = target.tabIndex > 0 ? { element: target, value: target.tabIndex } : undefined
    highlight(target)
    refreshStatus()
    // Native Tab scrolling can finish after focusin. Sample the resulting viewport.
    pendingCoverCheck = view.requestAnimationFrame(() => {
      pendingCoverCheck = undefined
      const cover = findPreviewFocusCover(target)
      if (!cover) return
      const label = describeCover(cover.element)
      activeCover = { target, ...cover, label }
      if (recordedVisit) {
        recordedVisit.step.cover = { label, atEdge: cover.atEdge }
        renderCover(recordedVisit.step.cover, recordedVisit.cover)
      }
      refreshStatus()
      if (doc.activeElement === target && !panel.contains(host.activeElement)) panel.scrollTop = 0
    })
  }

  function toggleMarker() {
    markersEnabled = !markersEnabled
    markerToggle.setAttribute('aria-pressed', String(markersEnabled))
    if (markersEnabled) doc.head.append(frameStyle)
    else frameStyle.remove()
    options.onMarkerChange(markersEnabled)
    paintHighlight()
  }

  function onMarkerShortcut(event: KeyboardEvent) {
    if (
      event.key !== 'F8' ||
      !event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented
    )
      return
    event.preventDefault()
    if (!event.repeat) toggleMarker()
  }

  function markVisit(visit: Visit, kind: 'visited' | 'resumed', target: HTMLElement) {
    current?.item.removeAttribute('aria-current')
    current = visit
    notice = kind === 'resumed' ? { kind, name: targetText(target) } : { kind }
    visit.item.setAttribute('aria-current', 'step')
    showFocusedTarget(target, kind === 'visited' ? visit : undefined)
  }

  function resumeAtTarget(target: HTMLElement, visit?: Visit) {
    if (visit && resolveTarget(visit.step.target) === target) markVisit(visit, 'resumed', target)
    else {
      current?.item.removeAttribute('aria-current')
      current = undefined
      notice = { kind: 'resumed', name: targetText(target) }
      showFocusedTarget(target)
    }
  }

  function unavailable() {
    priorityTarget = undefined
    notice = { kind: 'unavailable' }
    refreshStatus()
  }

  function downloadHistory() {
    if (!visits.length) return
    const context = formatViewport(viewport)
    const mixed = hasOtherViewports()
    const lines = [t('title', '鍵盤焦點檢查'), context]
    if (count > visits.length) {
      lines.push(
        t('download_limit', '以下為最近 {shown} 筆，共 {total} 次焦點移動。')
          .replace('{shown}', String(visits.length))
          .replace('{total}', String(count)),
      )
    }
    lines.push(
      '',
      ...visits.map(({ step }) =>
        [
          `${step.number}. ${step.text}`,
          mixed && formatViewport(step.viewport),
          step.priority && priorityMessage(step.priority),
          step.cover && coverMessage(step.cover),
        ]
          .filter(Boolean)
          .join(' · '),
      ),
      '',
    )
    if (
      !downloadFile(
        panel,
        new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
        'sigil-focus-audit.txt',
      )
    ) {
      notice = { kind: 'downloadFailed' }
      refreshStatus()
    } else if (notice.kind === 'downloadFailed') {
      notice = { kind: 'visited' }
      refreshStatus()
    }
  }

  function formatViewport(size: FocusViewport) {
    const pixels = size.height === undefined ? size.width : `${size.width} × ${size.height}`
    return `${deviceLabel(size.device, i18n)} · ${pixels} px`
  }

  function hasOtherViewports() {
    return visits.some(({ step }) => !sameViewport(step.viewport, viewport))
  }

  function refreshHistoryViewports() {
    const mixed = hasOtherViewports()
    for (const visit of visits) {
      if (visit.viewport.hidden === !mixed) continue
      visit.viewport.hidden = !mixed
      visit.button.setAttribute(
        'aria-describedby',
        mixed ? `${visit.cover.id} ${visit.viewport.id}` : visit.cover.id,
      )
    }
  }

  function viewportChanged() {
    const next = options.viewport()
    if (sameViewport(next, viewport)) return
    viewport = next
    cancelResume()
    clearPendingTab()
    highlight(undefined)
    releaseStart?.()
    activeCover = undefined
    priorityTarget = undefined
    refreshHistoryViewports()
    const kind = lastTarget ? 'viewportChanged' : 'viewportStart'
    if (notice.kind !== kind) {
      notice = kind === 'viewportChanged' ? { kind, name: lastTargetName } : { kind }
      refreshStatus()
      if (!panel.contains(host.activeElement)) panel.scrollTop = 0
    }
  }

  function retestAtSize() {
    const saved = lastTarget
    const name = lastTargetName
    const target = resolveTarget(saved)
    function restartAtTop() {
      start(true)
      lastTarget = saved
      lastTargetName = name
    }
    if (!target) {
      restartAtTop()
      return
    }
    focusTarget(target, () => resumeAtTarget(target, current), restartAtTop)
  }

  function cancelResume() {
    if (pendingResume === undefined) return
    view.cancelAnimationFrame(pendingResume)
    pendingResume = undefined
  }

  function focusTarget(target: HTMLElement, onFocus: () => void, onUnavailable: () => void) {
    cancelResume()
    const focused = host.activeElement
    // Let the toolbar's native activation finish before moving focus into the iframe.
    pendingResume = view.requestAnimationFrame(() => {
      pendingResume = undefined
      if (host.activeElement !== focused) return
      if (
        !target.isConnected ||
        target.ownerDocument !== frame.contentDocument ||
        !options.revealTarget(target)
      ) {
        onUnavailable()
        return
      }
      clearPendingTab()
      frame.focus({ preventScroll: true })
      target.focus({ preventScroll: true })
      if (doc.activeElement === target && doc.hasFocus()) {
        onFocus()
      } else {
        if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
        onUnavailable()
      }
    })
  }

  function resumeAfterEdit(ownerId: string) {
    const resume = options.resume
    const visit = visits.find(({ step }) => step.number === resume?.resumeNumber)
    const target = resolveTarget(resume?.resumeTarget ?? visit?.step.target)
    if (
      !target ||
      (!resume?.resumeTarget && !options.findComponentTarget(ownerId)?.contains(target))
    ) {
      start(true)
      return
    }
    focusTarget(
      target,
      () => resumeAtTarget(target, visit),
      () => start(true),
    )
  }

  function startAtComponent(id: string) {
    const target = resolveTarget(id)
    const missing = () => {
      unavailable()
      find.focus({ preventScroll: true })
    }
    if (!target) {
      missing()
      return
    }
    focusTarget(target, () => resumeAtTarget(target), missing)
  }

  function findFocusTarget() {
    if (finder) return
    finder = openPreviewFocusFinder({
      source: doc,
      mount: panel,
      trigger: find,
      query: finderQuery,
      priorityOnly,
      i18n,
      describe: targetText,
      onClose(query, filtered) {
        finderQuery = query
        priorityOnly = filtered
        finder = undefined
      },
      onPick(target) {
        focusTarget(
          target,
          () => {
            const previous = [...visits]
              .reverse()
              .find(({ step }) => resolveTarget(step.target) === target)
            resumeAtTarget(target, previous)
          },
          unavailable,
        )
      },
    })
  }

  function resolveTarget(saved: FocusStep['target'] | undefined) {
    const target = typeof saved === 'string' ? options.findComponentTarget(saved) : saved
    if (target?.isConnected && target.ownerDocument === doc && typeof target.focus === 'function')
      return target
  }

  function targetReference(target: HTMLElement): FocusStep['target'] {
    const id = target.getAttribute('data-sigil-id')
    return id && options.findComponentTarget(id) === target ? id : target
  }

  function captureHistory(
    resumeNumber: number,
    resumeTarget?: FocusStep['target'],
  ): PreviewFocusAuditHistory {
    return {
      steps: visits.map(({ step }) => step),
      count,
      resumeNumber,
      resumeTarget,
      expanded: history.open,
      scrollTop: panel.scrollTop,
      finderQuery,
      priorityOnly,
    }
  }

  function editActiveCover(adjust = false) {
    const active = activeCover
    if (!active) return
    const target = resolveTarget(active.target)
    const stillCovering = target && findPreviewFocusCover(target)
    const edit = stillCovering?.element === active.element && editableCover(active.element)
    if (!target || !edit) {
      activeCover = undefined
      refreshStatus()
      return
    }
    const tool = adjust ? options.coverEditTool(edit.id, edit.target) : undefined
    if (adjust && !tool) {
      refreshStatus()
      return
    }
    if (
      !options.editTarget(
        edit.id,
        edit.target,
        captureHistory(current?.step.number ?? 0, targetReference(target)),
        tool,
      )
    )
      unavailable()
  }

  function useDocumentOrder() {
    const selected = priorityTarget
    if (!selected || selected.element.tabIndex !== selected.value) return unavailable()
    const target = options.resetPriority(selected.element)
    if (!target) return unavailable()
    find.focus({ preventScroll: true })
    focusTarget(
      target,
      () => {
        notice = { kind: 'priorityReset', name: targetText(target) }
        showFocusedTarget(target)
      },
      unavailable,
    )
  }

  function appendVisit(step: FocusStep) {
    const item = host.createElement('li')
    const row = host.createElement('div')
    row.className = 'sigil-preview-focus-audit-row'
    const resume = host.createElement('button')
    resume.type = 'button'
    resume.textContent = step.text
    const cover = host.createElement('small')
    cover.id = `${panel.id}-cover-${step.number}`
    cover.className = 'sigil-preview-focus-cover'
    resume.setAttribute('aria-describedby', cover.id)
    renderCover(step.cover, cover)
    const context = host.createElement('small')
    context.id = `${panel.id}-viewport-${step.number}`
    context.className = 'sigil-preview-focus-audit-viewport'
    context.textContent = formatViewport(step.viewport)
    context.hidden = true
    const visit: Visit = { step, item, cover, button: resume, viewport: context }
    function currentTarget() {
      const target = resolveTarget(step.target)
      if (!target) unavailable()
      return target
    }
    resume.addEventListener('click', () => {
      const target = currentTarget()
      if (target) focusTarget(target, () => markVisit(visit, 'resumed', target), unavailable)
    })
    row.append(resume)
    const target = resolveTarget(step.target)
    const id = target && options.editableTargetId(target)
    if (target && id) {
      const edit = host.createElement('button')
      edit.type = 'button'
      edit.addEventListener('click', () => {
        const active = currentTarget()
        if (!active) return
        if (!options.editTarget(id, active, captureHistory(step.number))) unavailable()
      })
      visit.edit = { button: edit, name: targetText(target) }
      translateEdit(visit)
      row.append(edit)
    }
    item.append(row, cover, context)
    list.append(item)
    visits.push(visit)
    if (visits.length > historyLimit) visits.shift()?.item.remove()
    list.start = visits[0]!.step.number
    history.hidden = false
    refreshHistoryViewports()
    return visit
  }

  function onFocus(event: FocusEvent) {
    const key = pendingTab
    const target = event.target as HTMLElement | null
    clearPendingTab()
    highlight(undefined)
    if (!key || typeof target?.focus !== 'function' || target === root || target === doc.body) {
      if (priorityTarget) {
        priorityTarget = undefined
        refreshStatus()
      }
      return
    }

    const name = targetText(target)
    const visit = appendVisit({
      target: targetReference(target),
      number: ++count,
      text: `${key.shiftKey ? 'Shift+Tab' : 'Tab'} · ${name}`,
      viewport: options.viewport(),
      ...(target.tabIndex > 0 && { priority: target.tabIndex }),
    })
    markVisit(visit, 'visited', target)
  }

  function start(restarted = false) {
    cancelResume()
    clearPendingTab()
    highlight(undefined)
    activeCover = undefined
    priorityTarget = undefined
    lastTarget = undefined
    lastTargetName = ''
    current?.item.removeAttribute('aria-current')
    current = undefined
    notice = { kind: restarted ? 'restarted' : 'visited' }
    if (!restarted) {
      count = 0
      visits.length = 0
      history.hidden = true
      history.open = false
      list.replaceChildren()
    }
    refreshStatus()
    releaseStart?.()
    options.scrollToTop()
    const previous = root.getAttribute('tabindex')
    // Start before the page's positive tabindex entries, then rejoin its native order.
    root.tabIndex = 1
    function restoreStart() {
      root.removeEventListener('blur', restoreStart)
      if (root.getAttribute('tabindex') === '1') {
        if (previous === null) root.removeAttribute('tabindex')
        else root.setAttribute('tabindex', previous)
      }
      releaseStart = undefined
    }
    releaseStart = restoreStart
    root.addEventListener('blur', restoreStart)
    frame.focus({ preventScroll: true })
    root.focus({ preventScroll: true })
    if (doc.activeElement !== root) restoreStart()
  }

  function close(restoreFocus = false) {
    if (controller.signal.aborted) return
    controller.abort()
    finder?.close()
    cancelResume()
    stopLocale()
    releaseStart?.()
    highlight(undefined)
    frameStyle.remove()
    panel.remove()
    trigger.setAttribute('aria-expanded', 'false')
    trigger.removeAttribute('aria-controls')
    const restored = options.onClose(restoreFocus)
    if (restoreFocus && restored !== true) trigger.focus({ preventScroll: true })
  }

  for (const eventDoc of [doc, host]) {
    eventDoc.addEventListener('keydown', onKeydown, capture)
    eventDoc.addEventListener('keyup', clearPendingTab, capture)
    eventDoc.addEventListener('pointerdown', clearPendingTab, capture)
  }
  doc.addEventListener('focusin', onFocus, capture)
  doc.addEventListener('focusout', () => highlight(undefined), capture)
  doc.addEventListener('keydown', onMarkerShortcut, { signal: controller.signal })
  doc.defaultView?.addEventListener('resize', viewportChanged, { signal: controller.signal })
  panel.addEventListener('keydown', onMarkerShortcut)
  markerToggle.addEventListener('mousedown', (event) => {
    if (event.button === 0 && doc.hasFocus()) event.preventDefault()
  })
  markerToggle.addEventListener('click', toggleMarker)
  find.addEventListener('click', findFocusTarget)
  resetPriority.addEventListener('click', useDocumentOrder)
  retest.addEventListener('click', retestAtSize)
  editCover.addEventListener('click', () => editActiveCover())
  adjustCover.addEventListener('click', () => editActiveCover(true))
  download.addEventListener('click', downloadHistory)
  restart.addEventListener('click', () => start())
  dismiss.addEventListener('click', () => close(true))
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
    event.preventDefault()
    close(true)
  })
  const stopLocale = subscribeLocale(i18n, translate)
  if (options.resume) {
    for (const step of options.resume.steps) appendVisit(step)
    history.open = options.resume.expanded
    panel.scrollTop = options.resume.scrollTop
  }
  translate()
  return { start, startAtComponent, resumeAfterEdit, viewportChanged, close }
}
