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
.sigil-preview-focus-audit :is(button,summary):focus-visible {
  outline:2px solid var(--audit-accent); outline-offset:1px;
}
.sigil-preview-focus-audit summary { align-content:center; cursor:pointer; }
.sigil-preview-focus-audit details > .sigil-preview-focus-audit-actions { margin-block:2px 6px; }
@media (pointer:coarse) {
  .sigil-preview-focus-audit :is(button,summary) { min-block-size:44px; }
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

interface FocusStep {
  target: HTMLElement | string
  number: number
  text: string
  cover?: string
  priority?: number
}

export interface PreviewFocusAuditHistory {
  steps: readonly FocusStep[]
  count: number
  resumeNumber: number
  expanded: boolean
  scrollTop: number
  finderQuery?: string
  priorityOnly?: boolean
}

export function openPreviewFocusAudit(options: {
  frame: HTMLIFrameElement
  mount: HTMLElement
  trigger: HTMLElement
  i18n?: I18n
  device: ResponsiveDevice
  markersEnabled: boolean
  onMarkerChange: (enabled: boolean) => void
  scrollToTop: () => void
  revealTarget: (target: HTMLElement) => boolean
  findComponentTarget: (id: string) => HTMLElement | undefined
  editableTargetId: (target: HTMLElement) => string | undefined
  canResetPriority: (target: HTMLElement) => boolean
  resetPriority: (target: HTMLElement) => HTMLElement | undefined
  editTarget: (id: string, target: HTMLElement, history: PreviewFocusAuditHistory) => boolean
  resume?: PreviewFocusAuditHistory
  onClose: () => void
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
  for (const button of [markerToggle, find, resetPriority, restart, dismiss]) {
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
  panel.append(style, status, actions, history)
  mount.append(panel)
  if (options.markersEnabled) doc.head.append(frameStyle)
  trigger.setAttribute('aria-expanded', 'true')
  trigger.setAttribute('aria-controls', panel.id)

  type Visit = {
    step: FocusStep
    item: HTMLLIElement
    cover: HTMLElement
    edit?: { button: HTMLButtonElement; name: string }
  }
  const visits: Visit[] = []
  let current: Visit | undefined
  type Notice =
    | { kind: 'resumed' | 'priorityReset'; name: string }
    | { kind: 'visited' | 'unavailable' | 'restarted' | 'downloadFailed' }
  let notice: Notice = { kind: 'visited' }
  let count = options.resume?.count ?? 0
  let markersEnabled = options.markersEnabled
  let pendingTab: KeyboardEvent | undefined
  let activeTarget: HTMLElement | undefined
  let priorityTarget: { element: HTMLElement; value: number } | undefined
  let activeCover: string | undefined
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

  function coverMessage(label: string) {
    return t('may_be_covered', '焦點可能被 {cover} 遮住').replace('{cover}', () => label)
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

  function renderCover(label: string | undefined, element: HTMLElement) {
    element.hidden = label === undefined
    element.textContent = label === undefined ? '' : ` ${coverMessage(label)}`
  }

  function refreshStatus() {
    const priority = priorityTarget
    statusPriority.hidden = !priority
    statusPriority.textContent = priority ? ' ' + priorityMessage(priority.value) : ''
    resetPriority.hidden = !priority || !options.canResetPriority(priority.element)
    renderCover(
      notice.kind === 'visited' || notice.kind === 'resumed' ? activeCover : undefined,
      statusCover,
    )
    switch (notice.kind) {
      case 'unavailable':
        statusText.data = t('unavailable', '這個元件目前無法前往。你可以選擇其他紀錄。')
        break
      case 'resumed':
        statusText.data = `${t('resumed', '從此處繼續')} · ${notice.name}`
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
    resetPriority.textContent = t('reset_priority', ['改用文件順序', 'Use document order'])
    restart.textContent = t('restart', '從頁首重來')
    dismiss.textContent = t('close', '關閉檢查')
    summary.textContent = t('history', '最近的焦點紀錄')
    download.textContent = t('download', '下載焦點紀錄')
    for (const visit of visits) {
      translateEdit(visit)
      renderCover(visit.step.cover, visit.cover)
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
    activeCover = undefined
    priorityTarget = target.tabIndex > 0 ? { element: target, value: target.tabIndex } : undefined
    highlight(target)
    refreshStatus()
    // Native Tab scrolling can finish after focusin. Sample the resulting viewport.
    pendingCoverCheck = view.requestAnimationFrame(() => {
      pendingCoverCheck = undefined
      const cover = findPreviewFocusCover(target)
      if (!cover) return
      activeCover = describeCover(cover)
      if (recordedVisit) {
        recordedVisit.step.cover = activeCover
        renderCover(activeCover, recordedVisit.cover)
      }
      refreshStatus()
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

  function unavailable() {
    priorityTarget = undefined
    notice = { kind: 'unavailable' }
    refreshStatus()
  }

  function downloadHistory() {
    if (!visits.length) return
    const width = doc.defaultView?.innerWidth ?? root.clientWidth
    const context = `${deviceLabel(options.device, i18n)} · ${width} px`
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
    const visit = visits.find(({ step }) => step.number === options.resume?.resumeNumber)
    const target = visit && resolveTarget(visit.step)
    if (!visit || !target || !options.findComponentTarget(ownerId)?.contains(target)) {
      start(true)
      return
    }
    focusTarget(
      target,
      () => markVisit(visit, 'resumed', target),
      () => start(true),
    )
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
              .find(({ step }) => resolveTarget(step) === target)
            if (previous) markVisit(previous, 'resumed', target)
            else {
              current?.item.removeAttribute('aria-current')
              current = undefined
              notice = { kind: 'resumed', name: targetText(target) }
              showFocusedTarget(target)
            }
          },
          unavailable,
        )
      },
    })
  }

  function resolveTarget(step: FocusStep) {
    const target =
      typeof step.target === 'string' ? options.findComponentTarget(step.target) : step.target
    if (target?.isConnected && target.ownerDocument === doc && typeof target.focus === 'function')
      return target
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
    const visit: Visit = { step, item, cover }
    function currentTarget() {
      const target = resolveTarget(step)
      if (!target) unavailable()
      return target
    }
    resume.addEventListener('click', () => {
      const target = currentTarget()
      if (target) focusTarget(target, () => markVisit(visit, 'resumed', target), unavailable)
    })
    row.append(resume)
    const target = resolveTarget(step)
    const id = target && options.editableTargetId(target)
    if (target && id) {
      const edit = host.createElement('button')
      edit.type = 'button'
      edit.addEventListener('click', () => {
        const active = currentTarget()
        if (!active) return
        if (
          !options.editTarget(id, active, {
            steps: visits.map(({ step }) => step),
            count,
            resumeNumber: step.number,
            expanded: history.open,
            scrollTop: panel.scrollTop,
            finderQuery,
            priorityOnly,
          })
        )
          unavailable()
      })
      visit.edit = { button: edit, name: targetText(target) }
      translateEdit(visit)
      row.append(edit)
    }
    item.append(row, cover)
    list.append(item)
    visits.push(visit)
    if (visits.length > historyLimit) visits.shift()?.item.remove()
    list.start = visits[0]!.step.number
    history.hidden = false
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
    const id = target.getAttribute('data-sigil-id')
    const visit = appendVisit({
      target: id && options.findComponentTarget(id) === target ? id : target,
      number: ++count,
      text: `${key.shiftKey ? 'Shift+Tab' : 'Tab'} · ${name}`,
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
    options.onClose()
    if (restoreFocus) trigger.focus({ preventScroll: true })
  }

  for (const eventDoc of [doc, host]) {
    eventDoc.addEventListener('keydown', onKeydown, capture)
    eventDoc.addEventListener('keyup', clearPendingTab, capture)
    eventDoc.addEventListener('pointerdown', clearPendingTab, capture)
  }
  doc.addEventListener('focusin', onFocus, capture)
  doc.addEventListener('focusout', () => highlight(undefined), capture)
  doc.addEventListener('keydown', onMarkerShortcut, { signal: controller.signal })
  panel.addEventListener('keydown', onMarkerShortcut)
  markerToggle.addEventListener('mousedown', (event) => {
    if (event.button === 0 && doc.hasFocus()) event.preventDefault()
  })
  markerToggle.addEventListener('click', toggleMarker)
  find.addEventListener('click', findFocusTarget)
  resetPriority.addEventListener('click', useDocumentOrder)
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
  return { start, resumeAfterEdit, close }
}
