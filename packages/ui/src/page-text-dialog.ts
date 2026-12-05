import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { findComponentPath, hasDocumentChildren, documentTag } from './component-path.js'
import { subscribeLocale } from './i18n.js'
import { describeLayerScope } from './layer-scope-name.js'
import { projectPageTextChanges, type PageTextChange } from './page-text-projection.js'
import {
  replaceAll,
  replaceOne,
  replaceSelected,
  searchPageText,
  type PageTextMatch,
} from './page-text-search.js'

const pageSize = 30
const captions = {
  title: ['尋找與取代', 'Find and replace'],
  query: ['尋找文字', 'Find text'],
  replacement: ['取代為', 'Replace with'],
  scope: ['搜尋範圍', 'Search scope'],
  scope_page: ['整個頁面', 'Entire page'],
  scope_unavailable: ['原範圍已失效', 'Previous scope unavailable'],
  scope_reset: [
    '原搜尋範圍已失效，可改選整個頁面。',
    'The previous search scope is unavailable. Choose Entire page to continue.',
  ],
  match_case: ['區分大小寫', 'Match case'],
  list: ['搜尋結果', 'Search results'],
  count: ['找到 {count} 處', 'Matches ({count})'],
  locked_count: ['已鎖定 {count} 處', 'Locked ({count})'],
  locked: ['已鎖定', 'Locked'],
  empty: ['找不到相符文字', 'No matches'],
  prompt: ['輸入要尋找的文字', 'Enter text to find'],
  previous: ['上一批結果', 'Previous results'],
  next: ['下一批結果', 'Next results'],
  review: ['取代預覽', 'Replacement preview'],
  before: ['原文', 'Original'],
  after: ['取代後', 'After replacement'],
  blank: ['空白', 'Empty text'],
  previous_changes: ['上一批修改', 'Previous changes'],
  next_changes: ['下一批修改', 'Next changes'],
  review_range: ['第 {range} 處，共 {count} 處', 'Changes {range} of {count}'],
  reveal: ['跳到畫布', 'Show on canvas'],
  edit: ['在畫布編輯', 'Edit on canvas'],
  edit_unavailable: ['無法在畫布編輯這一處', 'This match could not be edited on the canvas'],
  last_editable: ['後面沒有可在畫布編輯的結果', 'No more editable matches after this one'],
  replace_one: ['取代一處', 'Replace one'],
  replace_all: ['全部取代', 'Replace all'],
  pick_matches: ['勾選多處', 'Select matches'],
  finish_picking: ['結束勾選', 'Exit selection'],
  pick_keys: [
    '按空白鍵勾選或取消目前這一處。',
    'Press Space to select or clear the current match.',
  ],
  picked_count: ['已勾選 {count} 處', 'Selected ({count})'],
  dropped_count: ['已取消 {count} 處已變更的勾選', 'Cleared changed selections ({count})'],
  replace_picked: ['取代所選', 'Replace selected'],
  confirm_picked: ['確認取代所選 {count} 處', 'Confirm selected replacements ({count})'],
  confirm_delete_picked: ['確認刪除所選 {count} 處', 'Confirm selected deletions ({count})'],
  confirm_replace: ['確認取代 {count} 處', 'Confirm {count} replacements'],
  confirm_delete: ['確認刪除 {count} 處', 'Confirm {count} deletions'],
  replaced: ['已取代 {count} 處', 'Replaced ({count})'],
  deleted: ['已刪除 {count} 處', 'Deleted ({count})'],
  back: ['返回', 'Back'],
  cancel: ['取消', 'Cancel'],
} as const

