import type { ComponentNode, I18n } from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import {
  createStylePreviewJump,
  jumpCaptions,
  type StylePreviewTarget,
} from './style-preview-jump.js'

export interface StylesheetPreviewSelector {
  selector: string
  context?: string
  media?: readonly string[]
  focusId?: string
}

interface SelectorFrameMatches {
  ids: ReadonlySet<string>
  mediaMatches: boolean
}

export function readStylesheetSelectorMatches(
  frameDoc: Document,
  rule: StylesheetPreviewSelector,
): SelectorFrameMatches | undefined {
  const ids = new Set<string>()
  try {
    for (const node of frameDoc.querySelectorAll(rule.selector)) {
      const id = node.getAttribute('data-sigil-id')
      if (id) ids.add(id)
    }
  } catch {
    return
  }
  const frameView = frameDoc.defaultView
  return {
    ids,
    mediaMatches:
      !frameView || (rule.media?.every((query) => frameView.matchMedia(query).matches) ?? true),
  }
}

export const selectorPreviewLabels = {
  ...jumpCaptions,
  findComponent: ['搜尋相符元件', 'Search matching components'],
  selectorPreview: ['預覽選擇器', 'Preview selector'],
  selectorHeading: ['相符元件', 'Matching components'],
  selectorEmpty: ['此預覽沒有符合選擇器的元件。', 'No page components match this selector.'],
  selectorInvalid: [
    '此預覽無法比對這個選擇器。',
    'This selector could not be matched in the preview.',
  ],
  selectorPosition: ['第 {index}／{total} 個', '{index} of {total}'],
  selectorPrevious: ['上一個元件', 'Previous component'],
  selectorNext: ['下一個元件', 'Next component'],
  selectorPreviousShort: ['上一個', 'Previous'],
  selectorNextShort: ['下一個', 'Next'],
  selectorJumpShort: ['跳至', 'Jump to'],
  selectorScope: ['相符範圍', 'Match scope'],
  selectorScopeAll: ['全部相符', 'All matches'],
  selectorScopeChanged: ['相符有變動', 'Changed matches'],
  selectorScopeAdded: ['新符合', 'New matches'],
  selectorScopeRemoved: ['不再符合', 'No longer matches'],
  selectorScopeShared: ['皆符合', 'Matches both'],
  selectorScopeCount: ['{scope}（{count}）', '{scope} ({count})'],
  selectorScopeEmpty: ['這個範圍沒有相符元件。', 'No components in this match scope.'],
  selectorHidden: ['此元件在這個版面不可見。', 'This component is not visible at this size.'],
  selectorMedia: [
    '目前尺寸不符合此規則的媒體條件。',
    'This size is outside the rule’s media query.',
  ],
} as const

export const selectorPreviewStyles = `
.sigil-stylesheet-selector-preview {padding:8px;border:1px solid var(--sheet-line);border-radius:6px;}
.sigil-stylesheet-selector-preview :is(code,p) {overflow-wrap:anywhere;}
.sigil-stylesheet-selector-context,.sigil-stylesheet-selector-media {color:var(--sheet-muted);font-size:.875em;}
.sigil-stylesheet-selector-preview .sigil-stylesheet-selector-filter:not([hidden]) {
  display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px;
}
.sigil-stylesheet-selector-filter select {inline-size:auto;max-inline-size:100%;}
.sigil-stylesheet-selector-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-stylesheet-selector-actions button[aria-disabled=true] {opacity:.55;}
.sigil-stylesheet-selector-preview .sigil-style-preview-jump:not([hidden]) {display:grid;gap:6px;min-inline-size:0;}
.sigil-stylesheet-selector-preview .sigil-style-preview-jump > div:first-child {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
.sigil-stylesheet-selector-preview .sigil-style-preview-jump-results {display:grid;gap:4px;max-block-size:8rem;overflow:auto;overscroll-behavior:contain;}
.sigil-stylesheet-selector-preview .sigil-style-preview-jump-results button {text-align:start;}
`

