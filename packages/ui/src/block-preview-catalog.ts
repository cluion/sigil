import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { catalogNeighbor } from './block-catalog-view.js'
import { createBlockDiagram } from './block-diagrams.js'
import { searchBlocks } from './block-search.js'
import type { BlockDef } from './blocks-panel.js'
import { uiText } from './i18n.js'

export type PreviewCatalogEntry = Pick<
  BlockDef,
  'id' | 'label' | 'category' | 'keywords' | 'usageNote' | 'rootTag' | 'icon'
>

/** Keep duplicate names distinguishable when search hides part of the catalog. */
export function labelPreviewCatalog<T extends PreviewCatalogEntry>(entries: readonly T[]): T[] {
  const totals = new Map<string, number>()
  const seen = new Map<string, number>()
  for (const { label } of entries) totals.set(label, (totals.get(label) ?? 0) + 1)
  return entries.map((entry) => {
    if (totals.get(entry.label) === 1) return entry
    const index = (seen.get(entry.label) ?? 0) + 1
    seen.set(entry.label, index)
    return { ...entry, label: entry.label + ' · ' + index }
  })
}

const labels = {
  jump: ['切換預覽區塊', 'Switch preview block'],
  compare: ['選擇對照區塊', 'Choose a block to compare'],
  current: ['目前預覽', 'Current preview'],
  search: ['搜尋預覽結果', 'Search preview results'],
  hint: ['搜尋名稱、分類或關鍵字', 'Search by name, category or keyword'],
  back: ['返回預覽', 'Back to preview'],
  count: ['{count} 個區塊', '{count} blocks'],
  one: ['1 個區塊', '1 block'],
  empty: ['沒有符合的區塊', 'No matching blocks'],
} as const

export const previewCatalogStyles = `
.sigil-block-preview-dialog .sigil-block-preview-results button.sigil-preview-jump {
  display:inline-flex;align-items:center;justify-content:center;gap:7px;transform:none;
  font-size:14px;color:var(--bp-text);background:var(--bp-soft);
}
.sigil-preview-jump::after {
  content:'';inline-size:5px;block-size:5px;border-inline-end:2px solid;border-block-end:2px solid;
  transform:translateY(-2px) rotate(45deg);
}
@container sigil-block-preview (max-width:480px) {
  .sigil-block-preview-heading:has(.sigil-preview-jump) {padding-inline:10px;gap:4px;}
  .sigil-block-preview-dialog .sigil-block-preview-tools:has(> .sigil-block-compare-blocks:not([hidden])) {
    display:flex;gap:5px;justify-content:flex-start;margin-block-end:8px;
  }
  .sigil-block-preview-tools:has(.sigil-block-compare-blocks:not([hidden])) > .sigil-block-preview-label {order:-2;flex-basis:100%;}
  .sigil-block-preview-tools:has(.sigil-block-compare-blocks:not([hidden])) > .sigil-block-preview-devices {
    order:-1;flex:1 0 95%;justify-content:space-between;
  }
  .sigil-block-preview-dialog .sigil-block-preview-tools:has(.sigil-block-compare-blocks:not([hidden])) > button {
    flex:1 1 0;padding-inline:4px;line-height:1.25;
  }
  .sigil-block-preview-tools:has(.sigil-block-compare-blocks:not([hidden])):has(.sigil-block-preview-in-page) .sigil-block-preview-action-long {display:none;}
  .sigil-block-preview-tools:has(.sigil-block-compare-blocks:not([hidden])):has(.sigil-block-preview-in-page) > button[data-short-label]::after {
    content:attr(data-short-label);font-size:.8125rem;
  }
  .sigil-block-preview-dialog[data-template-comparison]:has(.sigil-block-compare-blocks) footer:not(:has(.sigil-block-placement-control:not([hidden]))) {
    gap:4px;padding-inline:8px;
  }
  .sigil-block-preview-dialog[data-template-comparison]:has(.sigil-block-compare-blocks) footer > button {padding-inline:6px;}
}
.sigil-block-preview-dialog .sigil-preview-catalog {
  position:fixed;inset:0 auto 0 var(--bp-center,50%);transform:translateX(-50%);margin:auto 0;
  box-sizing:border-box;inline-size:min(46rem,calc(100% - 16px),var(--bp-host,100%));
  max-inline-size:100%;max-block-size:calc(100dvh - 16px);padding:14px;overflow:hidden;
  background:var(--bp-bg);color:var(--bp-text);border:1px solid var(--bp-line);
  border-radius:12px;box-shadow:0 20px 60px #0f172a38;font:inherit;
}
.sigil-preview-catalog[open] {display:flex;flex-direction:column;gap:10px;}
.sigil-preview-catalog::backdrop {background:#0f172a70;}
.sigil-preview-catalog > header {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-preview-catalog h3 {margin:0;font-size:1.1rem;overflow-wrap:anywhere;}
.sigil-preview-catalog header button {flex:none;border-color:var(--bp-line);padding:4px 8px;}
.sigil-preview-catalog header small {display:block;max-height:3em;overflow:auto;overflow-wrap:anywhere;color:var(--bp-muted);font-size:13px;}
.sigil-preview-catalog input {
  box-sizing:border-box;min-inline-size:0;inline-size:100%;min-block-size:44px;padding-inline:10px;
  background:var(--bp-bg);color:inherit;border:1px solid var(--bp-line);border-radius:7px;font:inherit;font-size:16px;
}
.sigil-preview-catalog input:focus-visible {outline:2px solid var(--bp-accent);outline-offset:-2px;}
.sigil-preview-catalog [role=status] {color:var(--bp-muted);font-size:13px;}
.sigil-preview-catalog-grid {
  display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,126px),1fr));align-content:start;
  gap:8px;max-block-size:54dvh;min-block-size:0;overflow:auto;overscroll-behavior:contain;
}
.sigil-preview-catalog-grid button {
  display:flex;flex-direction:column;align-items:center;gap:4px;min-inline-size:0;
  padding:8px 5px;border-radius:8px;border-color:var(--bp-line);text-wrap:balance;word-break:keep-all;
}
.sigil-block-preview-dialog .sigil-preview-catalog-grid button:is(:hover,:focus-visible,[aria-current]) {
  background:var(--bp-soft);border-color:var(--bp-accent);text-decoration:none;
}
.sigil-preview-catalog-grid .sigil-block-diagram {
  display:grid;place-items:center;inline-size:100%;block-size:44px;color:var(--card-accent,var(--bp-accent));
  overflow:hidden;font-size:20px;
}
.sigil-preview-catalog-grid svg {inline-size:68px;max-inline-size:100%;block-size:40px;}
.sigil-preview-catalog-grid small {margin-block-start:auto;color:var(--bp-muted);font-size:12px;font-weight:400;}
.sigil-preview-catalog-grid [aria-current] small {color:var(--bp-accent);font-weight:600;}
@media (max-width:480px), (max-height:480px) {
  .sigil-block-preview-dialog .sigil-preview-catalog {padding:10px;gap:6px;}
  .sigil-preview-catalog h3 {font-size:1rem;}
  .sigil-preview-catalog header button {max-inline-size:42%;}
}
`

