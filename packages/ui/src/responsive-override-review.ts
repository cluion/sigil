import {
  createId,
  findComponentPath,
  findNode,
  type ComponentNode,
  type Engine,
  type ReactiveI18n,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { deviceDeclarations, ownDeviceStyle } from './device-declarations-dialog.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openResponsiveDeclarationEditor } from './responsive-declaration-editor.js'
import { declarationSearchWords } from './style-declaration-search.js'
import { deviceLabel } from './style-device.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

const labels = {
  title: ['檢查頁面裝置覆寫', 'Review page device overrides'],
  back: ['返回裝置覆寫檢查', 'Return to device override review'],
  close: ['關閉', 'Close'],
  about: [
    '查找元件在平板與手機儲存的宣告，並核對上層裝置的同名宣告。',
    'Find declarations stored on tablet and mobile and check the same property on a wider device.',
  ],
  search: ['搜尋覆寫', 'Search overrides'],
  placeholder: ['圖層、CSS 屬性或值', 'Layer, CSS property, or value'],
  device: ['裝置', 'Device'],
  allDevices: ['平板與手機', 'Tablet and mobile'],
  scope: ['圖層範圍', 'Layer scope'],
  relation: ['上層同名宣告', 'Wider declaration'],
  allRelations: ['所有覆寫', 'All overrides'],
  same: ['值相同', 'Same value'],
  different: ['值不同', 'Different value'],
  missing: ['無同名宣告', 'No wider declaration'],
  page: ['整個頁面', 'Entire page'],
  branch: ['{name}及其子圖層', '{name} and its children'],
  one: ['1 筆覆寫', '1 override'],
  count: ['{count} 筆覆寫', '{count} overrides'],
  range: ['顯示 {shown} 筆，共 {count} 筆覆寫', 'Showing {shown} of {count} overrides'],
  noResults: ['沒有相符的覆寫。', 'No matching overrides.'],
  showMore: ['顯示更多覆寫', 'Show more overrides'],
  noFallback: ['上層無同名宣告', 'No matching property on wider devices'],
  original: ['{device}同名宣告', '{device} declaration'],
  compare: ['對照', 'Compare'],
  compareProperty: ['對照 {path} 的 {device} {property}', 'Compare {path} · {device} {property}'],
  edit: ['編輯', 'Edit'],
  editProperty: ['編輯 {path} 的 {device} {property}', 'Edit {path} · {device} {property}'],
  locked: ['已鎖定', 'Locked'],
} as const

const devices = ['tablet', 'mobile'] as const
const pageSize = 30

type Override = {
  nodeId: string
  device: ResponsiveBreakpoint
  property: string
}

type ReviewAction = 'reveal' | 'compare' | 'edit'
type DeclarationRelation = 'all' | 'same' | 'different' | 'missing'

interface ReviewState {
  rootId: string
  branchId: string | null
  scope: 'page' | 'branch'
  device: string
  relation: DeclarationRelation
  query: string
  limit: number
  scrollTop: number
  focus: Override
  action: ReviewAction
}

function sameOverride(first: Override, second: Override) {
  return (
    first.nodeId === second.nodeId &&
    first.device === second.device &&
    first.property === second.property
  )
}

const css = `
.sigil-responsive-override-review {
  --override-surface:var(--chrome-surface,var(--sigil-color-surface,#fff));
  --override-text:var(--chrome-text,var(--sigil-color-text,#172033));
  --override-muted:var(--chrome-muted,var(--sigil-color-muted,#475569));
  --override-line:var(--chrome-line,var(--sigil-color-border,#cbd5e1));
  --override-hover:var(--chrome-tint,var(--sigil-color-surface-2,#f1f5f9));
  --override-focus:var(--sigil-color-focus,var(--chrome-accent,#4f46e5));
  box-sizing:border-box;inline-size:min(46rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);
  padding:0;overflow:hidden;border:1px solid var(--override-line);border-radius:12px;
  color:var(--override-text);background:var(--override-surface);
  box-shadow:0 18px 54px #0f172a40;font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-responsive-override-review[open] {display:flex;flex-direction:column;}
.sigil-responsive-override-review::backdrop {background:#0f172a70;}
.sigil-theme-dark .sigil-responsive-override-review {color-scheme:dark;}
.sigil-responsive-override-review header {
  display:flex;justify-content:space-between;align-items:center;gap:10px;
  padding:10px 14px;border-bottom:1px solid var(--override-line);}
.sigil-responsive-override-review h2 {margin:0;font-size:1.125rem;overflow-wrap:anywhere;}
.sigil-responsive-override-review p {margin:0;color:var(--override-muted);}
.sigil-override-controls {
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:10px 14px;}
.sigil-override-controls :is(p,label:first-of-type) {grid-column:1/-1;}
.sigil-override-controls label:not([hidden]) {display:grid;gap:4px;min-inline-size:0;font-weight:600;}
.sigil-responsive-override-review :is(input,select,button) {
  box-sizing:border-box;min-block-size:44px;min-inline-size:44px;padding:6px 9px;
  color:inherit;font:inherit;background:var(--override-surface);
  border:1px solid var(--override-line);border-radius:6px;}
.sigil-override-controls :is(input,select) {inline-size:100%;min-inline-size:0;}
.sigil-override-controls input {font-size:16px;}
.sigil-responsive-override-review button {cursor:pointer;}
.sigil-responsive-override-review button:hover {background:var(--override-hover);}
.sigil-responsive-override-review :is(input,select,button):focus-visible {
  outline:2px solid var(--override-focus);outline-offset:2px;}
.sigil-override-scroll {
  min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-override-results {padding:4px 14px 14px;}
.sigil-override-results ul {margin:0;padding:0;list-style:none;display:grid;gap:8px;}
.sigil-override-results li {display:grid;grid-template-columns:minmax(0,1fr);gap:6px;}
.sigil-override-results li:has(.sigil-override-actions) {
  grid-template-columns:minmax(0,1fr) auto;align-items:center;
  border:1px solid var(--override-line);border-radius:8px;}
.sigil-override-results .sigil-override-actions {display:flex;flex-wrap:wrap;gap:6px;margin:6px;}
.sigil-override-results li .sigil-override-reveal {
  inline-size:100%;display:grid;gap:3px;text-align:start;overflow-wrap:anywhere;}
.sigil-override-results li:has(.sigil-override-actions) .sigil-override-reveal {border-color:transparent;}
.sigil-override-results .sigil-override-reveal > :first-child {
  display:flex;align-items:baseline;column-gap:10px;flex-wrap:wrap;}
.sigil-override-results li strong {font-weight:650;}
.sigil-override-results li small {font-size:.85rem;color:var(--override-muted);}
.sigil-override-results > button {margin-block-start:10px;}
@media (max-width:420px) {
  .sigil-override-controls,.sigil-override-results li:has(.sigil-override-actions) {
    grid-template-columns:minmax(0,1fr);}
  .sigil-override-results li:has(.sigil-override-actions) {gap:0;}
  .sigil-override-results .sigil-override-actions {justify-self:end;margin:0 8px 8px;}
}
`

export function createResponsiveOverrideReview(options: {
  mount: HTMLElement
  trigger: HTMLButtonElement
  engine: Engine
  i18n: ReactiveI18n
  richText?: Pick<RichTextResolver, 'supports'>
  getPreviewContext?(): { frame: HTMLIFrameElement; device: ResponsiveDevice }
  acceptsStyleDeclaration?(property: string, value: string): boolean
  prepare(): boolean
  reveal(target: Override): void
  compare?(target: Override, onBack: () => void): boolean
}) {
  const { mount, trigger, engine, i18n, richText } = options
  const doc = mount.ownerDocument
  const returnButton = doc.createElement('button')
  returnButton.type = 'button'
  returnButton.className = 'sigil-btn sigil-return-responsive-overrides'
  returnButton.setAttribute('aria-haspopup', 'dialog')
  let session: ReviewState | undefined
  let closeDialog: ((restoreFocus?: boolean) => void) | undefined
  let refreshDialog: (() => void) | undefined
  let translateDialog: (() => void) | undefined
  let editing = true

  function text(key: keyof typeof labels) {
    return uiText(
      i18n,
      'style.override_review_' + key,
      labels[key][i18n.getLocale() === 'en' ? 1 : 0],
    )
  }

  function refreshReturn() {
    const rootId = engine.getTree().id
    if (session && session.rootId !== rootId) session = undefined
    returnButton.hidden = !session || !editing
  }

  function open(from = trigger) {
    if (closeDialog || !editing || !options.prepare()) return
    const rootId = engine.getTree().id
    const previous = from === returnButton && session?.rootId === rootId ? session : undefined
    const branchId = previous ? previous.branchId : engine.getSelection()
    const dialog = doc.createElement('dialog')
    dialog.className = 'sigil-responsive-override-review'
    const style = doc.createElement('style')
    style.textContent = css
    const header = doc.createElement('header')
    const title = doc.createElement('h2')
    title.id = 'sigil-override-review-' + createId()
    dialog.setAttribute('aria-labelledby', title.id)
    const close = doc.createElement('button')
    close.type = 'button'
    header.append(title, close)
    const controls = doc.createElement('div')
    controls.className = 'sigil-override-controls'
    const query = doc.createElement('input')
    query.type = 'search'
    query.autocomplete = 'off'
    query.spellcheck = false
    query.value = previous?.query ?? ''
    const scope = doc.createElement('select')
    const device = doc.createElement('select')
    const relation = doc.createElement('select')
    const status = doc.createElement('p')
    status.setAttribute('role', 'status')
    const more = doc.createElement('button')
    more.type = 'button'
    const scroller = doc.createElement('div')
    scroller.className = 'sigil-override-scroll'
    const results = doc.createElement('div')
    results.className = 'sigil-override-results'
    const list = doc.createElement('ul')
    let limit = previous?.limit ?? pageSize
    let scopeValue = previous?.scope ?? 'page'
    let deviceValue = previous?.device ?? 'all'
    let relationValue: DeclarationRelation = previous?.relation ?? 'all'
    let declarationEditor: ReturnType<typeof openResponsiveDeclarationEditor>
    type ResultControls = {
      target: Override
      reveal: HTMLButtonElement
      compare?: HTMLButtonElement
      edit?: HTMLButtonElement
    }
    let resultControls: ResultControls[] = []

    function activeResult() {
      const focused = doc.activeElement
      const index = resultControls.findIndex(
        ({ reveal, compare, edit }) =>
          focused === reveal || focused === compare || focused === edit,
      )
      const result = resultControls[index]
      if (result) {
        const action: ReviewAction =
          focused === result.edit ? 'edit' : focused === result.compare ? 'compare' : 'reveal'
        return { index, target: result.target, action }
      }
    }

    function field(control: HTMLElement) {
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      label.append(caption, control)
      return { label, caption }
    }
    const searchField = field(query)
    const deviceField = field(device)
    const scopeField = field(scope)
    const relationField = field(relation)
    controls.append(
      searchField.label,
      deviceField.label,
      scopeField.label,
      relationField.label,
      status,
    )
    results.append(list, more)
    scroller.append(controls, results)
    dialog.append(style, header, scroller)

    type Entry = Override & {
      path: string
      value: string
      locked: boolean
      relation: Exclude<DeclarationRelation, 'all'>
      baseline?: { device: 'desktop' | 'tablet'; value: string }
      haystack: string
    }
    let entries: Entry[] = []
    let indexedRoot: ComponentNode | undefined
    let indexedScope: ComponentNode | undefined

    function name(node: ComponentNode) {
      return componentDisplayName(node, { root: node.id === rootId, i18n, richText })
    }

    function index(root: ComponentNode, branch: ComponentNode) {
      indexedRoot = root
      indexedScope = branch
      entries = []
      type Step = { node: ComponentNode; locked: boolean; parent?: Step; path?: string }
      const locked = findComponentPath(root, branch.id).some((node) => node.locked)
      const stack: Step[] = [{ node: branch, locked }]
      for (let step = stack.pop(); step; step = stack.pop()) {
        const { node } = step
        for (const breakpoint of devices) {
          for (const [property, value] of deviceDeclarations(node, breakpoint)) {
            if (!step.path) {
              const names = []
              for (let parent: Step | undefined = step; parent; parent = parent.parent) {
                if (parent.path) {
                  names.push(parent.path)
                  break
                }
                names.push(name(parent.node))
              }
              step.path = names.reverse().join(' › ')
            }
            const baseline = readBaseline(node, breakpoint, property)
            const haystack = [
              step.path,
              node.id,
              node.attributes?.id,
              property,
              value,
              baseline?.value,
              deviceLabel(breakpoint, i18n),
            ]
              .join(' ')
              .normalize('NFKC')
              .toLowerCase()
            entries.push({
              nodeId: node.id,
              device: breakpoint,
              property,
              path: step.path,
              value,
              locked: step.locked,
              relation: baseline ? (baseline.value === value ? 'same' : 'different') : 'missing',
              baseline,
              haystack,
            })
          }
        }
        for (let i = (node.children?.length ?? 0) - 1; i >= 0; i--) {
          const child = node.children![i]!
          stack.push({ node: child, locked: step.locked || !!child.locked, parent: step })
        }
      }
    }

    function readBaseline(
      node: ComponentNode,
      breakpoint: ResponsiveBreakpoint,
      property: string,
    ): Entry['baseline'] {
      const sources =
        breakpoint === 'mobile' ? (['tablet', 'desktop'] as const) : (['desktop'] as const)
      for (const source of sources) {
        const declarations = ownDeviceStyle(node, source)
        if (!declarations || !Object.hasOwn(declarations, property)) continue
        const value = declarations[property]
        if (value) return { device: source, value }
      }
    }

    function translate() {
      title.textContent = text('title')
      close.textContent = text('close')
      dialog.setAttribute('aria-description', text('about'))
      searchField.caption.textContent = text('search')
      query.placeholder = text('placeholder')
      deviceField.caption.textContent = text('device')
      scopeField.caption.textContent = text('scope')
      relationField.caption.textContent = text('relation')
      more.textContent = text('showMore')
      device.replaceChildren(
        newOption('all', text('allDevices')),
        ...devices.map((item) => newOption(item, deviceLabel(item, i18n))),
      )
      device.value = deviceValue
      relation.replaceChildren(
        newOption('all', text('allRelations')),
        newOption('same', text('same')),
        newOption('different', text('different')),
        newOption('missing', text('missing')),
      )
      relation.value = relationValue
      indexedRoot = undefined
      return render()
    }

    function newOption(value: string, caption: string) {
      const option = doc.createElement('option')
      option.value = value
      option.textContent = caption
      return option
    }

    function render(keepFocus = true) {
      const root = engine.getTree()
      if (root.id !== rootId) return finish(false)
      const selected = branchId && branchId !== rootId ? findNode(root, branchId) : undefined
      if (!selected) scopeValue = 'page'
      const branchLabel = selected ? text('branch').replace('{name}', () => name(selected)) : ''
      if (
        scope.options.length !== (selected ? 2 : 1) ||
        scope.options[1]?.textContent !== (selected ? branchLabel : undefined) ||
        scope.options[0]?.textContent !== text('page')
      ) {
        scope.replaceChildren(newOption('page', text('page')))
        if (selected) scope.append(newOption('branch', branchLabel))
      }
      scope.value = scopeValue
      scopeField.label.hidden = !selected
      const branch = scopeValue === 'branch' && selected ? selected : root
      if (indexedRoot !== root || indexedScope !== branch) index(root, branch)
      const terms = declarationSearchWords(query.value)
      const matches = entries.filter(
        (entry) =>
          (deviceValue === 'all' || entry.device === deviceValue) &&
          (relationValue === 'all' || entry.relation === relationValue) &&
          terms.every((term) => entry.haystack.includes(term)),
      )
      const focused = activeResult()
      resultControls = []
      let restored: HTMLButtonElement | undefined
      const rows = matches.slice(0, limit).map((entry) => {
        const row = doc.createElement('li')
        const button = doc.createElement('button')
        button.type = 'button'
        button.className = 'sigil-override-reveal'
        const line = doc.createElement('span')
        const property = doc.createElement('strong')
        property.textContent = entry.property
        const value = doc.createElement('code')
        value.textContent = entry.value
        const breakpoint = doc.createElement('small')
        breakpoint.textContent = deviceLabel(entry.device, i18n)
        line.append(property, value, breakpoint)
        if (entry.locked) {
          const locked = doc.createElement('small')
          locked.textContent = text('locked')
          line.append(locked)
        }
        const location = doc.createElement('small')
        location.textContent = entry.path
        const baseline = doc.createElement('small')
        baseline.textContent = entry.baseline
          ? text('original').replace('{device}', deviceLabel(entry.baseline.device, i18n)) +
            ' · ' +
            entry.baseline.value
          : text('noFallback')
        button.append(line, location, baseline)
        function visit(action: Exclude<ReviewAction, 'edit'>) {
          const { nodeId, device, property } = entry
          if (engine.getTree() !== indexedRoot) {
            render()
            return
          }
          const saved: ReviewState = {
            rootId,
            branchId,
            scope: scopeValue,
            device: deviceValue,
            relation: relationValue,
            query: query.value,
            limit,
            scrollTop: scroller.scrollTop,
            focus: { nodeId, device, property },
            action,
          }
          session = saved
          finish(false)
          if (action === 'reveal') {
            options.reveal(saved.focus)
            return
          }
          function resume() {
            if (session === saved && engine.getTree().id === rootId) open(returnButton)
          }
          if (!options.compare?.(saved.focus, resume)) resume()
        }
        button.addEventListener('click', () => visit('reveal'))
        const result: ResultControls = { target: entry, reveal: button }
        row.append(button)
        const actions = doc.createElement('div')
        actions.className = 'sigil-override-actions'
        function addAction(action: 'compare' | 'edit') {
          const control = doc.createElement('button')
          control.type = 'button'
          control.textContent = text(action)
          control.setAttribute('aria-haspopup', 'dialog')
          const names = {
            path: entry.path,
            device: breakpoint.textContent,
            property: entry.property,
          }
          control.setAttribute(
            'aria-label',
            text(action === 'edit' ? 'editProperty' : 'compareProperty').replace(
              /\{(path|device|property)\}/g,
              (_, key: keyof typeof names) => names[key],
            ),
          )
          result[action] = control
          actions.append(control)
          return control
        }
        if (options.compare) addAction('compare').addEventListener('click', () => visit('compare'))
        if (!entry.locked) addAction('edit').addEventListener('click', () => editOverride(entry))
        if (actions.childElementCount) row.append(actions)
        if (previous && sameOverride(previous.focus, entry)) {
          restored = result[previous.action] ?? button
        }
        resultControls.push(result)
        return row
      })
      list.replaceChildren(...rows)
      more.hidden = matches.length <= limit
      status.textContent =
        matches.length > 1
          ? text(more.hidden ? 'count' : 'range')
              .replace('{count}', String(matches.length))
              .replace('{shown}', String(rows.length))
          : text(matches.length ? 'one' : 'noResults')
      if (keepFocus && focused) {
        const result =
          resultControls.find(({ target }) => sameOverride(target, focused.target)) ??
          resultControls[Math.min(focused.index, resultControls.length - 1)]
        ;(result?.[focused.action] ?? result?.reveal ?? query).focus()
      }
      return restored
    }

    function editOverride(entry: Entry) {
      if (declarationEditor || !dialog.open) return
      if (engine.getTree() !== indexedRoot) {
        render()
        return
      }
      const scrollTop = scroller.scrollTop
      const preview = options.getPreviewContext?.()
      declarationEditor = openResponsiveDeclarationEditor({
        mount,
        engine,
        nodeId: entry.nodeId,
        layerName: entry.path,
        property: entry.property,
        device: entry.device,
        canvasFrame: preview?.frame,
        previewViewportWidth:
          preview && preview.device !== entry.device
            ? COMPARE_DEVICE_WIDTHS[entry.device]
            : undefined,
        accepts: options.acceptsStyleDeclaration,
        isTargetActive: () => dialog.open && editing,
        i18n,
        onClose(applied, restoreFocus) {
          declarationEditor = undefined
          if (!restoreFocus || !dialog.open) return
          if (applied) render(false)
          const control = resultControls.find(({ target }) => sameOverride(target, entry))?.edit
          scroller.scrollTop = control ? scrollTop : 0
          ;(control ?? query).focus({ preventScroll: true })
        },
      })
    }

    function resetList() {
      limit = pageSize
      scroller.scrollTop = 0
      render()
    }

    function finish(restoreFocus = true) {
      if (!closeDialog) return
      closeDialog = undefined
      refreshDialog = undefined
      translateDialog = undefined
      declarationEditor?.close(false)
      dialog.close()
      dialog.remove()
      refreshReturn()
      if (restoreFocus && from.isConnected && !from.closest('[hidden],[inert]')) {
        from.focus({ preventScroll: true })
      }
    }
    closeDialog = finish
    refreshDialog = render
    translateDialog = translate
    query.addEventListener('input', resetList)
    query.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' && resultControls[0]) {
        event.preventDefault()
        resultControls[0].reveal.focus()
      }
    })
    list.addEventListener('keydown', (event) => {
      const focused = activeResult()
      if (!focused || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
      event.preventDefault()
      const { index, action } = focused
      const next = index + (event.key === 'ArrowDown' ? 1 : -1)
      const nextResult = resultControls[next]
      ;(next < 0
        ? query
        : (nextResult?.[action] ??
          nextResult?.reveal ??
          (more.hidden ? resultControls[index]?.[action] : more))
      )?.focus()
    })
    device.addEventListener('change', () => {
      deviceValue = device.value
      resetList()
    })
    scope.addEventListener('change', () => {
      scopeValue = scope.value === 'branch' ? 'branch' : 'page'
      resetList()
    })
    relation.addEventListener('change', () => {
      relationValue = relation.value as DeclarationRelation
      resetList()
    })
    more.addEventListener('click', () => {
      const firstNew = limit
      limit += pageSize
      render()
      resultControls[firstNew]?.reveal.focus()
    })
    close.addEventListener('click', () => finish())
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      finish()
    })
    dialog.addEventListener('close', () => finish())

    try {
      mount.append(dialog)
      const restored = translate()
      dialog.showModal()
      scroller.scrollTop = previous?.scrollTop ?? 0
      ;(restored ?? query).focus({ preventScroll: true })
    } catch (error) {
      finish()
      throw error
    }
  }

  returnButton.addEventListener('click', () => open(returnButton))
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'tree' && event.type !== 'patch') return
    if (session && session.rootId !== engine.getTree().id) refreshReturn()
    refreshDialog?.()
  })
  const unsubscribeLocale = subscribeLocale(i18n, () => {
    returnButton.textContent = text('back')
    translateDialog?.()
  })
  returnButton.textContent = text('back')
  refreshReturn()
  return {
    returnButton,
    open: () => open(),
    setEditing(next: boolean) {
      editing = next
      if (!editing) closeDialog?.(false)
      refreshReturn()
    },
    destroy() {
      closeDialog?.(false)
      unsubscribe()
      unsubscribeLocale()
      returnButton.remove()
    },
  }
}
