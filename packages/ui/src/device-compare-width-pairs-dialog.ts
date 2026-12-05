import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  type CompareWidthPair,
  type createCompareWidthPairs,
} from './device-compare-width-pairs.js'

const labels = {
  title: ['比較尺寸組合', 'Comparison size pairs'],
  close: ['關閉', 'Close'],
  current: ['目前尺寸', 'Current sizes'],
  save: ['儲存目前尺寸', 'Save current pair'],
  saved: ['已儲存目前尺寸', 'Current pair saved'],
  stored: ['已儲存尺寸組合。', 'Size pair saved.'],
  session: ['這組尺寸已儲存於本次編輯。', 'Size pair saved for this editor session.'],
  removed: ['已移除尺寸組合。', 'Size pair removed.'],
  session_removed: ['這組尺寸已從本次編輯移除。', 'Size pair removed for this editor session.'],
  remove: ['移除', 'Remove'],
  remove_pair: ['移除 {pair}', 'Remove {pair}'],
  apply: ['套用 {pair}', 'Apply {pair}'],
  empty: ['尚未儲存尺寸組合。', 'No saved size pairs.'],
} as const

const css = `
.sigil-compare-width-pairs {
  box-sizing:border-box;width:min(27rem,calc(100% - 24px));max-height:calc(100dvh - 24px);
  overflow:auto;padding:16px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 50px #0f172a45;
}
.sigil-compare-width-pairs.sigil-theme-dark {
  color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);
}
.sigil-compare-width-pairs::backdrop {background:#0f172a70;}
.sigil-compare-width-pairs header,.sigil-compare-width-pairs li {display:flex;align-items:center;gap:8px;}
.sigil-compare-width-pairs header {justify-content:space-between;margin-bottom:12px;}
.sigil-compare-width-pairs header button {flex:none;white-space:nowrap;}
.sigil-compare-width-pairs h2,.sigil-compare-width-pairs p {margin:0;overflow-wrap:anywhere;}
.sigil-compare-width-pairs h2 {font-size:1.125rem;}
.sigil-compare-width-pairs p {margin-block:8px;}
.sigil-compare-width-pairs p:empty {display:none;}
.sigil-compare-width-pairs ul {list-style:none;padding:2px;margin:12px 0 0;display:grid;gap:8px;}
.sigil-compare-width-pairs ul:empty {display:none;}
.sigil-compare-width-pairs button {
  box-sizing:border-box;min-height:44px;min-width:44px;padding:5px 10px;max-width:100%;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;cursor:pointer;overflow-wrap:anywhere;
}
.sigil-compare-width-pairs li button:first-child {flex:1;min-width:0;text-align:start;}
.sigil-compare-width-pairs button[aria-current="true"] {border-color:var(--sigil-color-focus,#6366f1);}
.sigil-compare-width-pairs button:disabled {opacity:.6;cursor:default;}
.sigil-compare-width-pairs button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
`

function pairName([first, second]: CompareWidthPair) {
  return first + ' px / ' + second + ' px'
}

export function openCompareWidthPairsDialog(options: {
  trigger: HTMLElement
  i18n?: I18n
  current: CompareWidthPair
  store: ReturnType<typeof createCompareWidthPairs>
  onClose(pair?: CompareWidthPair): void
}) {
  const { trigger, i18n, current, store } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-width-pairs'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-pairs-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const sizes = doc.createElement('p')
  sizes.id = title.id + '-current'
  const save = doc.createElement('button')
  save.type = 'button'
  save.setAttribute('aria-describedby', sizes.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  dialog.append(style, header, sizes, save, status, list)

  function t(key: keyof typeof labels, pair?: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'device_compare.width_pairs_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{pair}', () => pair ?? '')
  }

  let statusKey: keyof typeof labels | undefined
  function render(focusIndex?: number | 'current') {
    const pairs = store.list()
    const name = pairName(current)
    const active = pairs.findIndex((pair) => pairName(pair) === name)
    title.textContent = t('title')
    dismiss.textContent = t('close')
    sizes.textContent = t('current') + ' · ' + name
    save.disabled = active >= 0
    save.textContent = t(active >= 0 ? 'saved' : 'save')
    const items = pairs.map((pair, index) => {
      const row = doc.createElement('li')
      const label = pairName(pair)
      const apply = doc.createElement('button')
      apply.type = 'button'
      apply.textContent = label
      apply.setAttribute('aria-label', t('apply', label))
      if (index === active) apply.setAttribute('aria-current', 'true')
      apply.addEventListener('click', () => finish(pair))
      const remove = doc.createElement('button')
      remove.type = 'button'
      remove.textContent = t('remove')
      remove.setAttribute('aria-label', t('remove_pair', label))
      remove.addEventListener('click', () => {
        const result = store.setPinned(pair, false)
        statusKey = result?.persisted ? 'removed' : 'session_removed'
        render(index)
      })
      row.append(apply, remove)
      return row
    })
    list.replaceChildren(...items)
    status.textContent = statusKey ? t(statusKey) : pairs.length ? '' : t('empty')
    if (focusIndex !== undefined) {
      const index = focusIndex === 'current' ? active : focusIndex
      const row = items[Math.min(index, items.length - 1)]
      const next = row?.querySelector('button') ?? (save.disabled ? dismiss : save)
      next.focus()
    }
  }

  save.addEventListener('click', () => {
    const result = store.setPinned(current, true)
    statusKey = result?.persisted ? 'stored' : 'session'
    render('current')
  })
  dismiss.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return
    event.stopPropagation()
    event.preventDefault()
    finish()
  })
  let closed = false
  const stopLocale = subscribeLocale(i18n, () => {
    const activeRow = doc.activeElement?.closest('li')
    const index = activeRow ? Array.from(list.children).indexOf(activeRow) : -1
    render(index < 0 ? undefined : index)
  })
  function finish(pair?: CompareWidthPair) {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(pair)
  }
  render()
  doc.body.append(dialog)
  try {
    dialog.showModal()
    const initial = save.disabled ? (list.querySelector('button') ?? dismiss) : save
    initial.focus()
  } catch (error) {
    finish()
    throw error
  }
  return { close: () => finish() }
}
