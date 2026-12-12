import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { CanvasSpacingReading } from './canvas-selection-measurement.js'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'

const labels = {
  title: ['距離總覽', 'Spacing overview'],
  filter: ['篩選距離', 'Filter spacing'],
  all: ['全部組合', 'All pairs'],
  overlap: ['外框重疊', 'Overlapping'],
  touching: ['外框相接', 'Touching'],
  unavailable: ['無法量測', 'Unavailable'],
  search: ['搜尋所選圖層', 'Search selected layers'],
  count: ['{shown}／{total} 組距離', '{shown} of {total} pairs'],
  total: ['共 {total} 組距離', '{total} pairs'],
  empty: ['沒有符合的距離。', 'No matching pairs.'],
  changed: [
    '選取已變更，請返回畫布確認。',
    'The selection changed. Return to the canvas to review it.',
  ],
  refresh: ['重新量測', 'Measure again'],
  adjust: ['調整間距', 'Adjust gaps'],
  adjustPair: ['調整容器間距 · {pair}', 'Adjust container gaps · {pair}'],
  adjustFailed: ['目前無法開啟容器間距設定。', 'Container gap settings could not be opened.'],
  more: ['顯示更多組合', 'Show more pairs'],
  close: ['關閉', 'Close'],
} as const

const filters = ['all', 'overlap', 'touching', 'unavailable'] as const
const pageSize = 24
type Pair = CanvasSpacingReading & { names: readonly [string, string] }

const styles = `
.sigil-spacing-overview {box-sizing:border-box;inline-size:min(36rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:12px;overflow:auto;color-scheme:light;background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:10px;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a35;}
.sigil-spacing-overview.sigil-theme-dark {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);}
.sigil-spacing-overview::backdrop {background:#0f172a70;}
.sigil-spacing-overview[open] {display:flex;flex-direction:column;gap:8px;}
.sigil-spacing-overview [hidden] {display:none;}
.sigil-spacing-overview > :not(ol) {flex:none;}
.sigil-spacing-overview header,.sigil-spacing-overview-tools {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-spacing-overview-tools {display:grid;grid-template-columns:minmax(0,1fr) auto;}
.sigil-spacing-overview :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-spacing-overview h2 {font-size:1.125rem;}
.sigil-spacing-overview :is(p,small) {color:var(--sigil-color-muted,#475569);}
.sigil-spacing-overview.sigil-theme-dark :is(p,small) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-spacing-overview :is(button,select,input) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;max-inline-size:100%;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;padding:5px 9px;
  background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;}
.sigil-spacing-overview.sigil-theme-dark :is(button,select,input) {background:var(--sigil-color-surface,#1e293b);}
.sigil-spacing-overview :is(input,select) {font-size:16px;}
.sigil-spacing-overview input {inline-size:100%;}
.sigil-spacing-overview button {cursor:pointer;}
.sigil-spacing-overview :is(button,select,input):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-spacing-overview ol {display:grid;gap:8px;min-block-size:0;margin:0;padding:0;list-style:none;overflow:auto;overscroll-behavior:contain;}
.sigil-spacing-overview li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;min-inline-size:0;}
.sigil-spacing-overview li > :first-child {display:grid;gap:4px;box-sizing:border-box;min-inline-size:0;min-block-size:44px;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;padding:6px 9px;text-align:start;overflow-wrap:anywhere;}
.sigil-spacing-overview li > :only-child {grid-column:1/-1;}
.sigil-spacing-overview li > button + button {align-self:center;max-inline-size:6em;overflow-wrap:anywhere;}
.sigil-spacing-overview li button[aria-current=true] {border-color:var(--sigil-color-accent,#4f46e5);box-shadow:inset 2px 0 var(--sigil-color-accent,#4f46e5);}
.sigil-spacing-overview li small {font-variant-numeric:tabular-nums;}
.sigil-spacing-overview [data-kind=overlap] small {color:var(--sigil-color-danger,#b91c1c);}
.sigil-spacing-overview.sigil-theme-dark [data-kind=overlap] small {color:var(--sigil-color-danger,#fca5a5);}
`

