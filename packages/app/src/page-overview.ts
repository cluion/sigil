import type {
  ComponentNode,
  Engine,
  ReactiveI18n,
  ResponsiveDevice,
  RichTextResolver,
} from '@cluion/sigil-core'
import {
  collectPageOverview,
  highlightSearchText,
  normalizeSearchText,
  searchExcerpt,
} from '@cluion/sigil-ui'

const tools = [
  ['review-page-quality', 'M4 4h16v16H4z M8 12l3 3 5-6'],
  ['page-image-alt', 'M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M15 8h.2v.2H15z'],
  [
    'repair-page-links',
    'M10 14l4-4 M7 12l-2 2a4 4 0 0 0 5.7 5.7l2-2 M17 12l2-2a4 4 0 0 0-5.7-5.7l-2 2',
  ],
] as const
const sectionSize = 5
const swatchLimit = 10

type Overview = ReturnType<typeof collectPageOverview>
type OverviewCommand = (typeof tools)[number][0] | 'page-metadata' | 'page-color-replace'

export function createPageOverview(
  doc: Document,
  options: {
    engine: Engine
    i18n: ReactiveI18n
    richText?: Pick<RichTextResolver, 'supports'>
    commandLabel(id: OverviewCommand): string
    available(id: OverviewCommand): boolean
    run(id: OverviewCommand, trigger: HTMLButtonElement, color?: string): void
    highlight(id: string | null): void
    reveal(id: string): void
    failed(): void
  },
) {
  const { engine, i18n } = options
  const t = (key: string) => i18n.t('overview.' + key)
  function styled<T extends HTMLElement>(item: T, name: string) {
    item.className = 'sigil-overview-' + name
    return item
  }
  function icon(d: string) {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const path = doc.createElementNS(svg.namespaceURI!, 'path')
    path.setAttribute('d', d)
    svg.append(path)
    return svg
  }
  const panel = styled(doc.createElement('section'), 'panel')
  panel.hidden = true
  const header = styled(doc.createElement('div'), 'header')
  const title = styled(doc.createElement('h3'), 'title')
  title.tabIndex = -1
  const badge = styled(doc.createElement('span'), 'device')
  header.append(title, badge)
  function button(name: string) {
    const b = styled(doc.createElement('button'), name)
    b.type = 'button'
    return b
  }
  const commands = new Map<OverviewCommand, HTMLButtonElement>()
  function command(name: string, id: OverviewCommand) {
    const b = button(name)
    b.setAttribute('aria-haspopup', 'dialog')
    b.addEventListener('click', () => options.run(id, b))
    commands.set(id, b)
    return b
  }
  const metadata = command('metadata', 'page-metadata')
  const label = styled(doc.createElement('span'), 'label')
  const pageTitle = styled(doc.createElement('strong'), 'page-title')
  const summary = styled(doc.createElement('span'), 'summary')
  pageTitle.dir = summary.dir = 'auto'
  metadata.append(label, icon('M4 16l-1 5 5-1L21 7l-4-4z M14 6l4 4'), pageTitle, summary)

  const colors = styled(doc.createElement('div'), 'section')
  const colorHead = styled(doc.createElement('div'), 'header')
  const colorTitle = styled(doc.createElement('h4'), 'label')
  const allColors = command('all', 'page-color-replace')
  colorHead.append(colorTitle, allColors)
  const palette = styled(doc.createElement('div'), 'palette')
  palette.setAttribute('role', 'group')
  const hint = styled(doc.createElement('div'), 'hint')
  colors.append(colorHead, palette, hint)

  const sections = styled(doc.createElement('div'), 'section')
  const sectionHead = styled(doc.createElement('div'), 'header')
  const sectionTitle = styled(doc.createElement('h4'), 'label')
  const pager = styled(doc.createElement('div'), 'pager')
  const pageNumber = styled(doc.createElement('span'), 'position')
  pageNumber.setAttribute('role', 'status')
  const previous = button('step')
  const next = button('step')
  previous.append(icon('m15 6-6 6 6 6'))
  next.append(icon('m9 6 6 6-6 6'))
  pager.append(previous, pageNumber, next)
  sectionHead.append(sectionTitle, pager)
  const search = styled(doc.createElement('div'), 'search')
  const query = styled(doc.createElement('input'), 'query')
  query.classList.add('sigil-input')
  query.type = 'search'
  query.enterKeyHint = 'go'
  query.autocomplete = 'off'
  const clear = button('clear')
  clear.append(icon('M6 6l12 12M18 6 6 18'))
  search.append(query, clear)
  const empty = styled(doc.createElement('div'), 'hint')
  empty.setAttribute('role', 'status')
  const links = styled(doc.createElement('div'), 'list')
  links.setAttribute('role', 'group')
  sections.append(sectionHead, search, empty, links)
  const actions = styled(doc.createElement('div'), 'section')
  const toolsTitle = styled(doc.createElement('h4'), 'label')
  actions.append(toolsTitle)
  const captions = tools.map(([id, path]) => {
    const action = command('tool', id)
    const caption = styled(doc.createElement('span'), 'caption')
    action.append(icon(path), caption, icon('m9 6 6 6-6 6'))
    actions.append(action)
    return { id, caption }
  })
  const guide = styled(doc.createElement('p'), 'guide')
  panel.append(header, metadata, colors, sections, actions, guide)

  let data: Overview | undefined
  let searchKeys: string[] | undefined
  let tree: ComponentNode | undefined
  let device: ResponsiveDevice | undefined
  let start = 0
  let highlighted: string | null = null
  let cancel: (() => void) | undefined
  let language: string | undefined
  let lastMeta: ReturnType<Engine['toJSON']>['meta']
  function highlight(id: string | null) {
    if (id === highlighted) return
    highlighted = id
    options.highlight(id)
  }

  function renderSections() {
    highlight(null)
    const all = data?.headings ?? []
    sections.hidden = !all.length
    search.hidden = all.length <= sectionSize
    if (search.hidden) query.value = ''
    query.placeholder = t('search_hint')
    query.setAttribute('aria-label', t('search'))
    clear.setAttribute('aria-label', i18n.t('layers.search_clear'))
    clear.hidden = !query.value
    const terms = normalizeSearchText(query.value).split(' ').filter(Boolean)
    let headings = all
    if (terms.length) {
      const keys = (searchKeys ??= all.map(({ title }) => normalizeSearchText(title)))
      headings = all.filter(({ level }, index) =>
        terms.every((word) =>
          /^h[1-6]$/.test(word) ? word === 'h' + level : keys[index]!.includes(word),
        ),
      )
    }
    empty.hidden = !!headings.length
    empty.textContent = empty.hidden ? '' : t('no_results')
    start = Math.min(
      start,
      Math.max(0, Math.floor((headings.length - 1) / sectionSize) * sectionSize),
    )
    const end = Math.min(headings.length, start + sectionSize)
    links.setAttribute('aria-label', t('headings'))
    sectionTitle.textContent =
      t('headings') + (headings.length > sectionSize ? '' : ' · ' + headings.length)
    pager.hidden = headings.length <= sectionSize
    previous.setAttribute('aria-label', t('previous'))
    next.setAttribute('aria-label', t('next'))
    previous.setAttribute('aria-disabled', String(start === 0))
    next.setAttribute('aria-disabled', String(end === headings.length))
    pageNumber.textContent = start + 1 + '–' + end + ' / ' + headings.length
    links.replaceChildren(
      ...headings.slice(start, end).map(({ id, title, level, section }, index) => {
        const link = button('link')
        link.tabIndex = index ? -1 : 0
        link.dataset.heading = id
        const rank = styled(doc.createElement('span'), 'rank')
        rank.textContent = 'H' + level
        const text = styled(doc.createElement('span'), 'text')
        if (terms.length) highlightSearchText(text, searchExcerpt(title, terms), terms)
        else text.textContent = title
        text.dir = 'auto'
        link.title = [section, title].filter(Boolean).join(' › ')
        link.setAttribute('aria-label', [t('jump'), rank.textContent, title].join(' '))
        link.append(rank, text)
        link.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'mouse') highlight(id)
        })
        link.addEventListener('pointerleave', () => highlight(null))
        link.addEventListener('focus', () => highlight(id))
        link.addEventListener('blur', () => highlight(null))
        link.addEventListener('click', () => {
          if (tree !== engine.getTree()) return
          highlight(null)
          options.reveal(id)
        })
        return link
      }),
    )
  }
  function filter() {
    start = 0
    renderSections()
  }
  function clearFilter() {
    query.value = ''
    filter()
    query.focus()
  }
  clear.addEventListener('click', clearFilter)
  query.addEventListener('input', filter)
  query.addEventListener('keydown', (event) => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const first = links.querySelector('button')
    if (event.key === 'Escape' && query.value) clearFilter()
    else if (event.key === 'ArrowDown') first?.focus()
    else if (event.key === 'Enter') first?.click()
    else return
    event.preventDefault()
    event.stopPropagation()
  })
  for (const [control, delta] of [
    [previous, -1],
    [next, 1],
  ] as const) {
    control.addEventListener('click', () => {
      if (control.getAttribute('aria-disabled') === 'true') return
      start += delta * sectionSize
      renderSections()
    })
  }

  function renderPalette() {
    const groups = data?.colors ?? []
    colors.hidden = !groups.length
    colorTitle.textContent = t('colors') + ' · ' + groups.length
    allColors.textContent = t('all')
    palette.setAttribute('aria-label', t('colors'))
    hint.textContent = t('hint')
    palette.replaceChildren(
      ...groups.slice(0, swatchLimit).map(({ key, value, declarations }) => {
        const swatch = button('swatch')
        swatch.dataset.color = key
        swatch.setAttribute('aria-haspopup', 'dialog')
        const text =
          value +
          ' · ' +
          t(declarations === 1 ? 'use' : 'uses').replace('{n}', String(declarations))
        swatch.title = text
        swatch.setAttribute('aria-label', t('replace') + ' ' + text)
        const sample = styled(doc.createElement('span'), 'chip')
        sample.style.backgroundColor = value
        swatch.append(sample)
        function describe() {
          hint.textContent = text
        }
        function clear() {
          hint.textContent = t('hint')
        }
        swatch.addEventListener('pointerenter', describe)
        swatch.addEventListener('pointerleave', clear)
        swatch.addEventListener('focus', describe)
        swatch.addEventListener('blur', clear)
        swatch.addEventListener('click', () => {
          if (tree === engine.getTree()) options.run('page-color-replace', swatch, value)
        })
        return swatch
      }),
    )
  }

  // One tab stop per collection. Arrow keys also work on a second row of swatches.
  function navigation(group: HTMLElement, columns: number) {
    group.addEventListener('focusin', (event) => {
      for (const item of group.children)
        (item as HTMLElement).tabIndex = item === event.target ? 0 : -1
    })
    group.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing)
        return
      const items = Array.from(group.querySelectorAll('button'))
      const index = items.indexOf(event.target as HTMLButtonElement)
      if (index < 0) return
      const offsets = new Map([
        ['Home', 0],
        ['End', items.length - 1],
        ['ArrowLeft', index - 1],
        ['ArrowRight', index + 1],
        ['ArrowDown', index + columns],
        ['ArrowUp', index - columns],
      ])
      const target = offsets.get(event.key)
      if (target === undefined) return
      event.preventDefault()
      event.stopPropagation()
      items[target]?.focus()
    })
  }
  navigation(palette, 5)
  navigation(links, 1)

  function refreshActions() {
    for (const [id, control] of commands) {
      control.disabled = !options.available(id)
      const label = id === 'page-color-replace' ? t('all') : options.commandLabel(id)
      control.setAttribute('aria-label', t('open') + ' ' + label)
    }
    for (const item of palette.querySelectorAll('button')) item.disabled = allColors.disabled
  }

  function draw() {
    const active = doc.activeElement
    const focus = active instanceof HTMLElement && panel.contains(active) ? active : undefined
    renderPalette()
    renderSections()
    refreshActions()
    for (const group of [links, palette]) {
      const controls = Array.from(group.querySelectorAll('button'))
      const same = controls.find(
        (item) =>
          (item.dataset.heading && item.dataset.heading === focus?.dataset.heading) ||
          (item.dataset.color && item.dataset.color === focus?.dataset.color),
      )
      for (const item of controls) item.tabIndex = item === (same ?? controls[0]) ? 0 : -1
      if (same) same.focus({ preventScroll: true })
      else if (focus?.dataset.color && group === palette && !colors.hidden)
        (controls[0] ?? allColors).focus({ preventScroll: true })
    }
    if (
      focus &&
      (!focus.isConnected || focus.closest('[hidden]')) &&
      !panel.contains(doc.activeElement)
    )
      title.focus({ preventScroll: true })
  }

  function schedule() {
    if (cancel) return
    const win = doc.defaultView!
    const update = () => {
      cancel = undefined
      const current = engine.getTree()
      if (panel.hidden || !device) return
      if (current !== tree) {
        try {
          const snapshot = collectPageOverview(current, device, options.richText)
          if (panel.hidden || current !== engine.getTree()) return
          data = snapshot
          searchKeys = undefined
          tree = current
        } catch {
          data = undefined
          options.failed()
        }
      }
      panel.removeAttribute('aria-busy')
      draw()
    }
    panel.setAttribute('aria-busy', 'true')
    if (win.requestIdleCallback) {
      const handle = win.requestIdleCallback(update, { timeout: 250 })
      cancel = () => win.cancelIdleCallback(handle)
    } else {
      const handle = win.setTimeout(update, 0)
      cancel = () => win.clearTimeout(handle)
    }
  }

  function hide() {
    panel.hidden = true
    highlight(null)
    cancel?.()
    cancel = undefined
    panel.removeAttribute('aria-busy')
  }
  return {
    panel,
    focus() {
      title.focus()
    },
    hide,
    show(next: ResponsiveDevice) {
      const changed = language !== i18n.getLocale()
      const switched = next !== device
      const newPage = tree && tree.id !== engine.getTree().id
      if (newPage) query.value = ''
      if (switched || newPage) {
        tree = data = undefined
        searchKeys = undefined
        start = 0
        colors.hidden = sections.hidden = true
      }
      const opening = panel.hidden
      if (opening) panel.hidden = false
      device = next
      language = i18n.getLocale()
      if (changed || switched) {
        title.textContent = t('title')
        panel.setAttribute('aria-label', t('title'))
        badge.textContent = i18n.t('device.' + next)
        label.textContent = options.commandLabel('page-metadata')
        guide.textContent = i18n.t('inspector.empty_hint')
        toolsTitle.textContent = t('tools')
        for (const { id, caption } of captions) caption.textContent = options.commandLabel(id)
      }
      const metadataValue = engine.toJSON().meta
      if (changed || metadataValue !== lastMeta) {
        lastMeta = metadataValue
        pageTitle.textContent = metadataValue?.seoTitle?.trim() || t('set_title')
        summary.textContent = metadataValue?.description?.trim() || t('set_description')
        metadata.title = [pageTitle.textContent, summary.textContent].join(' · ')
        metadata.setAttribute('aria-description', metadata.title)
      }
      if (opening || changed) refreshActions()
      if (tree !== engine.getTree()) schedule()
      else if (changed) draw()
    },
  }
}
