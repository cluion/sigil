import { createId, type I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

const navigationWidth = 148
const touchNavigationWidth = 184

export const toolbarActionRowStyles = `
.sigil-selection-toolbar[data-action-rows] {
  --action-row-height:max(38px, var(--selection-action-size));
  row-gap:3px;
}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-identity {
  flex-basis:100%;padding-inline:2px;box-sizing:border-box;
}
.sigil-selection-toolbar[data-action-rows] > [role=status]:not(:empty) {flex-basis:100%;}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands {
  flex:1 1 50%;min-width:0;
  display:grid;grid-template-columns:repeat(var(--action-columns),minmax(0,1fr));
  grid-auto-rows:var(--action-row-height);height:var(--action-row-height);
  background:var(--selection-field);border-radius:5px;
  overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;
  scrollbar-width:none;scroll-snap-type:y mandatory;
}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands button:not([hidden],[data-row-filtered]) {
  width:100%;height:100%;min-width:0;display:flex;align-items:center;justify-content:center;
  gap:5px;padding:2px 5px;font:inherit;text-align:start;white-space:normal;
  scroll-snap-align:start;
}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands button span {display:none;}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands button::after {
  content:attr(aria-label);overflow-wrap:anywhere;min-width:0;
}
.sigil-selection-toolbar[data-action-rows]:not([data-show-all-rows]) .sigil-selection-commands button::after {
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;
}
.sigil-selection-toolbar[data-action-rows]:not([data-show-all-rows]) .sigil-selection-commands button[data-row-label]::after {
  content:attr(data-row-label);
}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands button svg {
  color:var(--selection-muted);
}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands button:is(:hover,:focus-visible,[data-toolbar-pinned]) svg {
  color:var(--selection-highlight);
}
.sigil-selection-toolbar[data-action-rows] .sigil-selection-commands button[data-toolbar-pinned] {
  box-shadow:inset 0 -2px var(--selection-accent);
}
.sigil-selection-commands button[data-row-filtered] {display:none !important;}
.sigil-action-row-filters:not([hidden]) {
  display:flex;flex-basis:100%;gap:4px;padding-block-start:3px;
  border-top:1px solid var(--selection-line);
}
.sigil-action-row-filters button {
  display:flex;gap:6px;align-items:center;justify-content:center;min-width:0;
  flex:0 1 auto;width:auto;height:auto;min-height:var(--selection-action-size);
  padding:3px 10px;font:inherit;overflow-wrap:anywhere;
}
.sigil-action-row-filters button::after {
  content:attr(data-count);color:var(--selection-muted);font-variant-numeric:tabular-nums;
}
.sigil-selection-toolbar .sigil-action-row-filters button[aria-pressed=true] {
  background:var(--selection-tint);color:var(--selection-highlight);
}
@container (max-width:610px) {
  .sigil-action-row-filters button {padding-inline:6px;}
}
.sigil-selection-toolbar .sigil-action-row-nav:not([hidden]) {
  flex:none;width:${navigationWidth}px;display:flex;align-items:center;justify-content:space-evenly;
  height:var(--action-row-height);align-self:flex-start;
}
.sigil-action-row-nav button {
  width:max(32px,var(--selection-action-size));height:var(--action-row-height);
}
.sigil-action-row-nav button[aria-disabled=true] {opacity:.4;cursor:default;}
.sigil-action-row-nav output {
  color:var(--selection-muted);font-variant-numeric:tabular-nums;white-space:nowrap;
}
.sigil-action-row-nav button[aria-expanded] {
  color:var(--selection-highlight);background:var(--selection-tint);
}
.sigil-selection-toolbar[data-show-all-rows] .sigil-action-row-nav:not([hidden]) {
  width:calc(var(--action-row-height) + 6px);
}
.sigil-selection-toolbar[data-show-all-rows] .sigil-selection-commands {
  grid-auto-rows:minmax(44px,auto);height:clamp(88px,32dvh,220px);
  height:clamp(88px,round(down,32dvh,44px),220px);
  max-height:calc(var(--action-row-count) * 44px);
  scroll-snap-type:none;scrollbar-width:thin;align-content:start;
}
.sigil-selection-toolbar[data-show-all-rows] .sigil-selection-commands button:not([hidden]) {
  justify-content:flex-start;padding:5px 8px;
}
@media (pointer:coarse) {
  .sigil-selection-toolbar[data-action-rows]:not([data-show-all-rows]) .sigil-action-row-nav:not([hidden]) {
    width:${touchNavigationWidth}px;
  }
}
`

/** The same command buttons form a wheel-scrollable row and an expanded grid. */
export function createToolbarActionRows(
  bar: HTMLElement,
  group: HTMLElement,
  iconButton: (path: string) => HTMLButtonElement,
  categories: readonly { option: HTMLOptionElement }[],
  english: () => boolean,
  i18n?: I18n,
) {
  const doc = bar.ownerDocument
  const nav = doc.createElement('div')
  nav.className = 'sigil-action-row-nav'
  nav.hidden = true
  const previous = iconButton('M6 15l6-6 6 6')
  const next = iconButton('M6 9l6 6 6-6')
  const gridPath = 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'
  const toggle = iconButton(gridPath)
  const indicator = doc.createElement('output')
  group.id = 'sigil-action-rows-' + createId()
  const controls = [previous, next, toggle]
  for (const control of controls) {
    control.hidden = true
    control.setAttribute('aria-controls', group.id)
  }
  nav.append(previous, indicator, next, toggle)
  group.after(nav)
  const filters = doc.createElement('div')
  filters.hidden = true
  filters.className = 'sigil-action-row-filters'
  filters.setAttribute('role', 'group')
  group.before(filters)
  const chips = [
    undefined,
    ...categories.map((entry) => entry.option).filter((option) => option.value !== 'recent'),
  ].map((option) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.hidden = true
    button.setAttribute('aria-controls', group.id)
    button.addEventListener('click', () => {
      if (!open || button.hidden) return
      filter(option?.value ?? '')
      group.scrollTop = 0
      button.focus({ preventScroll: true })
    })
    controls.push(button)
    filters.append(button)
    return { button, option }
  })
  let selection: string | undefined
  let items: readonly HTMLButtonElement[] = []
  let category = ''
  let results: readonly HTMLButtonElement[] = []
  let columns = 1
  let open = false
  let page = 0

  function label(button: HTMLButtonElement, key: string, zh: string, en: string) {
    button.title = uiText(i18n, 'canvas.' + key, english() ? en : zh)
    button.setAttribute('aria-label', button.title)
  }
  function translate() {
    filters.setAttribute(
      'aria-label',
      uiText(i18n, 'canvas.action_category', english() ? 'Action category' : '操作類型'),
    )
    for (const { button, option } of chips) {
      const name =
        option?.textContent ?? uiText(i18n, 'canvas.action_rows_all', english() ? 'All' : '全部')
      button.textContent = name
      button.setAttribute('aria-label', name)
    }
    indicator.setAttribute(
      'aria-label',
      uiText(i18n, 'canvas.action_row', english() ? 'Action row' : '操作列'),
    )
    label(previous, 'previous_actions', '上一列操作', 'Previous row of actions')
    label(next, 'next_actions', '下一列操作', 'Next row of actions')
    if (open) label(toggle, 'collapse_action_rows', '收合元件操作', 'Collapse component actions')
    else label(toggle, 'expand_action_rows', '展開全部元件操作', 'Expand all component actions')
  }
  function lastPage() {
    return Math.max(0, Math.ceil(items.length / columns) - 1)
  }
  function showPage(index: number) {
    page = Math.max(0, Math.min(index, lastPage()))
    const count = `${page + 1} / ${lastPage() + 1}`
    if (indicator.value !== count) indicator.value = count
    previous.setAttribute('aria-disabled', String(page === 0))
    next.setAttribute('aria-disabled', String(page === lastPage()))
  }
  function go(index: number) {
    if (nav.hidden || open) return
    showPage(index)
    group.scrollTop = page * group.clientHeight
  }
  previous.addEventListener('click', () => go(page - 1))
  next.addEventListener('click', () => go(page + 1))
  group.addEventListener('scroll', () => {
    if (nav.hidden || open || !group.clientHeight) return
    const current = Math.round(group.scrollTop / group.clientHeight)
    if (current !== page) showPage(current)
  })

  function filter(value: string) {
    const counts = new Map<string, number>()
    for (const item of items) {
      const key = item.dataset.rowCategory!
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    category = counts.has(value) ? value : ''
    for (const { button, option } of chips) {
      const key = option?.value ?? ''
      const count = key ? counts.get(key) : items.length
      button.hidden = !open || !count
      button.dataset.count = String(count ?? 0)
      button.setAttribute('aria-pressed', String(key === category))
    }
    results = items.filter((item) => {
      const matches = !category || item.dataset.rowCategory === category
      item.toggleAttribute('data-row-filtered', !matches)
      return matches
    })
  }

  function reveal(button: HTMLButtonElement) {
    const index = items.indexOf(button)
    if (nav.hidden || index < 0) return
    if (!open) {
      go(Math.floor(index / columns))
      return
    }
    const box = button.getBoundingClientRect()
    const bounds = group.getBoundingClientRect()
    if (box.top < bounds.top) group.scrollTop -= Math.ceil(bounds.top - box.top)
    else if (box.bottom > bounds.bottom) group.scrollTop += Math.ceil(box.bottom - bounds.bottom)
  }
  function display(expand: boolean) {
    const changed = open !== expand
    open = expand
    filters.hidden = !open
    if (changed || open) filter(open ? category : '')
    else results = items
    bar.toggleAttribute('data-show-all-rows', open)
    nav.hidden = toggle.hidden = lastPage() === 0
    previous.hidden = indicator.hidden = next.hidden = nav.hidden || open
    toggle.setAttribute('aria-expanded', String(open))
    if (changed) {
      toggle.querySelector('path')!.setAttribute('d', open ? 'M6 6l12 12M6 18 18 6' : gridPath)
      translate()
    }
  }
  toggle.addEventListener('click', (event) => {
    if (nav.hidden) return
    display(!open)
    if (open) {
      group.scrollTop = 0
      const row = items.slice(page * columns, (page + 1) * columns)
      const first = row.find((button) => !button.disabled)
      if (first && event.detail === 0) first.focus({ preventScroll: true })
      else if (row[0]) reveal(row[0])
    } else {
      go(page)
      toggle.focus({ preventScroll: true })
    }
  })

  return {
    controls,
    translate,
    reveal,
    include(button: HTMLButtonElement) {
      if (open && button.hasAttribute('data-row-filtered')) filter('')
    },
    update(id: string | undefined, width: number, actions: HTMLButtonElement[], touch: boolean) {
      const changed = id !== selection
      if (!changed && !id) return
      const min = english() ? 132 : 108
      const space =
        actions.length * min > width ? (touch ? touchNavigationWidth : navigationWidth) : 0
      const size = Math.max(1, Math.floor((width - space) / min))
      const resized = columns !== size
      if (
        !changed &&
        !resized &&
        items.length === actions.length &&
        items.every((item, index) => item === actions[index])
      )
        return
      const first = changed || actions[0] !== items[0] ? undefined : items[page * columns]
      if (category) {
        for (const item of items)
          if (!actions.includes(item)) item.removeAttribute('data-row-filtered')
      }
      selection = id
      items = id ? actions : []
      columns = size
      bar.toggleAttribute('data-action-rows', !!id)
      if (id) {
        bar.style.setProperty('--action-columns', String(columns))
        bar.style.setProperty('--action-row-count', String(lastPage() + 1))
      } else {
        bar.style.removeProperty('--action-columns')
        bar.style.removeProperty('--action-row-count')
      }
      display(!changed && open && lastPage() > 0)
      if (!id) return
      const nextPage = first ? Math.max(0, Math.floor(items.indexOf(first) / columns)) : 0
      if (!nav.hidden && !open && (changed || resized || page !== nextPage)) go(nextPage)
      else showPage(nextPage)
      const focused = doc.activeElement
      if (focused instanceof HTMLButtonElement && focused.parentElement === group) reveal(focused)
    },
    navigate(event: KeyboardEvent): boolean {
      if (nav.hidden || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return false
      if (event.key === 'Escape' && open) {
        display(false)
        go(page)
        toggle.focus({ preventScroll: true })
        return true
      }
      const step =
        event.key === 'PageUp' || event.key === 'ArrowUp'
          ? -1
          : event.key === 'PageDown' || event.key === 'ArrowDown'
            ? 1
            : 0
      if (!step) return false
      if (open && chips.some(({ button }) => button === event.target)) {
        if (step > 0) results.find((button) => !button.disabled)?.focus({ preventScroll: true })
        return true
      }
      const index = results.findIndex((button) => button === event.target)
      if (index < 0) {
        if (
          open ||
          (!event.key.startsWith('Page') && !controls.some((button) => button === event.target))
        )
          return false
        go(page + step)
        return true
      }
      for (
        let row = Math.floor(index / columns) + step;
        row >= 0 && row * columns < results.length;
        row += step
      ) {
        const candidates = results.slice(row * columns, (row + 1) * columns)
        const same = candidates[index % columns]
        const target = same && !same.disabled ? same : candidates.find((button) => !button.disabled)
        if (target) {
          target.focus({ preventScroll: true })
          return true
        }
      }
      if (open && step < 0)
        chips
          .find(({ button }) => button.getAttribute('aria-pressed') === 'true')
          ?.button.focus({ preventScroll: true })
      return true
    },
  }
}
