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
import { subscribeLocale, uiText } from './i18n.js'
import {
  applyLinkRepair,
  inspectLinkRepairs,
  type LinkRepairGroup,
  type LinkRepairTarget,
} from './link-repair.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { pageDevices } from './component-path.js'
import { pageLinkSearchKey } from './page-links.js'
import { deviceLabel } from './style-device.js'
import { createLinkRepairDestinationPreview } from './link-repair-destination-preview.js'

export interface LinkRepairDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  canvasFrame?: HTMLIFrameElement
  getDevice?(): ResponsiveDevice
  initialGroupQuery?: string
  trigger?: HTMLElement
  onClose?(reason: 'done' | 'dismiss'): void
}

const copy = {
  title: ['修復頁內連結', 'Repair page links'],
  close: ['關閉', 'Close'],
  groups: ['待修復的頁內目的地', 'Destinations to repair'],
  choose: ['選擇目的區段', 'Choose a destination'],
  strategy: ['選擇修復方式', 'Choose how to repair'],
  preview: ['確認修復', 'Review repair'],
  repaired: ['已修復頁內連結', 'Page links repaired'],
  count: ['{n} 個連結', '{n} links'],
  single: ['1 個連結', '1 link'],
  sources: ['查看 {count} 的來源', 'Review sources for {count}'],
  unnamed: ['未命名連結', 'Untitled link'],
  search: ['搜尋目的區段', 'Search destinations'],
  groupSearch: ['搜尋待修復的網址或連結來源', 'Search addresses or source links to repair'],
  groupPlaceholder: ['網址片段、按鈕文字或來源區段', 'Fragment, link text or source section'],
  noGroups: ['沒有符合的連結群組。', 'No matching link groups.'],
  placeholder: ['名稱、標題或錨點', 'Name, heading or anchor'],
  empty: ['沒有待修復的頁內連結。', 'No page links found to repair.'],
  noTargets: ['找不到適用的目的區段。', 'No eligible destinations found.'],
  noMatches: ['沒有符合的目的區段。', 'No matching destinations.'],
  more: ['顯示更多', 'Show more'],
  back: ['返回', 'Back'],
  apply: ['套用修復', 'Apply repair'],
  assign: ['建立錨點 {anchor}', 'Create anchor {anchor}'],
  retarget: ['改用 {anchor}', 'Use {anchor}'],
  assignDetail: [
    '在這個區段建立錨點，保留 {count} 的原網址。',
    'Create the anchor on this destination and keep the original addresses of {count}.',
  ],
  retargetDetail: [
    '將 {count} 從 {old} 改為指向這個區段。',
    'Point {count} from {old} to this destination.',
  ],
  createAndRetarget: [
    '在這個區段建立 {anchor}，再把 {count} 改到這裡。',
    'Create {anchor} on this destination and update {count} to point here.',
  ],
  createdAndRetargeted: [
    '已建立 {anchor}，並更新 {count}。',
    'Created {anchor} and updated {count}.',
  ],
  assigned: [
    '已在此區段建立 {anchor}，{count} 保留原網址。',
    'Created {anchor} on this destination and kept the original addresses of {count}.',
  ],
  retargeted: ['已將 {count} 改為指向 {anchor}。', 'Updated {count} to point to {anchor}.'],
  stale: [
    '頁面內容已變更。請重新核對來源與目的區段。',
    'The page changed. Review the sources and destination again.',
  ],
  unavailable: [
    '目前無法套用這次修復。請重新檢查可用的目的區段。',
    'This repair is unavailable. Check the available destinations again.',
  ],
  refresh: ['重新檢查', 'Check again'],
  next: ['繼續檢查', 'Continue review'],
  undo: ['復原這次修復', 'Undo this repair'],
  undone: ['已復原這次修復。', 'Repair undone.'],
  locked: ['已鎖定', 'Locked'],
  newAnchor: ['建立錨點', 'Create anchor'],
  showOriginal: ['在{devices}顯示原目的地', 'Show original destination on {devices}'],
  showDetail: [
    '讓此區段在{devices}顯示，保留 {count}的原網址。',
    'Show this section on {devices} and keep the original addresses of {count}.',
  ],
  shown: [
    '此區段已在{devices}顯示，原網址已保留。',
    'This section is now visible on {devices}. The original addresses were kept.',
  ],
  visibility: ['調整裝置顯示', 'Update device visibility'],
  affected: ['目標隱藏於{devices}', 'Target hidden on {devices}'],
  required: ['目的地須顯示於{devices}。', 'The destination needs to appear on {devices}.'],
  separator: ['、', ', '],
} as const

