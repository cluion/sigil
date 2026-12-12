import {
  findNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { LinkNameReviewResume } from './link-name-dialog.js'
import type { ControlNameKind } from './link-name-review.js'
import type { PageIdReferenceResume } from './page-id-reference-dialog.js'
import type {
  PageQualityFindingLocation,
  PageQualityFindingNavigation,
} from './page-quality-dialog.js'
import type { PageQualityFindingsPoint } from './page-quality-findings-panel.js'
import type { PageTextContrastReviewResume } from './page-text-contrast-dialog.js'
import type {
  PageTextResumePoint,
  PageTextVisitScan,
  ReturnToPageTextResults,
} from './page-text-dialog.js'
import { markPageTextMatch, pageTextOccurrenceKey } from './page-text-proofreading.js'
import { trackPageTextReviewEdit } from './page-text-review-edits.js'
import type { PageTextMatch } from './page-text-search.js'

interface VisitOptions {
  mount: HTMLElement
  engine: Engine
  i18n: I18n
  canReturn(): boolean
  prepareReturn(): boolean
  beforeVisit?(): void
}

interface VisitLabel {
  key: string
  fallback: string
}

export function createPageReviewVisit<Review>(
  options: VisitOptions,
  cue: VisitLabel & {
    className: string
    labelFor?(review: Review): VisitLabel | undefined
    onUpdate?(review: Review | undefined, editing: boolean): void
  },
) {
  const { mount, engine, i18n } = options
  const button = mount.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = `sigil-btn ${cue.className}`
  button.setAttribute('aria-haspopup', 'dialog')
  mount.prepend(button)
  let editing = true
  let current: { rootId: string; review: Review; reopen(review: Review): void } | undefined

  function update() {
    button.hidden = !current || !editing
    translate()
    cue.onUpdate?.(current?.review, editing)
  }
  function take(matches?: (review: Review) => boolean) {
    const visit = current
    if (visit && matches && !matches(visit.review)) return
    current = undefined
    update()
    if (visit?.rootId === engine.getTree().id) return visit.review
  }
  function visit(id: string, review: Review, reopen: (review: Review) => void, reveal: () => void) {
    const tree = engine.getTree()
    if (!options.canReturn() || !findNode(tree, id)) return
    current = { rootId: tree.id, review, reopen }
    update()
    options.beforeVisit?.()
    reveal()
  }
  function resume() {
    const visit = current
    if (!visit || !options.canReturn() || !options.prepareReturn() || current !== visit) return
    const review = take()
    if (review !== undefined) visit.reopen(review)
  }
  function translate() {
    const label = (current && cue.labelFor?.(current.review)) ?? cue
    button.textContent = uiText(i18n, label.key, label.fallback)
  }
  update()
  const stopLocale = subscribeLocale(i18n, translate)
  const stopEngine = engine.subscribe((event) => {
    if (event.type === 'tree' && current && current.rootId !== event.tree.id) take()
  })
  button.addEventListener('click', resume)
  return {
    visit,
    take,
    setEditing(value: boolean) {
      editing = value
      update()
    },
    destroy() {
      current = undefined
      button.removeEventListener('click', resume)
      button.remove()
      stopLocale()
      stopEngine()
    },
  }
}

export function createContrastReviewVisit(options: VisitOptions) {
  return createPageReviewVisit<PageTextContrastReviewResume>(options, {
    className: 'sigil-return-contrast-review',
    key: 'page_text_contrast.return',
    fallback: '返回文字對比檢查',
  })
}

export function createIdReferenceReviewVisit(options: VisitOptions) {
  return createPageReviewVisit<PageIdReferenceResume>(options, {
    className: 'sigil-return-id-reference-review',
    key: 'page_id_references.return',
    fallback: '返回參照檢查',
  })
}

const qualityVisitStyles = `
.sigil-quality-visit {
  --quality-visit-text:var(--sigil-color-text,var(--chrome-text,#172033));
  --quality-visit-surface:var(--sigil-color-surface,var(--chrome-surface,#fff));
  --quality-visit-border:var(--sigil-color-border,var(--chrome-line,#cbd5e1));
}
.sigil-theme-dark .sigil-quality-visit {
  --quality-visit-text:var(--sigil-color-text,var(--chrome-text,#f1f5f9));
  --quality-visit-surface:var(--sigil-color-surface,var(--chrome-surface,#1e293b));
  --quality-visit-border:var(--sigil-color-border,var(--chrome-line,#475569));
}
.sigil-quality-visit:not([data-navigation]):not([hidden]) {display:contents;}
.sigil-quality-visit[data-navigation]:not([hidden]) {
  display:grid;gap:4px 8px;min-inline-size:0;padding:4px 8px 8px;
  color:var(--quality-visit-text);font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  border-block-end:1px solid var(--quality-visit-border);
}
.sigil-quality-visit p {margin:0;overflow-wrap:anywhere;}
.sigil-quality-visit-controls {display:flex;gap:4px;align-items:center;flex-wrap:wrap;}
.sigil-quality-visit[data-navigation] .sigil-return-quality-findings {margin:0;margin-inline-start:auto;}
.sigil-quality-visit button {min-block-size:44px;min-inline-size:44px;max-inline-size:100%;}
.sigil-quality-visit button:not(.sigil-return-quality-findings) {
  background:var(--quality-visit-surface);color:var(--quality-visit-text);
  border:1px solid var(--quality-visit-border);border-radius:6px;font:inherit;padding:4px 8px;
}
.sigil-quality-visit button:disabled {opacity:.55;cursor:default;}
.sigil-quality-visit button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
@media (min-width:720px) {
  .sigil-quality-visit[data-navigation]:not([hidden]) {grid-template-columns:minmax(0,1fr) auto;align-items:center;}
}
`

const qualityVisitCopy = {
  previous: ['上一筆', 'Previous'],
  next: ['下一筆', 'Next'],
  previousFinding: ['上一筆待修正問題', 'Previous outstanding finding'],
  nextFinding: ['下一筆待修正問題', 'Next outstanding finding'],
  position: ['第 {position} 筆，共 {total} 筆', 'Finding {position} of {total}'],
  cleared: ['已從此範圍排除', 'Resolved in this review'],
} as const

export function createQualityFindingsVisit(
  options: VisitOptions & {
    canvas: Pick<CanvasHandle, 'getDevice' | 'getViewportWidth' | 'setDevice' | 'setViewportWidth'>
  },
) {
  const { canvas, engine, i18n, mount } = options
  const doc = mount.ownerDocument
  const bar = doc.createElement('section')
  bar.className = 'sigil-quality-visit'
  const style = doc.createElement('style')
  style.textContent = qualityVisitStyles
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const controls = doc.createElement('div')
  controls.className = 'sigil-quality-visit-controls'
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  previous.type = next.type = 'button'
  previous.className = next.className = 'sigil-btn'
  bar.append(style, status, controls)
  mount.prepend(bar)

  type Scan = {
    navigation: PageQualityFindingNavigation
    reveal(target: PageQualityFindingLocation, width?: number): void
  }
  type Session = {
    point: PageQualityFindingsPoint
    index: number
    scan?: Scan
    widths: Map<ResponsiveDevice, number>
  }
  let active: Session | undefined
  let scheduled = false
  let disposed = false

  const control = createPageReviewVisit<Session>(
    { ...options, mount: controls },
    {
      className: 'sigil-return-quality-findings',
      key: 'page_quality.return_findings',
      fallback: '返回問題明細',
      onUpdate(session, editing) {
        active = editing ? session : undefined
        bar.hidden = !active
        refresh()
      },
    },
  )
  controls.prepend(previous, next)

  function t(key: keyof typeof qualityVisitCopy) {
    const locale = (i18n as Partial<ReactiveI18n>).getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'page_quality.visit_' + key,
      qualityVisitCopy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function candidate(session: Session, step: number) {
    const navigation = session.scan?.navigation
    if (!navigation) return
    const device = canvas.getDevice()
    for (
      let index = session.index + step;
      index >= 0 && index < navigation.labels.length;
      index += step
    ) {
      const target = navigation.locate(index, device)
      if (target) return { index, target }
    }
  }

  function refresh() {
    const session = active
    const navigation = session?.scan?.navigation
    bar.toggleAttribute('data-navigation', !!navigation)
    status.hidden = previous.hidden = next.hidden = !navigation
    if (!session || !navigation) return
    previous.textContent = t('previous')
    next.textContent = t('next')
    previous.setAttribute('aria-label', t('previousFinding'))
    next.setAttribute('aria-label', t('nextFinding'))
    previous.disabled = !candidate(session, -1)
    next.disabled = !candidate(session, 1)
    const place = t('position')
      .replace('{position}', String(session.index + 1))
      .replace('{total}', String(navigation.labels.length))
    const present = navigation.locate(session.index, canvas.getDevice())
    const message = [
      place,
      present?.label ?? navigation.labels[session.index],
      present ? '' : t('cleared'),
    ]
      .filter(Boolean)
      .join(' · ')
    if (status.textContent !== message) status.textContent = message
  }

  function step(direction: number) {
    const session = active
    if (!session?.scan || !options.canReturn() || !options.prepareReturn() || active !== session)
      return
    const match = candidate(session, direction)
    if (!match) {
      refresh()
      return
    }
    const width = canvas.getViewportWidth?.()
    if (width != null) session.widths.set(canvas.getDevice(), width)
    session.point = match.target.point
    session.index = match.index
    options.beforeVisit?.()
    if (active === session && options.canReturn())
      session.scan.reveal(match.target, session.widths.get(match.target.device))
    refresh()
  }

  previous.addEventListener('click', () => step(-1))
  next.addEventListener('click', () => step(1))
  const stopLocale = subscribeLocale(i18n, refresh)
  const stopEngine = engine.subscribe((event) => {
    if (!active?.scan || scheduled || (event.type !== 'tree' && event.type !== 'patch')) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!disposed) refresh()
    })
  })

  return {
    setEditing: control.setEditing,
    take(matches?: (point: PageQualityFindingsPoint) => boolean) {
      return control.take(matches && ((session) => matches(session.point)))?.point
    },
    visit(
      id: string,
      review: PageQualityFindingsPoint,
      reopen: (point: PageQualityFindingsPoint) => void,
      reveal: () => void,
      scan?: Scan,
    ) {
      const device = canvas.getDevice()
      const width = canvas.getViewportWidth?.() ?? null
      control.visit(
        id,
        {
          point: review,
          index: scan?.navigation.index ?? 0,
          scan,
          widths: new Map(width === null ? [] : [[device, width]]),
        },
        (session) => {
          if (canvas.getDevice() !== device || (canvas.getViewportWidth?.() ?? null) !== width) {
            if (width === null) canvas.setDevice(device)
            else canvas.setViewportWidth?.(width)
          }
          if (options.canReturn()) reopen(session.point)
        },
        reveal,
      )
    },
    destroy() {
      disposed = true
      active = undefined
      control.destroy()
      stopLocale()
      stopEngine()
      bar.remove()
    },
  }
}

