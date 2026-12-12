import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { inheritedStylePreview } from './canvas-style-preview.js'
import type { ComponentDisplayNameOptions } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { editingPickers } from './preview-picker.js'
import { highlightSearchText, normalizeSearchText } from './search-excerpt.js'
import { createStyleBrushModel } from './style-brush-model.js'
import { deviceLabel } from './style-device.js'
import type { StyleTransferSnapshot } from './style-transfer-targets.js'
import { styleTransferGroupLabels } from './style-transfer-values.js'

interface StyleBrushOptions extends ComponentDisplayNameOptions {
  frame: HTMLIFrameElement
  engine: Engine
  device: ResponsiveDevice
  snapshot: StyleTransferSnapshot
  canApply?(): boolean
  onClose(applied: number, returnFocus: boolean): void
}

const words = {
  title: ['畫布樣式刷', 'Canvas style brush'],
  pick: ['選取刷樣式元件', 'Choose components to style'],
  hint: [
    '點選元件，或用方向鍵定位、空白鍵勾選。',
    'Click components, or use the arrow keys and Space to select.',
  ],
  count: ['已選 {n} 個', '{n} selected'],
  review: ['已選元件', 'Selected components'],
  reviewSearch: ['搜尋已選元件', 'Search selected components'],
  reviewSearchHelp: [
    '以元件名稱或容器路徑篩選清單。',
    'Filter the list by component name or container path.',
  ],
  clearReviewSearch: ['清除搜尋', 'Clear search'],
  noReviewMatches: [
    '找不到相符的元件。可改用名稱或容器路徑。',
    'No matches. Try a component name or container path.',
  ],
  reviewPage: ['{first}–{last} / {n}', '{first}–{last} / {n}'],
  reviewMatches: ['符合 {n} 筆', 'Matching components: {n}'],
  reviewPageLabel: [
    '第 {first} 到 {last} 筆，符合 {n} 個元件',
    'Showing {first} to {last} of {n} matching components',
  ],
  reviewPrevious: ['前一頁', 'Previous page'],
  reviewNext: ['下一頁', 'Next page'],
  empty: ['尚未選取元件', 'No components selected'],
  locate: ['定位 {name}', 'Locate {name}'],
  locateFailed: [
    '目前無法在畫布定位此元件。',
    'This component can’t be located on the canvas right now.',
  ],
  remove: ['移除', 'Remove'],
  removeTarget: ['移除 {name}', 'Remove {name}'],
  clear: ['清除全部', 'Clear selection'],
  clearWhileSearching: ['清除全部 {n} 個', 'Clear all {n} selected'],
  addMatching: ['加入 {n} 個同類', 'Add {n} matches'],
  addOneMatching: ['加入 1 個同類', 'Add 1 match'],
  matchingHelp: ['加入同一容器內的同類元件。', 'Add matching components in the same container.'],
  byClass: ['依 CSS 類別加入', 'Add by CSS class'],
  addClassCount: ['加入 {n} 個', 'Add {n}'],
  addClassHelp: [
    '加入本頁可編輯且樣式有差異的 {class} 元件',
    'Add editable {class} components on this page that have different styles',
  ],
  apply: ['套用至 {n} 個元件', 'Apply to {n} components'],
  one: ['套用至 1 個元件', 'Apply to 1 component'],
  cancel: ['取消', 'Cancel'],
  scope: ['樣式範圍', 'Style scope'],
  all: ['全部樣式', 'All styles'],
  declarations: ['CSS 宣告', 'CSS declarations'],
  preview: ['預覽效果', 'Preview styles'],
  previewUnavailable: ['{n} 個元件暫時無法預覽', '{n} could not be previewed'],
  locked: ['已鎖定', 'Locked'],
  same: ['樣式已相同', 'Styles already match'],
  source: ['樣式來源', 'Style source'],
  selected: ['已勾選', 'Selected'],
  failed: ['無法套用樣式，請重試。', 'Could not apply styles. Try again.'],
} as const
const reviewPageSize = 8

