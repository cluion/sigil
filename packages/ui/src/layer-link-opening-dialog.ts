import {
  createId,
  planLinkOpening,
  readLinkOpening,
  type ComponentNode,
  type Engine,
  type I18n,
  type LinkOpeningMode,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { layerLinkDialogStyles, type SelectedLink } from './layer-link-dialog.js'

const copy = {
  title: ['批次設定連結開啟方式', 'Change how links open'],
  current: ['目前設定', 'Current settings'],
  review: ['核對所選連結（{count}）', 'Review selected links ({count})'],
  more: ['顯示更多連結', 'Show more links'],
  willChange: ['將更新', 'Will change'],
  willKeep: ['保留設定', 'Will keep current setting'],
  summary: ['可設定 {count} 個連結的開啟方式。', 'Editable links: {count}.'],
  skipped: [
    '另有 {count} 個選取項目會保留原設定。',
    'Selected links keeping their current setting: {count}.',
  ],
  searchSkipped: [
    '另有 {count} 個所選連結不適用。',
    '{count} selected links have no editable opening behavior.',
  ],
  opening: ['套用開啟方式', 'Opening behavior'],
  choose: ['選擇開啟方式', 'Choose how to open'],
  'same-tab': ['在同一分頁開啟', 'Open in the same tab'],
  'new-tab': ['在新分頁開啟', 'Open in a new tab'],
  default: ['依頁面預設', 'Page default'],
  other: ['自訂目標', 'Custom target'],
  changes: ['將更新 {count} 個連結。', 'Links to update: {count}.'],
  same: ['所選連結已符合這項設定。', 'The selected links already use this setting.'],
  stale: [
    '頁面或選取已變更，請關閉後重新核對。',
    'The page or selection changed. Close and review the selection.',
  ],
  failed: ['無法套用，請關閉後重新核對。', 'Could not apply. Close and review the selection.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用開啟方式', 'Apply opening behavior'],
} as const

const modes = ['same-tab', 'new-tab'] as const
type OpeningKind = LinkOpeningMode | 'default' | 'other'

function kindForTarget(target?: string): OpeningKind {
  if (!target) return 'default'
  const key = target.toLowerCase()
  if (key === '_blank') return 'new-tab'
  if (key === '_self') return 'same-tab'
  return 'other'
}

export function openLayerLinkOpeningDialog(options: {
  engine: Engine
  anchor?: string
  links: readonly SelectedLink[]
  trigger: HTMLElement
  i18n?: I18n
  search?: { paths: ReadonlyMap<string, string>; isCurrent(): boolean }
  onClose(count: number): void
}): () => void {
  const { engine, anchor, links, trigger, i18n, search } = options
  const expected = engine.getTree()
  const wanted = new Map(links.map((link) => [link.id, link]))
  const sources: { node: ComponentNode; href: string; kind: OpeningKind }[] = []
  const counts = new Map<OpeningKind, number>()
  function visit(node: ComponentNode): void {
    if (!wanted.size) return
    const link = wanted.get(node.id)
    if (link) {
      wanted.delete(node.id)
      const opening = readLinkOpening(node)
      if (opening) {
        const kind = kindForTarget(opening.target)
        sources.push({ node, href: link.href, kind })
        counts.set(kind, (counts.get(kind) ?? 0) + 1)
      }
    }
    node.children?.forEach(visit)
  }
  visit(expected)

  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-link-dialog sigil-layer-link-scrollable'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = layerLinkDialogStyles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-link-opening-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div')
  body.className = 'sigil-layer-link-body'
  const summary = doc.createElement('p')
  summary.hidden = !!search
  const skipped = doc.createElement('p')
  const current = doc.createElement('details')
  current.open = !search
  current.toggleAttribute('data-search-links', !!search)
  const currentTitle = doc.createElement('summary')
  const currentList = doc.createElement('ul')
  currentList.id = title.id + '-review'
  current.append(currentTitle, currentList)
  const more = doc.createElement('button')
  more.type = 'button'
  more.setAttribute('aria-controls', currentList.id)
  if (search) {
    currentList.setAttribute('role', 'list')
    current.append(more)
  }
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const opening = doc.createElement('select')
  const choices = (['choose', ...modes] as const).map((mode) => {
    const option = doc.createElement('option')
    option.value = mode === 'choose' ? '' : mode
    opening.append(option)
    return { option, mode }
  })
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  opening.setAttribute('aria-describedby', status.id)
  label.append(caption, opening)
  body.append(summary, skipped, current, label, status)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-link-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(cancel, apply)
  form.append(title, body, actions)
  dialog.append(style, form)

  let closed = false
  let applying = false
  let blocked: 'stale' | 'failed' | undefined
  let changes = 0
  const pageSize = 12
  let limit = pageSize
  function text(key: keyof typeof copy, count?: number) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const message = uiText(
      i18n,
      'link_opening.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
    return count === undefined ? message : message.replace('{count}', String(count))
  }
  function selectedMode() {
    return modes.find((mode) => mode === opening.value)
  }
  function paintSearchReview(
    paths: ReadonlyMap<string, string>,
    mode: LinkOpeningMode | undefined,
    updated: ReadonlySet<string>,
  ) {
    currentTitle.textContent = text('review', sources.length)
    more.textContent = text('more')
    more.hidden = limit >= sources.length
    currentList.replaceChildren(
      ...sources.slice(0, limit).map(({ node, href, kind }) => {
        const row = doc.createElement('li')
        const address = doc.createElement('bdi')
        address.textContent = href
        const behavior = doc.createElement('small')
        behavior.textContent = mode
          ? text(kind) + ' · ' + text(updated.has(node.id) ? 'willChange' : 'willKeep')
          : text(kind)
        row.append(paths.get(node.id) ?? node.id, address, behavior)
        return row
      }),
    )
  }
  function paint() {
    const mode = selectedMode()
    const updated =
      mode && !blocked
        ? sources.filter(({ node }) => Object.keys(planLinkOpening(node, mode) ?? {}).length)
        : []
    changes = updated.length
    if (search)
      paintSearchReview(
        search.paths,
        blocked ? undefined : mode,
        new Set(updated.map(({ node }) => node.id)),
      )
    status.textContent = blocked
      ? text(blocked)
      : mode
        ? changes
          ? text('changes', changes)
          : text('same')
        : ''
    status.hidden = !status.textContent
    opening.disabled = !!blocked || !sources.length
    apply.disabled = opening.disabled || !changes
  }
  function translate() {
    title.textContent = text('title')
    summary.textContent = text('summary', sources.length)
    skipped.hidden = links.length === sources.length
    skipped.textContent = text(search ? 'searchSkipped' : 'skipped', links.length - sources.length)
    current.hidden = !counts.size
    if (!search) {
      currentTitle.textContent = text('current')
      currentList.replaceChildren(
        ...[...counts].map(([kind, count]) => {
          const row = doc.createElement('li')
          row.textContent = `${text(kind)} · ${count}`
          return row
        }),
      )
    }
    caption.textContent = text('opening')
    for (const { option, mode } of choices) option.textContent = text(mode)
    cancel.textContent = text('cancel')
    apply.textContent = text('apply')
    paint()
  }
  function isCurrent() {
    return (
      engine.getTree() === expected &&
      (anchor === undefined || engine.getSelection() === anchor) &&
      (!search || search.isCurrent())
    )
  }
  function block(reason: NonNullable<typeof blocked>) {
    blocked = reason
    paint()
    cancel.focus({ preventScroll: true })
  }
  const stop = engine.subscribe(() => {
    if (!applying && !blocked && !isCurrent()) block('stale')
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(count = 0) {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }
  opening.addEventListener('change', paint)
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    paint()
    const row = currentList.children[firstNew] as HTMLElement | undefined
    if (row) {
      row.tabIndex = -1
      row.focus()
    }
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const mode = selectedMode()
    if (!mode || apply.disabled || applying) return
    if (!isCurrent()) return block('stale')
    applying = true
    let applied = false
    try {
      applied =
        engine.updateLinkOpenings?.(expected, new Set(sources.map(({ node }) => node.id)), mode) ===
        true
    } catch {
      block('failed')
    } finally {
      applying = false
    }
    if (applied) finish(changes)
    else if (!blocked) block(isCurrent() ? 'failed' : 'stale')
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  ;(opening.disabled ? cancel : opening).focus()
  return () => finish()
}
