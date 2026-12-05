import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import {
  inspectAnchorReferences,
  type AnchorReferenceRow,
  type AnchorReferenceKind,
} from './anchor-references.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'

export interface AnchorReferencesResume {
  targetId: string
  query: string
  filter: 'all' | AnchorReferenceKind
  limit: number
  sourceId: string
  attribute: string
  /** Zero-based position in the filtered results when the author left. */
  index: number
  scrollTop: number
}

export interface AnchorReferencesDialogOptions {
  mount: HTMLElement
  engine: Engine
  nodeId: string
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
  trigger?: HTMLElement
  device?: ResponsiveDevice
  resume?: AnchorReferencesResume
  onReveal?(
    sourceId: string,
    device: ResponsiveDevice | undefined,
    state: AnchorReferencesResume,
  ): void
  onClose?(reason: 'done' | 'dismiss'): void
}

const words = {
  title: ['查看錨點參照', 'Show anchor references'],
  close: ['關閉', 'Close'],
  search: ['搜尋來源、區段或屬性值', 'Search sources, sections or attribute values'],
  clear: ['清除搜尋', 'Clear search'],
  filter: ['來源類型', 'Source type'],
  all: ['所有類型', 'All types'],
  contents: ['目錄連結', 'Contents link'],
  image: ['圖片連結', 'Image link'],
  inline: ['文字內連結', 'Inline link'],
  link: ['頁內連結', 'Page link'],
  attribute: ['屬性參照', 'Attribute reference'],
  count: ['參照共 {total} 筆', 'References ({total})'],
  matches: ['符合 {n} 筆，共 {total} 筆', 'Matches ({n} of {total})'],
  duplicate: [
    '多個元件使用 {name}。這些參照共用同一個名稱，無法指定其中一個元件。',
    'Several components use {name}. These references share the name and do not identify a single component.',
  ],
  empty: ['此頁目前沒有指向這個錨點的參照。', 'This page has no references to this anchor.'],
  noMatches: ['沒有符合的參照。', 'No matching references.'],
  stale: [
    '所選元件或其錨點已變更。請重新核對後再前往來源。',
    'The selected component or its anchor changed. Review it again before opening a source.',
  ],
  missing: ['所選元件目前沒有可檢查的錨點。', 'The selected component has no anchor to inspect.'],
  changed: [
    '參照已變更，請從最新結果選取來源。',
    'The reference changed. Choose a source from the updated results.',
  ],
  refresh: ['重新核對', 'Review again'],
  managed: ['由宿主管理，無法定位', 'Unavailable on canvas (host-managed)'],
  hidden: ['已隱藏，無法定位', 'Unavailable on canvas (hidden)'],
  locked: ['已鎖定', 'Locked'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  reveal: ['前往來源', 'Go to source'],
  revealOn: ['在{device}查看', 'View on {device}'],
  more: ['顯示更多（{n}/{total}）', 'Show more ({n}/{total})'],
} as const

const styles = `
.sigil-anchor-references-dialog{box-sizing:border-box;inline-size:min(38rem,calc(100% - 24px));max-inline-size:100%;max-block-size:calc(100dvh - 24px);padding:0;margin:auto;overflow:hidden;border:1px solid var(--ar-line);border-radius:12px;background:var(--ar-bg);color:var(--ar-text);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a40;--ar-bg:var(--sigil-color-surface,#fff);--ar-fill:var(--sigil-color-surface-2,#f3f5f8);--ar-line:var(--sigil-color-border,#cbd5e1);--ar-text:var(--sigil-color-text,#172033);--ar-muted:var(--sigil-color-muted,#475569);--ar-accent:var(--sigil-color-accent,#4338ca);}
.sigil-anchor-references-dialog.sigil-theme-dark{color-scheme:dark;--ar-bg:var(--sigil-color-surface,#1e293b);--ar-fill:var(--sigil-color-surface-2,#263349);--ar-line:var(--sigil-color-border,#64748b);--ar-muted:var(--sigil-color-muted,#cbd5e1);--ar-text:var(--sigil-color-text,#f1f5f9);--ar-accent:var(--sigil-color-accent,#a5b4fc);}
.sigil-anchor-references-dialog[open]{display:flex;flex-direction:column;}
.sigil-anchor-references-dialog::backdrop{background:#0f172a70;}
.sigil-anchor-references-dialog header{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:8px 14px;border-bottom:1px solid var(--ar-line);}
.sigil-anchor-references-dialog :is(h2,p,ul){margin:0;overflow-wrap:anywhere;}
.sigil-anchor-references-dialog h2{font-size:1.15rem;}
.sigil-ar-body{min-height:0;overflow:auto;overscroll-behavior:contain;display:grid;align-content:start;gap:10px;padding:12px 14px;}
.sigil-anchor-references-dialog :is(button,input,select){box-sizing:border-box;min-width:0;min-height:44px;padding:6px 10px;background:var(--ar-bg);color:inherit;font:inherit;border:1px solid var(--ar-line);border-radius:6px;}
.sigil-anchor-references-dialog :is(input,select){width:100%;font-size:1rem;}
.sigil-anchor-references-dialog button{cursor:pointer;}
.sigil-anchor-references-dialog :is(input,button,select,li):focus-visible{outline:2px solid var(--sigil-color-focus,var(--ar-accent));outline-offset:-2px;}
.sigil-anchor-references-dialog [data-anchor-refs-target]{padding:8px 10px;background:var(--ar-fill);border-inline-start:3px solid var(--ar-accent);border-radius:4px;overflow-wrap:anywhere;}
.sigil-anchor-references-dialog [data-anchor-refs-target] strong{display:block;}
.sigil-anchor-references-dialog small,.sigil-anchor-references-dialog [data-anchor-refs-count]{color:var(--ar-muted);}
.sigil-ar-tools{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:8px;}
.sigil-ar-tools label{display:grid;gap:4px;min-width:0;}
.sigil-ar-query{display:flex;min-width:0;gap:4px;}
.sigil-anchor-references-dialog ul{padding:0;list-style:none;}
.sigil-anchor-references-dialog li{border-top:1px solid var(--ar-line);padding:8px 0;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 8px;}
.sigil-anchor-references-dialog li :is(strong,small){display:block;overflow-wrap:anywhere;}
.sigil-anchor-references-dialog li code{grid-column:1/-1;display:block;direction:ltr;text-align:start;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;}
.sigil-anchor-references-dialog mark{background:#fff0ad;color:#332800;}
.sigil-anchor-references-dialog [hidden]{display:none;}
@media(max-width:480px){.sigil-ar-tools{grid-template-columns:minmax(0,1fr);}.sigil-anchor-references-dialog header,.sigil-ar-body{padding-inline:10px;}}
`
const pageSize = 32
const filters = ['all', 'contents', 'image', 'inline', 'link', 'attribute'] as const

export function openAnchorReferencesDialog(opts: AnchorReferencesDialogOptions): { close(): void } {
  const { mount, engine, nodeId, i18n } = opts
  const doc = mount.ownerDocument,
    trigger = opts.trigger ?? doc.activeElement
  const dialog = doc.createElement('dialog'),
    style = doc.createElement('style'),
    head = doc.createElement('header'),
    title = doc.createElement('h2')
  const body = doc.createElement('div'),
    identity = doc.createElement('div'),
    anchor = doc.createElement('code'),
    targetName = doc.createElement('strong')
  const duplicate = doc.createElement('p'),
    notice = doc.createElement('p'),
    count = doc.createElement('p'),
    empty = doc.createElement('p')
  const controls = doc.createElement('div'),
    searchField = doc.createElement('div'),
    searchLabel = doc.createElement('label'),
    searchTools = doc.createElement('div')
  const search = doc.createElement('input'),
    filterField = doc.createElement('label'),
    filterLabel = doc.createElement('span'),
    filter = doc.createElement('select'),
    list = doc.createElement('ul')
  const prefix = 'sigil-anchor-refs-' + createId()
  dialog.className = 'sigil-anchor-references-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  title.id = prefix + '-title'
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  style.textContent = styles
  body.className = 'sigil-ar-body'
  identity.dataset.anchorRefsTarget = ''
  identity.append(targetName, anchor)
  duplicate.dataset.anchorRefsDuplicate = ''
  duplicate.setAttribute('role', 'note')
  notice.setAttribute('role', 'status')
  notice.tabIndex = -1
  count.dataset.anchorRefsCount = ''
  count.setAttribute('role', 'status')
  search.id = prefix + '-search'
  searchLabel.htmlFor = search.id
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.dataset.anchorRefsSearch = ''
  filter.dataset.anchorRefsFilter = ''
  filterField.append(filterLabel, filter)
  for (const kind of filters) {
    const opt = doc.createElement('option')
    opt.value = kind
    filter.append(opt)
  }
  controls.className = 'sigil-ar-tools'
  searchTools.className = 'sigil-ar-query'
  searchField.append(searchLabel, searchTools)
  controls.append(searchField, filterField)
  list.id = prefix + '-results'
  search.setAttribute('aria-controls', list.id)
  filter.setAttribute('aria-controls', list.id)
  let root = engine.getTree(),
    sourceTarget = findNode(root, nodeId)
  const inspect = (tree: ComponentNode) => inspectAnchorReferences(tree, nodeId, opts)
  let data = inspect(root)
  const resume = opts.resume?.targetId === nodeId ? opts.resume : undefined
  let matches: AnchorReferenceRow[] = []
  const searchText = new WeakMap<AnchorReferenceRow, string>()
  let stale = false,
    finished = false,
    queued = false,
    composing = false,
    changed = false,
    limit = pageSize
  function t(key: keyof typeof words, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'anchorRefs.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, k: string) =>
      Object.hasOwn(values, k) ? String(values[k]) : token,
    )
  }
  function available() {
    return !finished && dialog.open && dialog.isConnected && !mount.closest('[hidden],[inert]')
  }
  function button(id: 'close' | 'more' | 'clear' | 'refresh' | 'reveal', run: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.dataset.anchorRefsAction = id
    el.addEventListener('click', () => {
      if (available() && el.isConnected && !el.closest('[hidden],[inert]') && !el.disabled) run()
    })
    return el
  }
  const close = button('close', () => finish('done'))
  const clear = button('clear', () => {
    search.value = ''
    reset()
    search.focus()
  })
  const refresh = button('refresh', () => {
    synchronize(true)
    ;(data?.rows.length ? search : title).focus()
  })
  const more = button('more', () => {
    const first = list.children.length
    limit += pageSize
    renderRows()
    focusRow(list.children[first] as HTMLElement | undefined)
  })
  searchTools.append(search, clear)
  head.append(title, close)
  body.append(identity, duplicate, notice, refresh, controls, count, empty, list, more)
  dialog.append(style, head, body)
  mount.append(dialog)
  function focusRow(row: HTMLElement | undefined, options?: FocusOptions) {
    ;(row?.querySelector<HTMLButtonElement>('button') ?? row)?.focus(options)
  }
  const sameRow = (a: AnchorReferenceRow, b: AnchorReferenceRow) =>
    a.nodeId === b.nodeId && a.attribute === b.attribute && a.value === b.value
  const canReveal = (r: AnchorReferenceRow) =>
    !!opts.onReveal && !r.managed && !r.hidden && r.devices.length > 0
  function otherDevice(r: AnchorReferenceRow) {
    return r.devices.includes(opts.device ?? 'desktop') ? undefined : r.devices[0]
  }
  function showSource(row: AnchorReferenceRow) {
    if (stale || !data) return
    const live = engine.getTree(),
      checked = inspect(live)
    if (!available()) return
    const next = checked?.rows.find((r) => sameRow(r, row))
    if (
      live !== root ||
      engine.getTree() !== live ||
      checked?.name !== data.name ||
      checked?.duplicate !== data.duplicate ||
      !next ||
      !canReveal(next) ||
      otherDevice(next) !== otherDevice(row)
    ) {
      synchronize(false)
      changed = !stale
      render()
      ;(stale ? refresh : notice).focus()
      return
    }
    const dest = otherDevice(next)
    const state: AnchorReferencesResume = {
      targetId: nodeId,
      query: search.value,
      filter: filter.value as AnchorReferencesResume['filter'],
      limit,
      sourceId: row.nodeId,
      attribute: row.attribute,
      index: matches.indexOf(row),
      scrollTop: body.scrollTop,
    }
    finish('done')
    if (mount.isConnected && !mount.closest('[hidden],[inert]') && engine.getTree() === live)
      opts.onReveal?.(row.nodeId, dest, state)
  }
  function rowElement(r: AnchorReferenceRow, terms: string[]) {
    const li = doc.createElement('li'),
      info = doc.createElement('div'),
      name = doc.createElement('strong'),
      context = doc.createElement('small'),
      value = doc.createElement('code')
    li.tabIndex = -1
    li.dataset.anchorRefsSource = r.nodeId
    li.dataset.anchorRefsAttribute = r.attribute
    li.dataset.anchorRefsKind = r.kind
    highlightSearchText(name, searchExcerpt(r.label, terms), terms)
    const state = [
      r.managed ? t('managed') : '',
      r.hidden ? t('hidden') : '',
      r.locked ? t('locked') : '',
      r.devices.length > 0 && r.devices.length < 3
        ? r.devices.map((device) => t(device)).join(' / ')
        : '',
    ].filter(Boolean)
    const text = [r.context, t(r.kind), ...state].filter(Boolean).join(' · ')
    highlightSearchText(context, text, terms)
    info.append(name, context)
    value.dataset.anchorRefsValue = ''
    const attr = doc.createElement('span'),
      raw = doc.createElement('span')
    attr.dataset.anchorRefsKey = ''
    raw.dataset.anchorRefsRaw = ''
    highlightSearchText(attr, r.attribute, terms)
    highlightSearchText(raw, r.value, terms)
    value.append(attr, '="', raw, '"')
    li.append(info)
    if (canReveal(r)) {
      const go = button('reveal', () => showSource(r)),
        dest = otherDevice(r)
      go.textContent = dest ? t('revealOn', { device: t(dest) }) : t('reveal')
      go.setAttribute(
        'aria-label',
        [go.textContent, r.label, r.context, r.attribute].filter(Boolean).join(' · '),
      )
      li.append(go)
    }
    li.append(value)
    return li
  }
  function renderRows() {
    const rows = data?.rows ?? []
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const nodes = doc.createDocumentFragment()
    matches = []
    for (const r of rows) {
      if (stale || (filter.value !== 'all' && filter.value !== r.kind)) continue
      if (terms.length) {
        let text = searchText.get(r)
        if (text === undefined) {
          text = normalizeSearchText(
            [
              r.label,
              r.context,
              r.attribute,
              r.value,
              t(r.kind),
              ...r.devices.map((device) => t(device)),
              r.hidden ? t('hidden') : '',
              r.managed ? t('managed') : '',
              r.locked ? t('locked') : '',
            ].join(' '),
          )
          searchText.set(r, text)
        }
        if (!terms.every((term) => text.includes(term))) continue
      }
      matches.push(r)
      if (matches.length <= limit) nodes.append(rowElement(r, terms))
    }
    const n = matches.length
    list.replaceChildren(nodes)
    const total = data?.referenceCount ?? 0
    count.hidden = stale || !data
    count.textContent =
      terms.length || filter.value !== 'all' ? t('matches', { n, total }) : t('count', { total })
    clear.hidden = !search.value
    more.hidden = stale || n <= limit
    more.textContent = t('more', { n: Math.min(n, limit), total: n })
    empty.hidden = stale || !data || n > 0
    empty.textContent = t(total ? 'noMatches' : 'empty')
    controls.hidden = stale || !data || (!rows.length && !resume)
  }
  function render() {
    title.textContent = t('title')
    close.textContent = t('close')
    clear.textContent = t('clear')
    refresh.textContent = t('refresh')
    refresh.hidden = !stale
    searchLabel.textContent = t('search')
    filterLabel.textContent = t('filter')
    for (const option of filter.options)
      option.textContent = t(option.value as (typeof filters)[number])
    identity.hidden = !data
    targetName.textContent = data?.label ?? ''
    anchor.textContent = data ? '#' + data.name : ''
    anchor.title = data?.fragment ?? ''
    duplicate.hidden = !data?.duplicate || stale
    duplicate.textContent = data?.duplicate ? t('duplicate', { name: '#' + data.name }) : ''
    notice.textContent = stale ? t('stale') : !data ? t('missing') : changed ? t('changed') : ''
    notice.hidden = !notice.textContent
    renderRows()
  }
  function synchronize(force: boolean) {
    const live = engine.getTree(),
      checked = inspect(live),
      nextNode = findNode(live, nodeId)
    if (finished) return
    root = engine.getTree()
    changed = false
    if (
      root !== live ||
      (!force &&
        data &&
        (nextNode !== sourceTarget ||
          checked?.name !== data.name ||
          checked?.duplicate !== data.duplicate))
    )
      stale = true
    else {
      stale = false
      data = checked
      sourceTarget = nextNode
    }
    const active = doc.activeElement as HTMLElement | null
    const previous = active?.closest<HTMLElement>('[data-anchor-refs-source]')
    const hadFocus = !!active && body.contains(active)
    render()
    if (stale && hadFocus) {
      refresh.focus()
      return
    }
    if (previous) {
      const fresh = [...list.children].find((row) => {
        const el = row as HTMLElement
        return (
          el.dataset.anchorRefsSource === previous.dataset.anchorRefsSource &&
          el.dataset.anchorRefsAttribute === previous.dataset.anchorRefsAttribute
        )
      }) as HTMLElement | undefined
      if (fresh) focusRow(fresh)
      else (controls.hidden ? title : search).focus({ preventScroll: true })
    }
  }
  function reset() {
    changed = false
    limit = pageSize
    render()
  }
  search.addEventListener('input', () => {
    if (!composing) reset()
  })
  filter.addEventListener('change', reset)
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', (event) => {
    composing = false
    if (event.target === search) reset()
  })
  const unsub = engine.subscribe((event) => {
    if (
      finished ||
      queued ||
      event.type === 'selection' ||
      event.type === 'history' ||
      root === engine.getTree()
    )
      return
    queued = true
    queueMicrotask(() => {
      queued = false
      if (!finished && root !== engine.getTree()) synchronize(false)
    })
  })
  const unsubLocale = subscribeLocale(i18n, () => synchronize(false))
  function finish(reason: 'done' | 'dismiss') {
    if (finished) return
    finished = true
    unsub()
    unsubLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      trigger instanceof HTMLElement &&
      trigger.isConnected &&
      !trigger.closest('[inert],[hidden]')
    )
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('close', () => finish('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      finish('done')
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || composing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      finish('done')
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && !controls.hidden) {
      event.preventDefault()
      search.focus()
      search.select()
      return
    }
    if (event.key === 'Tab') {
      const stops = [...dialog.querySelectorAll<HTMLElement>('button,input,select')].filter(
        (el) => !el.closest('[hidden],[inert]'),
      )
      if (event.shiftKey && doc.activeElement === stops[0]) {
        event.preventDefault()
        stops.at(-1)?.focus()
      } else if (!event.shiftKey && doc.activeElement === stops.at(-1)) {
        event.preventDefault()
        stops[0]?.focus()
      }
      return
    }
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-anchor-refs-source]')
    if (!row && (event.target !== search || event.key !== 'ArrowDown')) return
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !list.children.length)
      return
    const rows = [...list.children],
      index = row ? rows.indexOf(row) : -1
    const position =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? rows.length - 1
          : Math.max(0, Math.min(rows.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
    event.preventDefault()
    focusRow(rows[position] as HTMLElement)
  })
  if (resume) {
    search.value = resume.query
    if (filters.includes(resume.filter)) filter.value = resume.filter
    if (Number.isSafeInteger(resume.limit))
      limit = Math.max(pageSize, Math.min(resume.limit, data?.rows.length ?? pageSize))
  }
  render()
  dialog.showModal()
  if (resume && !controls.hidden) {
    const found = matches.findIndex(
      (r) => r.nodeId === resume.sourceId && r.attribute === resume.attribute,
    )
    const index = found >= 0 ? found : resume.index
    if (index >= limit && index < matches.length) {
      limit = Math.ceil((index + 1) / pageSize) * pageSize
      renderRows()
    }
    const row =
      Number.isSafeInteger(index) && index >= 0
        ? (list.children[index] as HTMLElement | undefined)
        : undefined
    if (row) {
      if (Number.isFinite(resume.scrollTop)) body.scrollTop = Math.max(0, resume.scrollTop)
      focusRow(row, { preventScroll: true })
      const box = row.getBoundingClientRect(),
        viewport = body.getBoundingClientRect()
      if (box.top < viewport.top || box.bottom > viewport.bottom)
        row.scrollIntoView?.({ block: 'nearest' })
    } else search.focus()
  } else {
    ;(controls.hidden || doc.defaultView?.matchMedia('(pointer: coarse)').matches
      ? title
      : search
    ).focus()
  }
  return { close: () => finish('dismiss') }
}