const matchScopes = {
  all: 'selectorScopeAll',
  changed: 'selectorScopeChanged',
  added: 'selectorScopeAdded',
  removed: 'selectorScopeRemoved',
  shared: 'selectorScopeShared',
} as const
type MatchScope = keyof typeof matchScopes
type PreviewTarget = StylePreviewTarget & { scope?: 'added' | 'removed' | 'shared' }

export interface StylesheetSelectorView {
  id?: string
  scope: MatchScope
}

export function createStylesheetSelectorPreview(
  doc: Document,
  options: {
    i18n?: I18n
    text(key: keyof typeof selectorPreviewLabels): string
    locate(id?: string): boolean
  },
) {
  const { text } = options
  const element = doc.createElement('section')
  element.className = 'sigil-stylesheet-selector-preview'
  element.hidden = true
  const selector = doc.createElement('code')
  const context = doc.createElement('code')
  context.className = 'sigil-stylesheet-selector-context'
  const media = doc.createElement('p')
  media.className = 'sigil-stylesheet-selector-media'
  const scopeField = doc.createElement('label')
  scopeField.className = 'sigil-stylesheet-selector-filter'
  scopeField.hidden = true
  const scopeCaption = doc.createElement('span')
  const scopeSelect = doc.createElement('select')
  const scopeOptions = (Object.keys(matchScopes) as MatchScope[]).map((scope) => {
    const option = doc.createElement('option')
    option.value = scope
    scopeSelect.append(option)
    return { scope, option }
  })
  scopeField.append(scopeCaption, scopeSelect)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-stylesheet-selector-actions'
  function button(run?: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    if (run) control.addEventListener('click', run)
    return control
  }
  const previous = button(() => goTo(index - 1))
  const next = button(() => goTo(index + 1))
  const jumpTrigger = button()
  actions.append(previous, next, jumpTrigger)
  element.append(selector, context, media, scopeField, status, actions)
  const jump = createStylePreviewJump(element, jumpTrigger, text, goTo, {
    minimumTargets: 2,
    includeIds: true,
    compactClose: true,
    triggerText: () => text('selectorJumpShort'),
  })

  let active: { rule: StylesheetPreviewSelector; root: ComponentNode } | undefined
  let availableTargets: PreviewTarget[] = []
  let targets: PreviewTarget[] = []
  let filter: MatchScope = 'all'
  let compareScopes = false
  let initialId: string | undefined
  let index = -1
  let visible = false
  let mediaMatches = true
  let valid = true
  let comparing = false
  let showSelector = true

  function refreshFilters() {
    scopeField.hidden = !compareScopes
    if (!compareScopes) return
    scopeCaption.textContent = text('selectorScope')
    const counts = { all: availableTargets.length, changed: 0, added: 0, removed: 0, shared: 0 }
    for (const { scope } of availableTargets) {
      if (scope) counts[scope]++
    }
    counts.changed = counts.added + counts.removed
    for (const { scope, option } of scopeOptions) {
      option.textContent = text('selectorScopeCount')
        .replace('{scope}', () => text(matchScopes[scope]))
        .replace('{count}', String(counts[scope]))
      option.disabled = scope !== 'all' && scope !== filter && counts[scope] === 0
    }
    scopeSelect.value = filter
  }

  function updateJump() {
    const counts = new Map<string, number>()
    for (const { path } of targets) counts.set(path, (counts.get(path) ?? 0) + 1)
    jump.update(
      targets.map((target) =>
        counts.get(target.path) === 1
          ? target
          : { ...target, path: target.path + ' · ' + target.id },
      ),
    )
  }

  function goTo(at: number) {
    const target = targets[at]
    if (!target) return
    index = at
    visible = options.locate(target.id)
    render()
  }

  function filterTargets(selectedId?: string) {
    targets =
      filter === 'all'
        ? availableTargets
        : availableTargets.filter(({ scope }) =>
            filter === 'changed' ? scope === 'added' || scope === 'removed' : scope === filter,
          )
    refreshFilters()
    updateJump()
    if (targets.length) {
      goTo(
        Math.max(
          0,
          targets.findIndex(({ id }) => id === selectedId),
        ),
      )
    } else {
      index = -1
      options.locate()
      render()
    }
  }

  scopeSelect.addEventListener('change', () => {
    if (!compareScopes) return
    const selectedId = targets[index]?.id
    filter = scopeSelect.value as MatchScope
    filterTargets(selectedId)
  })

  function render() {
    if (!active) return
    element.setAttribute('aria-label', text('selectorHeading'))
    selector.textContent = active.rule.selector
    selector.hidden = !showSelector
    context.textContent = active.rule.context ?? ''
    context.hidden = !context.textContent
    media.textContent = mediaMatches ? '' : text('selectorMedia')
    media.hidden = mediaMatches
    actions.hidden = targets.length < 2
    previous.textContent = text('selectorPreviousShort')
    previous.setAttribute('aria-label', text('selectorPrevious'))
    previous.setAttribute('aria-disabled', String(index <= 0))
    next.textContent = text('selectorNextShort')
    next.setAttribute('aria-label', text('selectorNext'))
    next.setAttribute('aria-disabled', String(index >= targets.length - 1))
    const current = targets[index]
    const message = !valid
      ? text('selectorInvalid')
      : !current
        ? text(filter === 'all' ? 'selectorEmpty' : 'selectorScopeEmpty')
        : [
            text('selectorPosition')
              .replace('{index}', String(index + 1))
              .replace('{total}', String(targets.length)),
            current.path,
            current.scope && current.scope !== 'shared' && filter !== current.scope
              ? text(matchScopes[current.scope])
              : '',
            visible || comparing ? '' : text('selectorHidden'),
          ]
            .filter(Boolean)
            .join(' · ')
    if (status.textContent !== message) status.textContent = message
  }

  return {
    element,
    readView(): StylesheetSelectorView {
      return { id: targets[index]?.id, scope: filter }
    },
    begin(rule: StylesheetPreviewSelector, root: ComponentNode, view?: StylesheetSelectorView) {
      active = { rule, root }
      availableTargets = []
      targets = []
      index = -1
      filter = view?.scope ?? 'all'
      initialId = view?.id
      compareScopes = false
      valid = mediaMatches = true
      comparing = false
      showSelector = true
      element.hidden = true
    },
    showMatches(
      frames: readonly (SelectorFrameMatches | undefined)[],
      rule: StylesheetPreviewSelector,
      { displaySelector = true, draftComparison = false } = {},
    ) {
      if (!active) return
      const { root } = active
      const selectedId = targets[index]?.id ?? initialId ?? rule.focusId
      initialId = undefined
      active.rule = rule
      showSelector = displaySelector
      availableTargets = []
      const [before, draft] = frames
      compareScopes = !!(draftComparison && before && draft)
      if (!compareScopes) filter = 'all'
      valid = frames.some(Boolean)
      comparing = frames.length > 1
      mediaMatches = comparing || (frames[0]?.mediaMatches ?? true)
      const ids = new Set<string>()
      for (const frame of frames) {
        if (!frame) continue
        for (const id of frame.ids) ids.add(id)
      }
      if (ids.size) {
        function visit(node: ComponentNode, parent: string) {
          const name = componentDisplayName(node, { i18n: options.i18n, root: node === root })
          const path = parent ? parent + ' › ' + name : name
          if (ids.has(node.id)) {
            const scope = compareScopes
              ? before?.ids.has(node.id)
                ? draft?.ids.has(node.id)
                  ? 'shared'
                  : 'removed'
                : 'added'
              : undefined
            availableTargets.push({ id: node.id, path, scope })
          }
          for (const child of node.children ?? []) visit(child, node === root ? '' : path)
        }
        visit(root, '')
      }
      element.hidden = false
      filterTargets(selectedId)
    },
    refresh() {
      render()
      refreshFilters()
      updateJump()
    },
    clear() {
      active = undefined
      availableTargets = []
      targets = []
      jump.close()
      element.hidden = true
    },
    destroy: jump.destroy,
  }
}
