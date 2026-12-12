import {
  findComponentPath,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { readPhotoImage } from './album-order.js'
import { componentContentExcerpt, isOpaqueComponent } from './component-name.js'
import { uiText } from './i18n.js'
import { layerKind, layerResultKindLabel, type LayerKind } from './layer-kind.js'
import { attribute } from './link-destination.js'
import { normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { templateCardSummary } from './template-card-summary.js'

export interface LayerSearchReviewOptions {
  mount: HTMLElement
  activate(id: string): boolean
  showSearch(): boolean
  focusCanvas(): void
}

const copy = {
  name: ['逐筆檢查圖層', 'Step through layers'],
  previous: ['上個相符圖層', 'Previous matching layer'],
  next: ['下個相符圖層', 'Next matching layer'],
  results: ['返回圖層搜尋', 'Back to layer search'],
  end: ['結束逐筆檢查', 'End layer review'],
  resume: ['回到這筆', 'Resume this match'],
  position: ['第 {index}／{total} 個', '{index} of {total}'],
  paused: ['暫停於第 {index}／{total} 個', 'Paused at {index} of {total}'],
  removed: ['此圖層已移除', 'Layer removed'],
  destination: ['連結目的地 {value}', 'Link destination {value}'],
  alternative: ['替代文字 {value}', 'Alternative text {value}'],
} as const

const styles = `
.sigil-layer-search-review-bar:not([hidden]) {
  display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between;
  gap:4px 10px; min-inline-size:0; padding:6px 8px;
  border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-layer-search-review-bar p {margin:0; min-inline-size:0; flex:1 1 16em; overflow-wrap:anywhere;}
.sigil-layer-search-review-bar p span {color:var(--sigil-color-muted,var(--chrome-muted,#475569)); font-variant-numeric:tabular-nums;}
.sigil-layer-search-review-bar-detail:not([hidden]) {display:block; margin-block-start:2px;}
.sigil-layer-search-review-bar-controls {display:flex; flex-wrap:wrap; gap:4px;}
.sigil-layer-search-review-bar button.sigil-btn {
  min-inline-size:32px; min-block-size:32px; padding:4px 8px; color:inherit;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  border-radius:var(--sigil-radius-sm,5px);
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
}
.sigil-layer-search-review-bar button.sigil-btn:hover:not([aria-disabled=true]) {
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
}
.sigil-layer-search-review-bar button[data-layer-review-icon] {font-size:1.15rem; line-height:1;}
.sigil-layer-search-review-bar button[aria-disabled=true] {opacity:.55; cursor:default;}
.sigil-layer-search-review-bar button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-2px;}
@media (max-width:520px), (pointer:coarse) {
  .sigil-layer-search-review-bar button.sigil-btn {min-inline-size:44px; min-block-size:44px;}
}
`

export function createLayerSearchReview(
  engine: Engine,
  options: LayerSearchReviewOptions,
  label: (node: ComponentNode, root: boolean) => string,
  i18n: I18n | undefined,
  richText: Pick<RichTextResolver, 'supports'> | undefined,
  returnToResult: (id: string) => void,
) {
  const doc = options.mount.ownerDocument
  const bar = doc.createElement('section')
  bar.className = 'sigil-layer-search-review-bar'
  bar.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const count = doc.createElement('span')
  const location = doc.createElement('strong')
  location.dir = 'auto'
  const kind = doc.createElement('span')
  const detail = doc.createElement('span')
  detail.className = 'sigil-layer-search-review-bar-detail'
  detail.dir = 'auto'
  detail.hidden = true
  status.append(count, ' · ', location, kind, detail)
  const controls = doc.createElement('div')
  controls.className = 'sigil-layer-search-review-bar-controls'
  const previous = action('‹', () => move(-1))
  const next = action('›', () => move(1))
  const resume = action('', () => {
    if (!session || !activate(session.ids[session.index]!, session.index)) return
    focusReview()
  })
  resume.hidden = true
  const results = action('', () => {
    const reviewed = session
    if (!reviewed || !options.showSearch() || engine.getTree().id !== reviewed.rootId) return
    const id = reviewed.ids[reviewed.index]!
    end()
    returnToResult(id)
  })
  const close = action('×', () => {
    end()
    options.focusCanvas()
  })
  for (const button of [previous, next, close]) button.setAttribute('data-layer-review-icon', '')
  bar.append(style, status, controls)
  options.mount.append(bar)

  let session:
    | {
        rootId: string
        key: string
        ids: readonly string[]
        positions: ReadonlyMap<string, number>
        index: number
      }
    | undefined
  let indexedRoot: ComponentNode | undefined
  let available = new Set<string>()

  function translate(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'layers.search_review_' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function action(text: string, run: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    button.textContent = text
    button.addEventListener('click', () => {
      if (!bar.hidden && button.getAttribute('aria-disabled') !== 'true') run()
    })
    controls.append(button)
    return button
  }

  function end() {
    session = undefined
    indexedRoot = undefined
    available.clear()
    bar.hidden = true
  }

  function candidate(step: -1 | 1) {
    if (!session) return
    for (
      let index = session.index + step;
      index >= 0 && index < session.ids.length;
      index += step
    ) {
      const id = session.ids[index]!
      if (available.has(id)) return { id, index }
    }
  }

  function focusReview() {
    ;(candidate(1) ? next : candidate(-1) ? previous : results).focus({ preventScroll: true })
  }

  function contextFor(node: ComponentNode, name: string, type: LayerKind) {
    if (isOpaqueComponent(node, { richText })) return ''
    const normalizedName = normalizeSearchText(name)
    const differs = (text: string) => !!text && normalizeSearchText(text) !== normalizedName
    const href = type === 'link' ? attribute(node, 'href')?.trim() : undefined
    if (href && differs(href))
      return translate('destination').replace('{value}', () => searchExcerpt(href, [], true))
    const photo = type === 'image' && readPhotoImage(node, { richText })
    const alt = photo ? attribute(photo, 'alt')?.trim() : undefined
    if (alt && differs(alt))
      return translate('alternative').replace('{value}', () => searchExcerpt(alt, []))
    const text = componentContentExcerpt(node, { richText })
    if (differs(text)) return text
    if (!node.children?.length || (type !== 'layout' && type !== 'list')) return ''
    const { title, detail } = templateCardSummary(node, richText)
    return [title, detail].find(differs) ?? ''
  }

  function refresh() {
    if (!session) return
    const root = engine.getTree()
    if (root.id !== session.rootId) return end()
    if (root !== indexedRoot) {
      indexedRoot = root
      available = new Set<string>()
      const pending = [root]
      while (pending.length) {
        const node = pending.pop()!
        available.add(node.id)
        node.children?.forEach((child) => pending.push(child))
      }
    }
    const selected = engine.getSelection()
    if (selected !== null && available.has(selected)) {
      const selectedIndex = session.positions.get(selected)
      if (selectedIndex !== undefined) session.index = selectedIndex
    }
    const id = session.ids[session.index]!
    const paused = selected !== id
    bar.hidden = false
    bar.setAttribute('aria-label', translate('name'))
    previous.setAttribute('aria-disabled', String(!candidate(-1)))
    next.setAttribute('aria-disabled', String(!candidate(1)))
    previous.setAttribute('aria-label', translate('previous'))
    next.setAttribute('aria-label', translate('next'))
    close.setAttribute('aria-label', translate('end'))
    results.textContent = translate('results')
    resume.hidden = !paused || !available.has(id)
    resume.textContent = translate('resume')
    const position = translate(paused ? 'paused' : 'position')
      .replace('{index}', String(session.index + 1))
      .replace('{total}', String(session.ids.length))
    if (count.textContent !== position) count.textContent = position
    const path = findComponentPath(root, id)
    const node = path.at(-1)
    const pathName = node
      ? (path.length > 1 ? path.slice(1) : path)
          .map((node) => label(node, node === root))
          .join(' › ')
      : translate('removed')
    if (location.textContent !== pathName) location.textContent = pathName
    const type = node ? layerKind(node, richText) : undefined
    const kindName = node && type ? ' · ' + layerResultKindLabel(node, type, i18n) : ''
    if (kind.textContent !== kindName) kind.textContent = kindName
    const context =
      node && type && !paused ? contextFor(node, label(node, node === root), type) : ''
    detail.hidden = !context
    const detailText = context ? ' ' + context : ''
    if (detail.textContent !== detailText) detail.textContent = detailText
  }

  function activate(id: string, index: number): boolean {
    const current = session
    if (!current || !options.activate(id) || session !== current) return false
    if (current.index !== index) {
      current.index = index
      refresh()
    }
    return true
  }

  function move(step: -1 | 1) {
    const target = candidate(step)
    if (target) activate(target.id, target.index)
  }

  const unsubscribe = engine.subscribe(({ type }) => {
    if (type === 'patch' || type === 'tree' || type === 'selection') refresh()
  })

  return {
    start(root: ComponentNode, ids: readonly string[], key: string, first: string) {
      const index = ids.indexOf(first)
      if (index < 0 || !options.activate(first) || engine.getTree().id !== root.id) return
      session = {
        rootId: root.id,
        key,
        ids,
        index,
        positions: new Map(ids.map((id, index) => [id, index])),
      }
      refresh()
      focusReview()
    },
    syncSearch(key: string) {
      if (session && session.key !== key) end()
    },
    end,
    refresh,
    destroy() {
      unsubscribe()
      bar.remove()
    },
  }
}