const css = `
.sigil-style-brush {display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;box-sizing:border-box;max-inline-size:100%;padding:8px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);font:14px/1.35 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-style-brush .sigil-brush-meta {display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;min-width:0;}
.sigil-style-brush .sigil-brush-source {max-inline-size:16ch;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.sigil-style-brush .sigil-brush-choice {min-width:0;flex:1 1 10rem;}
.sigil-style-brush .sigil-preview-pick-hint {position:static!important;color:inherit!important;background:none!important;border:0!important;padding:0!important;max-inline-size:100%!important;}
.sigil-style-brush .sigil-preview-pick-hint span {font-weight:400;}
.sigil-style-brush :is(.sigil-brush-options,.sigil-brush-actions) {display:flex;gap:6px;flex-wrap:wrap;}
.sigil-style-brush button {box-sizing:border-box;min-block-size:44px;max-inline-size:100%;padding:4px 10px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:5px;background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;cursor:pointer;}
.sigil-style-brush [hidden] {display:none;}
.sigil-style-brush .sigil-brush-apply {background:var(--sigil-color-accent,#4338ca);border-color:transparent;color:#fff;font-weight:600;}
.sigil-style-brush button[aria-pressed=true] {background:var(--sigil-color-accent-soft,#eef2ff);color:var(--sigil-color-accent,#4338ca);border-color:currentColor;}
.sigil-style-brush button:is(:disabled,[aria-disabled=true]) {opacity:.55;cursor:default;}
.sigil-style-brush :is(button:focus-visible,summary:focus-visible,input:focus-visible,label:has(input:focus-visible)) {outline:2px solid currentColor;outline-offset:-4px;}
.sigil-style-brush button[aria-expanded]::after {content:'';display:inline-block;inline-size:.42em;block-size:.42em;margin-inline-start:.6em;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-.16em) rotate(45deg);}
.sigil-style-brush button[aria-expanded=true]::after {transform:rotate(225deg);}
.sigil-style-brush .sigil-brush-scope {display:flex;flex:1 0 100%;flex-wrap:wrap;align-items:center;gap:4px 8px;box-sizing:border-box;min-inline-size:0;margin:0;padding:4px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:5px;}
.sigil-style-brush .sigil-brush-scope[hidden] {display:none;}
.sigil-style-brush .sigil-brush-scope label {display:flex;align-items:center;gap:6px;box-sizing:border-box;min-block-size:44px;max-inline-size:100%;padding:4px 6px;border-radius:5px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-style-brush .sigil-brush-scope label:has(:disabled) {cursor:default;}
.sigil-style-brush .sigil-brush-scope input {flex:none;margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-style-brush .sigil-brush-scope-count {margin-inline-start:.4em;color:var(--sigil-color-muted,#64748b);font-variant-numeric:tabular-nums;}
.sigil-style-brush .sigil-brush-declarations {flex:1 0 100%;min-inline-size:0;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-style-brush .sigil-brush-declarations summary {box-sizing:border-box;min-block-size:44px;padding:12px 6px;cursor:pointer;}
.sigil-style-brush .sigil-brush-declarations[open] .sigil-brush-declaration-list {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));max-block-size:min(18dvh,8.5rem);overflow:auto;overscroll-behavior:contain;}
.sigil-style-brush .sigil-brush-declaration-list label {display:grid;grid-template-columns:auto minmax(0,2fr) minmax(0,1fr);gap:8px;}
.sigil-style-brush .sigil-brush-declaration-list label code:last-child {overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--sigil-color-muted,#64748b);}
.sigil-style-brush .sigil-brush-review:not([hidden]) {flex:1 0 100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:4px;box-sizing:border-box;max-block-size:min(30dvh,14rem);min-inline-size:0;padding:6px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:5px;}
.sigil-style-brush .sigil-brush-review:has(>.sigil-brush-review-query[hidden]) {max-block-size:min(25dvh,12rem);}
.sigil-style-brush .sigil-brush-review-content {grid-row:2;min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-style-brush .sigil-brush-review-query:not([hidden]) {grid-row:1;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;}
.sigil-style-brush .sigil-brush-review-search {grid-column:1/-1;box-sizing:border-box;inline-size:100%;min-block-size:44px;min-inline-size:0;padding:6px 10px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:5px;background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;font-size:max(16px,1em);}
.sigil-style-brush .sigil-brush-review-search:has(+button:not([hidden])) {grid-column:auto;}
.sigil-style-brush .sigil-brush-review-search::-webkit-search-cancel-button {display:none;}
.sigil-style-brush .sigil-brush-review-query button {min-inline-size:44px;}
.sigil-style-brush .sigil-brush-review-pages:not([hidden]) {grid-row:3;display:flex;align-items:center;justify-content:space-between;gap:6px;}
.sigil-style-brush .sigil-brush-review-page {min-inline-size:0;overflow-wrap:anywhere;margin-inline:auto;color:var(--sigil-color-muted,#475569);font-variant-numeric:tabular-nums;}
.sigil-style-brush .sigil-brush-review ul {display:grid;gap:4px;list-style:none;margin:0;padding:0;}
.sigil-style-brush .sigil-brush-review li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
.sigil-style-brush .sigil-brush-review p {margin:4px;}
.sigil-style-brush .sigil-brush-review small {display:block;color:var(--sigil-color-muted,#64748b);}
.sigil-style-brush .sigil-brush-review mark {background:var(--sigil-color-accent-soft,#eef2ff);color:inherit;font-weight:650;}
.sigil-style-brush .sigil-brush-review li button:first-child {min-inline-size:0;text-align:start;overflow-wrap:anywhere;}
.sigil-style-brush .sigil-brush-review-actions {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;margin-block-start:6px;}
.sigil-style-brush .sigil-brush-classes {margin-block:6px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-style-brush .sigil-brush-classes summary {box-sizing:border-box;min-block-size:44px;padding:12px 6px;cursor:pointer;}
.sigil-style-brush .sigil-brush-classes li {display:block;}
.sigil-style-brush .sigil-brush-classes li button {display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;}
.sigil-style-brush .sigil-brush-classes code {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-style-brush .sigil-brush-classes small {flex:none;font-variant-numeric:tabular-nums;}
.sigil-style-brush .sigil-brush-review [hidden] {display:none;}
.sigil-theme-dark .sigil-style-brush {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);}
.sigil-theme-dark .sigil-style-brush .sigil-brush-apply {background:var(--sigil-color-accent,#a5b4fc);color:#111827;}
.sigil-canvas-host[data-sigil-brushing] .sigil-canvas-overlay:focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-2px;}
.sigil-canvas-host[data-sigil-brushing] .sigil-canvas-chrome {display:none!important;}
.sigil-style-brush[data-floating] {position:absolute;inset:auto 4px 4px;z-index:10;}
`
const frameCss = `
[data-sigil-id][data-sigil-brush-selected] {outline:3px solid #146351!important;outline-offset:-3px!important;box-shadow:inset 0 0 0 5px white!important;}
[data-sigil-id][data-sigil-preview-candidate] {outline:3px dashed #4338ca!important;outline-offset:-2px!important;box-shadow:inset 0 0 0 4px white!important;}
[data-sigil-id][data-sigil-preview-candidate][data-sigil-brush-selected] {box-shadow:inset 0 0 0 6px #9df1c8!important;}
`

