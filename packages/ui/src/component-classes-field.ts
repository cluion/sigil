import {
  createId,
  findComponentPath,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { openComponentClassesPreview } from './component-classes-preview.js'
import { componentDisplayName } from './component-name.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { normalizeSearchText } from './search-excerpt.js'
import {
  componentClassNames as classNames,
  splitClassNames as classTokens,
} from './component-class-names.js'
import type { StylePreviewView } from './style-transfer-preview-panel.js'

const labels = {
  title: ['CSS 類別', 'CSS classes'],
  names: ['類別名稱', 'Class names'],
  empty: ['尚未設定 CSS 類別。', 'No CSS classes assigned.'],
  inspect: ['檢查類別 {name}', 'Inspect class {name}'],
  close: ['收合', 'Close'],
  unapplied: ['尚未套用到此元件', 'Pending on this component'],
  remove: ['移除類別 {name}', 'Remove class {name}'],
  apply: ['套用類別', 'Apply classes'],
  preview: ['預覽版面', 'Preview layout'],
  previewFailed: ['目前無法開啟版面預覽。', 'The layout preview could not be opened.'],
  reset: ['捨棄變更', 'Discard changes'],
  library: ['重用本頁類別', 'Reuse page classes'],
  editCss: ['編輯文件樣式表', 'Edit document stylesheets'],
  findCss: ['查找 CSS', 'Find CSS'],
  findCssClass: ['查找類別 {name} 的 CSS 規則', 'Find CSS rules for class {name}'],
  editCssFailed: ['目前無法開啟文件樣式表。', 'The document stylesheets could not be opened.'],
  rename: ['改名', 'Rename'],
  renameClass: ['重新命名 CSS 類別 {name}', 'Rename CSS class {name}'],
  renameFailed: ['目前無法開啟類別改名。', 'Class renaming could not be opened.'],
  search: ['搜尋本頁類別', 'Search page classes'],
  add: ['加入類別 {name}', 'Add class {name}'],
  inList: ['已在清單', 'In class list'],
  find: ['查找圖層', 'Find layers'],
  findClass: ['查找使用類別 {name} 的圖層', 'Find layers using class {name}'],
  findFailed: ['目前無法開啟圖層搜尋。', 'Layer search could not be opened.'],
  used: ['{count} 個元件', '{count} components'],
  usedOne: ['1 個元件', '1 component'],
  noResults: ['找不到相符的頁面類別。', 'No matching page classes.'],
  more: ['顯示更多類別', 'Show more classes'],
  locked: [
    '解鎖元件或其容器後即可變更類別。',
    'Unlock the component or its container to edit classes.',
  ],
  changed: [
    '類別清單已更新。可先複製草稿，再捨棄變更以載入最新清單。',
    'The class list changed. You can copy your draft before discarding it to reload the list.',
  ],
  applied: ['已套用類別。', 'Classes applied.'],
  failed: [
    '無法套用類別，請確認目前選取的元件。',
    'Classes could not be applied. Check the selected component.',
  ],
} as const

const css = `
.sigil-component-classes {min-inline-size:0;}
.sigil-component-classes-body {display:grid;gap:8px;min-inline-size:0;}
.sigil-component-classes :is(h4,p,ul) {margin:0;}
.sigil-component-classes :is(input,button,summary) {min-block-size:44px;}
.sigil-component-classes :is(input,button) {box-sizing:border-box;min-inline-size:0;}
.sigil-component-classes input {inline-size:100%;font-size:16px;}
.sigil-component-classes form {display:grid;gap:4px;}
.sigil-component-classes button {max-inline-size:100%;white-space:normal;overflow-wrap:anywhere;}
.sigil-component-class-actions,.sigil-component-class-chips {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-component-classes ul {padding:0;list-style:none;}
.sigil-component-class-chips li {display:flex;align-items:center;gap:2px;min-inline-size:0;max-inline-size:100%;}
.sigil-component-class-chips button {display:inline-flex;align-items:center;gap:6px;text-align:start;}
.sigil-component-classes code {font:inherit;font-family:ui-monospace,monospace;min-inline-size:0;overflow-wrap:anywhere;}
.sigil-component-class-chips [data-class-chip] {flex:none;min-inline-size:44px;justify-content:center;}
.sigil-component-class-chips [aria-expanded=true] {background:var(--sigil-color-accent-soft,#eef2ff);}
.sigil-component-class-inspection:not([hidden]) {display:grid;gap:6px;min-inline-size:0;padding:8px;
  border:1px solid var(--sigil-color-border,#d4d8e3);border-radius:8px;}
.sigil-component-class-inspection header {display:flex;align-items:center;justify-content:space-between;gap:6px;}
.sigil-component-class-inspection header button {flex:none;}
.sigil-component-class-library {border-block-start:1px solid var(--sigil-color-border,#d4d8e3);}
.sigil-component-class-library summary {box-sizing:border-box;cursor:pointer;padding-block:10px;font-weight:600;}
.sigil-component-class-library[open] > :not(summary) {margin-block-start:6px;}
.sigil-component-class-results {display:grid;gap:4px;max-block-size:14rem;overflow:auto;overscroll-behavior:contain;}
.sigil-component-class-results li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;}
.sigil-component-class-results li:has([data-find-class-css],[data-rename-class]) {grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-component-class-results li:has([data-find-class-css],[data-rename-class]) [data-page-class] {grid-column:1/-1;}
.sigil-component-class-results li:has([data-find-class-css]):has([data-rename-class]):has([data-find-class-layers]) {grid-template-columns:repeat(3,minmax(0,1fr));}
.sigil-component-class-results button[data-page-class] {display:grid;gap:2px;align-content:center;text-align:start;}
.sigil-component-class-results button[data-page-class] small {font-size:.85em;}
.sigil-component-classes :is(button,summary,input):focus-visible {
  outline:2px solid var(--sigil-color-accent,#4338ca);outline-offset:-2px;
}
.sigil-component-classes [hidden] {display:none;}
`

const pageSize = 12
const catalogue = new WeakMap<
  ComponentNode,
  readonly { name: string; count: number; searchable: string }[]
>()

function classesOnPage(root: ComponentNode) {
  const cached = catalogue.get(root)
  if (cached) return cached
  const counts = new Map<string, number>()
  const pending = [root]
  while (pending.length) {
    const node = pending.pop()!
    for (const token of classNames(node)) counts.set(token, (counts.get(token) ?? 0) + 1)
    for (const child of node.children ?? []) pending.push(child)
  }
  const classes = [...counts]
    .sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b))
    .map(([name, count]) => ({ name, count, searchable: normalizeSearchText(name) }))
  catalogue.set(root, classes)
  return classes
}