const styles = `
.sigil-link-repair-dialog {
  --lr-surface:var(--sigil-color-surface,#fff);--lr-muted:var(--sigil-color-muted,#475569);
  --lr-fill:var(--sigil-color-surface-2,#f3f5f8);--lr-line:var(--sigil-color-border-strong,#94a3b8);
  --lr-accent:var(--sigil-color-accent,#4f46e5);--lr-on-accent:#fff;
  box-sizing:border-box;width:min(37rem,calc(100% - 24px));max-width:100%;max-height:calc(100dvh - 24px);
  margin:auto;padding:0;border:1px solid var(--lr-line);border-radius:12px;overflow:hidden;
  background:var(--lr-surface);color:var(--sigil-color-text,#172033);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a48;
}
.sigil-link-repair-dialog.sigil-theme-dark {color-scheme:dark;--lr-surface:var(--sigil-color-surface,#1e293b);--lr-muted:var(--sigil-color-muted,#cbd5e1);--lr-fill:var(--sigil-color-surface-2,#263349);--lr-accent:var(--sigil-color-accent,#a5b4fc);--lr-on-accent:var(--sigil-color-bg,#101827);color:var(--sigil-color-text,#f1f5f9);}
.sigil-link-repair-dialog::backdrop {background:#0f172a70;}
.sigil-link-repair-dialog[open] {display:flex;flex-direction:column;}
.sigil-link-repair-dialog :is(h2,h3,p,ol,ul) {margin:0;}
.sigil-link-repair-dialog :is(button,input,select,summary) {box-sizing:border-box;min-height:44px;min-width:0;font:inherit;color:inherit;}
.sigil-link-repair-dialog button {background:var(--lr-surface);border:1px solid var(--lr-line);border-radius:7px;padding:7px 12px;cursor:pointer;}
.sigil-link-repair-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-link-repair-dialog :is(button,input,select,summary,.sigil-device-compare-viewport):focus-visible {outline:2px solid var(--sigil-color-focus,var(--lr-accent));outline-offset:-2px;}
.sigil-link-repair-dialog header,.sigil-link-repair-dialog footer {display:flex;align-items:center;gap:8px;flex:0 0 auto;padding:8px 16px;}
.sigil-link-repair-dialog header {justify-content:space-between;border-bottom:1px solid var(--lr-line);}
.sigil-link-repair-dialog h2 {font-size:1.12rem;}
.sigil-link-repair-dialog h3 {font-size:1rem;overflow-wrap:anywhere;}
.sigil-link-repair-dialog footer {justify-content:flex-end;border-top:1px solid var(--lr-line);}
.sigil-link-repair-dialog footer:empty {display:none;}
.sigil-link-repair-dialog [data-repair-action=apply],.sigil-link-repair-dialog [data-repair-action=next] {background:var(--lr-accent);color:var(--lr-on-accent);font-weight:650;border-color:transparent;}
.sigil-link-repair-content {min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px 16px;display:grid;align-content:start;gap:10px;}
.sigil-link-repair-content [data-repair-required] {color:var(--lr-muted);overflow-wrap:anywhere;}
.sigil-link-repair-list,.sigil-link-repair-dialog [data-repair-sources] ul {padding:0;list-style:none;}
.sigil-link-repair-list {display:grid;gap:6px;}
.sigil-link-repair-dialog .sigil-link-repair-choice {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:center;text-align:start;width:100%;padding:8px 10px;}
.sigil-link-repair-choice:hover {border-color:var(--lr-accent);}
.sigil-link-repair-choice strong,.sigil-link-repair-choice small {min-width:0;overflow-wrap:anywhere;}
.sigil-link-repair-choice small {grid-column:1/-1;color:var(--lr-muted);font-size:.86rem;}
.sigil-link-repair-choice span:not([class]) {color:var(--lr-muted);font-size:.83rem;}
.sigil-link-repair-dialog button.sigil-link-repair-original {display:grid;gap:3px;text-align:start;background:var(--lr-fill);overflow-wrap:anywhere;}
.sigil-link-repair-original small {color:var(--lr-muted);}
.sigil-link-repair-dialog [data-repair-sources] {border-block:1px solid var(--lr-line);}
.sigil-link-repair-dialog summary {padding:11px 0;cursor:pointer;overflow-wrap:anywhere;}
.sigil-link-repair-dialog [data-repair-sources] ul {display:grid;gap:6px;max-height:25dvh;overflow:auto;padding:0 4px 8px;}
.sigil-link-repair-dialog [data-repair-sources] li {display:grid;overflow-wrap:anywhere;}
.sigil-link-repair-dialog [data-repair-sources] small {color:var(--lr-muted);}
.sigil-link-repair-dialog label {display:grid;gap:4px;}
.sigil-link-repair-dialog input {width:100%;font-size:1rem;background:var(--lr-surface);border:1px solid var(--lr-line);border-radius:7px;padding:6px 9px;}
.sigil-link-repair-dialog [data-repair-preview] {display:grid;gap:4px;background:var(--lr-fill);border-inline-start:3px solid var(--lr-accent);border-radius:5px;padding:12px;overflow-wrap:anywhere;}
.sigil-link-repair-dialog [data-repair-preview] small {color:var(--lr-muted);}
.sigil-link-repair-dialog [data-repair-destination-preview] {min-width:0;border-block:1px solid var(--lr-line);}
.sigil-link-repair-preview-controls {display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin-block-end:8px;}
.sigil-link-repair-preview-controls label {flex:1 1 8rem;font-size:.88rem;}
.sigil-link-repair-preview-controls select {inline-size:100%;padding:6px 9px;border:1px solid var(--lr-line);border-radius:7px;background:var(--lr-surface);}
.sigil-link-repair-preview-canvas {height:clamp(172px,33dvh,306px);min-width:0;border:1px solid var(--lr-line);border-radius:6px;overflow:hidden;background:var(--lr-fill);margin-block-end:8px;}
.sigil-link-repair-preview-canvas:empty {display:none;}
.sigil-link-repair-dialog [data-repair-destination-preview]>p {margin-block:8px;color:var(--lr-muted);}
.sigil-link-repair-dialog mark {background:#fff0ad;color:#332800;}
.sigil-link-repair-dialog [hidden] {display:none;}
@media(max-width:480px){.sigil-link-repair-dialog header,.sigil-link-repair-dialog footer,.sigil-link-repair-content{padding-inline:10px;}.sigil-link-repair-dialog footer{flex-wrap:wrap;}}
`