export function openPreviewCatalog<T extends PreviewCatalogEntry>(options: {
  mount: HTMLDialogElement
  trigger: HTMLButtonElement
  i18n?: I18n
  current: T
  mode: 'jump' | 'compare'
  results(): readonly T[]
  choose(entry: T): void
  onClose(): void
}) {
  const { mount, trigger, current, i18n, mode } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-preview-catalog'
  const header = doc.createElement('header')
  const heading = doc.createElement('div')
  const title = doc.createElement('h3')
  title.id = 'sigil-preview-catalog-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('small')
  const back = doc.createElement('button')
  back.type = 'button'
  heading.append(title, context)
  header.append(heading, back)
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const count = doc.createElement('div')
  count.setAttribute('role', 'status')
  const grid = doc.createElement('div')
  grid.className = 'sigil-preview-catalog-grid'
  dialog.append(header, search, count, grid)

  let buttons: HTMLButtonElement[] = []
  let active: HTMLButtonElement | undefined
  let closed = false
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'block_preview.catalog_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function close(restore = true) {
    if (closed) return
    closed = true
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (restore && mount.open) {
      const returnTo =
        trigger.isConnected && !trigger.hidden
          ? trigger
          : mount.querySelector<HTMLButtonElement>('.sigil-preview-jump')
      returnTo?.focus({ preventScroll: true })
    }
  }
  function refresh() {
    if (closed) return
    if (trigger.hidden) return close()
    const focused = grid.contains(doc.activeElement)
    const saved = focused ? active?.dataset.blockId : undefined
    title.textContent = t(mode)
    context.textContent = t('current') + ' · ' + current.label
    back.textContent = t('back')
    search.placeholder = t('hint')
    search.setAttribute('aria-label', t('search'))
    const matches = searchBlocks(options.results(), search.value, '')
    count.textContent =
      matches.length > 1
        ? t('count').replace('{count}', String(matches.length))
        : t(matches.length ? 'one' : 'empty')
    buttons = matches.map((entry) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.tabIndex = -1
      button.dataset.blockId = entry.id
      const name = doc.createElement('span')
      name.textContent = entry.label
      const detail = doc.createElement('small')
      const selected = current.id === entry.id
      if (selected) button.setAttribute('aria-current', 'true')
      detail.textContent = selected ? t('current') : (entry.category ?? '')
      button.append(createBlockDiagram(doc, entry), name, detail)
      button.addEventListener('focus', () => {
        if (active) active.tabIndex = -1
        button.tabIndex = 0
        active = button
      })
      button.addEventListener('click', () => {
        if (!dialog.open || !options.results().includes(entry)) return refresh()
        close()
        options.choose(entry)
      })
      return button
    })
    active = buttons.find((button) => button.dataset.blockId === saved) ?? buttons[0]
    if (active) active.tabIndex = 0
    grid.replaceChildren(...buttons)
    if (focused) (active ?? search).focus()
  }
  search.addEventListener('input', () => {
    refresh()
    grid.scrollTop = 0
  })
  back.addEventListener('click', () => close())
  dialog.addEventListener('close', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    const key = event.key
    const target = event.target
    if (key === 'Escape') {
      event.preventDefault()
      close()
    } else if (key === 'Tab') {
      const last = active ?? search
      if (target === (event.shiftKey ? back : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : back).focus()
      }
    } else if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (target === search && ['ArrowDown', 'ArrowUp', 'Enter'].includes(key)) {
        event.preventDefault()
        if (key === 'Enter') {
          if (!event.repeat) active?.click()
        } else (key === 'ArrowUp' ? buttons.at(-1) : active)?.focus()
      } else if (
        target === active &&
        active &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)
      ) {
        event.preventDefault()
        const next = catalogNeighbor(buttons, buttons.indexOf(active), key)
        if (next) next.focus()
        else if (key === 'ArrowUp') search.focus()
      }
    }
  })
  mount.append(dialog)
  refresh()
  try {
    dialog.showModal()
  } catch {
    close()
    return
  }
  // Keep the search field still as the number of matching rows changes.
  if (grid.offsetHeight) grid.style.blockSize = grid.offsetHeight + 'px'
  search.focus()
  return { close, refresh }
}
