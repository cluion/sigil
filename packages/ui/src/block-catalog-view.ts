import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { BlockDef } from './blocks-panel.js'
import { diagramIcon, hasBlockDiagram } from './block-diagrams.js'
import { uiText } from './i18n.js'

const styles = `
.sigil-blocks-panel .sigil-block-search-row {
  display:flex;flex-wrap:wrap;align-items:center;gap:0 6px;min-width:0;
}
.sigil-block-search-row > input[type=search] {box-sizing:border-box;flex:1 1 94px;min-width:0;}
.sigil-blocks-panel button.sigil-block-view:not([hidden]) {
  display:grid;place-items:center;flex:none;min-width:32px;min-height:32px;padding:0;
  border:1px solid var(--library-line,var(--sigil-color-border,#cbd5e1));border-radius:6px;
  background:var(--library-paper,var(--sigil-color-surface,#fff));color:inherit;cursor:pointer;
}
.sigil-blocks-panel button.sigil-block-view:hover {
  background:var(--library-active,var(--sigil-color-accent-soft,#eef2ff));
}
.sigil-blocks-panel .sigil-block-view:focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;
}
.sigil-blocks-panel .sigil-blocks-list[data-cards] {
  --card-line:var(--library-line,var(--sigil-color-border,#cbd5e1));
  --card-paper:var(--library-paper,var(--sigil-color-surface,#fff));
  --card-accent:var(--library-accent,var(--sigil-color-accent,#4f46e5));
  --card-min:80px;--card-action:28px;
  display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card-min)),1fr));
  align-content:start;gap:6px;min-width:0;
}
.sigil-blocks-list[data-cards] > :not(.sigil-block-row),
.sigil-blocks-list[data-cards] > .sigil-block-row:has(.sigil-block-actions-trigger) {grid-column:1/-1;}
.sigil-blocks-panel [data-cards] .sigil-block-row {
  display:grid;grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr));
  grid-template-rows:1fr auto;min-width:0;margin:0;
  border:1px solid var(--card-line);background:var(--card-paper);border-radius:8px;
}
.sigil-blocks-panel [data-cards] .sigil-block-row:has(.sigil-block-actions-trigger):has(.sigil-block-preview) {
  grid-template-columns:repeat(3,minmax(0,1fr));
}
.sigil-blocks-panel [data-cards] .sigil-block-row > button:nth-child(2):last-child {grid-column:1/-1;}
.sigil-blocks-panel [data-cards] .sigil-block-row:is(:hover,:focus-within) {border-color:var(--card-accent);}
.sigil-blocks-panel [data-cards] .sigil-block-row .sigil-block-item {
  grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:36px 1fr;
  box-sizing:border-box;min-height:68px;min-width:0;cursor:grab;
  place-items:center;gap:3px;padding:6px 3px;
  border:0;border-radius:7px 7px 0 0;color:inherit;
}
.sigil-blocks-panel [data-cards] .sigil-block-label {
  text-align:center;text-wrap:balance;word-break:keep-all;font-size:13px;line-height:1.3;overflow-wrap:anywhere;
}
.sigil-blocks-panel [data-cards] .sigil-block-diagram {
  display:grid;place-items:center;width:100%;height:36px;overflow:hidden;
  color:var(--card-accent);font:600 18px/1.2 var(--sigil-font-sans,system-ui,sans-serif);
  pointer-events:none;
}
.sigil-block-diagram svg {width:56px;max-width:100%;height:100%;}
.sigil-block-diagram[data-tone=feature] {--card-accent:#04766e;}
.sigil-block-diagram[data-tone=media] {--card-accent:#b45309;}
.sigil-theme-dark .sigil-block-diagram[data-tone=feature] {--card-accent:#5eead4;}
.sigil-theme-dark .sigil-block-diagram[data-tone=media] {--card-accent:#fcd087;}
.sigil-blocks-panel [data-cards] .sigil-block-row > button:not(.sigil-block-item) {
  box-sizing:border-box;width:100%;min-width:0;min-height:var(--card-action);
  padding:0;border:0;border-top:1px solid var(--card-line);border-radius:0;
}
.sigil-sdk-blocks button.sigil-block-view:not([hidden]) {min-height:44px;min-width:44px;}
@container sigil-block-library (max-width:143px) {
  .sigil-sdk-blocks button.sigil-block-view:not([hidden]) {width:100%;}
}
@container sigil-block-library (max-width:133px) {
  .sigil-blocks-panel [data-cards] .sigil-block-row:has(.sigil-block-actions-trigger):has(.sigil-block-preview) {
    grid-template-columns:1fr;
  }
}
@container sigil-block-library (max-width:89px) {
  .sigil-blocks-panel [data-cards] .sigil-block-row {grid-template-columns:1fr;}
}
.sigil-blocks-panel [data-cards] .sigil-block-row > button:nth-child(2) {border-end-start-radius:7px;}
.sigil-blocks-panel [data-cards] .sigil-block-row > button:last-child {border-end-end-radius:7px;}
.sigil-blocks-panel [data-cards] .sigil-block-row > button:nth-child(n+3) {border-inline-start:1px solid var(--card-line);}
.sigil-blocks-panel [data-cards] .sigil-block-row button:hover {
  background:var(--library-active,var(--sigil-color-accent-soft,#eef2ff));color:var(--card-accent);
}
@media (pointer:coarse), (max-width:768px) {
  .sigil-blocks-panel .sigil-blocks-list[data-cards] {--card-min:96px;--card-action:44px;}
  .sigil-blocks-panel button.sigil-block-view:not([hidden]) {min-width:44px;min-height:44px;}
}
`

