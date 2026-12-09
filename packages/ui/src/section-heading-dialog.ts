import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { headingLevelDialogStyles } from './heading-level-dialog.js'
import {
  createSelectedHeadingPreview,
  createSectionHeadingPreview,
  readSelectedHeadingLevels,
  readSectionHeadingLevels,
  type SelectedHeadingLevels,
  type SectionHeadingLevels,
} from './heading-level-review.js'
import { subscribeLocale, uiText } from './i18n.js'

const copy = {
  title: ['調整章節層級', 'Change section heading levels'],
  level: ['章節的新層級', 'New section level'],
  choose_level: ['選擇層級', 'Choose a level'],
  headings: ['章節標題（{count}）', 'Section headings ({count})'],
  scope: ['這些標題的層級會在所有裝置一起變更。', 'These headings change level on every device.'],
  impacts: ['套用後可能新增的跳級', 'New level gaps after applying'],
  extra: ['另有 {count} 個標題', '{count} more headings'],
  stale: [
    '章節內容或選取已變更。請關閉後重新開啟。',
    'The section or selection changed. Close and reopen to review it.',
  ],
  unavailable: [
    '無法整批套用此層級，請選擇其他層級。',
    'This level cannot be applied to the whole section. Choose another level.',
  ],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  more: ['顯示更多標題', 'Show more headings'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用章節層級', 'Apply section levels'],
} as const

const selectedCopy: Partial<Record<keyof typeof copy, readonly [string, string]>> = {
  title: ['批次調整標題層級', 'Set heading level for selected layers'],
  level: ['所選標題的新層級', 'New heading level'],
  headings: ['所選標題（{count}）', 'Selected headings ({count})'],
  stale: [
    '頁面內容或所選標題已變更。請關閉後重新開啟。',
    'The page or selected headings changed. Close and reopen to review them.',
  ],
  apply: ['套用標題層級', 'Apply heading level'],
}

type HeadingLevels = SectionHeadingLevels | SelectedHeadingLevels
type HeadingLevelsOptions = {
  engine: Engine
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onClose?(applied: boolean): void
} & ({ scope: SectionHeadingLevels } | { scope: SelectedHeadingLevels; isCurrent(): boolean })

export function openHeadingLevelsDialog(opts: HeadingLevelsOptions): () => void {
  const { engine, scope, trigger, i18n, richText } = opts
  const section = 'selectionId' in scope ? scope : undefined
  const doc = trigger.ownerDocument
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-heading-level-dialog sigil-section-heading-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent =
    headingLevelDialogStyles +
    `
.sigil-section-heading-dialog [data-section-level-row] {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:6px 12px;
  border-block-end:1px solid var(--hl-line);padding-block:7px;overflow-wrap:anywhere;
}
.sigil-section-heading-dialog [data-section-level-row] small {font-variant-numeric:tabular-nums;}
.sigil-section-heading-dialog [role=alert] {color:var(--hl-accent);}
`
  const title = doc.createElement('h2')
  title.id = 'sigil-section-level-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const header = doc.createElement('header')
  header.append(title)
  const body = doc.createElement('div')
  body.className = 'sigil-heading-review-body'
  const context = doc.createElement('h3')
  const field = doc.createElement('label')
  const caption = doc.createElement('span')
  const level = doc.createElement('select')
  const first = scope.headings[0]?.level
  const initialLevel =
    section?.level ??
    (first && scope.headings.every((heading) => heading.level === first) ? first : 0)
  const placeholder = initialLevel === 0 ? doc.createElement('option') : undefined
  if (placeholder) {
    placeholder.value = ''
    level.append(placeholder)
  }
  for (let candidate = 1; candidate <= 6; candidate++) {
    const item = doc.createElement('option')
    item.textContent = 'H' + candidate
    item.value = String(candidate)
    item.disabled = candidate > (section?.maximum ?? 6)
    level.append(item)
  }
  level.value = initialLevel ? String(initialLevel) : ''
  field.append(caption, level)
  const note = doc.createElement('p')
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const impact = doc.createElement('aside')
  impact.dataset.headingReviewImpact = ''
  impact.setAttribute('aria-live', 'polite')
  const status = doc.createElement('p')
  status.setAttribute('role', 'alert')
  function button() {
    const el = doc.createElement('button')
    el.type = 'button'
    return el
  }
  const more = button()
  const cancel = button()
  const apply = button()
  apply.dataset.headingReviewAction = 'apply'
  const footer = doc.createElement('footer')
  body.append(field, note, context, list, more, impact, status)
  footer.append(cancel, apply)
  dialog.append(style, header, body, footer)
  function previewPlan(current: HeadingLevels) {
    return 'selectionId' in current
      ? createSectionHeadingPreview(current, richText)
      : createSelectedHeadingPreview(current, richText)
  }
  const plan = previewPlan(scope)
  let limit = 32
  let preview: ReturnType<typeof plan>
  let stale = false
  let working = false
  let closed = false

  function t(key: keyof typeof copy): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const selected = !section && selectedCopy[key]
    const prefix = selected ? 'selected_heading_levels.' : 'section_levels.'
    return uiText(i18n, prefix + key, (selected || copy[key])[/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function current() {
    return (
      trigger.isConnected &&
      !trigger.closest('[inert]') &&
      engine.getTree() === scope.root &&
      ('isCurrent' in opts ? opts.isCurrent() : engine.getSelection() === section?.selectionId)
    )
  }
  function render() {
    title.textContent = t('title')
    caption.textContent = t('level')
    if (placeholder) placeholder.textContent = t('choose_level')
    note.textContent = t('scope')
    context.textContent = t('headings').replace('{count}', String(scope.headings.length))
    list.setAttribute('aria-label', context.textContent)
    more.textContent = t('more')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    const rows = scope.headings.slice(0, limit).map(({ node, level }) => {
      const row = doc.createElement('li')
      row.dataset.sectionLevelRow = node.id
      const name = doc.createElement('span')
      name.textContent = componentDisplayName(node, { i18n, richText })
      const change = doc.createElement('small')
      const target = preview?.updates.get(node.id)
      change.textContent = target ? `H${level} → H${target}` : 'H' + level
      row.append(name, change)
      return row
    })
    list.replaceChildren(...rows)
    more.hidden = rows.length === scope.headings.length
    const warnings = preview?.impacts ?? []
    const heading = doc.createElement('h3')
    heading.textContent = t('impacts')
    const visible = warnings.slice(0, 8).map((item) => {
      const line = doc.createElement('p')
      line.textContent = [`H${item.level} ${item.title}`, ...item.devices.map(t)].join(' · ')
      return line
    })
    if (warnings.length > visible.length) {
      const extra = doc.createElement('p')
      extra.textContent = t('extra').replace('{count}', String(warnings.length - visible.length))
      visible.push(extra)
    }
    impact.replaceChildren(heading, ...visible)
    impact.hidden = stale || !warnings.length
    level.disabled = stale
    apply.disabled = stale || !preview
    status.textContent = stale
      ? t('stale')
      : Number(level.value) !== initialLevel && !preview
        ? t('unavailable')
        : ''
    status.hidden = !status.textContent
  }
  function finish(applied = false) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(applied)
  }
  function checkCurrent() {
    if (current()) return true
    stale = true
    preview = undefined
    render()
    cancel.focus({ preventScroll: true })
    return false
  }
  level.addEventListener(
    'change',
    () => {
      if (!checkCurrent()) return
      preview = plan(Number(level.value))
      if (checkCurrent()) render()
    },
    { signal },
  )
  more.addEventListener(
    'click',
    () => {
      const index = limit
      limit += 32
      render()
      const first = list.children[index] as HTMLElement | undefined
      if (first) {
        first.tabIndex = -1
        first.focus({ preventScroll: true })
        first.scrollIntoView?.({ block: 'nearest' })
      }
    },
    { signal },
  )
  apply.addEventListener(
    'click',
    () => {
      if (working || !preview || !checkCurrent()) return
      working = true
      try {
        const fresh =
          'selectionId' in scope
            ? readSectionHeadingLevels(
                scope.root,
                scope.headings[0]!.node.id,
                scope.selectionId,
                richText,
              )
            : readSelectedHeadingLevels(
                scope.root,
                scope.parentId,
                scope.headings.map(({ node }) => node.id),
                richText,
              )
        const sameScope =
          fresh?.headings.length === scope.headings.length &&
          fresh.headings.every((heading, index) => heading.node === scope.headings[index]!.node)
        const next = sameScope && fresh ? previewPlan(fresh)(Number(level.value)) : undefined
        if (!next || !checkCurrent()) {
          preview = undefined
          render()
          return
        }
        if (JSON.stringify(next.impacts) !== JSON.stringify(preview?.impacts)) {
          preview = next
          render()
          return
        }
        if (engine.updateHeadingLevels?.(scope.root, next.updates)) finish(true)
        else if (checkCurrent()) {
          preview = undefined
          render()
        }
      } finally {
        working = false
      }
    },
    { signal },
  )
  cancel.addEventListener('click', () => finish(), { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      finish()
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(), { signal })
  const stopEngine = engine.subscribe(() => {
    if (!working && !stale) checkCurrent()
  })
  const stopLocale = subscribeLocale(i18n, render)
  doc.body.append(dialog)
  render()
  dialog.showModal()
  level.focus()
  return () => finish()
}
