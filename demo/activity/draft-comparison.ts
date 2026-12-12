import type { Engine, ResponsiveDevice, SigilDoc } from '@cluion/sigil-core'
import {
  createPagePreviewReadingLink,
  createReadOnlyPagePreview,
  highlightSearchText,
  openDraftComparisonReview,
  searchExcerpt,
  type DraftComparisonReviewState,
} from '@cluion/sigil-ui'
import { findDraftContentMatches, type DraftContentMatch } from './draft-content-search'
import { PhotoError } from './local-photos'
import { decodeDraft, encodeDraft } from './photo-draft'

interface ComparisonTarget {
  id: string
  label: string
  initialMatch?: DraftContentMatch
  read(): string | null
  href(match?: DraftContentMatch, device?: ResponsiveDevice): string
  open(match?: DraftContentMatch, device?: ResponsiveDevice): void
}

type Side = 'current' | 'other'
type ComparisonRequest = {
  choices: readonly ComparisonTarget[]
  selected: string
  phrase: string
  returnLabel?: string
  restoreFocus(selected: string, opening: boolean, match?: DraftContentMatch): void
  resume?: { review: DraftComparisonReviewState; device: ResponsiveDevice; linked: boolean }
}

export function mountDraftComparison(
  engine: Engine,
  current: () => {
    label: string
    snapshot: SigilDoc
    dirty: boolean
  },
  revealCurrent: (id: string, device?: ResponsiveDevice) => boolean,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#draft-comparison-dialog')!
  const body = dialog.querySelector<HTMLElement>('.local-draft-comparison-body')!
  const returnBar = document.getElementById('draft-review-return')!
  const returnStatus = document.getElementById('draft-review-return-status')!
  const returnToReview = document.querySelector<HTMLButtonElement>('#draft-review-resume')!
  const dismissReturn = document.querySelector<HTMLButtonElement>('#draft-review-dismiss')!
  const close = dialog.querySelector<HTMLButtonElement>('#draft-comparison-close')!
  const openOther = dialog.querySelector<HTMLButtonElement>('#draft-comparison-open')!
  const openTab = dialog.querySelector<HTMLAnchorElement>('#draft-comparison-new-tab')!
  const targetField = dialog.querySelector<HTMLLabelElement>('#draft-comparison-target-field')!
  const targetSelect = dialog.querySelector<HTMLSelectElement>('#draft-comparison-target')!
  const sync = dialog.querySelector<HTMLButtonElement>('#draft-comparison-sync')!
  const syncStatus = dialog.querySelector<HTMLElement>('#draft-comparison-sync-status')!
  const differences = dialog.querySelector<HTMLButtonElement>('#draft-comparison-differences')!
  const devices = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-comparison-device]'))
  const tabs = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-comparison-show]'))
  const panes = {
    current: pane('current'),
    other: pane('other'),
  }
  type Comparison = {
    target: ComparisonTarget
    device: ResponsiveDevice
    returnLabel?: string
    restoreFocus: ComparisonRequest['restoreFocus']
    saved?: string
    snapshot?: SigilDoc
    resume?: DraftComparisonReviewState
  }
  let active: Comparison | undefined
  let currentSnapshot: SigilDoc | undefined
  let review: ReturnType<typeof openDraftComparisonReview> | undefined
  let pendingReturn: ComparisonRequest | undefined
  let query = ''
  let linked = false
  const readingLink = createPagePreviewReadingLink((matched) => {
    syncStatus.hidden = matched
  })
  const targets = new Map<string, ComparisonTarget>()
  const lastMatches = new Map<string, DraftContentMatch>()

  function pane(side: Side) {
    const section = dialog.querySelector<HTMLElement>(`[data-comparison-pane="${side}"]`)!
    const matchBar = dialog.querySelector<HTMLElement>(`[data-comparison-search="${side}"]`)!
    return {
      title: section.querySelector('h3')!,
      status: section.querySelector<HTMLElement>('[role=status]')!,
      mount: section.querySelector<HTMLElement>('[data-comparison-stage]')!,
      frame: undefined as ReturnType<typeof createReadOnlyPagePreview> | undefined,
      matchBar,
      previous: matchBar.querySelector<HTMLButtonElement>('[data-match-previous]')!,
      next: matchBar.querySelector<HTMLButtonElement>('[data-match-next]')!,
      position: matchBar.querySelector('strong')!,
      excerpt: matchBar.querySelector('span')!,
      matches: [] as DraftContentMatch[],
      matchIndex: 0,
      matchVisible: false,
    }
  }

  function show(side: Side) {
    dialog.dataset.comparisonSide = side
    for (const button of tabs)
      button.setAttribute('aria-pressed', String(button.dataset.comparisonShow === side))
  }

  function setReadingSource(side: Side) {
    readingLink.setSource(side === 'current' ? 'primary' : 'secondary')
  }

  function updatePreviewControls() {
    const baseline = panes.current.frame
    const comparison = panes.other.frame
    sync.disabled = !baseline || !comparison
    differences.disabled = !currentSnapshot || !active?.snapshot
    const enabled = linked && !sync.disabled
    sync.setAttribute('aria-pressed', String(enabled))
    if (enabled) readingLink.connect(baseline, comparison)
    else readingLink.disconnect()
  }

  function setDevice(device: ResponsiveDevice) {
    if (!active) return
    active.device = device
    for (const button of devices)
      button.setAttribute('aria-pressed', String(button.dataset.comparisonDevice === device))
    for (const pane of Object.values(panes)) pane.frame?.setDevice(device)
  }

  function render(side: Side, snapshot: SigilDoc, device: ResponsiveDevice, focusIds?: string[]) {
    const pane = panes[side]
    pane.frame?.destroy()
    pane.frame = undefined
    pane.frame = createReadOnlyPagePreview(pane.mount, snapshot, { device, focusIds })
  }

  function updateCurrent() {
    if (!active) return
    const pane = panes.current
    const source = current()
    const previousId = pane.matches[pane.matchIndex]?.id
    pane.title.textContent = source.label
    pane.status.textContent = ''
    dialog.querySelector('#draft-comparison-current-note')!.textContent = source.dirty
      ? '目前草稿 · 含未儲存修改'
      : '目前草稿'
    currentSnapshot = undefined
    readingLink.disconnect()
    try {
      pane.matches = query ? findDraftContentMatches(source.snapshot.root, query) : []
      pane.matchIndex = Math.max(
        0,
        pane.matches.findIndex(({ id }) => id === previousId),
      )
      render(
        'current',
        source.snapshot,
        active.device,
        pane.matches.map(({ id }) => id),
      )
      currentSnapshot = source.snapshot
      locateMatch('current')
    } catch {
      pane.status.textContent = '無法預覽目前的草稿。'
    }
    if (linked) setReadingSource('other')
    updatePreviewControls()
  }

  function destination(comparison: Comparison) {
    const { matches, matchIndex, matchVisible } = panes.other
    const match = matches[matchIndex]
    return { match, device: matchVisible ? comparison.device : match?.device }
  }

  function updateOpenTab() {
    openTab.hidden = !active?.saved
    if (!active?.saved) {
      openTab.removeAttribute('href')
      return
    }
    const { match, device } = destination(active)
    openTab.href = active.target.href(match, device)
  }

  function revealMatchInBody(mount: HTMLElement) {
    const frame = mount.querySelector('iframe')
    const target = frame?.contentDocument?.querySelector('[data-sigil-batch-preview-current]')
    if (!frame?.clientHeight || !target || getComputedStyle(frame).visibility !== 'visible') return
    const bounds = body.getBoundingClientRect()
    const viewport = frame.getBoundingClientRect()
    const scale = viewport.height / frame.clientHeight
    const match = target.getBoundingClientRect()
    const top = viewport.top + scale * match.top
    const bottom = viewport.top + scale * match.bottom
    if (top < bounds.top || bottom - top > bounds.height) body.scrollTop += top - bounds.top - 8
    else if (bottom > bounds.bottom) body.scrollTop += bottom - bounds.bottom + 8
  }

  function locateMatch(side: Side, { preferVisible = false, reveal = true } = {}) {
    if (!active) return
    const pane = panes[side]
    const { frame, matchBar, previous, next, position, excerpt, matches, matchIndex } = pane
    const match = matches[matchIndex]
    if (!frame || !match) {
      matchBar.hidden = !frame || !query || side !== 'current'
      pane.matchVisible = false
      previous.hidden = next.hidden = true
      position.textContent = matchBar.hidden ? '' : '目前草稿沒有符合的文字。'
      excerpt.textContent = ''
      if (side === 'other') updateOpenTab()
      return
    }
    const focused = document.activeElement
    if (side === 'other') lastMatches.set(active.target.id, match)
    let visible = frame.locate(match.id, reveal)
    if (!visible && preferVisible && active.device !== match.device) {
      setDevice(match.device)
      locateMatch(side === 'current' ? 'other' : 'current', { reveal: !linked })
      visible = frame.locate(match.id, reveal)
    }
    const total = matches.length
    pane.matchVisible = visible
    matchBar.hidden = side === 'other' && total === 1 && visible
    previous.hidden = next.hidden = total < 2
    previous.disabled = matchIndex === 0
    next.disabled = matchIndex === total - 1
    const visibleDevice = devices.find(
      (button) => button.dataset.comparisonDevice === match.device,
    )?.textContent
    position.textContent =
      `第 ${matchIndex + 1}／${total} 筆` +
      (visible
        ? ''
        : visibleDevice && active.device !== match.device
          ? ` · 請切換至${visibleDevice}`
          : ' · 預覽無法定位')
    excerpt.textContent =
      match.label && match.label !== match.text.trim() ? `${match.label} · ` : ''
    const terms = [query]
    highlightSearchText(excerpt, searchExcerpt(match.text, terms), terms)
    if (side === 'other') updateOpenTab()
    if (focused === previous && previous.disabled) next.focus({ preventScroll: true })
    if (focused === next && next.disabled) previous.focus({ preventScroll: true })
    if (visible && reveal) revealMatchInBody(pane.mount)
  }

  function moveMatch(side: Side, offset: -1 | 1) {
    const pane = panes[side]
    const index = pane.matchIndex + offset
    if (!active || !pane.frame || !pane.matches[index]) return
    pane.matchIndex = index
    locateMatch(side, { preferVisible: true })
    if (pane.matchVisible) {
      setReadingSource(side)
      readingLink.align()
    }
  }

  async function loadTarget(comparison: Comparison, updated = false) {
    const { target } = comparison
    const pane = panes.other
    if (updated) show('other')
    const requestedMatch = lastMatches.get(target.id) ?? target.initialMatch
    comparison.saved = undefined
    comparison.snapshot = undefined
    pane.matchBar.hidden = true
    openOther.disabled = true
    const restoreTabFocus = document.activeElement === openTab
    if (restoreTabFocus) close.focus({ preventScroll: true })
    updateOpenTab()
    pane.frame?.destroy()
    pane.frame = undefined
    updatePreviewControls()
    pane.status.textContent = '正在讀取比較稿…'
    try {
      const saved = target.read()
      if (!saved) {
        pane.status.textContent = '此瀏覽器找不到這份草稿。'
        return
      }
      const snapshot = await decodeDraft(saved)
      if (active !== comparison || !dialog.open) return
      pane.matches = query ? findDraftContentMatches(snapshot.root, query) : []
      pane.matchIndex = Math.max(
        0,
        pane.matches.findIndex(({ id }) => id === requestedMatch?.id),
      )
      render(
        'other',
        snapshot,
        comparison.device,
        pane.matches.map(({ id }) => id),
      )
      comparison.saved = saved
      comparison.snapshot = snapshot
      pane.status.textContent =
        (updated ? '比較稿已更新，請重新核對。' : '') +
        (query && !pane.matches.length ? '比較稿已沒有符合原搜尋的元件。' : '')
      openOther.disabled = false
      locateMatch('other', { preferVisible: true })
      if (restoreTabFocus && document.activeElement === close)
        openTab.focus({ preventScroll: true })
      if (linked) setReadingSource('current')
      updatePreviewControls()
      if (comparison.resume) {
        const resume = comparison.resume
        comparison.resume = undefined
        openReview(resume)
      }
    } catch (error) {
      if (active !== comparison || !dialog.open) return
      pane.status.textContent =
        error instanceof PhotoError ? error.message : '無法預覽這份草稿。請確認草稿格式與本機照片。'
    }
  }

  function release() {
    const previous = active
    active = undefined
    updateOpenTab()
    currentSnapshot = undefined
    review?.close()
    query = ''
    linked = false
    readingLink.disconnect()
    targets.clear()
    lastMatches.clear()
    targetField.hidden = true
    targetSelect.replaceChildren()
    for (const pane of Object.values(panes)) {
      pane.matchBar.hidden = true
      pane.matches = []
      pane.matchIndex = 0
      pane.matchVisible = false
      pane.frame?.destroy()
      pane.frame = undefined
      pane.status.textContent = ''
    }
    updatePreviewControls()
    return previous
  }

  function setPendingReturn(request?: ComparisonRequest) {
    pendingReturn = request
    const reviewState = request?.resume?.review
    const fields = reviewState?.queued?.reduce((sum, edit) => sum + edit.fields.length, 0) ?? 0
    const blocks = reviewState?.queuedBlocks?.length ?? 0
    const moves = reviewState?.queuedMoves?.length ?? 0
    const removals = reviewState?.queuedRemovals?.length ?? 0
    const counts = []
    if (blocks) counts.push(`${blocks} 個新增區塊`)
    if (moves) counts.push(`${moves} 筆搬移`)
    if (removals) counts.push(`${removals} 筆移除`)
    if (fields) counts.push(`${fields} 個欄位`)
    const caption =
      counts.length > 1 ? `${counts.slice(0, -1).join('、')}與 ${counts.at(-1)}` : counts[0]
    returnStatus.textContent = caption ? `已勾選 ${caption}。` : ''
    returnBar.hidden = !request
  }

  function openReview(resume?: DraftComparisonReviewState) {
    if (review || !currentSnapshot || !active?.snapshot) return
    const comparison = active
    review = openDraftComparisonReview({
      mount: document.querySelector<HTMLElement>('#sigil-root > .sigil-app') ?? document.body,
      snapshots: { reference: currentSnapshot, selected: active.snapshot },
      draftNames: {
        reference: panes.current.title.textContent ?? '',
        selected: comparison.target.label,
      },
      preview: { device: comparison.device },
      trigger: differences,
      resume,
      apply: {
        engine,
        isSourceCurrent() {
          try {
            return (
              active === comparison &&
              comparison.saved !== undefined &&
              comparison.target.read() === comparison.saved
            )
          } catch {
            return false
          }
        },
        onRefresh(state) {
          comparison.resume = state
          close.focus({ preventScroll: true })
          updateCurrent()
          void loadTarget(comparison, true)
        },
        onApplied: updateCurrent,
        async validateStructuralChange(candidate) {
          try {
            await encodeDraft(structuredClone(candidate))
          } catch (error) {
            return error instanceof PhotoError ? error.message : '變更後的草稿無法通過儲存檢查。'
          }
        },
      },
      onRevealCurrent({ id, device, review: state }) {
        const request: ComparisonRequest = {
          choices: Array.from(targets.values(), (target) => ({
            ...target,
            initialMatch: lastMatches.get(target.id) ?? target.initialMatch,
          })),
          selected: comparison.target.id,
          phrase: query,
          returnLabel: comparison.returnLabel,
          restoreFocus: comparison.restoreFocus,
          resume: { review: state, device: comparison.device, linked },
        }
        dialog.close()
        release()
        setPendingReturn(request)
        if (!revealCurrent(id, device)) {
          returnStatus.textContent = '目前無法定位元件。可返回草稿差異再試一次。'
          returnToReview.focus()
        }
      },
      onClose() {
        review = undefined
      },
    })
  }

  returnToReview.addEventListener('click', () => {
    if (pendingReturn) open(pendingReturn)
  })
  dismissReturn.addEventListener('click', () => {
    const request = pendingReturn
    setPendingReturn()
    if (request)
      request.restoreFocus(
        request.selected,
        false,
        request.choices.find(({ id }) => id === request.selected)?.initialMatch,
      )
  })

  for (const button of devices) {
    button.addEventListener('click', () => {
      const device = button.dataset.comparisonDevice as ResponsiveDevice
      if (!active || device === active.device) return
      setDevice(device)
      locateMatch('current', { reveal: !linked })
      locateMatch('other', { reveal: !linked })
      readingLink.align()
    })
  }
  for (const button of tabs) {
    button.addEventListener('click', () => {
      const side = button.dataset.comparisonShow as Side
      show(side)
      if (panes[side].matchVisible) revealMatchInBody(panes[side].mount)
      setReadingSource(side)
    })
  }
  sync.addEventListener('click', () => {
    linked = !linked
    updatePreviewControls()
  })
  differences.addEventListener('click', () => openReview())
  targetSelect.addEventListener('change', () => {
    if (!active || !dialog.open) return
    const target = targets.get(targetSelect.value)
    if (!target || target === active.target) return
    const comparison: Comparison = {
      target,
      device: active.device,
      returnLabel: active.returnLabel,
      restoreFocus: active.restoreFocus,
    }
    active = comparison
    panes.other.title.textContent = target.label
    show('other')
    void loadTarget(comparison)
  })
  for (const side of ['current', 'other'] as const) {
    panes[side].mount.addEventListener('focusin', () => setReadingSource(side))
    panes[side].previous.addEventListener('click', () => moveMatch(side, -1))
    panes[side].next.addEventListener('click', () => moveMatch(side, 1))
  }
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    dialog.close()
  })
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    const match = active && lastMatches.get(active.target.id)
    const previous = release()
    previous?.restoreFocus(previous.target.id, dialog.returnValue === 'opening', match)
  })
  function confirmComparison() {
    const comparison = active
    if (!comparison?.saved) return
    try {
      if (comparison.target.read() !== comparison.saved) {
        void loadTarget(comparison, true)
        return
      }
    } catch {
      void loadTarget(comparison, true)
      return
    }
    return comparison
  }

  openOther.addEventListener('click', () => {
    const comparison = confirmComparison()
    if (!comparison) return
    const { match, device } = destination(comparison)
    dialog.close('opening')
    comparison.target.open(match, device)
  })
  openTab.addEventListener('click', (event) => {
    if (!confirmComparison()) event.preventDefault()
  })
  openTab.addEventListener('auxclick', (event) => {
    if (event.button === 1 && !confirmComparison()) event.preventDefault()
  })

  function open({
    choices,
    selected,
    phrase,
    returnLabel,
    restoreFocus,
    resume,
  }: ComparisonRequest) {
    const target = choices.find(({ id }) => id === selected)
    if (!target || dialog.open) return
    release()
    setPendingReturn()
    query = phrase
    linked = resume?.linked ?? false
    for (const choice of choices) {
      targets.set(choice.id, choice)
      const option = document.createElement('option')
      option.value = choice.id
      option.textContent = choice.label
      targetSelect.append(option)
    }
    targetSelect.value = selected
    targetField.hidden = targets.size < 2
    const narrow = matchMedia('(max-width: 720px)').matches
    const device = resume?.device ?? target.initialMatch?.device ?? (narrow ? 'mobile' : 'desktop')
    const comparison: Comparison = {
      target,
      device,
      returnLabel,
      restoreFocus,
      resume: resume?.review,
    }
    active = comparison
    panes.other.title.textContent = target.label
    show('other')
    setReadingSource(narrow ? 'other' : 'current')
    setDevice(device)
    close.textContent = returnLabel ?? '返回草稿清單'
    dialog.returnValue = ''
    dialog.showModal()
    updateCurrent()
    void loadTarget(comparison)
  }

  return {
    open,
    notifyStorageChange(key: string | null) {
      if (key === null || key === active?.target.id) review?.notifyChange()
    },
  }
}