export function createBlockCatalogView(
  search: HTMLInputElement,
  list: HTMLElement,
  i18n: I18n | undefined,
  scope: string | false | undefined,
) {
  const doc = search.ownerDocument
  const key = scope && 'sigil:block-catalog-view:' + scope
  const row = doc.createElement('div')
  row.className = 'sigil-block-search-row'
  const style = doc.createElement('style')
  style.textContent = styles
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  toggle.className = 'sigil-block-view'
  row.append(style, search, toggle)
  let preference: 'cards' | 'list' | undefined
  if (key) {
    try {
      const saved = doc.defaultView?.sessionStorage.getItem(key)
      if (saved === 'cards' || saved === 'list') preference = saved
    } catch {
      // Keep the default when the host blocks storage.
    }
  }

  function refresh(defs: readonly BlockDef[], catalog: boolean) {
    const illustrated = defs.some(hasBlockDiagram)
    const cards = preference ? preference === 'cards' : illustrated
    list.toggleAttribute('data-illustrated', illustrated || cards)
    toggle.hidden = !catalog
    list.toggleAttribute('data-cards', catalog && cards)
    if (!catalog) return false
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const en = /^en(?:-|$)/i.test(locale)
    toggle.title = cards
      ? uiText(i18n, 'blocks.show_list', en ? 'Show block list' : '切換為區塊清單')
      : uiText(i18n, 'blocks.show_cards', en ? 'Show block cards' : '切換為區塊圖卡')
    toggle.setAttribute('aria-label', toggle.title)
    const icon = diagramIcon(doc, [
      cards
        ? 'M5 7h1m7 0h18M5 18h1m7 0h18M5 29h1m7 0h18'
        : 'M4 4h11v11H4zM21 4h11v11H21zM4 21h11v11H4zM21 21h11v11H21z',
    ])
    icon.setAttribute('viewBox', '0 0 36 36')
    icon.setAttribute('width', '19')
    icon.setAttribute('height', '19')
    toggle.replaceChildren(icon)
    return cards
  }

  function switchView() {
    preference = list.hasAttribute('data-cards') ? 'list' : 'cards'
    if (key) {
      try {
        doc.defaultView?.sessionStorage.setItem(key, preference)
      } catch {
        // The open panel can still switch views.
      }
    }
  }
  return { row, toggle, refresh, switchView }
}

/** Follow the rendered columns, including partial rows at category boundaries. */
export function catalogNeighbor(items: readonly HTMLElement[], index: number, key: string) {
  const item = items[index]!
  if (key === 'Home') return items[0]
  if (key === 'End') return items.at(-1)
  const current = item.getBoundingClientRect()
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
  const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
  let best: HTMLElement | undefined
  let distance = Infinity
  let offset = Infinity
  for (const candidate of items) {
    if (candidate === item) continue
    const rect = candidate.getBoundingClientRect()
    const dx = rect.left + rect.width / 2 - current.left - current.width / 2
    const dy = rect.top - current.top
    if (horizontal && dy !== 0) continue
    const step = sign * (horizontal ? dx : dy)
    if (step <= 0 || step > distance || (step === distance && Math.abs(dx) >= offset)) continue
    best = candidate
    distance = step
    offset = Math.abs(dx)
  }
  return best
}