const locationCss = `
[data-sigil-id][data-sigil-brush-located] {outline:3px dashed #4338ca!important;outline-offset:-3px!important;}
`

export function openStyleBrush(options: StyleBrushOptions): { close(): void } | undefined {
  const { frame, engine, device, snapshot, i18n } = options
  const register = editingPickers.get(frame)
  const host = frame.closest<HTMLElement>('.sigil-canvas-host')
  const surface = frame.parentElement?.querySelector<HTMLElement>(':scope > .sigil-canvas-overlay')
  const inside = frame.contentDocument
  if (
    !register ||
    !host ||
    !surface ||
    !inside?.head ||
    !frame.isConnected ||
    host.hasAttribute('data-sigil-brushing') ||
    !snapshot.selected.size ||
    options.canApply?.() === false
  )
    return
  const doc = frame.ownerDocument
  const win = doc.defaultView!
  const model = createStyleBrushModel(engine, snapshot, device, options)
  const listeners = new AbortController()
  const { signal } = listeners
  const dock = host.parentElement?.querySelector<HTMLElement>(':scope > .sigil-canvas-actions')
  const workspace = host.closest('.sigil-app,.sigil-sdk') ?? dock?.parentElement ?? host
  const bar = doc.createElement('section')
  bar.className = 'sigil-style-brush'
  bar.setAttribute('role', 'region')
  bar.toggleAttribute('data-floating', !dock)
  const meta = doc.createElement('div')
  meta.className = 'sigil-brush-meta'
  const title = doc.createElement('strong')
  const source = doc.createElement('span')
  source.className = 'sigil-brush-source'
  source.textContent = source.title = snapshot.name
  const count = doc.createElement('span')
  count.setAttribute('role', 'status')
  meta.append(title, source, count)
  const choice = doc.createElement('div')
  choice.className = 'sigil-brush-choice'
  const scopeToggle = doc.createElement('button')
  scopeToggle.type = 'button'
  scopeToggle.hidden = model.declarations.length < 2
  const scopeText = doc.createTextNode('')
  const scopeCount = doc.createElement('span')
  scopeCount.className = 'sigil-brush-scope-count'
  scopeToggle.append(scopeText, scopeCount)
  const scope = doc.createElement('fieldset')
  scope.id = 'sigil-brush-scope-' + createId()
  scope.className = 'sigil-brush-scope'
  scope.hidden = true
  scopeToggle.setAttribute('aria-controls', scope.id)
  scopeToggle.setAttribute('aria-expanded', 'false')
  scopeCount.id = scope.id + '-count'
  scopeToggle.setAttribute('aria-describedby', scopeCount.id)
  scopeCount.setAttribute('aria-hidden', 'true')
  const scopeGroups = model.groups.map((group) => {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    const text = doc.createElement('span')
    label.append(input, text)
    scope.append(label)
    const keys = model.declarations.filter((entry) => entry.group === group).map(({ key }) => key)
    return { group, keys, input, text }
  })
  const selectAll = doc.createElement('button')
  selectAll.type = 'button'
  scope.append(selectAll)
  const declarations = doc.createElement('details')
  declarations.className = 'sigil-brush-declarations'
  const declarationsSummary = doc.createElement('summary')
  const declarationText = doc.createTextNode('')
  const declarationCount = doc.createElement('span')
  declarationCount.className = 'sigil-brush-scope-count'
  declarationsSummary.append(declarationText, declarationCount)
  const declarationList = doc.createElement('div')
  declarationList.className = 'sigil-brush-declaration-list'
  const declarationControls = model.declarations.map(({ key, value }, index) => {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    const name = doc.createElement('code')
    name.id = scope.id + '-declaration-' + index
    name.textContent = key
    const authored = doc.createElement('code')
    authored.id = name.id + '-value'
    authored.textContent = authored.title = value
    input.setAttribute('aria-labelledby', name.id)
    input.setAttribute('aria-describedby', authored.id)
    label.append(input, name, authored)
    declarationList.append(label)
    return { key, input }
  })
  declarations.append(declarationsSummary, declarationList)
  scope.append(declarations)
  const reviewToggle = doc.createElement('button')
  reviewToggle.type = 'button'
  const review = doc.createElement('div')
  review.id = 'sigil-brush-review-' + createId()
  review.className = 'sigil-brush-review'
  review.hidden = true
  reviewToggle.setAttribute('aria-controls', review.id)
  reviewToggle.setAttribute('aria-expanded', 'false')
  const reviewQuery = doc.createElement('div')
  reviewQuery.className = 'sigil-brush-review-query'
  const reviewSearch = doc.createElement('input')
  reviewSearch.className = 'sigil-brush-review-search'
  reviewSearch.type = 'search'
  reviewSearch.autocomplete = 'off'
  const clearSearch = doc.createElement('button')
  clearSearch.type = 'button'
  clearSearch.textContent = '×'
  reviewQuery.append(reviewSearch, clearSearch)
  const reviewContent = doc.createElement('div')
  reviewContent.className = 'sigil-brush-review-content'
  const list = doc.createElement('ul')
  list.id = review.id + '-list'
  list.setAttribute('role', 'list')
  reviewSearch.setAttribute('aria-controls', list.id)
  const reviewPages = doc.createElement('div')
  reviewPages.className = 'sigil-brush-review-pages'
  const previousPage = doc.createElement('button')
  const nextPage = doc.createElement('button')
  previousPage.type = nextPage.type = 'button'
  previousPage.setAttribute('aria-controls', list.id)
  nextPage.setAttribute('aria-controls', list.id)
  const pageCount = doc.createElement('span')
  pageCount.className = 'sigil-brush-review-page'
  pageCount.setAttribute('role', 'status')
  reviewPages.append(previousPage, pageCount, nextPage)
  const locateStatus = doc.createElement('p')
  locateStatus.setAttribute('role', 'status')
  locateStatus.hidden = true
  const empty = doc.createElement('p')
  empty.setAttribute('role', 'status')
  const classes = doc.createElement('details')
  classes.className = 'sigil-brush-classes'
  classes.hidden = true
  const classSummary = doc.createElement('summary')
  const classList = doc.createElement('ul')
  classList.setAttribute('role', 'list')
  classes.append(classSummary, classList)
  const reviewActions = doc.createElement('div')
  reviewActions.className = 'sigil-brush-review-actions'
  const addMatching = doc.createElement('button')
  addMatching.type = 'button'
  const clear = doc.createElement('button')
  clear.type = 'button'
  reviewActions.append(addMatching, clear)
  reviewContent.append(locateStatus, empty, list, classes, reviewActions)
  review.append(reviewQuery, reviewContent, reviewPages)
  const actions = doc.createElement('div')
  actions.className = 'sigil-brush-actions'
  const preview = doc.createElement('button')
  preview.type = 'button'
  preview.setAttribute('aria-pressed', 'false')
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.className = 'sigil-brush-apply'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  actions.append(preview, apply, cancel)
  const toggles = doc.createElement('div')
  toggles.className = 'sigil-brush-options'
  toggles.append(reviewToggle, scopeToggle)
  bar.append(meta, choice, toggles, scope, review, actions)
  const style = doc.createElement('style')
  style.textContent = css
  const marks = inside.createElement('style')
  let session: ReturnType<typeof register>
  let located: Element | undefined
  let reviewSignature: string | undefined
  let reviewPage = 0
  const marked = new Map<string, Element>()
  const projections = new Map<
    string,
    { before: ComponentNode; style: NonNullable<ReturnType<typeof inheritedStylePreview>> }
  >()
  let projectedTree = engine.getTree()
  let previewing = false
  let closed = false
  let writing = false
  function language(): 0 | 1 {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: keyof typeof words, n = 0) {
    return uiText(i18n, 'style.brush_' + key, words[key][language()]).replaceAll('{n}', String(n))
  }
  function targetElement(id: string): Element | undefined {
    return (
      marked.get(id) ??
      inside!.querySelector('[data-sigil-id="' + CSS.escape(id) + '"]') ??
      undefined
    )
  }
  function visibleMatches(candidates: ReadonlySet<string>, tag?: string) {
    const matches: { id: string; el: Element }[] = []
    if (!candidates.size) return matches
    for (const el of inside!.querySelectorAll('[data-sigil-id]')) {
      const id = el.getAttribute('data-sigil-id')!
      if (
        candidates.has(id) &&
        (tag === undefined || el.localName === tag) &&
        el.checkVisibility?.({ visibilityProperty: true }) !== false
      )
        matches.push({ id, el })
    }
    return matches
  }
  function matchingElements() {
    const choice = model.matchingSiblings()
    const anchor = choice && targetElement(choice.anchorId)
    return choice && anchor ? visibleMatches(choice.candidates, anchor.localName) : []
  }
  function classChoices() {
    const groups = model.matchingClasses()
    const visible = new Set(
      visibleMatches(new Set(groups.flatMap(({ candidates }) => candidates))).map(({ id }) => id),
    )
    return groups
      .map(({ name, candidates }) => ({
        name,
        count: candidates.filter((id) => visible.has(id)).length,
      }))
      .filter(({ count }) => count > 0)
  }
  function markPicked(id: string, el: Element) {
    marked.set(id, el)
    el.setAttribute('data-sigil-brush-selected', '')
  }
  function clearLocation() {
    located?.removeAttribute('data-sigil-brush-located')
    located = undefined
    locateStatus.hidden = true
    locateStatus.textContent = ''
  }
  function locateTarget(id: string) {
    clearLocation()
    const element = targetElement(id)
    if (element && session?.locate(element)) {
      located = element
      element.setAttribute('data-sigil-brush-located', '')
    } else {
      locateStatus.hidden = false
      locateStatus.textContent = t('locateFailed')
    }
  }
  function closeReview(returnFocus = true) {
    review.hidden = true
    reviewToggle.setAttribute('aria-expanded', 'false')
    clearLocation()
    if (returnFocus) reviewToggle.focus({ preventScroll: true })
  }
  function setScopeOpen(open: boolean) {
    scope.hidden = !open
    scopeToggle.setAttribute('aria-expanded', String(open))
  }
  function refreshScope() {
    const { included } = model
    let selectedGroups = 0
    scopeText.data = t('scope')
    scope.setAttribute('aria-label', t('scope'))
    selectAll.textContent = t('all')
    selectAll.setAttribute('aria-disabled', String(included.size === declarationControls.length))
    for (const { group, keys, input, text } of scopeGroups) {
      const count = keys.filter((key) => included.has(key)).length
      if (count) selectedGroups++
      input.checked = count === keys.length
      input.indeterminate = count > 0 && !input.checked
      input.disabled = input.checked && count === included.size
      text.textContent = uiText(
        i18n,
        'style.transfer_group.' + group,
        styleTransferGroupLabels[group][language()],
      )
    }
    scopeCount.textContent = selectedGroups + '/' + scopeGroups.length
    declarationText.data = t('declarations')
    declarationCount.textContent = included.size + '/' + declarationControls.length
    for (const { key, input } of declarationControls) {
      input.checked = included.has(key)
      input.disabled = input.checked && included.size === 1
    }
  }
  function updateScope(keys: readonly string[], checked: boolean) {
    if (writing || !current()) return
    const next = new Set(model.included)
    for (const key of keys) {
      if (checked) next.add(key)
      else next.delete(key)
    }
    clearLocation()
    restorePreviews()
    model.setDeclarations(next)
    refresh()
  }
  function refreshReview() {
    reviewToggle.textContent = t('review')
    if (review.hidden) return
    const targets = model.reviewTargets()
    if (targets.length === 0) reviewSearch.value = ''
    const query = normalizeSearchText(reviewSearch.value)
    const terms = query ? query.split(' ') : []
    const matches = query
      ? targets.filter(({ name, ancestors }) => {
          const searchable = normalizeSearchText([name, ...ancestors].join(' '))
          return terms.every((term) => searchable.includes(term))
        })
      : targets
    const lastPage = Math.max(0, Math.ceil(matches.length / reviewPageSize) - 1)
    reviewPage = Math.max(0, Math.min(lastPage, reviewPage))
    const first = reviewPage * reviewPageSize
    const visible = matches.slice(first, first + reviewPageSize)
    const matchCount = matchingElements().length
    const byClass = classChoices()
    const signature = JSON.stringify([
      language(),
      t('same'),
      t('locate'),
      t('removeTarget'),
      matchCount,
      byClass,
      targets.length,
      visible,
      matches.length,
      reviewPage,
      query,
      !!reviewSearch.value,
    ])
    if (signature === reviewSignature) return
    reviewSignature = signature
    clearLocation()
    const focused = doc.activeElement
    const oldRow = focused?.closest('li')
    const rowIndex = oldRow ? Array.from(list.children).indexOf(oldRow) : -1
    const focusedId = rowIndex >= 0 ? oldRow?.dataset.targetId : undefined
    const removeFocused = oldRow?.lastElementChild === focused
    reviewQuery.hidden = targets.length < 5 && !reviewSearch.value && focused !== reviewSearch
    reviewSearch.placeholder = t('reviewSearch')
    reviewSearch.setAttribute('aria-label', t('reviewSearch'))
    reviewSearch.setAttribute('aria-description', t('reviewSearchHelp'))
    clearSearch.hidden = !reviewSearch.value
    clearSearch.setAttribute('aria-label', t('clearReviewSearch'))
    empty.textContent = t(targets.length ? 'noReviewMatches' : 'empty')
    empty.hidden = matches.length > 0
    reviewPages.hidden = !lastPage && (!query || !matches.length)
    previousPage.hidden = nextPage.hidden = !lastPage
    previousPage.disabled = reviewPage === 0
    nextPage.disabled = reviewPage >= lastPage
    previousPage.textContent = t('reviewPrevious')
    nextPage.textContent = t('reviewNext')
    const range = (key: 'reviewPage' | 'reviewPageLabel') =>
      t(key, matches.length)
        .replace('{first}', String(first + 1))
        .replace('{last}', String(first + visible.length))
    pageCount.textContent = lastPage ? range('reviewPage') : t('reviewMatches', matches.length)
    if (lastPage) pageCount.setAttribute('aria-label', range('reviewPageLabel'))
    else pageCount.removeAttribute('aria-label')
    addMatching.textContent = t(matchCount === 1 ? 'addOneMatching' : 'addMatching', matchCount)
    addMatching.setAttribute('aria-description', t('matchingHelp'))
    addMatching.hidden = !matchCount
    const focusedClass = classes.contains(focused)
    classes.hidden = !byClass.length
    if (classes.hidden) classes.open = false
    classSummary.textContent = t('byClass')
    classList.replaceChildren(
      ...byClass.map(({ name, count }) => {
        const row = doc.createElement('li')
        const button = doc.createElement('button')
        button.type = 'button'
        const token = doc.createElement('code')
        token.textContent = '.' + name
        const caption = doc.createElement('small')
        caption.textContent = t('addClassCount', count)
        button.setAttribute(
          'aria-description',
          t('addClassHelp').replace('{class}', () => token.textContent!),
        )
        button.append(token, caption)
        button.addEventListener('click', () => {
          if (writing || !current()) return
          const group = model.matchingClasses().find((group) => group.name === name)
          if (!group) return
          for (const { id, el } of visibleMatches(new Set(group.candidates))) {
            if (model.add(id)) markPicked(id, el)
          }
          refresh()
        })
        row.append(button)
        return row
      }),
    )
    clear.textContent = t(query ? 'clearWhileSearching' : 'clear', targets.length)
    const wasClearing = focused === clear
    clear.hidden = !targets.length
    reviewActions.hidden = !targets.length
    list.setAttribute('aria-label', t('review'))
    list.hidden = !visible.length
    list.replaceChildren(
      ...visible.map(({ id, name, ancestors, ready }) => {
        const row = doc.createElement('li')
        row.dataset.targetId = id
        const path = ancestors.join(' › ')
        const context = path ? name + ' (' + path + ')' : name
        const locate = doc.createElement('button')
        locate.type = 'button'
        locate.setAttribute(
          'aria-label',
          t('locate').replace('{name}', () => context),
        )
        highlightSearchText(
          locate,
          t('locate').replace('{name}', () => name),
          terms,
        )
        if (!ready) locate.setAttribute('aria-description', t('same'))
        const details = [path, ready ? '' : t('same')].filter(Boolean).join(' · ')
        if (details) {
          const caption = doc.createElement('small')
          highlightSearchText(caption, details, terms)
          locate.append(caption)
        }
        locate.addEventListener('click', () => locateTarget(id))
        const remove = doc.createElement('button')
        remove.type = 'button'
        remove.setAttribute(
          'aria-label',
          t('removeTarget').replace('{name}', () => context),
        )
        remove.textContent = t('remove')
        remove.addEventListener('click', () => {
          model.remove(id)
          refresh()
        })
        row.append(locate, remove)
        return row
      }),
    )
    if (rowIndex >= 0 && visible.length) {
      const sameRow = visible.findIndex(({ id }) => id === focusedId)
      const next = list.children[sameRow >= 0 ? sameRow : Math.min(rowIndex, visible.length - 1)]!
      ;(next.children[removeFocused ? 1 : 0] as HTMLButtonElement).focus()
    } else if (rowIndex >= 0 || (wasClearing && !targets.length)) {
      ;(reviewQuery.hidden ? reviewToggle : reviewSearch).focus({ preventScroll: true })
    } else if (
      (focused === addMatching && addMatching.hidden) ||
      (focusedClass && classes.hidden)
    ) {
      ;(list.querySelector('button') ?? reviewToggle).focus()
    } else if (focusedClass) {
      classSummary.focus({ preventScroll: true })
    }
  }
  function changeReviewPage(page: number) {
    reviewPage = page
    refreshReview()
    reviewContent.scrollTop = 0
  }
  function restorePreview(id: string) {
    const projection = projections.get(id)
    if (!projection) return
    const tree = engine.getTree()
    projection.style.restore(
      tree === projectedTree ? projection.before : findNode(tree, projection.before.id),
    )
    projections.delete(id)
  }
  function restorePreviews() {
    for (const id of projections.keys()) restorePreview(id)
    projectedTree = engine.getTree()
  }
  function showPreviews(selected: ReadonlySet<string>): number {
    if (!previewing) return 0
    for (const id of selected) {
      const el = marked.get(id)
      if (!el || !('style' in el) || projections.has(id)) continue
      const change = model.preview(id)
      if (!change) continue
      const projection = inheritedStylePreview(
        el as HTMLElement,
        change.before,
        change.after,
        device,
      )
      if (!projection) continue
      projection.show()
      projections.set(id, { before: change.before, style: projection })
    }
    return selected.size - projections.size
  }
  function current() {
    return (
      !closed &&
      frame.isConnected &&
      frame.contentDocument === inside &&
      options.canApply?.() !== false
    )
  }
  function describe(id: string) {
    const target = model.target(id)
    if (!target) return
    if (target.status !== 'ready') return target.name + ' · ' + t(target.status)
    return model.selected.has(id) ? target.name + ' · ' + t('selected') : target.name
  }
  function refresh(renderPreview = true) {
    if (closed || writing) return
    if (!current()) return finish(0, false)
    if (projectedTree !== engine.getTree()) restorePreviews()
    const selected = model.selected
    for (const [id, el] of marked) {
      if (selected.has(id) && el.isConnected) continue
      restorePreview(id)
      el.removeAttribute('data-sigil-brush-selected')
      marked.delete(id)
    }
    for (const id of selected) {
      const el = targetElement(id)
      if (
        !el ||
        ((!previewing || !renderPreview || !projections.size) &&
          el.checkVisibility?.({ visibilityProperty: true }) === false)
      ) {
        model.remove(id)
        restorePreview(id)
        el?.removeAttribute('data-sigil-brush-selected')
        marked.delete(id)
      } else if (!marked.has(id)) {
        markPicked(id, el)
      }
    }
    const n = selected.size
    const missing = renderPreview ? showPreviews(selected) : 0
    bar.setAttribute('aria-label', t('title'))
    title.textContent = t('title') + ' · ' + deviceLabel(device, i18n)
    count.textContent = missing
      ? t('count', n) + ' · ' + t('previewUnavailable', missing)
      : t('count', n)
    refreshScope()
    preview.textContent = t('preview')
    preview.setAttribute('aria-pressed', String(previewing))
    preview.disabled = !previewing && !n
    apply.textContent = t(n === 1 ? 'one' : 'apply', n)
    apply.disabled = !n
    cancel.textContent = t('cancel')
    refreshReview()
    session?.refresh()
  }
  function pick(id: string, el: Element) {
    if (writing) return
    if (!current()) return finish(0, false)
    if (el.ownerDocument !== inside || !el.isConnected) return
    clearLocation()
    if (model.toggle(id)) markPicked(id, el)
    refresh()
  }
  function finish(applied: number, returnFocus: boolean) {
    if (closed || writing) return
    closed = true
    listeners.abort()
    clearLocation()
    restorePreviews()
    for (const el of marked.values()) el.removeAttribute('data-sigil-brush-selected')
    session?.close()
    session = undefined
    host!.removeAttribute('data-sigil-brushing')
    marks.remove()
    style.remove()
    bar.remove()
    options.onClose(applied, returnFocus)
  }
  ;(dock ?? host).append(style, bar)
  session = register({
    mount: choice,
    title: () => t('pick'),
    hint: () => t('hint'),
    describe,
    pick,
    cancel: () => finish(0, false),
  })
  if (!session || closed) {
    session?.close()
    bar.remove()
    style.remove()
    return
  }
  host.setAttribute('data-sigil-brushing', '')
  marks.textContent = frameCss + locationCss
  inside.head.append(marks)
  refresh()
  if (closed) return
  cancel.addEventListener('click', () => finish(0, true), { signal })
  reviewToggle.addEventListener(
    'click',
    () => {
      if (!review.hidden) return closeReview()
      setScopeOpen(false)
      review.hidden = false
      reviewToggle.setAttribute('aria-expanded', 'true')
      refreshReview()
    },
    { signal },
  )
  clear.addEventListener(
    'click',
    () => {
      model.clear()
      refresh()
    },
    { signal },
  )
  reviewSearch.addEventListener(
    'input',
    (event) => {
      if (!(event as InputEvent).isComposing) changeReviewPage(0)
    },
    { signal },
  )
  reviewSearch.addEventListener('compositionend', () => changeReviewPage(0), { signal })
  reviewSearch.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'ArrowDown' || event.isComposing || event.keyCode === 229) return
      const first = list.querySelector('button')
      if (first) {
        event.preventDefault()
        first.focus()
      }
    },
    { signal },
  )
  function resetReviewSearch() {
    reviewSearch.value = ''
    reviewSearch.focus({ preventScroll: true })
    changeReviewPage(0)
  }
  clearSearch.addEventListener('click', resetReviewSearch, { signal })
  function stepReviewPage(direction: -1 | 1) {
    changeReviewPage(reviewPage + direction)
    list.querySelector('button')?.focus({ preventScroll: true })
  }
  previousPage.addEventListener('click', () => stepReviewPage(-1), { signal })
  nextPage.addEventListener('click', () => stepReviewPage(1), { signal })
  addMatching.addEventListener(
    'click',
    () => {
      if (writing || !current()) return
      for (const { id, el } of matchingElements()) {
        if (model.add(id)) markPicked(id, el)
      }
      refresh()
    },
    { signal },
  )
  scopeToggle.addEventListener(
    'click',
    () => {
      if (scope.hidden) closeReview(false)
      setScopeOpen(scope.hidden)
    },
    { signal },
  )
  for (const { keys, input } of scopeGroups) {
    input.addEventListener('change', () => updateScope(keys, input.checked), { signal })
  }
  for (const { key, input } of declarationControls) {
    input.addEventListener('change', () => updateScope([key], input.checked), { signal })
  }
  selectAll.addEventListener(
    'click',
    () => {
      if (selectAll.getAttribute('aria-disabled') === 'true') return
      updateScope(
        declarationControls.map(({ key }) => key),
        true,
      )
    },
    { signal },
  )
  preview.addEventListener(
    'click',
    () => {
      if (writing || !current()) return
      previewing = !previewing
      clearLocation()
      if (!previewing) restorePreviews()
      marks.textContent = previewing ? locationCss : frameCss + locationCss
      refresh()
    },
    { signal },
  )
  apply.addEventListener(
    'click',
    () => {
      if (writing) return
      restorePreviews()
      refresh(false)
      if (!current() || !model.selected.size) return
      writing = true
      let changed: number
      try {
        changed = model.apply()
      } catch {
        writing = false
        refresh()
        count.textContent = t('failed')
        return
      }
      writing = false
      finish(changed, true)
    },
    { signal },
  )
  function onKey(event: KeyboardEvent) {
    if (
      event.key !== 'Escape' ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented
    )
      return
    if (event.target !== surface && !bar.contains(event.target as Node)) return
    event.preventDefault()
    event.stopPropagation()
    if (!review.hidden && event.target === reviewSearch && reviewSearch.value) {
      resetReviewSearch()
      return
    }
    if (!review.hidden && classes.open && classes.contains(event.target as Node)) {
      classes.open = false
      classSummary.focus({ preventScroll: true })
      return
    }
    if (!review.hidden && (event.target === reviewToggle || review.contains(event.target as Node)))
      return closeReview()
    if (!scope.hidden && (event.target === scopeToggle || scope.contains(event.target as Node))) {
      setScopeOpen(false)
      scopeToggle.focus({ preventScroll: true })
      return
    }
    finish(0, true)
  }
  doc.addEventListener('keydown', onKey, { capture: true, signal })
  let pointer: { id: number; x: number; y: number; dragged: boolean } | undefined
  surface.addEventListener(
    'pointerdown',
    (event) => {
      pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dragged: !event.isPrimary,
      }
    },
    { signal },
  )
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (
        pointer?.id === event.pointerId &&
        Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6
      )
        pointer.dragged = true
    },
    { signal },
  )
  surface.addEventListener(
    'pointercancel',
    () => {
      if (pointer) pointer.dragged = true
    },
    { signal },
  )
  surface.addEventListener(
    'click',
    (event) => {
      if (
        pointer?.dragged ||
        event.detail > 1 ||
        event.button ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      pointer = undefined
    },
    { capture: true, signal },
  )
  function leaveTool(event: Event) {
    if (
      event.target === frame ||
      bar.contains(event.target as Node) ||
      surface!.contains(event.target as Node)
    )
      return
    finish(0, false)
  }
  workspace.addEventListener('pointerdown', leaveTool, { capture: true, signal })
  workspace.addEventListener('focusin', leaveTool, { capture: true, signal })
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree' || event.type === 'selection') refresh()
  })
  signal.addEventListener('abort', unsubscribe, { once: true })
  signal.addEventListener('abort', subscribeLocale(i18n, refresh), { once: true })
  const observer = new win.MutationObserver(() => {
    if (!frame.isConnected || !bar.isConnected || host.closest('[hidden],[inert]')) finish(0, false)
  })
  for (let el: Element | null = host; el; el = el.parentElement) {
    observer.observe(el, {
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'inert'],
    })
  }
  observer.observe(frame.parentElement!, { childList: true })
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  return { close: () => finish(0, false) }
}