const styles = `
.sigil-page-text-dialog {
  color-scheme: light;
  --find-bg: var(--sigil-color-surface, #fff); --find-text: var(--sigil-color-text, #172033);
  --find-muted: var(--sigil-color-muted, #475569); --find-border: var(--sigil-color-border, #cbd5e1);
  --find-tint: var(--sigil-color-accent-soft, #eef2ff); --find-accent: var(--sigil-color-accent, #4f46e5);
  --find-on-accent: #fff; --find-mark: #fff0af; --find-mark-text: #4b3500;
  --find-del: #fde7e7; --find-del-text: #7d2530; --find-ins: #def4e7; --find-ins-text: #17533a;
  width: min(36rem, calc(100% - 24px)); max-width: 100%; box-sizing: border-box;
  max-height: calc(100dvh - 24px); padding: 0; overflow: auto;
  color: var(--find-text); background: var(--find-bg); border: 1px solid var(--find-border);
  border-radius: var(--sigil-radius-md, 10px); box-shadow: 0 16px 56px #0f172a35;
  font: 14px/1.4 var(--sigil-font-sans, system-ui, sans-serif);
}
.sigil-page-text-dialog.sigil-theme-dark {
  color-scheme: dark;
  --find-bg: var(--sigil-color-surface, #1e293b); --find-text: var(--sigil-color-text, #f1f5f9);
  --find-muted: var(--sigil-color-muted, #b6c2d3); --find-border: var(--sigil-color-border-strong, #596980);
  --find-tint: var(--sigil-color-accent-soft, #343557); --find-accent: var(--sigil-color-accent, #a5b4fc);
  --find-on-accent: #111827; --find-mark: #675227; --find-mark-text: #fff5c2;
  --find-del: #632f39; --find-del-text: #ffdde3; --find-ins: #244c3d; --find-ins-text: #d1fae5;
}
.sigil-page-text-dialog::backdrop { background: #0f172a70; }
.sigil-page-text-panel { display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; max-height: calc(100dvh - 26px); padding: 16px; overflow-y: auto; }
.sigil-page-text-dialog [hidden] { display: none; }
.sigil-page-text-head, .sigil-page-text-summary, .sigil-page-text-pages, .sigil-page-text-actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: none;
}
.sigil-page-text-head, .sigil-page-text-summary, .sigil-page-text-pages { justify-content: space-between; }
.sigil-page-text-head h2 { margin: 0; font-size: 1.125rem; line-height: 1.25; }
.sigil-page-text-fields { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
.sigil-page-text-fields label { display: grid; gap: 4px; min-width: 0; font-weight: 600; }
.sigil-page-text-dialog :is(button, select, input:not([type=checkbox])) {
  box-sizing: border-box; border: 1px solid var(--find-border); border-radius: 6px;
  background: var(--find-bg); color: inherit; font: inherit; min-height: 34px; padding: 5px 9px;
}
.sigil-page-text-dialog :is(button, input:not([type=checkbox])) { appearance: none; }
.sigil-page-text-dialog :is(select, input:not([type=checkbox])) { min-width: 0; width: 100%; font-weight: 400; }
.sigil-page-text-fields .sigil-page-text-scope { grid-column: 1 / -1; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 10px; }
.sigil-page-text-case { display: inline-flex; align-items: center; gap: 6px; }
.sigil-page-text-case input { accent-color: var(--find-accent); margin: 0; }
.sigil-page-text-status { color: var(--find-muted); overflow-wrap: anywhere; }
.sigil-page-text-dialog button { cursor: pointer; }
.sigil-page-text-dialog button:not(:disabled):hover { background: var(--find-tint); }
.sigil-page-text-dialog :is(button, input, select, .sigil-page-text-list):focus-visible { outline: 2px solid var(--sigil-color-focus, var(--find-accent)); outline-offset: 1px; }
.sigil-page-text-dialog button:disabled { opacity: .55; cursor: default; }
.sigil-page-text-list { min-height: 64px; max-height: min(36dvh, 20rem); overflow: auto; overscroll-behavior: contain; border: 1px solid var(--find-border); border-radius: 6px; }
.sigil-page-text-row { box-sizing: border-box; display: grid; gap: 2px; padding: 6px 10px; border-inline-start: 3px solid transparent; overflow-wrap: anywhere; cursor: pointer; }
.sigil-page-text-row + .sigil-page-text-row { border-top: 1px solid var(--find-border); }
.sigil-page-text-row[aria-selected=true] { background: var(--find-tint); border-inline-start-color: var(--find-accent); }
.sigil-page-text-list[aria-multiselectable=true] .sigil-page-text-row { grid-template-columns: 1.1rem minmax(0,1fr); gap: 2px 8px; }
.sigil-page-text-list[aria-multiselectable=true] .sigil-page-text-row[data-active] { border-inline-start-color: var(--find-accent); }
.sigil-page-text-list[aria-multiselectable=true] .sigil-page-text-row[aria-disabled=true] { cursor: default; }
.sigil-page-text-check { box-sizing: border-box; grid-row: span 2; inline-size: 1rem; block-size: 1rem; margin-block-start: 2px; display: grid; place-items:center; border: 1px solid var(--find-muted); border-radius: 3px; }
.sigil-page-text-row[aria-disabled=true] .sigil-page-text-check { opacity: .5; }
.sigil-page-text-row[aria-selected=true] .sigil-page-text-check { background: var(--find-accent); border-color: var(--find-accent); }
.sigil-page-text-row[aria-selected=true] .sigil-page-text-check::after { content: ''; width: .33rem; height: .56rem; border: solid var(--find-on-accent); border-width: 0 2px 2px 0; transform: rotate(45deg); margin-top: -2px; }
.sigil-page-text-dialog button[data-find-action=pick][aria-pressed=true] { background: var(--find-tint); border-color: var(--find-accent); }
.sigil-page-text-name { font-weight: 600; }
.sigil-page-text-locked { margin-inline-start: 8px; font-size: .875em; font-weight: 400; color: var(--find-muted); }
.sigil-page-text-context { color: var(--find-muted); white-space: pre-wrap; }
.sigil-page-text-context mark { color: var(--find-mark-text); background: var(--find-mark); border-radius: 2px; font-weight: 700; }
.sigil-page-text-review { margin: 0; padding: 0; list-style: none; }
.sigil-page-text-change { display: grid; gap: 6px; padding: 9px 10px; overflow-wrap: anywhere; }
.sigil-page-text-change + .sigil-page-text-change { border-top: 1px solid var(--find-border); }
.sigil-page-text-comparison { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 6px 14px; }
.sigil-page-text-review-label { display: block; margin-block-end: 2px; color: var(--find-muted); font-size: .8rem; font-weight: 600; }
.sigil-page-text-comparison :is(del, ins) { border-radius: 2px; }
.sigil-page-text-comparison del { color: var(--find-del-text); background: var(--find-del); }
.sigil-page-text-comparison ins { color: var(--find-ins-text); background: var(--find-ins); text-decoration: none; font-weight: 700; }
.sigil-page-text-actions { justify-content: flex-end; }
.sigil-page-text-actions kbd { margin-inline-start: 5px; color: var(--find-muted); font: .85em/1 var(--sigil-font-mono, monospace); }
.sigil-page-text-dialog button.sigil-page-text-primary:not(:disabled) { background: var(--find-accent); color: var(--find-on-accent); border-color: var(--find-accent); }
@media(max-width: 480px) {
  .sigil-page-text-panel { padding: 12px; gap: 8px; }
  .sigil-page-text-fields { grid-template-columns: minmax(0,1fr); gap: 6px; }
  .sigil-page-text-fields label, .sigil-page-text-fields .sigil-page-text-scope { grid-template-columns: 6.5em minmax(0,1fr); align-items: center; gap: 4px; }
  .sigil-page-text-actions { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); }
  .sigil-page-text-actions:has([data-find-action=confirm]:not([hidden])) { grid-template-columns: minmax(0,1fr) minmax(0,1.45fr); }
  .sigil-page-text-actions:not(.sigil-page-text-actions--edit) [data-find-action=reveal] { grid-column: 1 / -1; }
  .sigil-page-text-actions [data-find-action=replace_picked] { grid-column: 1 / -1; }
  .sigil-page-text-status { font-size: .9em; }
  .sigil-page-text-comparison { grid-template-columns: minmax(0,1fr); }
}
@media(max-width: 480px), (pointer: coarse) {
  .sigil-page-text-actions kbd { display: none; }
  .sigil-page-text-dialog :is(button, select, input:not([type=checkbox])), .sigil-page-text-case, .sigil-page-text-row { min-height: 44px; }
}
`

