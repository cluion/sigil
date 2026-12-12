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
  createHeadingOutlinePreview,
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
  onClose?(reason: 'done' | 'dismiss' | 'reveal'): void
  onReveal?(id: string, device: ResponsiveDevice, resume: HeadingLevelReviewResume): void
  resume?: HeadingLevelReviewResume
}

export interface HeadingLevelReviewResume {
  issue: HeadingLevelIssue
  scope: ReviewScope
  query: string
  limit: number
  draft: number
  outline?: { device: ResponsiveDevice; before: boolean }
  applied?: { tree: ComponentNode; entry?: number }
  levelDrafts?: readonly HeadingReviewDraft[]
}

interface HeadingReviewDraft {
  issue: HeadingLevelIssue
  level: number
}

const copy = {
  title: ['檢查標題層級', 'Review heading levels'],
  close: ['關閉', 'Close'],
  device: ['檢查裝置', 'Review device'],
  all: ['所有裝置', 'All devices'],
  contextDevice: ['標題前後文裝置', 'Heading context device'],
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
  emptyAll: [
    '各裝置上可辨識的標題層級連續。',
    'No level gaps in the headings reviewed across devices.',
  ],
  noHeadings: ['這個裝置上沒有可檢查的原生標題。', 'No native headings to review on this device.'],
  noHeadingsAll: ['各裝置都沒有可檢查的原生標題。', 'No native headings to review across devices.'],
  opaque: [
    '部分內容由宿主管理，請在成品中核對其中的標題。',
    'Check headings in host-managed content on the finished page.',
  ],
  untitled: ['未命名標題', 'Untitled heading'],
  first: ['第一個可見標題', 'First visible heading'],
  firstOn: ['{device}的第一個可見標題', '{device} first visible heading'],
  previous: ['前一個標題', 'Previous heading'],
  previousOn: ['{device}的前一個標題', '{device} previous heading'],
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
  impactWorsened: [
    '下列裝置的下一個標題會跳過更多層級',
    'The next heading would skip more levels on these devices',
  ],
  outcomes: ['此標題套用後的預期結果', 'Expected result for this heading'],
  outcome_resolved: ['跳級會修正', 'Level gap would be resolved'],
  outcome_continuous: ['層級仍連續', 'Level sequence remains continuous'],
  outcome_remaining: ['仍有跳級，建議 H{level}', 'Level gap remains · Suggested H{level}'],
  outcome_introduced: ['新出現跳級，建議 H{level}', 'New level gap · Suggested H{level}'],
  outcome_unknown: ['前後文無法判定', 'Context is unavailable'],
  outcome_notVisible: ['未列入此裝置的檢查', 'Outside the reviewed outline'],
  outline: ['標題大綱預覽', 'Heading outline preview'],
  outlineDevice: ['預覽裝置', 'Preview device'],
  outlineBefore: ['套用前', 'Before'],
  outlineAfter: ['套用後', 'After'],
  outlineParent: ['上層標題', 'Parent heading'],
  outlineNoParent: ['沒有可辨識的上層標題', 'No identified parent heading'],
  outlineNotVisible: ['此裝置沒有顯示所選標題。', 'The selected heading is hidden on this device.'],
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
  contextChanged: [
    '標題或前後文已變更，請核對目前的層級建議。',
    'The heading or its context changed. Review the current level suggestion.',
  ],
  apply: ['套用層級', 'Apply level'],
  back: ['返回清單', 'Back to list'],
  reveal: ['在畫布顯示', 'Show on canvas'],
  revealUnavailable: [
    '目前無法在此裝置定位這個標題。',
    'This heading cannot be located on this device.',
  ],
  refresh: ['重新核對', 'Review again'],
  next: ['繼續檢查', 'Continue review'],
  previousIssue: ['上一筆', 'Previous'],
  nextIssue: ['下一筆', 'Next'],
  issuePosition: ['第 {index} 筆，共 {count} 筆', 'Issue {index} of {count}'],
  remainingIssues: ['剩下 {count} 筆', '{count} remaining'],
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
.sigil-heading-level-dialog :is(h2,h3,p,ul,ol) {margin:0;overflow-wrap:anywhere;}
.sigil-heading-level-dialog :is(header,footer) {display:flex;align-items:center;gap:8px;flex:none;padding:8px 14px;}
.sigil-heading-level-dialog header {justify-content:space-between;border-bottom:1px solid var(--hl-line);}
.sigil-heading-level-dialog footer {justify-content:flex-end;flex-wrap:wrap;border-top:1px solid var(--hl-line);}
.sigil-heading-level-dialog h2 {font-size:1.14rem;}
.sigil-heading-level-dialog h3 {font-size:1rem;}
.sigil-heading-level-dialog :is(button,input,select) {box-sizing:border-box;min-height:44px;min-width:0;padding:6px 10px;font:inherit;color:inherit;background:var(--hl-bg);border:1px solid var(--hl-line);border-radius:6px;}
.sigil-heading-level-dialog button {cursor:pointer;}
.sigil-heading-level-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-heading-level-dialog :is(button,input,select,summary):focus-visible {outline:2px solid var(--sigil-color-focus,var(--hl-accent));outline-offset:-2px;}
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
.sigil-heading-review-body [data-heading-review-action=reveal] {justify-self:start;}
.sigil-heading-review-navigation:not([hidden]) {
  position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;
}
.sigil-heading-review-position {align-self:center;text-align:center;color:var(--hl-muted);font-variant-numeric:tabular-nums;}
.sigil-heading-review-announcement {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sigil-heading-review-navigation button {overflow-wrap:anywhere;}
.sigil-heading-review-body :is([data-heading-review-outcomes],[data-heading-review-impact]) {display:grid;gap:4px;border:1px solid var(--hl-line);border-radius:6px;padding:8px 10px;overflow-wrap:anywhere;}
.sigil-heading-review-body :is([data-heading-review-outcomes],[data-heading-review-impact]) ul {gap:4px;}
.sigil-heading-review-outline {border:1px solid var(--hl-line);border-radius:6px;padding:0 8px 8px;}
.sigil-heading-review-outline:not([open]) {padding-block-end:0;}
.sigil-heading-review-outline summary {min-block-size:44px;align-content:center;cursor:pointer;font-weight:600;}
.sigil-heading-review-outline-controls {display:flex;flex-wrap:wrap;align-items:end;gap:8px;margin-block:4px 10px;}
.sigil-heading-review-outline-controls label {flex:1 1 6rem;min-inline-size:0;}
.sigil-heading-review-outline-switch {display:flex;gap:4px;}
.sigil-heading-review-outline-switch [aria-pressed=true] {border-color:var(--hl-accent);background:var(--hl-fill);font-weight:650;}
.sigil-heading-review-outline .sigil-heading-review-outline-parent {display:grid;gap:2px;margin-block-end:6px;}
.sigil-heading-review-outline ol {list-style:none;padding:0;}
.sigil-heading-review-outline li {display:flex;align-items:baseline;gap:7px;padding:4px 6px;padding-inline-start:calc(6px + var(--hl-depth) * .65rem);border-radius:4px;overflow-wrap:anywhere;}
.sigil-heading-review-outline li small {flex:none;font-variant-numeric:tabular-nums;}
.sigil-heading-review-outline [aria-current=true] {background:var(--hl-fill);box-shadow:inset 0 0 0 1px var(--hl-accent);font-weight:650;}
.sigil-heading-review-body mark {background:#fff0ad;color:#332800;}
.sigil-heading-level-dialog [hidden] {display:none;}
@media(max-width:480px){.sigil-heading-level-dialog :is(header,footer),.sigil-heading-review-body {padding-inline:10px;}}
`

const pageSize = 32
const devices: ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']
type ReviewScope = ResponsiveDevice | 'all'
type DeviceReport = ReturnType<typeof inspectHeadingLevels>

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
  const contextDevice = doc.createElement('select')
  const impact = doc.createElement('aside')
  impact.dataset.headingReviewImpact = ''
  impact.setAttribute('aria-live', 'polite')
  const outcomes = doc.createElement('aside')
  outcomes.dataset.headingReviewOutcomes = ''
  outcomes.setAttribute('aria-live', 'polite')
  const note = doc.createElement('p')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const resume = opts.resume
  const levelDrafts = new Map<string, HeadingReviewDraft>(
    resume?.levelDrafts?.map((value) => [draftKey(value.issue.device, value.issue.id), value]),
  )
  let viewport = resume?.issue.device ?? opts.device ?? 'desktop'
  let scope: ReviewScope = resume?.scope ?? viewport
  if (resume) search.value = resume.query
  let reportRoot: ComponentNode | undefined
  const reports = new Map<ResponsiveDevice, DeviceReport>()
  let snapshot = readList()
  let selected: HeadingLevelIssue | undefined
  let stage: 'list' | 'edit' | 'done' = 'list'
  let draft = 0,
    limit = resume?.limit ?? pageSize
  let warning: 'stale' | 'unavailable' | undefined
  let notice: 'undone' | 'resolved' | undefined
  let previewRoot: ComponentNode | undefined
  let previewChange: ReturnType<typeof createHeadingLevelPreview> | undefined
  let outlineRoot: ComponentNode | undefined
  const outlineCache = new Map<ResponsiveDevice, ReturnType<typeof createHeadingOutlinePreview>>()
  let previewDevice = viewport
  let showBefore = false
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
    contextDeviceField = field(contextDevice),
    queryField = field(search),
    levelField = field(level)
  const outline = doc.createElement('details')
  outline.className = 'sigil-heading-review-outline'
  const outlineSummary = doc.createElement('summary')
  const outlineControls = doc.createElement('div')
  outlineControls.className = 'sigil-heading-review-outline-controls'
  const outlineDevice = doc.createElement('select')
  const outlineDeviceField = field(outlineDevice)
  const outlineSwitch = doc.createElement('div')
  outlineSwitch.className = 'sigil-heading-review-outline-switch'
  const outlineBefore = doc.createElement('button')
  const outlineAfter = doc.createElement('button')
  outlineBefore.type = outlineAfter.type = 'button'
  outlineSwitch.append(outlineBefore, outlineAfter)
  outlineControls.append(outlineDeviceField.label, outlineSwitch)
  const outlineParent = doc.createElement('p')
  outlineParent.className = 'sigil-heading-review-outline-parent'
  outlineParent.setAttribute('aria-live', 'polite')
  const outlineParentLabel = doc.createElement('small')
  const outlineParentValue = doc.createElement('strong')
  outlineParent.append(outlineParentLabel, outlineParentValue)
  const outlineRows = doc.createElement('ol')
  outlineRows.setAttribute('role', 'list')
  outline.append(outlineSummary, outlineControls, outlineParent, outlineRows)
  function action(
    key:
      | 'close'
      | 'more'
      | 'back'
      | 'apply'
      | 'refresh'
      | 'undo'
      | 'next'
      | 'reveal'
      | 'previousIssue'
      | 'nextIssue',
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
  const reveal = action('reveal', revealOnCanvas)
  const apply = action('apply', commit)
  const refresh = action('refresh', () => {
    reports.clear()
    snapshot = readList()
    const group = selected && snapshot.byId.get(selected.id)
    const fresh = group?.find((item) => item.device === viewport) ?? group?.[0]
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
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-heading-review-navigation'
  const previousIssue = action('previousIssue', () => stepIssue(-1))
  const issuePosition = doc.createElement('span')
  issuePosition.className = 'sigil-heading-review-position'
  issuePosition.setAttribute('aria-hidden', 'true')
  const announcement = doc.createElement('span')
  announcement.className = 'sigil-heading-review-announcement'
  announcement.setAttribute('aria-live', 'polite')
  announcement.setAttribute('aria-atomic', 'true')
  const nextIssue = action('nextIssue', () => stepIssue(1))
  navigation.append(previousIssue, issuePosition, nextIssue, announcement)
  header.append(title, closeButton)
  body.append(
    deviceField.label,
    contextDeviceField.label,
    heading,
    queryField.label,
    list,
    more,
    navigation,
    context,
    reveal,
    levelField.label,
    outcomes,
    impact,
    outline,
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

  function readDevice(next: ResponsiveDevice): DeviceReport {
    const root = engine.getTree()
    if (reportRoot !== root) {
      reportRoot = root
      reports.clear()
    }
    let report = reports.get(next)
    if (!report) {
      report = inspectHeadingLevels(root, next, richText)
      if (engine.getTree() === root) reports.set(next, report)
    }
    return report
  }

  function readList() {
    const byId = new Map<string, HeadingLevelIssue[]>()
    const reviewed = (scope === 'all' ? devices : [scope]).map(readDevice)
    for (const { issues } of reviewed) {
      for (const issue of issues) {
        const group = byId.get(issue.id)
        if (group) group.push(issue)
        else byId.set(issue.id, [issue])
      }
    }
    const rows: HeadingLevelIssue[][] = []
    if (scope === 'all' && byId.size) {
      function inDocumentOrder(node: ComponentNode) {
        const group = byId.get(node.id)
        if (group) rows.push(group)
        node.children?.forEach(inDocumentOrder)
      }
      inDocumentOrder(engine.getTree())
    } else for (const group of byId.values()) rows.push(group)
    return {
      byId,
      rows,
      opaque: reviewed.some(({ opaque }) => opaque),
      hasHeadings: reviewed.some(({ headingCount }) => headingCount > 0),
    }
  }

  function headingSubtitle(item: HeadingLevelIssue, distinguishDevice = false) {
    const deviceName = { device: t(item.device) }
    const previous = item.previous
      ? t(distinguishDevice ? 'previousOn' : 'previous', deviceName) +
        ' · ' +
        headingName(item.previous)
      : t(distinguishDevice ? 'firstOn' : 'first', deviceName)
    return item.section ? item.section + ' · ' + previous : previous
  }

  function searchTerms() {
    return normalizeSearchText(search.value).split(' ').filter(Boolean)
  }

  function matchingRows(terms = searchTerms()) {
    const matches: { group: HeadingLevelIssue[]; item: HeadingLevelIssue }[] = []
    const byDevice = (item: HeadingLevelIssue) =>
      t(item.device) + ' · ' + t('suggest', { level: item.suggestedLevel })
    const searchable = (item: HeadingLevelIssue) =>
      [headingName(item), headingSubtitle(item), scope === 'all' ? byDevice(item) : ''].join(' ')
    for (const group of snapshot.rows) {
      let preferred = group.find((item) => item.device === viewport) ?? group[0]!
      if (terms.length) {
        const rowText = normalizeSearchText(group.map(searchable).join(' '))
        if (!terms.every((term) => rowText.includes(term))) continue
        const matchesContext = (item: HeadingLevelIssue) => {
          const rowText = normalizeSearchText(searchable(item))
          return terms.every((term) => rowText.includes(term))
        }
        if (!matchesContext(preferred)) preferred = group.find(matchesContext) ?? preferred
      }
      matches.push({ group, item: preferred })
    }
    return matches
  }

  function renderList() {
    const terms = searchTerms()
    const results = matchingRows(terms)
    const matches = results.length
    const rows = doc.createDocumentFragment()
    for (const { group, item } of results.slice(0, limit)) {
      const name = headingName(item)
      const subtitle = headingSubtitle(
        item,
        group.some(
          ({ previous }) =>
            previous?.id !== item.previous?.id || previous?.title !== item.previous?.title,
        ),
      )
      const row = doc.createElement('li'),
        button = doc.createElement('button')
      button.type = 'button'
      button.dataset.headingReviewId = item.id
      const titleText = doc.createElement('strong'),
        detail = doc.createElement('small')
      highlightSearchText(titleText, searchExcerpt(name, terms), terms)
      highlightSearchText(detail, searchExcerpt(subtitle, terms), terms)
      button.append(titleText, detail)
      if (scope === 'all') {
        const suggestions = new Map<number, string[]>()
        for (const issue of group) {
          const label = t(issue.device)
          const affected = suggestions.get(issue.suggestedLevel)
          if (affected) affected.push(label)
          else suggestions.set(issue.suggestedLevel, [label])
        }
        for (const [level, affected] of suggestions) {
          const line = doc.createElement('small')
          highlightSearchText(line, affected.join(' / ') + ' · ' + t('suggest', { level }), terms)
          button.append(line)
        }
      }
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
      terms.length && snapshot.rows.length
        ? 'noMatches'
        : snapshot.hasHeadings
          ? scope === 'all'
            ? 'emptyAll'
            : 'empty'
          : scope === 'all'
            ? 'noHeadingsAll'
            : 'noHeadings'
    status.textContent = notice ? t(notice) : matches ? '' : t(empty)
    if (notice && !matches) status.textContent += ' ' + t(empty)
    status.hidden = !status.textContent
  }

  function draftKey(device: ResponsiveDevice, id: string) {
    return device + ':' + id
  }

  function reviewPosition() {
    if (stage === 'list' || !selected) return
    const id = selected.id
    const rows = matchingRows()
    if (!rows.length) return
    const index = rows.findIndex(({ item }) => item.id === id)
    if (index >= 0) {
      return {
        previous: rows[index - 1]?.item,
        next: rows[index + 1]?.item,
        label: t('issuePosition', { index: index + 1, count: rows.length }),
      }
    }
    if (stage !== 'done') return

    const remaining = new Set(rows.map(({ item }) => item.id))
    let cursor = 0
    function countBefore(node: ComponentNode): boolean {
      if (node.id === id) return true
      if (remaining.has(node.id)) cursor++
      return node.children?.some(countBefore) ?? false
    }
    if (countBefore(engine.getTree())) {
      return {
        previous: rows[cursor - 1]?.item,
        next: rows[cursor]?.item,
        label: t('remainingIssues', { count: rows.length }),
      }
    }
  }

  function renderNavigation() {
    const position = reviewPosition()
    const active = doc.activeElement
    navigation.hidden = !position?.previous && !position?.next
    previousIssue.disabled = !position?.previous
    nextIssue.disabled = !position?.next
    const label = navigation.hidden ? '' : (position?.label ?? '')
    if (issuePosition.textContent !== label) issuePosition.textContent = label
    const message =
      label && stage === 'edit' && selected ? headingName(selected) + '. ' + label : label
    if (announcement.textContent !== message) announcement.textContent = message
    if (
      (active === previousIssue && previousIssue.disabled) ||
      (active === nextIssue && nextIssue.disabled)
    ) {
      heading.focus({ preventScroll: true })
    }
  }

  function stepIssue(direction: -1 | 1) {
    if (!available() || composing) return
    snapshot = readList()
    const position = reviewPosition()
    const button = direction === -1 ? previousIssue : nextIssue
    const item = direction === -1 ? position?.previous : position?.next
    if (item) edit(item, false, undefined, button)
    else renderNavigation()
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
  function revealInBody(target: HTMLElement, anchor = target) {
    const view = body.getBoundingClientRect()
    const targetBottom = target.getBoundingClientRect().bottom
    const anchorTop = anchor.getBoundingClientRect().top
    if (targetBottom > view.bottom && anchorTop > view.top)
      body.scrollTop += Math.min(
        Math.ceil(targetBottom - view.bottom + 1),
        Math.floor(anchorTop - view.top),
      )
  }
  function renderChangePreview() {
    if (stage !== 'edit' || warning || !selected?.allowedLevels.includes(draft)) {
      impact.hidden = outcomes.hidden = true
      return
    }
    const root = engine.getTree()
    if (root !== previewRoot || !previewChange) {
      previewRoot = root
      previewChange = createHeadingLevelPreview(root, richText)
    }
    const result = previewChange(selected.id, draft)
    outcomes.hidden = !result.outcomes.length
    const groups = new Map<string, string[]>()
    for (const entry of result.outcomes) {
      const needsReview = entry.status === 'remaining' || entry.status === 'introduced'
      const outcome = t(
        `outcome_${entry.status}`,
        needsReview ? { level: entry.suggestedLevel } : undefined,
      )
      const labels = groups.get(outcome)
      if (labels) labels.push(t(entry.device))
      else groups.set(outcome, [t(entry.device)])
    }
    const label = doc.createElement('strong')
    label.textContent = t('outcomes')
    const rows = doc.createElement('ul')
    for (const [outcome, labels] of groups) {
      const line = doc.createElement('li')
      line.textContent = labels.join(' / ') + ' · ' + outcome
      rows.append(line)
    }
    outcomes.replaceChildren(label, rows)
    impact.hidden = !result.impacts.length
    if (impact.hidden) return
    const warnings = doc.createDocumentFragment()
    for (const worsened of [false, true]) {
      const changes = result.impacts.filter((item) => !!item.worsened === worsened)
      if (!changes.length) continue
      const warningTitle = doc.createElement('strong')
      warningTitle.textContent = t(worsened ? 'impactWorsened' : 'impact')
      const list = doc.createElement('ul')
      for (const item of changes) {
        const line = doc.createElement('li')
        line.textContent = item.devices.map((d) => t(d)).join(' / ') + ' · ' + headingName(item)
        list.append(line)
      }
      warnings.append(warningTitle, list)
    }
    impact.replaceChildren(warnings)
  }
  function renderOutline(reveal = false) {
    outline.hidden = stage !== 'edit' || !!warning
    if (closed || outline.hidden || !outline.open || !selected) return
    const root = engine.getTree()
    if (root !== outlineRoot) {
      outlineCache.clear()
      outlineRoot = root
    }
    if (!outlineCache.has(previewDevice)) {
      outlineCache.set(
        previewDevice,
        createHeadingOutlinePreview(root, previewDevice, selected.id, richText),
      )
    }
    const canPreviewDraft = selected.allowedLevels.includes(draft)
    const before = showBefore || !canPreviewDraft
    const preview = outlineCache.get(previewDevice)?.(before ? undefined : draft)
    outlineDevice.value = previewDevice
    outlineSwitch.hidden = !preview || !canPreviewDraft
    outlineBefore.setAttribute('aria-pressed', String(before))
    outlineAfter.setAttribute('aria-pressed', String(!before))
    outlineParentLabel.hidden = !preview
    outlineParentValue.textContent = t(preview ? 'outlineNoParent' : 'outlineNotVisible')
    if (preview?.parent) outlineParentValue.textContent = headingName(preview.parent)
    outlineRows.replaceChildren(
      ...(preview?.rows ?? []).map((item) => {
        const row = doc.createElement('li')
        row.dataset.headingOutlineId = item.id
        row.style.setProperty('--hl-depth', String(item.depth))
        if (item.current) row.setAttribute('aria-current', 'true')
        const rank = doc.createElement('small')
        rank.textContent = 'H' + item.level
        const name = doc.createElement('span')
        name.textContent = item.title || t('untitled')
        row.append(rank, name)
        return row
      }),
    )
    if (reveal) revealInBody(outline)
  }
  function renderContextDevice() {
    const group = scope === 'all' && selected ? snapshot.byId.get(selected.id) : undefined
    const candidates = group
      ? devices.filter((d) => d === viewport || group.some((issue) => issue.device === d))
      : []
    const focused = doc.activeElement === contextDevice
    contextDeviceField.label.hidden = stage !== 'edit' || candidates.length < 2
    if (contextDeviceField.label.hidden) {
      if (stage === 'edit' && focused) {
        const fallback = warning ? refresh : levelField.label.hidden ? heading : level
        fallback.focus({ preventScroll: true })
      }
      return
    }
    if (
      contextDevice.options.length !== candidates.length ||
      candidates.some(
        (d, i) =>
          contextDevice.options[i]?.value !== d || contextDevice.options[i]?.textContent !== t(d),
      )
    )
      contextDevice.replaceChildren(...candidates.map((d) => option(t(d), d)))
    contextDevice.value = viewport
  }

  function render() {
    const inList = stage === 'list',
      editing = stage === 'edit'
    title.textContent = t('title')
    deviceField.caption.textContent = t('device')
    contextDeviceField.caption.textContent = t('contextDevice')
    queryField.caption.textContent = t('search')
    levelField.caption.textContent = t('format')
    outlineSummary.textContent = t('outline')
    outlineDeviceField.caption.textContent = t('outlineDevice')
    outlineDevice.replaceChildren(...devices.map((d) => option(t(d), d)))
    outlineParentLabel.textContent = t('outlineParent')
    outlineBefore.textContent = t('outlineBefore')
    outlineAfter.textContent = t('outlineAfter')
    device.replaceChildren(option(t('all'), 'all'), ...devices.map((d) => option(t(d), d)))
    device.value = scope
    for (const button of [
      closeButton,
      back,
      apply,
      refresh,
      undo,
      next,
      reveal,
      previousIssue,
      nextIssue,
    ]) {
      button.textContent = t(button.dataset.headingReviewAction as keyof typeof copy)
    }
    queryField.label.hidden = !inList || (!snapshot.rows.length && !search.value)
    deviceField.label.hidden = !inList
    list.hidden = !inList
    more.hidden = true
    context.hidden = inList
    reveal.hidden = inList || !opts.onReveal
    levelField.label.hidden = !editing || !selected?.editable
    back.hidden = !editing
    apply.hidden = !editing || !selected?.editable || !!warning
    refresh.hidden = !editing || !warning
    undo.hidden = next.hidden = stage !== 'done'
    footer.hidden = inList
    renderContextDevice()
    renderNavigation()
    renderChangePreview()
    renderOutline()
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
    snapshot = readList()
    if (id) {
      const index = matchingRows().findIndex(({ item }) => item.id === id)
      limit = Math.max(limit, Math.ceil((index + 1) / pageSize) * pageSize)
    }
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
  function edit(
    item: HeadingLevelIssue,
    fromContext = false,
    saved?: HeadingLevelReviewResume,
    navigationFocus?: HTMLButtonElement,
  ) {
    const changedDevice = viewport !== item.device
    viewport = item.device
    if (stage !== 'edit' || selected?.id !== item.id) {
      outline.open = false
      outlineCache.clear()
    }
    if (stage !== 'edit' || selected?.id !== item.id || changedDevice) {
      previewDevice = viewport
      showBefore = false
    }
    stage = 'edit'
    selected = item
    draft = item.allowedLevels.includes(item.suggestedLevel) ? item.suggestedLevel : 0
    notice = warning = undefined
    const key = draftKey(item.device, item.id)
    const remembered = levelDrafts.get(key)
    if (remembered) {
      if (
        sameHeadingLevelIssue(remembered.issue, item) &&
        item.allowedLevels.includes(remembered.level)
      )
        draft = remembered.level
      else levelDrafts.delete(key)
    }
    const sameContext = saved && !saved.applied && sameHeadingLevelIssue(saved.issue, item)
    if (sameContext) {
      draft = saved.draft
      if (saved.outline) {
        previewDevice = saved.outline.device
        showBefore = saved.outline.before
        outline.open = true
      }
    }
    body.scrollTop = 0
    render()
    if (saved && !sameContext) {
      status.textContent = t('contextChanged')
      status.hidden = false
    }
    if (navigationFocus) {
      ;(navigationFocus.disabled ? heading : navigationFocus).focus()
    } else {
      ;(fromContext && !contextDeviceField.label.hidden
        ? contextDevice
        : levelField.label.hidden
          ? heading
          : level
      ).focus()
    }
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
    for (const device of devices) levelDrafts.delete(draftKey(device, subject.id))
    snapshot = readList()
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
    scope = device.value as ReviewScope
    if (scope !== 'all') viewport = scope
    limit = pageSize
    showList()
    device.focus()
  })
  contextDevice.addEventListener('change', () => {
    const current = selected
    if (stage !== 'edit' || scope !== 'all' || !current || !available()) return
    snapshot = readList()
    const issue = snapshot.byId.get(current.id)?.find((row) => row.device === contextDevice.value)
    if (issue) edit(issue, true)
    else renderContextDevice()
  })
  level.addEventListener('change', () => {
    draft = Number(level.value)
    if (selected && !warning && selected.allowedLevels.includes(draft)) {
      levelDrafts.set(draftKey(selected.device, selected.id), { issue: selected, level: draft })
    }
    apply.disabled =
      !selected?.allowedLevels.includes(draft) || draft === selected.level || !!warning
    renderChangePreview()
    renderOutline()
    if (doc.activeElement === level && !outcomes.hidden)
      revealInBody(impact.hidden ? outcomes : impact, level)
  })
  outline.addEventListener('toggle', () => renderOutline(true))
  outlineDevice.addEventListener('change', () => {
    previewDevice = outlineDevice.value as ResponsiveDevice
    renderOutline(true)
  })
  outlineBefore.addEventListener('click', () => {
    showBefore = true
    renderOutline(true)
  })
  outlineAfter.addEventListener('click', () => {
    showBefore = false
    renderOutline(true)
  })
  const unsub = engine.subscribe((event) => {
    if (working || closed || event.type === 'selection') return
    if (stage === 'done') undo.disabled = !canUndo()
    if (event.type === 'history' || scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (closed) return
      snapshot = readList()
      if (stage === 'done') {
        renderNavigation()
      } else if (stage === 'list') {
        const active = (doc.activeElement as HTMLElement | null)?.dataset.headingReviewId
        render()
        if (active)
          (
            [...list.querySelectorAll('button')].find(
              (b) => b.dataset.headingReviewId === active,
            ) ?? device
          ).focus({ preventScroll: true })
      } else if (selected) {
        if (warning) {
          renderContextDevice()
          renderNavigation()
          return
        }
        const item = readDevice(viewport).issues.find((row) => row.id === selected!.id)
        if (!item || !sameHeadingLevelIssue(item, selected)) {
          warning = 'stale'
          const moveFocus =
            doc.activeElement === apply ||
            doc.activeElement === level ||
            outline.contains(doc.activeElement)
          render()
          if (moveFocus) refresh.focus({ preventScroll: true })
        } else {
          renderContextDevice()
          renderNavigation()
          renderChangePreview()
          renderOutline()
        }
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
  function revealOnCanvas() {
    const target = selected
    const onReveal = opts.onReveal
    if (!target || !onReveal || !available()) return
    const root = engine.getTree()
    const headingOutline = createHeadingOutlinePreview(root, target.device, target.id, richText)
    if (!available()) return
    if (!headingOutline || engine.getTree() !== root) {
      status.textContent = t('revealUnavailable')
      status.hidden = false
      revealInBody(status)
      return
    }
    const resume: HeadingLevelReviewResume = {
      issue: target,
      scope,
      query: search.value,
      limit,
      draft,
      outline: outline.open ? { device: previewDevice, before: showBefore } : undefined,
      applied: stage === 'done' && undoTree ? { tree: undoTree, entry: undoEntry } : undefined,
      levelDrafts: [...levelDrafts.values()],
    }
    finish('reveal')
    if (mount.isConnected && !mount.closest('[hidden],[inert]') && engine.getTree() === root)
      onReveal(target.id, target.device, resume)
  }

  function finish(reason: 'done' | 'dismiss' | 'reveal') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (reason !== 'reveal' && trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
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
        ...dialog.querySelectorAll<HTMLElement>(
          'button:enabled,input:enabled,select:enabled,details > summary',
        ),
      ].filter((el) => !el.closest('[hidden],[inert],details:not([open]) > :not(summary)'))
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
  if (resume?.applied && resume.applied.tree === engine.getTree()) {
    selected = resume.issue
    draft = resume.draft
    undoTree = resume.applied.tree
    undoEntry = resume.applied.entry
    stage = 'done'
    render()
    heading.focus()
  } else if (resume) {
    const current = snapshot.byId.get(resume.issue.id)?.find((item) => item.device === viewport)
    if (current) edit(current, false, resume)
    else showList(resume.issue.id, 'resolved')
  } else (list.querySelector('button') ?? device).focus()
  return { close: () => finish('dismiss') }
}