const textVisitStyles = `
.sigil-page-text-visit:not([data-navigation]):not([hidden]) {display:contents;}
.sigil-page-text-visit[data-navigation]:not([hidden]) {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:4px 8px 6px;
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  border-block-end:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
}
.sigil-canvas-actions:has(> .sigil-inline-edit-controls:not([hidden])) > .sigil-page-text-visit {
  display:none;
}
.sigil-page-text-visit-steps:not([hidden]) {display:flex;gap:4px;align-items:center;}
.sigil-page-text-visit-steps > button,
.sigil-page-text-visit :is(.sigil-page-text-visit-edit,.sigil-page-text-visit-mark):not([hidden]) {
  min-block-size:44px;min-inline-size:44px;padding:0;font-size:16px;
  color:inherit;background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));border-radius:6px;
}
.sigil-page-text-visit :is(.sigil-page-text-visit-edit,.sigil-page-text-visit-mark):not([hidden]) {
  font:inherit;font-weight:600;padding-inline:6px;
}
.sigil-page-text-visit .sigil-page-text-visit-mark[data-reviewed] {
  background:var(--sigil-color-accent-soft,var(--chrome-surface,#eef2ff));
}
.sigil-page-text-visit-steps > button[aria-disabled="true"] {opacity:.55;cursor:default;}
.sigil-page-text-visit :is(.sigil-page-text-visit-edit,.sigil-page-text-visit-mark,.sigil-page-text-visit-steps > button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;
}
.sigil-page-text-visit-steps > [role="status"] {min-inline-size:7ch;text-align:center;font-variant-numeric:tabular-nums;}
.sigil-page-text-visit[data-navigation] > .sigil-return-page-text {margin:0;margin-inline-start:auto;}
`