/** Captures one occurrence and the search fields while the author edits on the canvas. */
export interface PageTextResumePoint {
  query: string
  replacement: string
  matchCase: boolean
  scope?: { rootId: string; sourceId: string; containerId?: string }
  match: Pick<PageTextMatch, 'nodeId' | 'content' | 'start' | 'end'>
  index: number
  nextNodeId?: string
  editedNodeId?: string
  reachedEnd?: boolean
}

export type ReturnToPageTextResults = ((editedNodeId?: string) => void) & {
  next?(editedNodeId: string, offset?: number): void
}

function matchIndexAtNode(root: ComponentNode, matches: PageTextMatch[], id: string) {
  let index = 0
  function visit(node: ComponentNode): boolean {
    if (node.id === id) return true
    while (matches[index]?.nodeId === node.id) index++
    return node.children?.some(visit) ?? false
  }
  return visit(root) ? index : undefined
}

function resumePointFor(
  fields: Pick<PageTextResumePoint, 'query' | 'replacement' | 'matchCase' | 'scope'>,
  matches: PageTextMatch[],
  index: number,
): PageTextResumePoint {
  const { nodeId, content, start, end } = matches[index]!
  let next = index + 1
  while (matches[next]?.nodeId === nodeId) next++
  return {
    ...fields,
    match: { nodeId, content, start, end },
    index,
    nextNodeId: matches[next]?.nodeId,
  }
}

function resumeCallback(
  session: {
    engine: Engine
    rootId: string
    readOptions: Pick<PageTextDialogOptions, 'device' | 'richText'>
    onResume: NonNullable<PageTextDialogOptions['onResume']>
    onEditMatch: NonNullable<PageTextDialogOptions['onEditMatch']>
    canEditMatch?: PageTextDialogOptions['canEditMatch']
  },
  point: PageTextResumePoint,
): ReturnToPageTextResults {
  const { engine, rootId, readOptions, onResume, onEditMatch, canEditMatch } = session
  const back: ReturnToPageTextResults = (editedNodeId) => onResume({ ...point, editedNodeId })
  back.next = (editedNodeId, offset) => {
    const root = engine.getTree()
    if (offset === undefined || root.id !== rootId || engine.getSelection() !== editedNodeId) {
      back(editedNodeId)
      return
    }
    const { query, replacement, matchCase, scope } = point
    const matches = searchPageText(root, query, {
      ...readOptions,
      matchCase,
      scopeId: scope?.containerId,
    })
    const from = matchIndexAtNode(root, matches, editedNodeId)
    if (from === undefined) {
      back(editedNodeId)
      return
    }
    for (let index = from; index < matches.length; index++) {
      const match = matches[index]!
      if ((match.nodeId === editedNodeId && match.start < offset) || match.locked) continue
      const editable = canEditMatch?.(match) ?? true
      if (engine.getTree() !== root || engine.getSelection() !== editedNodeId) {
        back(editedNodeId)
        return
      }
      if (!editable) continue
      const next = resumePointFor({ query, replacement, matchCase, scope }, matches, index)
      if (!onEditMatch(match, resumeCallback(session, next))) back(editedNodeId)
      return
    }
    onResume({ ...point, editedNodeId, reachedEnd: true })
  }
  return back
}

function resumeIndex(root: ComponentNode, matches: PageTextMatch[], point: PageTextResumePoint) {
  if (!matches.length) return -1
  const nodeId = point.editedNodeId ?? point.match.nodeId
  let index = matches.findIndex((entry) => entry.nodeId === nodeId)
  if (index >= 0 && nodeId === point.match.nodeId) {
    const { content, start } = point.match
    const current = matches[index]!.content
    let offset = start
    if (!current.startsWith(content.slice(0, start)) && current.endsWith(content.slice(start)))
      offset += current.length - content.length
    while (matches[index]?.nodeId === nodeId && matches[index]!.start < offset) index++
  } else if (index < 0) {
    // The component may still exist after its final occurrence is removed.
    index = matchIndexAtNode(root, matches, nodeId) ?? -1
    if (index < 0) {
      index = point.nextNodeId
        ? matches.findIndex((entry) => entry.nodeId === point.nextNodeId)
        : matches.length - 1
      if (index < 0) index = point.index
    }
  }
  return Math.min(index, matches.length - 1)
}