export function openCanvasSpacingOverview(options: {
  trigger: HTMLElement
  i18n?: I18n
  read():
    | { pairs: readonly Pair[]; current: number; viewport: string; canAdjustGaps: boolean }
    | undefined
  onAdjust(index: number, finish: (restoreFocus: boolean) => boolean): boolean
  onClose(index: number | undefined, restoreFocus: boolean): void
}) {
  const { trigger, i18n } = options
  const doc = trigger.ownerDocument
  const win = doc.defaultView!
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-spacing-overview'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const head = doc.createElement('header')
  const heading = doc.createElement('div')
  const title = doc.createElement('h2')
  title.id = 'sigil-spacing-overview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const viewport = doc.createElement('small')
  heading.append(title, viewport)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  head.append(heading, dismiss)
  const tools = doc.createElement('div')
  tools.className = 'sigil-spacing-overview-tools'
  const search = doc.createElement('input')
  search.type = 'search'
  const filter = doc.createElement('select')
  const choices = filters.map((key) => {
    const option = doc.createElement('option')
    option.value = key
    filter.append(option)
    return { key, option }
  })
  const measure = doc.createElement('button')
  measure.type = 'button'
  tools.append(filter, measure)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  const list = doc.createElement('ol')
  const more = doc.createElement('button')
  more.type = 'button'
  dialog.append(style, head, search, tools, notice, list, more)

  let data = options.read()
  let limit = pageSize
  let closed = false
  let adjusting = false
  let adjustFailed = false
  let request: number | undefined
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'canvas.spacing_overview_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function close(index?: number, restoreFocus = true) {
    if (closed) return
    closed = true
    stopLocale()
    win.removeEventListener('resize', refresh)
    if (request !== undefined) win.cancelAnimationFrame(request)
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(index, restoreFocus)
  }
  function adjust(index: number, key: string) {
    const latest = options.read()
    const pair = latest?.pairs[index]
    if (!latest?.canAdjustGaps || !pair || pair.kind === 'unavailable') return refresh()
    const scrollTop = list.scrollTop
    adjusting = true
    dialog.close()
    function resume(failed = false) {
      if (closed) return false
      adjusting = false
      adjustFailed = failed
      data = options.read()
      const controls = render()
      dialog.showModal()
      list.scrollTop = scrollTop
      const target = controls.get(key)
      ;(target ?? (filter.disabled ? dismiss : filter)).focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
      return true
    }
    const opened = options.onAdjust(index, (restoreFocus) => {
      if (restoreFocus) return resume()
      close(undefined, false)
      return false
    })
    if (!opened) resume(true)
  }
  function render() {
    const active = doc.activeElement
    const activePair = list.contains(active) ? active?.getAttribute('data-pair') : undefined
    title.textContent = t('title')
    viewport.textContent = data?.viewport ?? ''
    viewport.hidden = !data?.viewport
    dismiss.textContent = t('close')
    filter.setAttribute('aria-label', t('filter'))
    for (const { key, option } of choices) option.textContent = t(key)
    filter.disabled = !data
    measure.textContent = t('refresh')
    measure.disabled = !data
    search.hidden = (data?.pairs.length ?? 0) < 9 && !search.value
    search.disabled = !data
    search.setAttribute('aria-label', t('search'))
    search.placeholder = t('search')
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const matched =
      data?.pairs.flatMap((pair, index) => {
        if (filter.value !== 'all' && filter.value !== pair.kind) return []
        const name = pair.names.join(' ↔ ')
        return terms.every((term) => normalizeSearchText(name).includes(term))
          ? [{ index, name, pair }]
          : []
      }) ?? []
    const summary = !data
      ? t('changed')
      : matched.length
        ? t(matched.length === data.pairs.length ? 'total' : 'count')
            .replace('{shown}', String(matched.length))
            .replace('{total}', String(data.pairs.length))
        : t('empty')
    notice.textContent = adjustFailed ? `${t('adjustFailed')} ${summary}` : summary
    const controls = new Map<string, HTMLButtonElement>()
    list.replaceChildren(
      ...matched.slice(0, limit).map(({ index, name, pair }) => {
        const li = doc.createElement('li')
        li.dataset.kind = pair.kind
        const target =
          pair.kind === 'unavailable' ? doc.createElement('div') : doc.createElement('button')
        const title = doc.createElement('strong')
        title.textContent = name
        const value = doc.createElement('small')
        value.textContent = pair.value
        target.append(title, value)
        if (target.localName === 'button') {
          const button = target as HTMLButtonElement
          button.type = 'button'
          button.dataset.pair = String(index)
          if (index === data?.current) button.setAttribute('aria-current', 'true')
          controls.set(String(index), button)
          button.addEventListener('click', () => {
            const kind = options.read()?.pairs[index]?.kind
            if (kind && kind !== 'unavailable') close(index)
            else refresh()
          })
        }
        li.append(target)
        if (data?.canAdjustGaps && pair.kind !== 'unavailable') {
          const action = doc.createElement('button')
          const key = 'adjust-' + index
          action.type = 'button'
          action.dataset.pair = key
          action.textContent = t('adjust')
          action.setAttribute(
            'aria-label',
            t('adjustPair').replace('{pair}', () => name),
          )
          action.addEventListener('click', () => adjust(index, key))
          controls.set(key, action)
          li.append(action)
        }
        return li
      }),
    )
    more.textContent = t('more')
    more.hidden = matched.length <= limit
    if (activePair)
      (controls.get(activePair) ?? (filter.disabled ? dismiss : filter)).focus({
        preventScroll: true,
      })
    if (!data && (active === measure || active === filter || active === search)) dismiss.focus()
    return controls
  }
  function refresh() {
    if (closed || adjusting || request !== undefined) return
    request = win.requestAnimationFrame(() => {
      request = undefined
      if (adjusting) return
      data = options.read()
      render()
    })
  }
  function applyFilter() {
    adjustFailed = false
    limit = pageSize
    list.scrollTop = 0
    render()
  }
  filter.addEventListener('change', applyFilter)
  search.addEventListener('input', applyFilter)
  measure.addEventListener('click', () => {
    adjustFailed = false
    refresh()
  })
  more.addEventListener('click', () => {
    const first = limit
    limit += pageSize
    render()
    ;(list.children[first]?.querySelector('button') ?? filter).focus()
  })
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => {
    if (!adjusting && !dialog.open) close()
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  win.addEventListener('resize', refresh)
  render()
  trigger.ownerDocument.body.append(dialog)
  dialog.showModal()
  ;(search.hidden ? filter : search).focus()
  return { refresh, close: () => close(undefined, false) }
}