const pageSize = 24
type Stage = 'groups' | 'targets' | 'preview' | 'done'

export function openLinkRepairDialog(opts: LinkRepairDialogOptions): { close(): void } {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-link-repair-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  dialog.setAttribute('role', 'dialog')
  const style = doc.createElement('style')
  style.textContent = styles
  const head = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-link-repair-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div')
  body.className = 'sigil-link-repair-content'
  const heading = doc.createElement('h3')
  heading.tabIndex = -1
  const required = doc.createElement('p')
  required.dataset.repairRequired = ''
  const detail = doc.createElement('details')
  detail.dataset.repairSources = ''
  const summary = doc.createElement('summary')
  const sourceList = doc.createElement('ul')
  const searchLabel = doc.createElement('label')
  const searchText = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.dataset.repairSearch = ''
  searchLabel.append(searchText, search)
  const list = doc.createElement('ul')
  list.className = 'sigil-link-repair-list'
  const preview = doc.createElement('div')
  preview.dataset.repairPreview = ''
  const destinationPreview = opts.canvasFrame
    ? createLinkRepairDestinationPreview(opts.canvasFrame, engine, i18n, opts.getDevice)
    : undefined
  const empty = doc.createElement('p')
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const foot = doc.createElement('footer')
  let snapshot = inspectLinkRepairs(engine.getTree(), opts.richText)
  let group: LinkRepairGroup | undefined
  let target: LinkRepairTarget | undefined
  let original: LinkRepairTarget | undefined
  let choices: readonly LinkRepairTarget[] = []
  let stage: Stage = 'groups'
  let limit = pageSize
  let sourceLimit = pageSize
  let groupLimit = pageSize
  let groupQuery = opts.initialGroupQuery ?? ''
  search.value = groupQuery
  type Source = LinkRepairGroup['sources'][number]
  let sourceKeys = new WeakMap<Source, string>()
  let issue: 'stale' | 'unavailable' | 'undone' | undefined
  let undoTree: ComponentNode | undefined
  let undoEntry: number | undefined
  let closed = false
  let composing = false
  let working = false
  let scheduled = false
  const history = engine as Partial<HistoryEngine>
  function t(key: keyof typeof copy, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'link_repair.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, k: string) =>
      Object.hasOwn(values, k) ? String(values[k]) : token,
    )
  }
  function countText(n: number) {
    return n === 1 ? t('single') : t('count', { n })
  }
  function deviceNames(devices: typeof pageDevices) {
    return devices.map((device) => deviceLabel(device, i18n)).join(t('separator'))
  }
  function affected(devices: typeof pageDevices | undefined) {
    return devices?.length ? t('affected', { devices: deviceNames(devices) }) : ''
  }
  function button(key: keyof typeof copy, fn: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.dataset.repairAction = key
    el.textContent = t(key)
    el.addEventListener('click', () => {
      if (!closed && !el.disabled) fn()
    })
    return el
  }
  const closeButton = button('close', () => finish('done'))
  head.append(title, closeButton)
  const showOriginal = button('showOriginal', () => {
    if (!original) return
    target = original
    changeStage('preview')
    heading.focus()
  })
  showOriginal.className = 'sigil-link-repair-original'
  const originalAction = doc.createElement('strong')
  const originalLabel = doc.createElement('small')
  showOriginal.replaceChildren(originalAction, originalLabel)
  const moreSources = button('more', () => {
    const next = sourceLimit
    sourceLimit += pageSize
    showSources()
    const entry = sourceList.children[next] as HTMLElement | undefined
    entry?.focus()
  })
  detail.append(summary, sourceList, moreSources)
  const more = button('more', () => {
    const next = limit
    limit += pageSize
    showList()
    list.children[next]?.querySelector('button')?.focus()
  })
  body.append(
    heading,
    required,
    detail,
    showOriginal,
    searchLabel,
    preview,
    list,
    empty,
    more,
    message,
  )
  if (destinationPreview) preview.after(destinationPreview.el)
  dialog.append(style, head, body, foot)
  mount.append(dialog)
  const editable = () =>
    !closed &&
    dialog.open &&
    mount.isConnected &&
    !mount.closest('[inert],[hidden],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]')
  const canUndo = () =>
    !!undoTree &&
    engine.getTree() === undoTree &&
    engine.canUndo() &&
    undoEntry !== undefined &&
    history.getHistory?.().currentId === undoEntry
  function showSources() {
    sourceList.replaceChildren()
    const sources = group?.sources ?? []
    summary.textContent = t('sources', { count: countText(sources.length) })
    for (const source of sources.slice(0, sourceLimit)) {
      const row = doc.createElement('li')
      row.tabIndex = -1
      const name = doc.createElement('strong')
      name.textContent = source.label || t('unnamed')
      const context = doc.createElement('small')
      context.textContent = [
        source.context,
        source.href,
        affected(source.unavailableOn),
        source.locked ? t('locked') : '',
      ]
        .filter(Boolean)
        .join(' · ')
      row.append(name, context)
      sourceList.append(row)
    }
    moreSources.textContent = t('more')
    moreSources.hidden = sources.length <= sourceLimit
  }
  function choice(
    label: string,
    note: string,
    badge: string,
    terms: string[],
    select: () => void,
    status = '',
  ) {
    const row = doc.createElement('li'),
      control = doc.createElement('button')
    control.type = 'button'
    control.className = 'sigil-link-repair-choice'
    const primary = doc.createElement('strong')
    const secondary = doc.createElement('small')
    const tag = doc.createElement('span')
    highlightSearchText(primary, searchExcerpt(label, terms), terms)
    if (status) highlightSearchText(secondary, status + (note ? ' · ' : ''), terms)
    highlightSearchText(secondary, searchExcerpt(note, terms), terms)
    secondary.hidden = !note && !status
    tag.textContent = badge
    control.append(primary, tag, secondary)
    control.addEventListener('click', () => {
      if (!closed && control.isConnected) select()
    })
    row.append(control)
    list.append(row)
    return control
  }
  function sourceKey(source: Source, fragment: string): string {
    const previous = sourceKeys.get(source)
    if (previous !== undefined) return previous
    const link = snapshot.sourceLink(source.id)
    const key = normalizeSearchText(
      [
        fragment,
        source.label,
        source.context,
        affected(source.unavailableOn),
        link && pageLinkSearchKey(link, i18n),
      ].join(' '),
    )
    sourceKeys.set(source, key)
    return key
  }

  function showList() {
    list.replaceChildren()
    let total = 0
    if (stage === 'groups') {
      const terms = normalizeSearchText(groupQuery).split(' ').filter(Boolean)
      for (const item of snapshot.groups) {
        const fragment = '#' + item.fragment
        const source = terms.length
          ? item.sources.find((candidate) => {
              const key = sourceKey(candidate, fragment)
              return terms.every((term) => key.includes(term))
            })
          : undefined
        if (terms.length && !source) continue
        total++
        if (total > limit) continue
        const unavailable = affected(
          pageDevices.filter((device) =>
            item.sources.some((s) => s.unavailableOn?.includes(device)),
          ),
        )
        const names = source
          ? [source.label, source.context].filter(Boolean).join(' · ')
          : item.sources
              .slice(0, 2)
              .map((s) => s.label || t('unnamed'))
              .join(' · ')
        choice(
          fragment,
          names,
          countText(item.sources.length),
          terms,
          () => chooseGroup(item),
          unavailable,
        ).dataset.repairFragment = item.fragment
      }
      empty.textContent = t(terms.length && snapshot.groups.length ? 'noGroups' : 'empty')
    } else if (stage === 'targets') {
      const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
      const hits = terms.length
        ? choices.filter((item) => {
            const text = normalizeSearchText(
              [item.label, item.context, item.mode === 'assign' ? '' : '#' + item.anchor].join(' '),
            )
            return terms.every((term) => text.includes(term))
          })
        : choices
      total = hits.length
      for (const item of hits.slice(0, limit)) {
        const existing = item.mode === 'retarget'
        const context = [item.context, item.mode === 'assign' ? '' : '#' + item.anchor]
          .filter(Boolean)
          .join(' · ')
        choice(item.label, context, existing ? '' : t('newAnchor'), terms, () => {
          target = item
          changeStage('preview')
          heading.focus()
        }).dataset.repairTarget = item.id
      }
      empty.textContent = t(terms.length && choices.length ? 'noMatches' : 'noTargets')
    }
    const browsing = stage === 'groups' || stage === 'targets'
    empty.hidden = !browsing || total > 0 || (stage === 'targets' && !!original && !choices.length)
    list.hidden = !browsing || !total
    more.hidden = !browsing || total <= limit
    more.textContent = t('more') + ' (' + Math.min(limit, total) + '/' + total + ')'
  }
  function chooseGroup(next: LinkRepairGroup, keepQuery = false) {
    if (stage === 'groups') groupLimit = limit
    group = next
    target = undefined
    original = engine.updateDeviceVisibility ? snapshot.originalFor(next) : undefined
    choices = snapshot.targetsFor(next)
    if (!keepQuery) search.value = ''
    changeStage('targets')
    ;(original ? showOriginal : search).focus()
  }
  function showGroups(restored?: string, undone = false) {
    snapshot = inspectLinkRepairs(engine.getTree(), opts.richText)
    group = undefined
    target = undefined
    original = undefined
    choices = []
    search.value = groupQuery
    changeStage('groups', undone ? 'undone' : undefined)
    const row =
      restored &&
      [...list.querySelectorAll<HTMLElement>('[data-repair-fragment]')].find(
        (el) => el.dataset.repairFragment === restored,
      )
    ;(row || (groupQuery.trim() ? search : list.querySelector('button')) || closeButton).focus()
  }
  function changeStage(next: Stage, notice?: typeof issue) {
    stage = next
    issue = notice
    limit = next === 'groups' ? groupLimit : pageSize
    sourceLimit = pageSize
    detail.open = false
    body.scrollTop = 0
    render()
  }
  function refresh() {
    const fragment = group?.fragment
    snapshot = inspectLinkRepairs(engine.getTree(), opts.richText)
    const fresh = snapshot.groups.find((item) => item.fragment === fragment)
    if (fresh) chooseGroup(fresh, true)
    else showGroups()
  }
  function apply() {
    if (stage !== 'preview' || issue || !group || !target || !editable() || working) return
    const before = history.checkpointHistory?.()
    working = true
    let result: ReturnType<typeof applyLinkRepair>
    try {
      result = applyLinkRepair(engine, group, target, {
        richText: opts.richText,
        canApply: editable,
      })
    } finally {
      working = false
    }
    if (closed) return
    if (result !== 'applied') {
      issue = result
      render()
      foot.querySelector<HTMLElement>('[data-repair-action=refresh]')?.focus()
      return
    }
    const state = history.getHistory?.()
    const index = state?.entries.findIndex((entry) => entry.id === state.currentId) ?? -1
    undoTree = engine.getTree()
    undoEntry =
      before !== undefined && index > 0 && state?.entries[index - 1]?.id === before
        ? state.currentId
        : undefined
    changeStage('done')
    heading.focus()
  }
  function undo() {
    if (stage !== 'done' || !editable() || !canUndo() || working) return
    const restored = group?.fragment
    undoTree = undefined
    undoEntry = undefined
    working = true
    try {
      engine.undo()
    } finally {
      working = false
    }
    if (!closed) showGroups(restored, true)
  }
  function render() {
    title.textContent = t('title')
    closeButton.textContent = t('close')
    heading.textContent =
      stage === 'groups'
        ? t('groups')
        : stage === 'done'
          ? t('repaired')
          : t(stage === 'preview' ? 'preview' : original ? 'strategy' : 'choose') +
            ' · #' +
            group!.fragment
    detail.hidden = !group || stage === 'done'
    if (!detail.hidden) showSources()
    required.hidden = group?.reason !== 'hidden' || detail.hidden
    if (!required.hidden) {
      const devices = pageDevices.filter((device) =>
        group!.sources.some((source) => source.devices.includes(device)),
      )
      required.textContent = t('required', { devices: deviceNames(devices) })
    }
    showOriginal.hidden = stage !== 'targets' || original?.mode !== 'show-original'
    if (original?.mode === 'show-original') {
      originalAction.textContent = t('showOriginal', { devices: deviceNames(original.showOn) })
      originalLabel.textContent = [original.label, '#' + original.anchor]
        .filter(Boolean)
        .join(' · ')
    }
    searchLabel.hidden =
      stage === 'targets'
        ? !!original && !choices.length
        : !(stage === 'groups' && (snapshot.groups.length > 1 || !!groupQuery))
    search.toggleAttribute('data-repair-group-search', stage === 'groups')
    searchText.textContent = t(stage === 'groups' ? 'groupSearch' : 'search')
    search.placeholder = t(stage === 'groups' ? 'groupPlaceholder' : 'placeholder')
    preview.hidden = !target || (stage !== 'preview' && stage !== 'done')
    if (!preview.hidden && group && target) {
      const name = doc.createElement('strong'),
        info = doc.createElement('small'),
        description = doc.createElement('p')
      const values = {
        anchor: '#' + target.anchor,
        old: '#' + group.fragment,
        count: countText(group.sources.length),
        devices: target.mode === 'show-original' ? deviceNames(target.showOn) : '',
      }
      name.textContent = target.label
      info.textContent = [
        target.context,
        t(
          target.mode === 'show-original'
            ? 'visibility'
            : target.mode === 'retarget'
              ? 'retarget'
              : 'assign',
          values,
        ),
      ]
        .filter(Boolean)
        .join(' · ')
      description.textContent = t(
        target.mode === 'show-original'
          ? stage === 'done'
            ? 'shown'
            : 'showDetail'
          : target.mode === 'assign'
            ? stage === 'done'
              ? 'assigned'
              : 'assignDetail'
            : target.mode === 'create-and-retarget'
              ? stage === 'done'
                ? 'createdAndRetargeted'
                : 'createAndRetarget'
              : stage === 'done'
                ? 'retargeted'
                : 'retargetDetail',
        values,
      )
      preview.replaceChildren(name, info, description)
    }
    destinationPreview?.show(
      stage === 'preview' ? target : undefined,
      group &&
        pageDevices.filter((device) =>
          group!.sources.some((source) => source.unavailableOn?.includes(device)),
        ),
    )
    showList()
    message.hidden = !issue
    message.textContent = issue ? t(issue) : ''
    foot.replaceChildren()
    if (stage === 'targets') foot.append(button('back', () => showGroups(group?.fragment)))
    if (stage === 'preview') {
      foot.append(
        button('back', () => {
          const returningToOriginal = target?.mode === 'show-original'
          target = undefined
          changeStage('targets')
          ;(returningToOriginal ? showOriginal : search).focus()
        }),
      )
      if (issue) foot.append(button('refresh', refresh))
      else foot.append(button('apply', apply))
    }
    if (stage === 'done') {
      const revert = button('undo', undo)
      revert.disabled = !canUndo()
      foot.append(
        revert,
        button('next', () => showGroups()),
      )
    }
  }
  function applySearch() {
    if (stage === 'groups') {
      groupQuery = search.value
      groupLimit = pageSize
    }
    limit = pageSize
    showList()
  }
  search.addEventListener('input', applySearch)
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      finish('done')
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || composing || event.keyCode === 229 || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (doc.activeElement === search && search.value) {
        search.value = ''
        applySearch()
        return
      }
      finish('done')
      return
    }
    const active = doc.activeElement
    if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:enabled,input:enabled,select:enabled,summary,[tabindex="0"]',
        ),
      ].filter(
        (el) =>
          !el.closest('[hidden],[inert]') &&
          (!el.closest('details:not([open])') || el === el.closest('details')?.firstElementChild),
      )
      if (event.shiftKey && active === stops[0]) {
        event.preventDefault()
        stops.at(-1)?.focus()
      } else if (!event.shiftKey && active === stops.at(-1)) {
        event.preventDefault()
        stops[0]?.focus()
      }
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (active !== search && !list.contains(active)) return
    if (active === search && event.key !== 'ArrowDown') return
    const rows = [...list.querySelectorAll('button')]
    if (!rows.length) return
    const at = rows.indexOf(active as HTMLButtonElement)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? rows.length - 1
          : Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))
    event.preventDefault()
    rows[next]?.focus()
  })
  function finish(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    destinationPreview?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('close', () => finish('done'))
  const unsub = engine.subscribe((ev) => {
    if (working || closed || ev.type === 'selection') return
    if (ev.type === 'tree' || ev.type === 'patch') destinationPreview?.refresh()
    if (stage === 'done') {
      const revert = foot.querySelector<HTMLButtonElement>('[data-repair-action=undo]')
      if (revert) revert.disabled = !canUndo()
    } else if (stage === 'groups' && ev.type !== 'history' && !scheduled) {
      scheduled = true
      queueMicrotask(() => {
        scheduled = false
        if (closed || stage !== 'groups') return
        const active = doc.activeElement as HTMLElement | null
        const focused = active?.dataset.repairFragment
        snapshot = inspectLinkRepairs(engine.getTree(), opts.richText)
        searchLabel.hidden = snapshot.groups.length <= 1 && !groupQuery
        showList()
        if (focused)
          (
            [...list.querySelectorAll<HTMLElement>('[data-repair-fragment]')].find(
              (el) => el.dataset.repairFragment === focused,
            ) ?? heading
          ).focus({ preventScroll: true })
      })
    }
  })
  const unsubLocale = subscribeLocale(i18n, () => {
    const active = doc.activeElement as HTMLElement | null
    sourceKeys = new WeakMap()
    render()
    if (active && !active.isConnected) {
      const replacement = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
        (el) =>
          !el.disabled &&
          !el.closest('[hidden]') &&
          (active.dataset.repairFragment
            ? el.dataset.repairFragment === active.dataset.repairFragment
            : active.dataset.repairTarget
              ? el.dataset.repairTarget === active.dataset.repairTarget
              : el.dataset.repairAction === active.dataset.repairAction),
      )
      ;(replacement ?? heading).focus({ preventScroll: true })
    }
  })
  render()
  dialog.showModal()
  ;((groupQuery.trim() ? search : list.querySelector('button')) ?? closeButton).focus()
  return { close: () => finish('dismiss') }
}