/** 設定搜尋範圍、上次使用的查詢，以及選定結果後的畫布定位。 */
export interface PageTextDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  device?: ResponsiveDevice
  trigger?: HTMLElement
  onClose?: () => void
  onReveal?: (nodeId: string) => void
  canEditMatch?: (match: PageTextMatch) => boolean
  /** Return true after focusing the range. When returning, pass the edited node ID if formatting split the text. */
  onEditMatch?: (match: PageTextMatch, backToResults?: ReturnToPageTextResults) => boolean
  /** Open the dialog again with the supplied resume point when the author returns. */
  onResume?: (point: PageTextResumePoint) => void
  resume?: PageTextResumePoint
  initialQuery?: string
  initialMatchCase?: boolean
  onQueryChange?: (query: string, matchCase: boolean) => void
}

export function openPageTextDialog(opts: PageTextDialogOptions): { close(): void } {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const previous = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const events = new AbortController()
  const { signal } = events
  function part<T extends HTMLElement>(element: T, name: string) {
    element.className = 'sigil-page-text-' + name
    return element
  }
  function t(key: keyof typeof captions, count?: number) {
    const name = 'page_text.' + key
    const translated = i18n?.t(name)
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const message =
      translated && translated !== name
        ? translated
        : captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]
    return count === undefined ? message : message.replaceAll('{count}', String(count))
  }
  const dialog = part(doc.createElement('dialog'), 'dialog')
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  dialog.classList.toggle(
    'sigil-theme-dark',
    !!(mount.closest('.sigil-theme-dark') || previous?.closest('.sigil-theme-dark')),
  )
  const style = doc.createElement('style')
  style.textContent = styles
  const panel = part(doc.createElement('div'), 'panel')
  const header = part(doc.createElement('div'), 'head')
  const title = doc.createElement('h2')
  title.id = 'sigil-page-text-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  header.append(title)
  function button(parent: HTMLElement, action: string, run: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.dataset.findAction = action
    control.addEventListener('click', run, { signal })
    parent.append(control)
    return control
  }
  const cancel = button(header, 'cancel', close)
  const fields = part(doc.createElement('div'), 'fields')
  function inputField(type: string) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = type
    label.append(caption, input)
    fields.append(label)
    return { input, caption }
  }
  const query = inputField('search')
  const replacement = inputField('text')
  query.input.value = opts.resume?.query ?? opts.initialQuery ?? ''
  replacement.input.value = opts.resume?.replacement ?? ''
  const scopeLabel = part(doc.createElement('label'), 'scope')
  const scopeCaption = doc.createElement('span')
  const scopeControl = doc.createElement('select')
  scopeLabel.append(scopeCaption, scopeControl)
  fields.append(scopeLabel)
  const scopeSource = opts.resume ? opts.resume.scope?.sourceId : engine.getSelection()
  const scopeRootId = opts.resume?.scope?.rootId ?? engine.getTree().id
  let scopeId = opts.resume?.scope?.containerId
  let scopeUnavailable = false
  let renderedScopeRoot: ComponentNode | undefined
  const summary = part(doc.createElement('div'), 'summary')
  const caseLabel = part(doc.createElement('label'), 'case')
  const matchCase = doc.createElement('input')
  matchCase.type = 'checkbox'
  matchCase.checked = opts.resume?.matchCase ?? !!opts.initialMatchCase
  const caseCaption = doc.createTextNode('')
  caseLabel.append(matchCase, caseCaption)
  const status = part(doc.createElement('span'), 'status')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  summary.append(caseLabel)
  const toggle = button(summary, 'pick', () => setPicking(!picking))
  summary.append(status)
  const list = part(doc.createElement('div'), 'list')
  list.id = title.id + '-results'
  toggle.setAttribute('aria-controls', list.id)
  list.setAttribute('role', 'listbox')
  list.tabIndex = 0
  const review = part(doc.createElement('ol'), 'list')
  review.classList.add('sigil-page-text-review')
  review.setAttribute('role', 'list')
  review.tabIndex = 0
  const pages = part(doc.createElement('div'), 'pages')
  const earlier = button(pages, 'previous', () => pageResults(-1))
  const range = doc.createElement('span')
  const later = button(pages, 'next', () => pageResults(1))
  pages.insertBefore(range, later)
  const actions = part(doc.createElement('div'), 'actions')
  const reveal = button(actions, 'reveal', showMatch)
  const edit = opts.onEditMatch ? button(actions, 'edit', editMatch) : undefined
  const editCaption = doc.createTextNode('')
  if (edit) {
    const shortcut = doc.createElement('kbd')
    shortcut.setAttribute('aria-hidden', 'true')
    shortcut.textContent = 'F2'
    edit.setAttribute('aria-keyshortcuts', 'F2')
    edit.append(editCaption, shortcut)
  }
  actions.classList.toggle('sigil-page-text-actions--edit', !!edit)
  const one = button(actions, 'replace_one', () => apply('one'))
  const all = button(actions, 'replace_all', () => arm('all'))
  const picked = button(actions, 'replace_picked', () => arm('selected'))
  picked.className = 'sigil-page-text-primary'
  one.className = 'sigil-page-text-primary'
  const back = button(actions, 'back', disarm)
  const confirm = button(actions, 'confirm', () => {
    if (armed) apply(armed)
  })
  confirm.className = 'sigil-page-text-primary'
  panel.append(header, fields, summary, list, review, pages, actions)
  dialog.append(style, panel)
  mount.append(dialog)

  let matches: PageTextMatch[] = []
  let index = -1
  let start = -1
  let locked = 0
  let changeable = 0
  const selected = new Set<PageTextMatch>()
  let picking = false
  let dropped = 0
  let armed: 'all' | 'selected' | undefined
  let changes: PageTextChange[] = []
  let reviewStart = 0
  let composing: HTMLElement | null = null
  let reported = 0
  let removed = false
  let pending = false
  let editing = false
  let closed = false
  let transferring = false
  let editUnavailable = false
  let reachedEnd = !!opts.resume?.reachedEnd
  let lastQuery = query.input.value
  let lastMatchCase = matchCase.checked
  function options() {
    return { matchCase: matchCase.checked, richText: opts.richText, device: opts.device, scopeId }
  }
  function renderScope(tree: ComponentNode, force = false) {
    if (!force && renderedScopeRoot === tree) return
    renderedScopeRoot = tree
    const samePage = tree.id === scopeRootId
    const sourcePath = samePage && scopeSource ? findComponentPath(tree, scopeSource) : []
    const scopePath =
      samePage && scopeId && !scopeUnavailable ? findComponentPath(tree, scopeId) : []
    if (scopeId && scopePath.length < 2) scopeUnavailable = true

    const labels = new Map<string, string>()
    const name = (node: ComponentNode, root: boolean) =>
      componentDisplayName(node, { root, i18n, richText: opts.richText })
    const pagePrefix = name(tree, true) + ' › '
    for (const path of [sourcePath, scopePath]) {
      for (let i = 1; i < path.length; i++) {
        const node = path[i]!
        if (!hasDocumentChildren(documentTag(node)) || isOpaqueComponent(node, opts)) break
        if (labels.has(node.id) || (!node.children?.length && node.id !== scopeId)) continue
        const { title } = describeLayerScope(path.slice(0, i + 1), name)
        labels.set(node.id, title.slice(pagePrefix.length))
      }
    }
    if (scopeId && !labels.has(scopeId)) scopeUnavailable = true
    const wholePage = doc.createElement('option')
    wholePage.textContent = t('scope_page')
    wholePage.value = ''
    const choices = doc.createDocumentFragment()
    choices.append(wholePage)
    for (const [id, label] of labels) {
      if (id === scopeId && scopeUnavailable) continue
      const option = doc.createElement('option')
      option.value = id
      option.textContent = label
      choices.append(option)
    }
    if (scopeId && scopeUnavailable) {
      const missing = doc.createElement('option')
      missing.value = scopeId
      missing.textContent = t('scope_unavailable')
      missing.disabled = true
      choices.append(missing)
    }
    scopeControl.replaceChildren(choices)
    scopeControl.value = scopeId ?? ''
    scopeLabel.hidden = !labels.size && !scopeId
  }
  function canReplace(match: PageTextMatch) {
    return !match.locked && match.content.slice(match.start, match.end) !== replacement.input.value
  }
  function canEdit(match: PageTextMatch) {
    return !match.locked && (opts.canEditMatch?.(match) ?? true)
  }
  function arm(mode: 'all' | 'selected') {
    if (armed || pending || composing || !(mode === 'selected' ? selected.size : changeable)) return
    armed = mode
    const planned = matches.filter(
      mode === 'selected' ? (match) => selected.has(match) : canReplace,
    )
    changes = projectPageTextChanges(planned, replacement.input.value)
    renderReview(0)
    updateControls()
    review.scrollTop = 0
    back.focus()
  }
  function disarm() {
    const opener = armed === 'selected' ? picked : all
    armed = undefined
    updateControls()
    opener.focus()
  }
  function pageResults(direction: -1 | 1) {
    if (armed) {
      const next = reviewStart + direction * pageSize
      if (next < 0 || next >= changes.length) return
      renderReview(next)
      updateControls()
      review.scrollTop = 0
      review.focus({ preventScroll: true })
    } else select(direction < 0 ? Math.max(0, start - 1) : start + pageSize)
  }
  function appendExcerpt(
    context: HTMLElement,
    { content, start: from, end: to }: Pick<PageTextMatch, 'content' | 'start' | 'end'>,
    highlight: HTMLElement,
  ) {
    if (!content) {
      context.textContent = t('blank')
      return
    }
    context.append((from > 32 ? '…' : '') + content.slice(Math.max(0, from - 32), from))
    if (to > from) {
      highlight.textContent =
        to - from > 120 ? content.slice(from, from + 120) + '…' : content.slice(from, to)
      context.append(highlight)
    }
    context.append(content.slice(to, to + 32) + (to + 32 < content.length ? '…' : ''))
  }
  function renderReview(next: number) {
    function excerpt(key: 'before' | 'after', text: PageTextChange['after']) {
      const column = part(doc.createElement('div'), key)
      const label = part(doc.createElement('span'), 'review-label')
      label.textContent = t(key)
      const context = part(doc.createElement('div'), 'context')
      appendExcerpt(
        context,
        text,
        key === 'before' ? doc.createElement('del') : doc.createElement('ins'),
      )
      column.append(label, context)
      return column
    }
    const fragment = doc.createDocumentFragment()
    changes.slice(next, next + pageSize).forEach(({ match, after }, offset) => {
      const row = part(doc.createElement('li'), 'change')
      row.setAttribute('aria-posinset', String(next + offset + 1))
      row.setAttribute('aria-setsize', String(changes.length))
      const name = part(doc.createElement('div'), 'name')
      name.textContent = match.name
      const comparison = part(doc.createElement('div'), 'comparison')
      comparison.append(excerpt('before', match), excerpt('after', after))
      row.append(name, comparison)
      fragment.append(row)
    })
    review.replaceChildren(fragment)
    reviewStart = next
  }
  function setPicking(active: boolean) {
    picking = active
    selected.clear()
    dropped = 0
    armed = undefined
    renderResults(true)
    if (active) focusResults()
    else if (!toggle.disabled) toggle.focus()
    else query.input.focus()
  }
  function toggleChoice(at: number) {
    const match = matches[at]
    if (!match || !canReplace(match) || pending) return
    if (selected.has(match)) selected.delete(match)
    else selected.add(match)
    dropped = 0
    select(at)
  }
  function updateControls() {
    const active = matches[index]
    const message = scopeUnavailable
      ? t('scope_reset')
      : armed
        ? t('review')
        : !query.input.value
          ? t('prompt')
          : !matches.length
            ? t('empty')
            : t('count', matches.length)
    const pieces = [message]
    if (reachedEnd) pieces.unshift(t('last_editable'))
    if (locked) pieces.push(t('locked_count', locked))
    if (picking) pieces.push(t('picked_count', selected.size))
    if (dropped) pieces.push(t('dropped_count', dropped))
    if (reported) pieces.unshift(t(removed ? 'deleted' : 'replaced', reported))
    if (editUnavailable) pieces.unshift(t('edit_unavailable'))
    const description = pieces.join(' · ')
    if (status.textContent !== description) status.textContent = description
    confirm.textContent = t(
      armed === 'selected'
        ? replacement.input.value
          ? 'confirm_picked'
          : 'confirm_delete_picked'
        : replacement.input.value
          ? 'confirm_replace'
          : 'confirm_delete',
      armed === 'selected' ? selected.size : changeable,
    )
    toggle.textContent = t(picking ? 'finish_picking' : 'pick_matches')
    toggle.hidden = !!armed
    toggle.disabled = !picking && !matches.length
    toggle.setAttribute('aria-pressed', String(picking))
    back.hidden = confirm.hidden = !armed
    confirm.disabled = armed === 'selected' ? !selected.size : !changeable
    reveal.hidden = one.hidden = all.hidden = !!armed || picking
    picked.hidden = !picking || !!armed
    picked.disabled = !selected.size
    if (edit) {
      edit.hidden = !!armed || picking
      edit.disabled = !active || !canEdit(active)
    }
    reveal.disabled = !active
    one.disabled = !active || !canReplace(active)
    all.disabled = !changeable
    list.hidden = !!armed || !matches.length
    review.hidden = !armed
    if (!armed && changes.length) {
      changes = []
      review.replaceChildren()
    }
    const pageStart = armed ? reviewStart : start
    const count = armed ? changes.length : matches.length
    pages.hidden = count <= pageSize
    earlier.disabled = pageStart <= 0
    later.disabled = pageStart + pageSize >= count
    earlier.textContent = t(armed ? 'previous_changes' : 'previous')
    later.textContent = t(armed ? 'next_changes' : 'next')
    if (!pages.hidden) {
      const batch = pageStart + 1 + '–' + Math.min(pageStart + pageSize, count)
      range.textContent = armed ? t('review_range', count).replace('{range}', batch) : batch
    }
  }
  function renderResults(force = false) {
    if (picking) {
      list.setAttribute('aria-multiselectable', 'true')
      list.setAttribute('aria-description', t('pick_keys'))
    } else {
      list.removeAttribute('aria-multiselectable')
      list.removeAttribute('aria-description')
    }
    const lastStart = Math.max(0, matches.length - pageSize)
    let next = Math.min(start, lastStart)
    if (next < 0 || index >= next + pageSize) next = Math.min(Math.max(0, index), lastStart)
    else if (index < next) next = Math.max(0, index - pageSize + 1)
    if (force || next !== start) {
      start = next
      const fragment = doc.createDocumentFragment()
      matches.slice(start, start + pageSize).forEach((match, offset) => {
        const at = start + offset
        const row = part(doc.createElement('div'), 'row')
        row.id = title.id + '-match-' + at
        row.dataset.matchIndex = String(at)
        row.setAttribute('role', 'option')
        row.setAttribute('aria-posinset', String(at + 1))
        row.setAttribute('aria-setsize', String(matches.length))
        const name = part(doc.createElement('div'), 'name')
        name.textContent = match.name
        if (match.locked) {
          const badge = part(doc.createElement('span'), 'locked')
          badge.textContent = t('locked')
          name.append(badge)
        }
        const context = part(doc.createElement('div'), 'context')
        appendExcerpt(context, match, doc.createElement('mark'))
        if (picking) {
          const check = part(doc.createElement('span'), 'check')
          check.setAttribute('aria-hidden', 'true')
          row.append(check)
        }
        row.append(name, context)
        fragment.append(row)
      })
      list.replaceChildren(fragment)
    }
    for (const [offset, row] of Array.from(list.children).entries()) {
      const match = matches[start + offset]!
      const active = start + offset === index
      row.setAttribute('aria-selected', String(picking ? selected.has(match) : active))
      row.toggleAttribute('data-active', active)
      if (picking && !canReplace(match)) row.setAttribute('aria-disabled', 'true')
      else row.removeAttribute('aria-disabled')
    }
    const active = list.children[index - start]
    if (active) list.setAttribute('aria-activedescendant', active.id)
    else list.removeAttribute('aria-activedescendant')
    updateControls()
  }
  function select(at: number) {
    if (!matches[at]) return
    editUnavailable = false
    reachedEnd = false
    index = at
    armed = undefined
    renderResults()
    focusResults()
  }
  function focusResults() {
    if (matches.length) {
      list.focus({ preventScroll: true })
      list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
    } else query.input.focus({ preventScroll: true })
  }
  function search(
    anchor?: Pick<PageTextMatch, 'nodeId' | 'start'> | PageTextResumePoint,
    fallback = 0,
    recheckSelection = false,
  ) {
    const focused = doc.activeElement as HTMLElement | null
    const tree = engine.getTree()
    renderScope(tree)
    matches = scopeUnavailable ? [] : searchPageText(tree, query.input.value, options())
    if (recheckSelection && selected.size) {
      const key = ({ nodeId, start, end }: PageTextMatch) => JSON.stringify([nodeId, start, end])
      const before = new Map([...selected].map((match) => [key(match), match.content]))
      selected.clear()
      for (const match of matches)
        if (canReplace(match) && before.get(key(match)) === match.content) selected.add(match)
      dropped = before.size - selected.size
    } else {
      selected.clear()
      if (!recheckSelection) dropped = 0
    }
    locked = matches.reduce((sum, entry) => sum + Number(entry.locked), 0)
    changeable = matches.reduce((sum, entry) => sum + Number(canReplace(entry)), 0)
    if (anchor && 'match' in anchor) index = resumeIndex(tree, matches, anchor)
    else {
      const found = anchor
        ? matches.findIndex(
            (entry) => entry.nodeId === anchor.nodeId && entry.start === anchor.start,
          )
        : -1
      index = found >= 0 ? found : Math.min(Math.max(0, fallback), matches.length - 1)
    }
    armed = undefined
    renderResults(true)
    if (
      focused &&
      dialog.contains(focused) &&
      (focused.matches(':disabled') || focused.closest('[hidden]'))
    ) {
      replacement.input.focus({ preventScroll: true })
    }
    if (doc.activeElement === list)
      list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
  }
  function apply(mode: 'one' | 'all' | 'selected') {
    const hit = matches[index]
    if (composing || pending || !hit) return
    editUnavailable = false
    reachedEnd = false
    const following = matches[index + 1]
    // Match offsets in the same component move when the chosen occurrence changes length.
    const anchor = following && { nodeId: following.nodeId, start: following.start }
    if (anchor && anchor.nodeId === hit.nodeId)
      anchor.start += replacement.input.value.length - (hit.end - hit.start)
    editing = true
    try {
      const queryText = query.input.value
      const replacementText = replacement.input.value
      if (mode === 'selected')
        reported = replaceSelected(engine, queryText, replacementText, selected, options())
      else if (mode === 'all') reported = replaceAll(engine, queryText, replacementText, options())
      else reported = replaceOne(engine, queryText, replacementText, hit, options())
    } finally {
      editing = false
    }
    removed = !replacement.input.value
    search(mode === 'one' ? anchor : undefined, index, mode === 'selected' && !reported)
    if (mode === 'selected' && reported) focusResults()
  }
  function showMatch() {
    const hit = matches[index]
    if (!hit || pending || composing) return
    close()
    if (opts.onReveal) opts.onReveal(hit.nodeId)
    else engine.select(hit.nodeId)
  }
  function editMatch() {
    const hit = matches[index]
    if (!hit || !opts.onEditMatch || armed || picking || composing || closed || transferring) return
    if (pending || !canEdit(hit)) {
      editUnavailable = true
      updateControls()
      list.focus({ preventScroll: true })
      return
    }
    if (!dialog.open || !mount.isConnected || mount.closest('[hidden],[inert]')) return
    let backToResults: ReturnToPageTextResults | undefined
    if (opts.onResume) {
      const fields = {
        query: query.input.value,
        replacement: replacement.input.value,
        matchCase: matchCase.checked,
        scope: scopeSource
          ? { rootId: scopeRootId, sourceId: scopeSource, containerId: scopeId }
          : undefined,
      }
      backToResults = resumeCallback(
        {
          engine,
          rootId: scopeRootId,
          readOptions: { device: opts.device, richText: opts.richText },
          onResume: opts.onResume,
          onEditMatch: opts.onEditMatch,
          canEditMatch: opts.canEditMatch,
        },
        resumePointFor(fields, matches, index),
      )
    }
    transferring = true
    let started = false
    try {
      // Closing the native modal releases its focus trap before the iframe selects the occurrence.
      dialog.close()
      if (
        !closed &&
        !pending &&
        matches[index] === hit &&
        dialog.isConnected &&
        !mount.closest('[hidden],[inert]')
      )
        started = backToResults ? opts.onEditMatch(hit, backToResults) : opts.onEditMatch(hit)
    } catch {
      // A host editor may have disappeared while focus was moving to the canvas.
      started = false
    }
    transferring = false
    if (closed) return
    if (started || !dialog.isConnected || mount.closest('[hidden],[inert]')) {
      finish(false)
      return
    }
    editUnavailable = true
    search(hit, index)
    dialog.showModal()
    focusResults()
  }
  function translate() {
    title.textContent = t('title')
    query.caption.textContent = t('query')
    replacement.caption.textContent = t('replacement')
    scopeCaption.textContent = t('scope')
    renderScope(engine.getTree(), true)
    caseCaption.data = t('match_case')
    list.setAttribute('aria-label', t('list'))
    review.setAttribute('aria-label', t('review'))
    cancel.textContent = t('cancel')
    reveal.textContent = t('reveal')
    editCaption.data = t('edit')
    if (edit) edit.title = t('edit') + ' (F2)'
    one.textContent = t('replace_one')
    all.textContent = t('replace_all')
    picked.textContent = t('replace_picked')
    back.textContent = t('back')
    if (armed) renderReview(reviewStart)
    renderResults(true)
    if (doc.activeElement === list)
      list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
  }
  function updateInput(target: EventTarget | null) {
    reported = 0
    editUnavailable = false
    reachedEnd = false
    dropped = 0
    if (target === replacement.input) {
      armed = undefined
      changeable = matches.reduce((sum, entry) => sum + Number(canReplace(entry)), 0)
      for (const match of selected) if (!canReplace(match)) selected.delete(match)
      renderResults()
    } else if (lastQuery !== query.input.value || lastMatchCase !== matchCase.checked) {
      lastQuery = query.input.value
      lastMatchCase = matchCase.checked
      opts.onQueryChange?.(lastQuery, lastMatchCase)
      search()
    }
  }
  for (const input of [query.input, replacement.input]) {
    input.addEventListener(
      'input',
      (event) => {
        if (!composing && !(event as InputEvent).isComposing) updateInput(input)
      },
      { signal },
    )
    input.addEventListener(
      'compositionstart',
      () => {
        composing = input
      },
      { signal },
    )
    input.addEventListener(
      'compositionend',
      () => {
        composing = null
        updateInput(input)
      },
      { signal },
    )
  }
  matchCase.addEventListener('change', () => updateInput(matchCase), { signal })
  scopeControl.addEventListener(
    'change',
    () => {
      scopeId = scopeControl.value || undefined
      scopeUnavailable = false
      reported = 0
      editUnavailable = false
      reachedEnd = false
      renderScope(engine.getTree(), true)
      search()
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-match-index]')
      if (!row || !list.contains(row)) return
      const at = Number(row.dataset.matchIndex)
      if (picking) toggleChoice(at)
      else select(at)
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (composing || event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      } else if (event.key === 'Tab') {
        const stops = Array.from(
          panel.querySelectorAll<HTMLElement>('input,select,button,.sigil-page-text-list'),
        ).filter((control) => !control.matches(':disabled') && !control.closest('[hidden]'))
        const from = event.shiftKey ? stops[0] : stops.at(-1)
        if (doc.activeElement === from) {
          event.preventDefault()
          const next = event.shiftKey ? stops.at(-1) : stops[0]
          next?.focus()
        }
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.target === list) {
          const positions: Record<string, number> = {
            ArrowUp: index - 1,
            ArrowDown: index + 1,
            Home: 0,
            End: matches.length - 1,
            PageUp: index - pageSize,
            PageDown: index + pageSize,
          }
          if (Object.hasOwn(positions, event.key)) {
            event.preventDefault()
            select(Math.max(0, Math.min(matches.length - 1, positions[event.key]!)))
          } else if (picking && (event.key === ' ' || event.key === 'Enter')) {
            event.preventDefault()
            if (!event.repeat) toggleChoice(index)
          } else if (event.key === 'Enter') {
            event.preventDefault()
            showMatch()
          } else if (
            event.key === 'F2' &&
            !event.shiftKey &&
            edit &&
            !edit.disabled &&
            !armed &&
            !picking
          ) {
            event.preventDefault()
            if (!event.repeat) editMatch()
          }
        } else if (
          event.target === query.input &&
          (event.key === 'Enter' || event.key === 'ArrowDown') &&
          matches.length
        ) {
          event.preventDefault()
          select(index)
        } else if (!armed && event.target === replacement.input && event.key === 'Enter') {
          if (picking && !picked.disabled) {
            event.preventDefault()
            arm('selected')
          } else if (!picking && !one.disabled) {
            event.preventDefault()
            apply('one')
          }
        }
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) dismiss()
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      if (!transferring && !dialog.open) close()
    },
    { signal },
  )
  const stopLocale = subscribeLocale(i18n, translate)
  const stopEngine = engine.subscribe((event) => {
    if ((event.type !== 'patch' && event.type !== 'tree') || editing || pending) return
    pending = true
    queueMicrotask(() => {
      if (closed) return
      pending = false
      reported = 0
      reachedEnd = false
      search(matches[index], index, true)
    })
  })
  function close() {
    finish(true)
  }
  function dismiss() {
    if (armed === 'selected') disarm()
    else if (picking) setPicking(false)
    else close()
  }
  function finish(restoreFocus: boolean) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restoreFocus && previous?.isConnected && !previous.closest('[hidden],[inert]'))
      previous.focus?.({ preventScroll: true })
    opts.onClose?.()
  }
  translate()
  search(opts.resume)
  dialog.showModal()
  if (opts.resume) focusResults()
  else {
    query.input.focus({ preventScroll: true })
    if (opts.initialQuery) query.input.select()
  }
  return { close }
}
