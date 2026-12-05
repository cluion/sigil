import {
  createId,
  type ComponentNode,
  type Engine,
  type HistoryEngine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  applyHeadingLevel,
  createHeadingLevelPreview,
  inspectHeadingLevels,
  sameHeadingLevelIssue,
  type HeadingLevelIssue,
} from './heading-level-review.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'

export interface HeadingLevelDialogOptions {
  mount: HTMLElement
  engine: Engine
  device?: ResponsiveDevice
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  onClose?(reason: 'done' | 'dismiss'): void
}

const copy = {
  title: ['檢查標題層級', 'Review heading levels'],
  close: ['關閉', 'Close'],
  device: ['檢查裝置', 'Review device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  search: ['搜尋待檢查標題', 'Search headings to review'],
  count: ['待檢查標題（{n}）', 'Headings to review ({n})'],
  noMatches: ['找不到符合的標題。', 'No matching headings.'],
  empty: [
    '這個裝置上可辨識的標題層級連續。',
    'No level gaps in the headings reviewed on this device.',
  ],
  noHeadings: ['這個裝置上沒有可檢查的原生標題。', 'No native headings to review on this device.'],
  opaque: [
    '部分內容由宿主管理，請在成品中核對其中的標題。',
    'Check headings in host-managed content on the finished page.',
  ],
  untitled: ['未命名標題', 'Untitled heading'],
  first: ['第一個可見標題', 'First visible heading'],
  previous: ['前一個標題', 'Previous heading'],
  current: ['目前標題', 'Current heading'],
  suggest: ['建議 H{level}', 'Suggested H{level}'],
  firstHint: ['若這是頁面主標題，可使用 H1。', 'Use H1 if this is the page title.'],
  skipHint: [
    '若這是前一標題下的小節，可使用 H{level}。',
    'Use H{level} if this is a subsection of the previous heading.',
  ],
  order: ['{device}標題順序', '{device} heading order'],
  section: ['所在區段', 'Section'],
  impact: [
    '套用後，下列裝置的下一個標題會跳級',
    'The next heading would skip a level on these devices',
  ],
  format: ['標題層級', 'Heading level'],
  choose: ['選擇層級', 'Choose a level'],
  scope: ['變更會套用到此標題的所有裝置版本。', 'Changing this heading affects all devices.'],
  readonly: ['這個標題目前無法在此變更層級。', 'The level of this heading cannot be edited here.'],
  stale: [
    '標題或前後文已變更。請重新核對後再套用。',
    'The heading or its context changed. Review it again before applying.',
  ],
  unavailable: [
    '無法套用這個層級。請重新核對目前的標題。',
    'This level could not be applied. Review the heading again.',
  ],
  updated: ['已更新標題層級', 'Heading level updated'],
  change: ['H{from} 改為 H{to}', 'Changed H{from} to H{to}'],
  undone: ['已復原標題層級。', 'Heading level change undone.'],
  resolved: ['這個標題已不在待檢查清單中。', 'This heading is no longer on the review list.'],
  apply: ['套用層級', 'Apply level'],
  back: ['返回清單', 'Back to list'],
  refresh: ['重新核對', 'Review again'],
  next: ['繼續檢查', 'Continue review'],
  undo: ['復原這次修改', 'Undo this change'],
  more: ['顯示更多標題', 'Show more headings'],
} as const

export const headingLevelDialogStyles = `
.sigil-heading-level-dialog {
  --hl-bg:var(--sigil-color-surface,#fff);--hl-fill:var(--sigil-color-surface-2,#f3f5f8);--hl-text:var(--sigil-color-text,#172033);--hl-muted:var(--sigil-color-muted,#475569);--hl-line:var(--sigil-color-border-strong,#94a3b8);--hl-accent:var(--sigil-color-accent,#4f46e5);--hl-on-accent:white;
  box-sizing:border-box;width:min(34rem,calc(100% - 24px));max-width:100%;max-height:calc(100dvh - 24px);margin:auto;padding:0;overflow:hidden;
  border:1px solid var(--hl-line);border-radius:12px;background:var(--hl-bg);color:var(--hl-text);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a48;
}
.sigil-heading-level-dialog.sigil-theme-dark {color-scheme:dark;--hl-bg:var(--sigil-color-surface,#1e293b);--hl-fill:var(--sigil-color-surface-2,#263349);--hl-text:var(--sigil-color-text,#f1f5f9);--hl-muted:var(--sigil-color-muted,#cbd5e1);--hl-line:var(--sigil-color-border-strong,#64748b);--hl-accent:var(--sigil-color-accent,#a5b4fc);--hl-on-accent:var(--sigil-color-bg,#101827);}
.sigil-heading-level-dialog[open] {display:flex;flex-direction:column;}
.sigil-heading-level-dialog::backdrop {background:#0f172a70;}
.sigil-heading-level-dialog :is(h2,h3,p,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-heading-level-dialog :is(header,footer) {display:flex;align-items:center;gap:8px;flex:none;padding:8px 14px;}
.sigil-heading-level-dialog header {justify-content:space-between;border-bottom:1px solid var(--hl-line);}
.sigil-heading-level-dialog footer {justify-content:flex-end;flex-wrap:wrap;border-top:1px solid var(--hl-line);}
.sigil-heading-level-dialog h2 {font-size:1.14rem;}
.sigil-heading-level-dialog h3 {font-size:1rem;}
.sigil-heading-level-dialog :is(button,input,select) {box-sizing:border-box;min-height:44px;min-width:0;padding:6px 10px;font:inherit;color:inherit;background:var(--hl-bg);border:1px solid var(--hl-line);border-radius:6px;}
.sigil-heading-level-dialog button {cursor:pointer;}
.sigil-heading-level-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-heading-level-dialog :is(button,input,select):focus-visible {outline:2px solid var(--sigil-color-focus,var(--hl-accent));outline-offset:-2px;}
.sigil-heading-level-dialog :is([data-heading-review-action=apply],[data-heading-review-action=next]) {background:var(--hl-accent);border-color:transparent;color:var(--hl-on-accent);font-weight:650;}
.sigil-heading-review-body {min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px;display:grid;align-content:start;gap:10px;}
.sigil-heading-review-body label {display:grid;gap:4px;}
.sigil-heading-review-body :is(select,input) {inline-size:100%;font-size:1rem;}
.sigil-heading-review-body ul {list-style:none;padding:0;display:grid;gap:6px;}
.sigil-heading-review-body [data-heading-review-id] {display:grid;gap:2px;text-align:start;inline-size:100%;overflow-wrap:anywhere;}
.sigil-heading-review-body [data-heading-review-id]:hover {border-color:var(--hl-accent);}
.sigil-heading-review-body small {font-size:.85rem;color:var(--hl-muted);}
.sigil-heading-review-body [data-heading-review-context] {display:grid;gap:7px;border-inline-start:3px solid var(--hl-accent);border-radius:4px;padding:10px 12px;background:var(--hl-fill);overflow-wrap:anywhere;}
.sigil-heading-review-body [data-heading-review-context] p {display:grid;}
.sigil-heading-review-body [data-heading-review-impact] {display:grid;gap:4px;border:1px solid var(--hl-line);border-radius:6px;padding:8px 10px;overflow-wrap:anywhere;}
.sigil-heading-review-body mark {background:#fff0ad;color:#332800;}
.sigil-heading-level-dialog [hidden] {display:none;}
@media(max-width:480px){.sigil-heading-level-dialog :is(header,footer),.sigil-heading-review-body {padding-inline:10px;}}
`

const pageSize = 32
const devices: ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

export function openHeadingLevelDialog(opts: HeadingLevelDialogOptions): { close(): void } {
  const { mount, engine, i18n, richText } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-heading-level-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  dialog.setAttribute('role', 'dialog')
  const style = doc.createElement('style')
  style.textContent = headingLevelDialogStyles
  const header = doc.createElement('header'),
    title = doc.createElement('h2')
  title.id = 'sigil-heading-review-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div')
  body.className = 'sigil-heading-review-body'
  const heading = doc.createElement('h3')
  heading.tabIndex = -1
  const device = doc.createElement('select'),
    search = doc.createElement('input')
  device.dataset.headingReviewDevice = ''
  search.dataset.headingReviewSearch = ''
  search.type = 'search'
  const list = doc.createElement('ul')
  const context = doc.createElement('div')
  context.dataset.headingReviewContext = ''
  const level = doc.createElement('select')
  level.dataset.headingReviewLevel = ''
  const impact = doc.createElement('aside')
  impact.dataset.headingReviewImpact = ''
  impact.setAttribute('aria-live', 'polite')
  const note = doc.createElement('p')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  let viewport = opts.device ?? 'desktop'
  let snapshot = inspectHeadingLevels(engine.getTree(), viewport, richText)
  let selected: HeadingLevelIssue | undefined
  let stage: 'list' | 'edit' | 'done' = 'list'
  let draft = 0,
    limit = pageSize
  let warning: 'stale' | 'unavailable' | undefined
  let notice: 'undone' | 'resolved' | undefined
  let impactRoot: ComponentNode | undefined
  let previewChange: ReturnType<typeof createHeadingLevelPreview> | undefined
  let undoEntry: number | undefined, undoTree: ComponentNode | undefined
  let closed = false,
    working = false,
    composing = false,
    scheduled = false
  const history = engine as Partial<HistoryEngine>
  function t(key: keyof typeof copy, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'heading_review.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : token,
    )
  }
  function field(control: HTMLInputElement | HTMLSelectElement) {
    const label = doc.createElement('label'),
      caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  const deviceField = field(device),
    queryField = field(search),
    levelField = field(level)
  function action(
    key: 'close' | 'more' | 'back' | 'apply' | 'refresh' | 'undo' | 'next',
    run: () => void,
  ) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.headingReviewAction = key
    button.addEventListener('click', () => {
      if (!closed && !button.disabled && !button.hidden && !working) run()
    })
    return button
  }
  const closeButton = action('close', () => finish('done'))
  const more = action('more', () => {
    const index = list.children.length
    limit += pageSize
    renderList()
    list.children[index]?.querySelector('button')?.focus()
  })
  const back = action('back', () => showList(selected?.id))
  const apply = action('apply', commit)
  const refresh = action('refresh', () => {
    snapshot = inspectHeadingLevels(engine.getTree(), viewport, richText)
    const fresh = snapshot.issues.find((item) => item.id === selected?.id)
    if (fresh) edit(fresh)
    else showList(undefined, 'resolved')
  })
  const undo = action('undo', () => {
    if (!canUndo() || !available()) return
    working = true
    try {
      engine.undo()
    } finally {
      working = false
    }
    if (!closed) showList(selected?.id, 'undone')
  })
  const next = action('next', () => {
    search.value = ''
    limit = pageSize
    showList()
  })
  header.append(title, closeButton)
  body.append(
    deviceField.label,
    heading,
    queryField.label,
    list,
    more,
    context,
    levelField.label,
    impact,
    note,
    status,
  )
  footer.append(back, apply, refresh, undo, next)
  dialog.append(style, header, body, footer)
  mount.append(dialog)

  function available() {
    return !closed && dialog.isConnected && !dialog.closest('[hidden],[inert]')
  }
  function canUndo() {
    return (
      undoEntry !== undefined &&
      undoTree === engine.getTree() &&
      history.getHistory?.().currentId === undoEntry &&
      engine.canUndo()
    )
  }
  function headingName(item: { level: number; title: string }) {
    return 'H' + item.level + ' ' + (item.title || t('untitled'))
  }
  function renderList() {
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const rows = doc.createDocumentFragment()
    let matches = 0
    for (const item of snapshot.issues) {
      const previous = item.previous
        ? t('previous') + ' · ' + headingName(item.previous)
        : t('first')
      const name = headingName(item)
      const subtitle = item.section ? item.section + ' · ' + previous : previous
      if (terms.length) {
        const text = normalizeSearchText(name + ' ' + subtitle)
        if (!terms.every((term) => text.includes(term))) continue
      }
      if (++matches > limit) continue
      const row = doc.createElement('li'),
        button = doc.createElement('button')
      button.type = 'button'
      button.dataset.headingReviewId = item.id
      const titleText = doc.createElement('strong'),
        detail = doc.createElement('small')
      highlightSearchText(titleText, searchExcerpt(name, terms), terms)
      highlightSearchText(detail, searchExcerpt(subtitle, terms), terms)
      button.append(titleText, detail)
      button.addEventListener('click', () => {
        if (!closed && button.isConnected) edit(item)
      })
      row.append(button)
      rows.append(row)
    }
    list.replaceChildren(rows)
    more.hidden = matches <= limit
    more.textContent = t('more') + ' (' + Math.min(limit, matches) + '/' + matches + ')'
    heading.textContent = t('count', { n: matches })
    const empty =
      terms.length && snapshot.issues.length
        ? 'noMatches'
        : snapshot.headingCount
          ? 'empty'
          : 'noHeadings'
    status.textContent = notice ? t(notice) : matches ? '' : t(empty)
    if (notice && !matches) status.textContent += ' ' + t(empty)
    status.hidden = !status.textContent
  }
  function contextLine(caption: string, value: string) {
    const p = doc.createElement('p'),
      label = doc.createElement('small'),
      strong = doc.createElement('strong')
    label.textContent = caption
    strong.textContent = value
    p.append(label, strong)
    return p
  }
  function option(label: string, value: string) {
    const entry = doc.createElement('option')
    entry.value = value
    entry.textContent = label
    return entry
  }
  function renderImpact() {
    if (stage !== 'edit' || warning || !selected?.allowedLevels.includes(draft)) {
      impact.hidden = true
      return
    }
    const root = engine.getTree()
    if (root !== impactRoot || !previewChange) {
      impactRoot = root
      previewChange = createHeadingLevelPreview(root, richText)
    }
    const changes = previewChange(selected.id, draft)
    impact.hidden = !changes.length
    if (!changes.length) return
    const label = doc.createElement('strong')
    label.textContent = t('impact')
    const entries = changes.map((item) => {
      const line = doc.createElement('p')
      line.textContent = item.devices.map((d) => t(d)).join(' / ') + ' · ' + headingName(item)
      return line
    })
    impact.replaceChildren(label, ...entries)
  }
  function render() {
    const inList = stage === 'list',
      editing = stage === 'edit'
    title.textContent = t('title')
    deviceField.caption.textContent = t('device')
    queryField.caption.textContent = t('search')
    levelField.caption.textContent = t('format')
    device.replaceChildren(...devices.map((d) => option(t(d), d)))
    device.value = viewport
    for (const button of [closeButton, back, apply, refresh, undo, next]) {
      button.textContent = t(button.dataset.headingReviewAction as keyof typeof copy)
    }
    queryField.label.hidden = !inList || (!snapshot.issues.length && !search.value)
    deviceField.label.hidden = !inList
    list.hidden = !inList
    more.hidden = true
    context.hidden = inList
    levelField.label.hidden = !editing || !selected?.editable
    back.hidden = !editing
    apply.hidden = !editing || !selected?.editable || !!warning
    refresh.hidden = !editing || !warning
    undo.hidden = next.hidden = stage !== 'done'
    footer.hidden = inList
    renderImpact()
    if (inList) {
      note.hidden = !snapshot.opaque
      note.textContent = snapshot.opaque ? t('opaque') : ''
      renderList()
      return
    }
    const item = selected!
    if (editing) {
      heading.textContent = t('order', { device: t(viewport) })
      const before = item.previous
        ? contextLine(t('previous'), headingName(item.previous))
        : undefined
      context.replaceChildren(
        ...(item.section ? [contextLine(t('section'), item.section)] : []),
        ...(before ? [before] : []),
        contextLine(item.previous ? t('current') : t('first'), headingName(item)),
      )
      const suggestion = doc.createElement('p')
      suggestion.textContent = t(before ? 'skipHint' : 'firstHint', { level: item.suggestedLevel })
      context.append(suggestion)
      const choices = Array.from({ length: 6 }, (_, i) => {
        const value = i + 1
        const entry = option(
          value === item.suggestedLevel ? t('suggest', { level: value }) : 'H' + value,
          String(value),
        )
        entry.disabled = !item.allowedLevels.includes(value)
        return entry
      })
      if (!draft) choices.unshift(option(t('choose'), ''))
      level.replaceChildren(...choices)
      level.value = draft ? String(draft) : ''
      level.disabled = !!warning
      apply.disabled =
        !draft || !item.allowedLevels.includes(draft) || draft === item.level || !!warning
      note.textContent = t(item.editable ? 'scope' : 'readonly')
      status.textContent = warning ? t(warning) : ''
    } else {
      heading.textContent = t('updated')
      context.replaceChildren(
        contextLine(item.title || t('untitled'), t('change', { from: item.level, to: draft })),
      )
      undo.disabled = !canUndo()
      status.textContent = ''
      note.textContent = ''
    }
    status.hidden = !status.textContent
    note.hidden = !note.textContent
  }
  function showList(id?: string, message?: typeof notice) {
    stage = 'list'
    snapshot = inspectHeadingLevels(engine.getTree(), viewport, richText)
    selected = undefined
    undoTree = undefined
    undoEntry = undefined
    notice = message
    warning = undefined
    body.scrollTop = 0
    render()
    const row = [...list.querySelectorAll('button')].find((el) => el.dataset.headingReviewId === id)
    ;(row ?? (list.querySelector('button') || device)).focus()
  }
  function edit(item: HeadingLevelIssue) {
    stage = 'edit'
    selected = item
    draft = item.allowedLevels.includes(item.suggestedLevel) ? item.suggestedLevel : 0
    notice = warning = undefined
    body.scrollTop = 0
    render()
    ;(levelField.label.hidden ? heading : level).focus()
  }
  function commit() {
    if (stage !== 'edit' || !selected || !available() || warning) return
    working = true
    const before = history.checkpointHistory?.()
    const subject = selected
    let result: ReturnType<typeof applyHeadingLevel>
    try {
      result = applyHeadingLevel(
        engine,
        subject,
        draft,
        viewport,
        richText,
        () => available() && selected === subject && stage === 'edit' && !warning,
      )
    } finally {
      working = false
    }
    if (closed) return
    if (result !== 'applied') {
      warning = result === 'stale' ? 'stale' : 'unavailable'
      render()
      refresh.focus()
      return
    }
    const state = history.getHistory?.()
    const at = state?.entries.findIndex((entry) => entry.id === state.currentId) ?? -1
    undoEntry =
      before !== undefined && at > 0 && state?.entries[at - 1]?.id === before
        ? state.currentId
        : undefined
    undoTree = engine.getTree()
    stage = 'done'
    render()
    heading.focus()
  }
  function query() {
    notice = undefined
    limit = pageSize
    renderList()
  }
  search.addEventListener('input', () => {
    if (!composing) query()
  })
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', (event) => {
    composing = false
    if (event.target === search) query()
  })
  device.addEventListener('change', () => {
    viewport = device.value as ResponsiveDevice
    limit = pageSize
    showList()
    device.focus()
  })
  level.addEventListener('change', () => {
    draft = Number(level.value)
    apply.disabled =
      !selected?.allowedLevels.includes(draft) || draft === selected.level || !!warning
    renderImpact()
  })
  const unsub = engine.subscribe((event) => {
    if (working || closed || event.type === 'selection') return
    if (stage === 'done') {
      undo.disabled = !canUndo()
      return
    }
    if (event.type === 'history' || scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (closed || stage === 'done') return
      const fresh = inspectHeadingLevels(engine.getTree(), viewport, richText)
      if (stage === 'list') {
        snapshot = fresh
        const active = (doc.activeElement as HTMLElement | null)?.dataset.headingReviewId
        render()
        if (active)
          (
            [...list.querySelectorAll('button')].find(
              (b) => b.dataset.headingReviewId === active,
            ) ?? device
          ).focus({ preventScroll: true })
      } else if (selected && !warning) {
        const item = fresh.issues.find((row) => row.id === selected!.id)
        if (!item || !sameHeadingLevelIssue(item, selected)) {
          warning = 'stale'
          const moveFocus = doc.activeElement === apply || doc.activeElement === level
          render()
          if (moveFocus) refresh.focus({ preventScroll: true })
        } else renderImpact()
      }
    })
  })
  const unsubLocale = subscribeLocale(i18n, () => {
    const active = (doc.activeElement as HTMLElement | null)?.dataset.headingReviewId
    render()
    if (active)
      [...list.querySelectorAll('button')]
        .find((b) => b.dataset.headingReviewId === active)
        ?.focus({ preventScroll: true })
  })
  function finish(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('close', () => finish('done'))
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (
      event.clientX < r.left ||
      event.clientY < r.top ||
      event.clientX > r.right ||
      event.clientY > r.bottom
    )
      finish('done')
  })
  dialog.addEventListener('keydown', (e) => {
    if (e.isComposing || composing || e.keyCode === 229 || e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      finish('done')
      return
    }
    const active = doc.activeElement
    if (e.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>('button:enabled,input:enabled,select:enabled'),
      ].filter((el) => !el.closest('[hidden],[inert]'))
      if (e.shiftKey && active === stops[0]) {
        e.preventDefault()
        stops.at(-1)?.focus()
      } else if (!e.shiftKey && active === stops.at(-1)) {
        e.preventDefault()
        stops[0]?.focus()
      }
      return
    }
    if (active !== search && !list.contains(active)) return
    const rows = [...list.querySelectorAll('button')]
    if (active === search && e.key === 'Enter') {
      e.preventDefault()
      rows[0]?.click()
      return
    }
    if (
      !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) ||
      (active === search && e.key !== 'ArrowDown') ||
      !rows.length
    )
      return
    const at = rows.indexOf(active as HTMLButtonElement)
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? rows.length - 1
          : Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))
    e.preventDefault()
    rows[next]?.focus()
  })
  render()
  dialog.showModal()
  ;(list.querySelector('button') ?? device).focus()
  return { close: () => finish('dismiss') }
}
