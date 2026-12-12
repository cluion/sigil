import type { ComponentNode } from '@cluion/sigil-core'
import {
  createLayerPickControls,
  type LayerPickHistory,
  type PickDirection,
  type PickPreview,
} from './layer-pick-history.js'

type BatchText = (key: string, zh: string, en: string) => string

const icons = {
  step: 'M5 5h8M5 12h5M5 19h8M15 8l4 4-4 4',
  review: 'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 15l5 5M8 10l2 2 4-4',
  choose: 'M4 4h16v16H4zM8 12l3 3 5-6',
  group: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  batch: 'M4 6h4m4 0h8M4 12h10m4 0h2M4 18h1m4 0h11M8 4v4h4V4zM14 10v4h4v-4zM5 16v4h4v-4z',
}

export function resultTool(doc: Document, name: keyof typeof icons) {
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-layer-result-tool'
  button.dataset.resultTool = name
  button.hidden = true
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[name])
  svg.append(path)
  button.append(svg, doc.createElement('span'))
  return button
}

export function labelResultTool(button: HTMLButtonElement, label: string) {
  button.title = label
  button.toggleAttribute('data-short', label.length <= 4)
  button.setAttribute('aria-label', label)
  button.lastElementChild!.textContent = label
}

type Scope = { root: ComponentNode; query: string }
type PickState = { retained?: ReadonlySet<string>; count: number; anchor?: string }
const historyLimit = 50
export type LayerPickAction =
  | 'all'
  | 'none'
  | 'invert'
  | { id: string; extend: boolean }
  | { only: readonly string[]; reviewed?: boolean }

export function createLayerResultPicker(doc: Document, list: HTMLElement, text: BatchText) {
  const toggle = resultTool(doc, 'choose')
  toggle.setAttribute('aria-controls', list.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-result-selection'
  actions.hidden = true
  const commands = ['all', 'none', 'invert'] as const
  const buttons = commands.map(() => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    actions.append(button)
    return button
  })
  let preview: PickPreview | undefined
  const controls = createLayerPickControls(doc, text, (direction) => preview?.(direction))
  actions.append(controls.element)
  const past: PickState[] = []
  const future: PickState[] = []
  let scope: Scope | undefined
  let anchor: string | undefined
  let ids: string[] = []
  let eligible = new Set<string>()
  let source: readonly { node: { id: string } }[] | undefined

  function resetHistory() {
    anchor = undefined
    past.length = 0
    future.length = 0
  }

  function setScope(next?: Scope) {
    scope = next
    preview = undefined
    resetHistory()
    controls.update(undefined, 0)
    ids = []
    source = undefined
    eligible = new Set()
    actions.hidden = !scope
    toggle.setAttribute('aria-pressed', String(!!scope))
    list.toggleAttribute('data-choosing-matches', !!scope)
  }

  function sync(current: Scope | undefined, matches: readonly { node: { id: string } }[]) {
    toggle.hidden = !current
    if (!scope) return
    if (scope.root.id !== current?.root.id || scope.query !== current.query) {
      setScope()
      return
    }
    if (scope.root !== current.root) resetHistory()
    scope = current
    if (source === matches) return
    if (
      source &&
      (ids.length !== matches.length || matches.some(({ node }, i) => node.id !== ids[i]))
    )
      resetHistory()
    source = matches
    ids = matches.map(({ node }) => node.id)
    eligible = new Set(ids)
  }

  function select(action: LayerPickAction, excluded: ReadonlySet<string>) {
    if (typeof action === 'string') {
      anchor = undefined
      if (action === 'none') return new Set<string>()
      return new Set(action === 'all' ? ids : excluded)
    }
    if ('only' in action) {
      const next = new Set(action.only.filter((id) => eligible.has(id)))
      if (action.only.length && !next.size) return
      anchor = undefined
      return next
    }
    const { id, extend } = action
    if (!eligible.has(id)) return
    const end = ids.indexOf(id)
    const start = extend && anchor ? ids.indexOf(anchor) : end
    const include = excluded.has(id)
    if (!extend || !anchor) anchor = id
    const first = Math.min(start, end)
    const last = Math.max(start, end)
    return new Set(
      ids.filter((key, index) => (index >= first && index <= last ? include : !excluded.has(key))),
    )
  }

  function selection(
    action: LayerPickAction | PickDirection,
    excluded: ReadonlySet<string>,
    retained?: ReadonlySet<string>,
  ): PickState | undefined {
    if (!scope) return
    // Selections are immutable. Reuse their sets and remember the Shift anchor with each step.
    const before = { retained, anchor, count: ids.length - excluded.size }
    if (action === 'undo' || action === 'redo') {
      const target = (action === 'undo' ? past : future).pop()
      if (!target) return
      ;(action === 'undo' ? future : past).push(before)
      anchor = target.anchor
      return target
    }
    const next = select(action, excluded)
    if (!next) return
    const implicit =
      typeof action === 'object' &&
      'only' in action &&
      action.reviewed &&
      next.size === ids.length &&
      ids.length > 1
    if (
      !(implicit && retained) &&
      next.size === before.count &&
      ids.every((id) => next.has(id) !== excluded.has(id))
    ) {
      anchor = before.anchor
      return
    }
    past.push(before)
    if (past.length > historyLimit) past.shift()
    future.length = 0
    return { retained: implicit ? undefined : next, count: next.size, anchor }
  }

  function history(step: LayerPickHistory['step']): LayerPickHistory {
    const state: LayerPickHistory = {
      undo: past.at(-1),
      redo: future.at(-1),
      step,
      setPreview(listener) {
        preview = listener
      },
    }
    controls.update(state, ids.length)
    return state
  }

  function paint(rows: readonly HTMLButtonElement[], excluded: ReadonlySet<string>) {
    if (!scope) return
    for (const row of rows) {
      const id = row.dataset.layerResult!
      const canPick = eligible.has(id)
      if (!row.hasAttribute('role')) {
        row.setAttribute('role', 'checkbox')
        row.setAttribute('aria-disabled', String(!canPick))
      }
      const checked = String(canPick && !excluded.has(id))
      if (checked !== row.getAttribute('aria-checked')) row.setAttribute('aria-checked', checked)
    }
  }

  function refreshLocale() {
    controls.translate()
    labelResultTool(toggle, text('choose', '勾選批次範圍', 'Choose batch layers'))
    toggle.title = text(
      'choose_hint',
      '勾選批次範圍，按住 Shift 可連選',
      'Choose batch layers. Shift-click to select a range.',
    )
    const labels = [
      text('choose_all', '全選', 'All'),
      text('choose_none', '全不選', 'None'),
      text('choose_invert', '反選', 'Invert'),
    ]
    buttons.forEach((button, index) => (button.textContent = labels[index]!))
  }

  setScope()
  return {
    toggle,
    actions,
    get active() {
      return !!scope
    },
    get eligible(): ReadonlySet<string> {
      return eligible
    },
    setScope,
    sync,
    history,
    selection,
    paint,
    refreshLocale,
    bind(signal: AbortSignal, apply: (action: LayerPickAction) => void) {
      buttons.forEach((button, index) =>
        button.addEventListener('click', () => apply(commands[index]!), { signal }),
      )
    },
  }
}