const textVisitCopy = {
  group: ['在畫布核對文字', 'Review text on canvas'],
  previous_occurrence: ['上一處命中', 'Previous search match'],
  next_occurrence: ['下一處命中', 'Next search match'],
  occurrence_changed: ['原命中已變更', 'Original match changed'],
  edit_occurrence: ['編輯此處', 'Edit match'],
  edit_occurrence_unavailable: ['目前無法編輯此處', 'This match is unavailable for editing'],
  mark_reviewed: ['標為已核對', 'Mark reviewed'],
  mark_and_advance: ['標為已核對並前進', 'Mark reviewed and advance'],
  remove_reviewed: ['取消已核對', 'Unmark reviewed'],
  proofread_count: ['已核對 {count} / {total} 處', 'Reviewed {count} of {total}'],
} as const

export function createPageTextReviewVisit(options: VisitOptions & { clearMatch?(): void }) {
  const { mount, engine, i18n } = options
  const doc = mount.ownerDocument
  const bar = doc.createElement('div')
  bar.className = 'sigil-page-text-visit'
  const style = doc.createElement('style')
  style.textContent = textVisitStyles
  const steps = doc.createElement('div')
  steps.className = 'sigil-page-text-visit-steps'
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  const edit = doc.createElement('button')
  const mark = doc.createElement('button')
  previous.type = next.type = edit.type = mark.type = 'button'
  previous.className = next.className = 'sigil-btn'
  edit.className = 'sigil-btn sigil-page-text-visit-edit'
  mark.className = 'sigil-btn sigil-page-text-visit-mark'
  edit.setAttribute('aria-keyshortcuts', 'F2')
  previous.textContent = '←'
  next.textContent = '→'
  steps.append(previous, status, next)
  bar.append(style)
  mount.prepend(bar)

  type Navigation = {
    scan: PageTextVisitScan
    reveal(match: PageTextMatch): void
    canEdit?(match: PageTextMatch): boolean
    edit?(
      match: PageTextMatch,
      point: () => PageTextResumePoint,
      handlers: Pick<ReturnToPageTextResults, 'onCommit' | 'onExit'>,
    ): boolean
  }
  type Session = { point: PageTextResumePoint; navigation?: Navigation; editUnavailable?: boolean }
  let active: Session | undefined
  const control = createPageReviewVisit<Session>(
    { ...options, mount: bar },
    {
      className: 'sigil-return-page-text',
      key: 'page_text.return',
      fallback: '返回文字搜尋',
      onUpdate(session, editing) {
        active = editing ? session : undefined
        bar.hidden = !active
        if (!active) options.clearMatch?.()
        refresh()
      },
      labelFor({ point }) {
        if (point.review) {
          return {
            key: 'page_text.return_review',
            fallback: english() ? 'Return to replacement preview' : '返回取代預覽',
          }
        }
      },
    },
  )
  bar.prepend(steps, edit, mark)

  function english() {
    const locale = (i18n as Partial<ReactiveI18n>).getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }

  function t(key: keyof typeof textVisitCopy) {
    return uiText(i18n, 'page_text.' + key, textVisitCopy[key][english() ? 1 : 0])
  }

  function refresh() {
    const location = active?.navigation?.scan(active.point)
    const editable = location?.current && active?.navigation?.canEdit?.(location.current)
    edit.hidden = !editable
    if (editable) {
      edit.textContent = t('edit_occurrence')
      edit.title = edit.textContent + ' (F2)'
    }
    const proofread = location?.proofread
    bar.toggleAttribute('data-proofreading', !!proofread)
    const match = location?.current
    const checked = !!match && !!proofread?.marks.has(pageTextOccurrenceKey(match))
    mark.hidden = !proofread || !match || engine.getSelection() !== match.nodeId
    mark.toggleAttribute('data-reviewed', checked)
    mark.textContent = t(
      checked ? 'remove_reviewed' : proofread?.next ? 'mark_and_advance' : 'mark_reviewed',
    )
    const show =
      !!location &&
      (location.total > 1 ||
        !location.current ||
        active?.editUnavailable ||
        !!proofread?.marks.size)
    steps.hidden = !show
    bar.toggleAttribute('data-navigation', !!show || !!editable || !mark.hidden)
    if (!show) return location
    steps.setAttribute('role', 'group')
    steps.setAttribute('aria-label', t('group'))
    previous.setAttribute('aria-label', t('previous_occurrence'))
    next.setAttribute('aria-label', t('next_occurrence'))
    previous.hidden = next.hidden = location.total < 2
    previous.setAttribute('aria-disabled', String(!location.previous))
    next.setAttribute('aria-disabled', String(!location.next))
    const position = !location.current
      ? t('occurrence_changed')
      : active?.editUnavailable
        ? t('edit_occurrence_unavailable')
        : `${location.position + 1} / ${location.total}`
    const progress = proofread?.marks.size
      ? t('proofread_count')
          .replace('{count}', String(proofread.marks.size))
          .replace('{total}', String(location.total))
      : ''
    const message = [position, progress].filter(Boolean).join(' · ')
    if (status.textContent !== message) status.textContent = message
    return location
  }

  function revealTarget(
    session: Session,
    target: { point: PageTextResumePoint; match: PageTextMatch },
  ) {
    session.point = target.point
    session.editUnavailable = false
    options.beforeVisit?.()
    if (session === active && options.canReturn()) session.navigation?.reveal(target.match)
  }

  function step(direction: 'previous' | 'next') {
    const session = active
    const navigation = session?.navigation
    if (!session || !navigation || !options.canReturn()) return
    if (!navigation.scan(session.point)[direction]) return
    if (!options.prepareReturn() || session !== active) return
    const target = navigation.scan(session.point)[direction]
    if (target) revealTarget(session, target)
    refresh()
  }

  function markCurrent() {
    const session = active
    const navigation = session?.navigation
    if (!session || !navigation || mark.hidden || !options.canReturn()) return
    if (!options.prepareReturn() || session !== active || !options.canReturn()) return
    const { current, proofread } = navigation.scan(session.point)
    if (!current || !proofread || engine.getSelection() !== current.nodeId) {
      refresh()
      return
    }
    const marked = new Map(proofread.marks)
    const key = pageTextOccurrenceKey(current)
    const removed = marked.delete(key)
    if (!removed) marked.set(key, markPageTextMatch(current))
    const marks = [...marked.values()]
    const focus = doc.activeElement === mark
    session.point = { ...session.point, proofread: marks }
    if (!removed && proofread.next)
      revealTarget(session, {
        ...proofread.next,
        point: { ...proofread.next.point, proofread: marks },
      })
    refresh()
    if (focus && !mark.hidden) mark.focus({ preventScroll: true })
  }

  function editCurrent() {
    const session = active
    const navigation = session?.navigation
    if (!session || !navigation?.edit || edit.hidden || !options.canReturn()) return
    if (!options.prepareReturn() || session !== active || !options.canReturn()) return
    const match = navigation.scan(session.point).current
    if (!match || !navigation.canEdit?.(match)) {
      refresh()
      return
    }
    const started = navigation.edit(match, () => session.point, {
      onCommit(change) {
        const { point } = session
        const review = point.review
        if (session !== active || !review) return
        const original = review.entries.find(({ match }) => match.nodeId === change.nodeId)
        if (!original) return
        const edits = trackPageTextReviewEdit(review.edits, original.match.content, change)
        if (edits !== review.edits) {
          session.point = { ...point, review: { ...review, edits } }
          refresh()
        }
      },
      onExit() {
        if (session !== active || !options.canReturn()) return
        const current = refresh()?.current
        if (current && engine.getSelection() === current.nodeId) navigation.reveal(current)
        if (!edit.hidden) edit.focus({ preventScroll: true })
      },
    })
    if (session === active) {
      session.editUnavailable = !started
      if (!started) refresh()
    }
  }

  previous.addEventListener('click', () => step('previous'))
  next.addEventListener('click', () => step('next'))
  edit.addEventListener('click', editCurrent)
  mark.addEventListener('click', markCurrent)
  bar.addEventListener('keydown', (event) => {
    if (
      edit.hidden ||
      event.key !== 'F2' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) editCurrent()
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  const stopEngine = engine.subscribe((event) => {
    if (active && (event.type === 'tree' || event.type === 'patch' || event.type === 'selection')) {
      active.editUnavailable = false
      refresh()
    }
  })

  return {
    setEditing: control.setEditing,
    take(matches?: (point: PageTextResumePoint) => boolean) {
      return control.take(matches && ((session) => matches(session.point)))?.point
    },
    visit(
      id: string,
      point: PageTextResumePoint,
      reopen: (point: PageTextResumePoint) => void,
      reveal: (focusToolbar?: boolean) => void,
      navigation?: Navigation,
    ) {
      control.visit(
        id,
        { point, navigation },
        (session) => reopen(session.point),
        () => {
          const location = navigation?.scan(point)
          const target = location?.next ? next : location?.previous ? previous : undefined
          reveal(!navigation)
          refresh()
          if (!navigation) return
          const focus =
            target ??
            (edit.hidden ? bar.querySelector<HTMLElement>('.sigil-return-page-text') : edit)
          focus?.focus({ preventScroll: true })
        },
      )
    },
    destroy() {
      control.destroy()
      stopLocale()
      stopEngine()
      bar.remove()
      active = undefined
    },
  }
}

export function createLinkNameReviewVisit(
  options: VisitOptions & {
    canvas: Pick<
      CanvasHandle,
      'getDevice' | 'getViewportWidth' | 'setDevice' | 'setViewportWidth' | 'revealSelection'
    >
  },
) {
  const { canvas, engine } = options
  const control = createPageReviewVisit<LinkNameReviewResume>(options, {
    className: 'sigil-return-link-name-review',
    key: 'link_name.return',
    fallback: '返回連結名稱檢查',
    labelFor(review) {
      if (!review.kind) return
      const locale =
        (options.i18n as Partial<ReactiveI18n>).getLocale?.() ??
        options.mount.ownerDocument.documentElement.lang
      const english = /^en(?:-|$)/i.test(locale)
      if (review.kind === 'field')
        return {
          key: 'field_name.return',
          fallback: english ? 'Return to form field label review' : '返回表單欄位標籤檢查',
        }
      return {
        key: 'button_name.return',
        fallback: english ? 'Return to button name review' : '返回按鈕名稱檢查',
      }
    },
  })
  return {
    ...control,
    take(kind?: ControlNameKind) {
      return control.take(kind ? (point) => (point.kind ?? 'link') === kind : undefined)
    },
    visit(
      id: string,
      device: ResponsiveDevice,
      review: LinkNameReviewResume,
      reopen: (review: LinkNameReviewResume) => void,
    ) {
      const sourceDevice = canvas.getDevice()
      const sourceWidth = canvas.getViewportWidth?.() ?? null
      control.visit(id, review, restoreReview, revealLink)

      function restoreReview(point: LinkNameReviewResume) {
        if (
          canvas.getDevice() !== sourceDevice ||
          (canvas.getViewportWidth?.() ?? null) !== sourceWidth
        ) {
          if (sourceWidth === null) canvas.setDevice(sourceDevice)
          else canvas.setViewportWidth?.(sourceWidth)
        }
        if (engine.getTree().id === point.rootId && options.canReturn()) reopen(point)
      }

      function revealLink() {
        if (engine.getTree().id !== review.rootId || !options.canReturn()) return
        const switching = device !== canvas.getDevice()
        if (switching) canvas.setDevice(device)
        engine.select(id)
        if (engine.getSelection() !== id) return
        canvas.revealSelection?.({
          focusToolbar: true,
          openDisclosures: true,
          afterLayout: switching,
        })
      }
    },
  }
}