export interface ClassUsageOrigin {
  componentId: string
  restore(): boolean
}

export function createComponentClassesField(
  doc: Document,
  engine: Engine,
  i18n?: I18n,
  {
    compact = false,
    findUses,
    editCss,
    renameClass,
    canvas,
  }: {
    compact?: boolean
    findUses?: (name: string, origin: ClassUsageOrigin) => boolean
    editCss?: (trigger: HTMLElement, className?: string, componentId?: string) => boolean
    renameClass?: (trigger: HTMLElement, name: string) => boolean
    canvas?: { frame: HTMLIFrameElement; getDevice(): ResponsiveDevice }
  } = {},
) {
  const t = (key: keyof typeof labels) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'component_classes.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const button = () => {
    const control = doc.createElement('button')
    control.type = 'button'
    control.className = 'sigil-btn sigil-btn--ghost'
    return control
  }
  const textInput = () => {
    const input = doc.createElement('input')
    input.className = 'sigil-input'
    input.spellcheck = false
    input.autocapitalize = 'none'
    input.autocomplete = 'off'
    return input
  }

  const id = 'sigil-component-classes-' + createId()
  const element = compact ? doc.createElement('details') : doc.createElement('section')
  element.className = 'sigil-component-classes'
  element.setAttribute('aria-labelledby', id)
  const style = doc.createElement('style')
  style.textContent = css
  const title = compact ? doc.createElement('summary') : doc.createElement('h4')
  title.className = 'sigil-section-title'
  title.id = id
  const chips = doc.createElement('ul')
  chips.className = 'sigil-component-class-chips'
  chips.setAttribute('role', 'list')
  const empty = doc.createElement('p')
  empty.className = 'sigil-muted'
  const inspection = doc.createElement('section')
  inspection.className = 'sigil-component-class-inspection'
  inspection.id = id + '-inspection'
  inspection.hidden = true
  const inspectionHead = doc.createElement('header')
  const inspectionName = doc.createElement('code')
  inspectionName.id = id + '-inspected-class'
  inspection.setAttribute('aria-labelledby', inspectionName.id)
  const closeInspection = button()
  inspectionHead.append(inspectionName, closeInspection)
  const inspectionStatus = doc.createElement('p')
  inspectionStatus.className = 'sigil-muted'
  inspectionStatus.setAttribute('role', 'status')
  const inspectionActions = doc.createElement('div')
  inspectionActions.className = 'sigil-component-class-actions'
  const inspectFind = findUses && button()
  const inspectRules = editCss && button()
  const inspectRename = renameClass && button()
  if (inspectFind) inspectionActions.append(inspectFind)
  if (inspectRules) {
    inspectRules.setAttribute('aria-haspopup', 'dialog')
    inspectionActions.append(inspectRules)
  }
  if (inspectRename) {
    inspectRename.setAttribute('aria-haspopup', 'dialog')
    inspectionActions.append(inspectRename)
  }
  inspection.append(inspectionHead, inspectionStatus, inspectionActions)
  const form = doc.createElement('form')
  const namesLabel = doc.createElement('label')
  namesLabel.className = 'sigil-field-label'
  const names = textInput()
  names.id = namesLabel.htmlFor = id + '-names'
  names.placeholder = 'workshop-card featured'
  const actions = doc.createElement('div')
  actions.className = 'sigil-component-class-actions'
  const apply = button()
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  const reset = button()
  const showPreview = canvas && button()
  actions.append(apply)
  if (showPreview) {
    showPreview.setAttribute('aria-haspopup', 'dialog')
    actions.append(showPreview)
  }
  actions.append(reset)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.className = 'sigil-muted'
  const library = doc.createElement('details')
  library.className = 'sigil-component-class-library'
  const summary = doc.createElement('summary')
  const searchLabel = doc.createElement('label')
  searchLabel.className = 'sigil-field-label'
  const search = textInput()
  search.type = 'search'
  search.id = searchLabel.htmlFor = id + '-search'
  const results = doc.createElement('ul')
  results.className = 'sigil-component-class-results'
  results.setAttribute('role', 'list')
  const libraryEmpty = doc.createElement('p')
  libraryEmpty.className = 'sigil-muted'
  const more = button()
  form.append(namesLabel, names, chips, empty, inspection, actions)
  library.append(summary, searchLabel, search, results, libraryEmpty, more)
  const body = doc.createElement('div')
  body.className = 'sigil-component-classes-body'
  body.append(form, status, library)
  const stylesheets = editCss && button()
  if (stylesheets) {
    stylesheets.setAttribute('aria-haspopup', 'dialog')
    body.append(stylesheets)
    stylesheets.addEventListener('click', () => {
      openCss(stylesheets)
    })
  }
  element.append(title, style, body)

  let target: string | undefined
  let binding = 0
  let original = ''
  let appliedNames: string[] = []
  let inspected: string | undefined
  let locked = false
  let stale = false
  let limit = pageSize
  let message: 'applied' | 'failed' | 'findFailed' | 'previewFailed' | undefined
  let preview: ReturnType<typeof openComponentClassesPreview>
  let previewView: StylePreviewView | undefined
  function usageLabel(count: number) {
    return count === 1 ? t('usedOne') : t('used').replace('{count}', String(count))
  }
  function libraryLayerAction(name: string) {
    return Array.from(results.querySelectorAll<HTMLButtonElement>('[data-find-class-layers]')).find(
      (button) => button.dataset.findClassLayers === name,
    )
  }
  function findLayers(name: string, fromLibrary = false) {
    const componentId = target
    if (!componentId || !element.isConnected || engine.getSelection() !== componentId) return
    const savedBinding = binding
    const savedOriginal = original
    const savedDraft = names.value
    const savedSearch = search.value
    const savedLimit = limit
    if (
      findUses?.(name, {
        componentId,
        restore() {
          if (
            target !== componentId ||
            engine.getSelection() !== componentId ||
            !element.isConnected
          )
            return false
          if (savedBinding !== binding && !dirty()) {
            original = savedOriginal
            names.value = savedDraft
          }
          if (compact) (element as HTMLDetailsElement).open = true
          if (fromLibrary) {
            library.open = true
            search.value = savedSearch
            limit = savedLimit
          } else inspected = name
          refresh()
          const action = fromLibrary
            ? libraryLayerAction(name)
            : inspected === name && inspectFind && !inspectFind.hidden
              ? inspectFind
              : undefined
          ;(action ?? names).focus()
          return true
        },
      })
    )
      return
    message = 'findFailed'
    status.hidden = false
    status.textContent = t(message)
  }
  function openRename(trigger: HTMLElement, name: string) {
    if (element.isConnected && target === engine.getSelection() && renameClass?.(trigger, name))
      return
    status.hidden = false
    status.textContent = t('renameFailed')
  }
  function openCss(trigger: HTMLElement, className?: string) {
    if (
      !element.isConnected ||
      !target ||
      engine.getSelection() !== target ||
      editCss?.(trigger, className, target)
    )
      return
    status.hidden = false
    status.textContent = t('editCssFailed')
  }
  const draft = () => classTokens(names.value).join(' ')
  const dirty = () => draft() !== original

  function setNames(tokens: readonly string[]) {
    names.value = tokens.join(' ')
    message = undefined
    render()
  }

  function renderLibrary(tokens: readonly string[]) {
    if (!library.open) return
    const active = doc.activeElement as HTMLElement | null
    const focusedClass = results.contains(active) ? active?.dataset.findClassLayers : undefined
    const query = normalizeSearchText(search.value)
    const used = new Set(tokens)
    const matches = classesOnPage(engine.getTree()).filter(
      ({ name, searchable }) =>
        (findUses || editCss || renameClass || !used.has(name)) && searchable.includes(query),
    )
    const rows = matches.slice(0, limit).map(({ name, count }) => {
      const item = doc.createElement('li')
      const add = button()
      add.dataset.pageClass = ''
      const included = used.has(name)
      add.disabled = locked || included
      const token = doc.createElement('code')
      token.textContent = name
      const usage = doc.createElement('small')
      usage.textContent = usageLabel(count)
      if (included) usage.prepend(t('inList') + ' · ')
      add.setAttribute(
        'aria-label',
        (included ? name : t('add').replace('{name}', () => name)) + ', ' + usage.textContent,
      )
      add.append(token, usage)
      add.addEventListener('click', () => {
        setNames([...classTokens(names.value), name])
        ;(apply.disabled ? names : apply).focus()
      })
      item.append(add)
      if (findUses) {
        const find = button()
        find.dataset.findClassLayers = name
        find.textContent = t('find')
        find.setAttribute(
          'aria-label',
          t('findClass').replace('{name}', () => name),
        )
        find.addEventListener('click', () => findLayers(name, true))
        item.append(find)
      }
      if (editCss) {
        const rules = button()
        rules.dataset.findClassCss = ''
        rules.setAttribute('aria-haspopup', 'dialog')
        rules.textContent = t('findCss')
        rules.setAttribute(
          'aria-label',
          t('findCssClass').replace('{name}', () => name),
        )
        rules.addEventListener('click', () => openCss(rules, name))
        item.append(rules)
      }
      if (renameClass) {
        const rename = button()
        rename.dataset.renameClass = ''
        rename.setAttribute('aria-haspopup', 'dialog')
        rename.textContent = t('rename')
        rename.setAttribute(
          'aria-label',
          t('renameClass').replace('{name}', () => name),
        )
        rename.addEventListener('click', () => openRename(rename, name))
        item.append(rename)
      }
      return item
    })
    results.replaceChildren(...rows)
    libraryEmpty.hidden = matches.length > 0
    more.hidden = matches.length <= limit
    if (focusedClass) (libraryLayerAction(focusedClass) ?? search).focus({ preventScroll: true })
  }

  function focusChip(name: string, preventScroll = true) {
    const chip = Array.from(chips.querySelectorAll<HTMLButtonElement>('[data-inspect-class]')).find(
      (button) => button.dataset.inspectClass === name,
    )
    ;(chip ?? names).focus({ preventScroll })
  }

  function hideInspection() {
    const name = inspected
    inspected = undefined
    render()
    if (name) focusChip(name, false)
  }

  function renderInspection() {
    inspection.hidden = inspected === undefined
    if (inspected === undefined) return
    const name = inspected
    const count = classesOnPage(engine.getTree()).find((entry) => entry.name === name)?.count ?? 0
    inspectionName.textContent = name
    closeInspection.textContent = t('close')
    const description = appliedNames.includes(name)
      ? usageLabel(count)
      : usageLabel(count) + ' · ' + t('unapplied')
    if (inspectionStatus.textContent !== description) inspectionStatus.textContent = description
    if (inspectFind) {
      inspectFind.hidden = !count
      inspectFind.textContent = t('find')
      inspectFind.setAttribute(
        'aria-label',
        t('findClass').replace('{name}', () => name),
      )
    }
    if (inspectRules) {
      inspectRules.textContent = t('findCss')
      inspectRules.setAttribute(
        'aria-label',
        t('findCssClass').replace('{name}', () => name),
      )
    }
    if (inspectRename) {
      inspectRename.hidden = !count
      inspectRename.textContent = t('rename')
      inspectRename.setAttribute(
        'aria-label',
        t('renameClass').replace('{name}', () => name),
      )
    }
  }

  function render() {
    const tokens = classTokens(names.value)
    if (inspected !== undefined && !tokens.includes(inspected)) inspected = undefined
    const current = doc.activeElement as HTMLElement | null
    const focusToken = current?.dataset.classChip
    const focusInspection = current?.dataset.inspectClass
    const pills = tokens.map((name, index) => {
      const item = doc.createElement('li')
      const token = doc.createElement('code')
      token.textContent = name
      if (findUses || editCss || renameClass) {
        const inspect = button()
        inspect.dataset.inspectClass = name
        inspect.setAttribute('aria-controls', inspection.id)
        inspect.setAttribute('aria-expanded', String(inspected === name))
        inspect.setAttribute(
          'aria-label',
          t('inspect').replace('{name}', () => name),
        )
        inspect.append(token)
        inspect.addEventListener('click', () => {
          if (inspected === name) return hideInspection()
          inspected = name
          render()
          const next = Array.from(inspectionActions.querySelectorAll('button')).find(
            (action) => !action.hidden,
          )
          ;(next ?? closeInspection).focus()
        })
        item.append(inspect)
      } else item.append(token)
      const remove = button()
      remove.disabled = locked
      remove.dataset.classChip = name
      remove.setAttribute(
        'aria-label',
        t('remove').replace('{name}', () => name),
      )
      const icon = doc.createElement('span')
      icon.setAttribute('aria-hidden', 'true')
      icon.textContent = '×'
      remove.append(icon)
      remove.addEventListener('click', () => {
        setNames(classTokens(names.value).filter((entry) => entry !== name))
        const buttons = chips.querySelectorAll<HTMLButtonElement>('[data-class-chip]')
        ;(buttons[Math.min(index, buttons.length - 1)] ?? names).focus()
      })
      item.append(remove)
      return item
    })
    chips.replaceChildren(...pills)
    if (focusToken && !locked)
      Array.from(chips.querySelectorAll<HTMLButtonElement>('[data-class-chip]'))
        .find((button) => button.dataset.classChip === focusToken)
        ?.focus({ preventScroll: true })
    if (focusInspection) focusChip(focusInspection)
    renderInspection()
    empty.hidden = tokens.length > 0
    names.readOnly = locked
    apply.disabled = locked || stale || !dirty()
    if (showPreview) {
      showPreview.hidden = !dirty()
      showPreview.disabled = apply.disabled
    }
    reset.hidden = !dirty() && !stale
    const feedback =
      message === 'findFailed'
        ? t(message)
        : locked
          ? t('locked')
          : stale
            ? t('changed')
            : message
              ? t(message)
              : ''
    if (status.textContent !== feedback) status.textContent = feedback
    status.hidden = !feedback
    renderLibrary(tokens)
  }

  function refreshLocale() {
    title.textContent = t('title')
    empty.textContent = t('empty')
    namesLabel.textContent = t('names')
    apply.textContent = t('apply')
    if (showPreview) showPreview.textContent = t('preview')
    reset.textContent = t('reset')
    summary.textContent = t('library')
    searchLabel.textContent = t('search')
    libraryEmpty.textContent = t('noResults')
    more.textContent = t('more')
    if (stylesheets) stylesheets.textContent = t('editCss')
    render()
  }

  function refresh() {
    const path = target ? findComponentPath(engine.getTree(), target) : []
    const live = path.at(-1)
    locked = !live || path.some((node) => node.locked)
    appliedNames = classNames(live)
    const value = appliedNames.join(' ')
    stale = value !== original && dirty() && draft() !== value
    if (value !== original && !stale) original = names.value = value
    render()
  }

  closeInspection.addEventListener('click', hideInspection)
  inspection.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return
    event.stopPropagation()
    event.preventDefault()
    hideInspection()
  })
  inspectFind?.addEventListener('click', () => {
    if (inspected !== undefined) findLayers(inspected)
  })
  inspectRules?.addEventListener('click', () => {
    if (inspected !== undefined) openCss(inspectRules, inspected)
  })
  inspectRename?.addEventListener('click', () => {
    if (inspected !== undefined) openRename(inspectRename, inspected)
  })
  names.addEventListener('input', (event) => {
    if ((event as InputEvent).isComposing) return
    message = undefined
    render()
  })
  names.addEventListener('compositionend', render)
  names.addEventListener('paste', (event) => {
    if (locked) return
    const text = event.clipboardData?.getData('text/plain')
    if (!text || !/[\r\n]/u.test(text)) return
    event.preventDefault()
    names.setRangeText(
      text.replace(/[\r\n]+/gu, ' '),
      names.selectionStart!,
      names.selectionEnd!,
      'end',
    )
    message = undefined
    render()
  })
  reset.addEventListener('click', () => {
    names.value = original
    message = undefined
    refresh()
    names.focus()
  })
  function editableTarget() {
    if (apply.disabled || !target || engine.getSelection() !== target || !element.isConnected)
      return
    const path = findComponentPath(engine.getTree(), target)
    const node = path.at(-1)
    if (!node || path.some((entry) => entry.locked) || classNames(node).join(' ') !== original) {
      refresh()
      return
    }
    return node
  }
  function applyDraft(restoreFocus: boolean) {
    const node = editableTarget()
    if (!node) return false
    const value = draft()
    engine.batch(() =>
      engine.update(node.id, {
        className: value,
        ...(attribute(node, 'class') !== undefined && { removeAttributes: ['class'] }),
      }),
    )
    const applied =
      classNames(findComponentPath(engine.getTree(), node.id).at(-1)).join(' ') === value
    if (target === node.id && engine.getSelection() === node.id) {
      message = applied ? 'applied' : 'failed'
      if (restoreFocus) names.focus({ preventScroll: true })
      refresh()
    }
    return applied
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    applyDraft(true)
  })
  showPreview?.addEventListener('click', () => {
    const node = editableTarget()
    if (!node || !canvas || preview) return
    const savedBinding = binding
    const className = draft()
    try {
      preview = openComponentClassesPreview({
        canvasFrame: canvas.frame,
        device: canvas.getDevice(),
        engine,
        i18n,
        trigger: showPreview,
        target: { id: node.id, path: componentDisplayName(node, { i18n }) },
        className,
        previous: previewView,
        isCurrent: () =>
          binding === savedBinding &&
          engine.getSelection() === node.id &&
          draft() === className &&
          !apply.disabled &&
          element.isConnected,
        apply: () => applyDraft(false),
        onClose(view, restoreFocus) {
          preview = undefined
          if (binding !== savedBinding || engine.getSelection() !== node.id) return
          previewView = view
          if (restoreFocus && element.isConnected) names.focus({ preventScroll: true })
        },
      })
    } catch {
      preview = undefined
    }
    if (!preview) {
      message = 'previewFailed'
      render()
    }
  })
  library.addEventListener('toggle', () => renderLibrary(classTokens(names.value)))
  search.addEventListener('input', () => {
    limit = pageSize
    renderLibrary(classTokens(names.value))
  })
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    renderLibrary(classTokens(names.value))
    results.children[firstNew]?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  })

  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'patch' || !target || !element.isConnected) return
    const { patch } = event
    if (
      patch.type !== 'update' ||
      patch.className !== undefined ||
      patch.locked !== undefined ||
      Object.keys(patch.attrs ?? {}).some((key) => key.toLowerCase() === 'class') ||
      patch.removeAttributes?.some((key) => key.toLowerCase() === 'class')
    )
      refresh()
  })

  return {
    element,
    reveal(id: string) {
      if (target !== id || engine.getSelection() !== id || !element.isConnected || locked) return
      if (element instanceof HTMLDetailsElement) element.open = true
      return names
    },
    bind(id: string) {
      if (target !== id) {
        target = id
        binding++
        previewView = undefined
        inspected = undefined
        original = names.value = search.value = ''
        message = undefined
        library.open = false
        limit = pageSize
      }
      refresh()
      refreshLocale()
    },
    refreshLocale,
    destroy() {
      target = undefined
      preview?.close(false)
      unsubscribe()
    },
  }
}
