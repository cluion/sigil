import { createId } from '@cluion/sigil-core'
import { normalizeSearchText } from './search-excerpt.js'

const menuStyles = `
.sigil-context-menu {
  box-sizing:border-box; min-width:min(160px,calc(100vw - 8px)); max-width:calc(100vw - 8px);
  max-height:calc(100vh - 8px); max-height:calc(100dvh - 8px); overflow:auto; overscroll-behavior:contain;
  padding:var(--sigil-space-1,4px); border:1px solid var(--sigil-color-border,var(--menu-border,#e2e8f0));
  border-radius:var(--sigil-radius-sm,6px); color:var(--sigil-color-text,var(--menu-text,#0f172a));
  background:var(--sigil-color-surface,var(--menu-surface,#fff));
  box-shadow:var(--sigil-shadow-md,0 4px 12px rgba(15,23,42,.15));
  font:var(--sigil-font-size-md,13px)/1.4 var(--sigil-font-sans,system-ui,sans-serif); color-scheme:light;
}
.sigil-context-menu.sigil-theme-dark {
  color-scheme:dark; --menu-surface:#1e293b; --menu-text:#f1f5f9; --menu-border:#475569;
  --menu-hover:#334155; --menu-focus:#a5b4fc; --menu-muted:#94a3b8;
}
.sigil-context-menu-item {
  display:block; box-sizing:border-box; width:100%; padding:6px 10px; border:0;
  border-radius:var(--sigil-radius-sm,6px); background:none; color:inherit; font:inherit;
  text-align:start; overflow-wrap:anywhere; cursor:pointer;
}
.sigil-context-menu-item[aria-haspopup=menu] { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.sigil-context-menu-item[aria-haspopup=menu]::after {
  content:''; flex:none; width:5px; height:5px; border:solid currentColor; border-width:1.5px 1.5px 0 0;
  transform:rotate(45deg);
}
.sigil-context-menu-item:hover:not(:disabled), .sigil-context-menu-item:focus-visible {
  background:var(--sigil-color-accent-soft,var(--menu-hover,#eef2ff));
}
.sigil-context-menu-item[aria-current=true] { font-weight:600; }
.sigil-context-menu-item:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--menu-focus,#6366f1)); outline-offset:-2px;
}
.sigil-context-menu-item:disabled { color:var(--sigil-color-muted,var(--menu-muted,#64748b)); cursor:default; }
.sigil-context-menu-sep { height:1px; margin:4px 0; background:var(--sigil-color-border,var(--menu-border,#e2e8f0)); }
.sigil-context-menu[data-searchable] { display:flex; flex-direction:column; overflow:hidden; width:min(320px,calc(100vw - 8px)); }
.sigil-context-menu[data-searchable] [hidden] { display:none; }
.sigil-context-menu-results { overflow:auto; min-block-size:0; overscroll-behavior:contain; }
.sigil-context-menu-search-field { position:relative; flex:none; margin-block-end:4px; }
.sigil-context-menu-search {
  box-sizing:border-box; width:100%; min-block-size:44px;
  padding:6px 10px; border:1px solid var(--sigil-color-border,var(--menu-border,#e2e8f0));
  border-radius:var(--sigil-radius-sm,6px); color:inherit;
  background:var(--sigil-color-surface,var(--menu-surface,#fff)); font:inherit; font-size:16px;
}
.sigil-context-menu-search-field:has(.sigil-context-menu-search-clear:not([hidden])) input {
  padding-inline-end:44px;
}
.sigil-context-menu-search-field:has(.sigil-context-menu-search-clear) input::-webkit-search-cancel-button {
  appearance:none;
}
.sigil-context-menu-search-clear {
  position:absolute; inset-block:0; inset-inline-end:0; inline-size:44px; padding:0; border:0;
  border-radius:var(--sigil-radius-sm,6px); background:transparent; color:inherit; font-size:1.25rem; cursor:pointer;
}
.sigil-context-menu-search-clear:hover {background:var(--sigil-color-accent-soft,var(--menu-hover,#eef2ff));}
:is(.sigil-context-menu-search,.sigil-context-menu-search-clear):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--menu-focus,#6366f1)); outline-offset:-2px;
}
.sigil-context-menu-empty { margin:0; padding:8px 10px; color:var(--sigil-color-muted,var(--menu-muted,#64748b)); }
@media(pointer:coarse),(max-width:520px) { .sigil-context-menu-item { min-height:44px; } }
`

export interface MenuActionItem {
  id: string
  label: string
  keywords?: readonly string[]
  run: () => void
  current?: boolean
  disabled?: boolean
  opensMenu?: boolean
  opensDialog?: boolean
  separator?: false
}

export interface MenuSeparatorItem {
  separator: true
}

export type MenuItem = MenuActionItem | MenuSeparatorItem

export interface ContextMenuOptions {
  items: MenuItem[]
  x: number
  y: number
  theme?: 'light' | 'dark'
  ariaLabel?: string
  focusCurrentItem?: boolean
  search?: { label: string; empty: string; clear?: string }
  onClose?: () => void
  onBack?: () => void
  onPreviewItem?: (id: string | null) => void
}

interface AnchoredMenuOptions extends Omit<ContextMenuOptions, 'x' | 'y'> {
  anchor: HTMLElement
  anchorArea?: HTMLElement
  align?: 'left' | 'right'
}

/**
 * 開啟右鍵選單浮層
 *
 * 依游標或按鈕定位，並避開 viewport 邊界
 * 點項目執行 run 後關閉，點外部或 Esc 關閉
 */
export function openContextMenu(opts: ContextMenuOptions | AnchoredMenuOptions): () => void {
  const anchor = 'anchor' in opts ? opts.anchor : undefined
  const doc = anchor?.ownerDocument ?? document
  const win = doc.defaultView ?? window
  const viewport = anchor && opts.search ? win.visualViewport : undefined
  const previousFocus = anchor ?? doc.activeElement
  const menu = doc.createElement('div')
  menu.className = 'sigil-context-menu'
  menu.classList.toggle('sigil-context-menu--anchored', !!anchor)
  menu.classList.toggle('sigil-theme-dark', opts.theme === 'dark')
  const list = opts.search ? doc.createElement('div') : menu
  list.setAttribute('role', 'menu')
  list.setAttribute('aria-label', opts.ariaLabel ?? 'Context menu')
  menu.tabIndex = -1
  let search: HTMLInputElement | undefined
  let clear: HTMLButtonElement | undefined
  let empty: HTMLParagraphElement | undefined
  let composing = false
  if (opts.search) {
    menu.dataset.searchable = ''
    list.className = 'sigil-context-menu-results'
    list.id = 'sigil-context-menu-results-' + createId()
    search = doc.createElement('input')
    search.type = 'search'
    search.autocomplete = 'off'
    search.spellcheck = false
    search.className = 'sigil-context-menu-search'
    search.placeholder = opts.search.label
    search.setAttribute('aria-label', opts.search.label)
    search.setAttribute('aria-controls', list.id)
    const field = doc.createElement('div')
    field.className = 'sigil-context-menu-search-field'
    field.append(search)
    if (opts.search.clear) {
      clear = doc.createElement('button')
      clear.type = 'button'
      clear.className = 'sigil-context-menu-search-clear'
      clear.textContent = '×'
      clear.setAttribute('aria-label', opts.search.clear)
      clear.hidden = true
      field.append(clear)
    }
    empty = doc.createElement('p')
    empty.className = 'sigil-context-menu-empty'
    empty.setAttribute('role', 'status')
    empty.textContent = opts.search.empty
    empty.hidden = true
    menu.append(field, list, empty)
  }
  const buttons: HTMLButtonElement[] = []
  const searchable = new Map<HTMLButtonElement, string>()

  for (const item of opts.items) {
    if (item.separator) {
      const sep = doc.createElement('div')
      sep.className = 'sigil-context-menu-sep'
      sep.setAttribute('role', 'separator')
      list.appendChild(sep)
      continue
    }
    const btn = doc.createElement('button')
    btn.type = 'button'
    btn.className = 'sigil-context-menu-item'
    btn.setAttribute('role', 'menuitem')
    if (item.opensMenu) btn.setAttribute('aria-haspopup', 'menu')
    else if (item.opensDialog) btn.setAttribute('aria-haspopup', 'dialog')
    if (item.current) btn.setAttribute('aria-current', 'true')
    btn.dataset.menuItemId = item.id
    btn.textContent = item.label
    btn.tabIndex = -1
    if (item.disabled) {
      btn.disabled = true
    } else {
      btn.addEventListener('click', () => {
        close()
        item.run()
      })
    }
    if (search)
      searchable.set(btn, normalizeSearchText([item.label, ...(item.keywords ?? [])].join(' ')))
    list.appendChild(btn)
    buttons.push(btn)
  }

  // 先放到畫面外量寬高
  menu.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:10001'
  const style = doc.createElement('style')
  style.textContent = menuStyles
  doc.head.append(style)
  doc.body.appendChild(menu)
  placeMenu()

  function placeMenu(): void {
    const vw = viewport?.width ?? win.innerWidth
    const vh = viewport?.height ?? win.innerHeight
    const leftEdge = viewport?.offsetLeft ?? 0
    const topEdge = viewport?.offsetTop ?? 0
    if (viewport) {
      const maxWidth = Math.max(0, vw - 8)
      menu.style.minWidth = Math.min(160, maxWidth) + 'px'
      menu.style.maxWidth = maxWidth + 'px'
    }
    if (anchor && search) menu.style.maxHeight = Math.max(0, vh - 8) + 'px'
    const w = menu.offsetWidth || 160
    let h = menu.offsetHeight || 100
    let preferredLeft: number
    let preferredTop: number
    if ('anchor' in opts) {
      const rect = opts.anchor.getBoundingClientRect()
      preferredLeft = opts.align === 'right' ? rect.right - w : rect.left
      const item = buttons.find((button) => !button.hidden)
      const minHeight = search ? search.offsetHeight + (item?.offsetHeight ?? 44) + 16 : h
      const area = opts.anchorArea?.getBoundingClientRect()
      const edge =
        area && Math.max(area.top - topEdge, topEdge + vh - area.bottom) >= minHeight + 8
          ? area
          : rect
      const above = edge.top - topEdge - 8
      const below = topEdge + vh - edge.bottom - 8
      const openAbove = h > below && (h <= above || (!!search && above > below))
      const available = openAbove ? above : below
      if (search && h > available && available >= minHeight) {
        menu.style.maxHeight = available + 'px'
        h = menu.offsetHeight
      }
      preferredTop = openAbove && h <= above ? edge.top - h - 4 : edge.bottom + 4
    } else {
      preferredLeft = opts.x + w > vw - 4 ? opts.x - w : opts.x
      preferredTop = opts.y + h > vh - 4 ? opts.y - h : opts.y
    }
    const left = Math.min(
      Math.max(leftEdge + 4, leftEdge + vw - w - 4),
      Math.max(leftEdge + 4, preferredLeft),
    )
    const top = Math.min(
      Math.max(topEdge + 4, topEdge + vh - h - 4),
      Math.max(topEdge + 4, preferredTop),
    )
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
  }

  let enabledButtons = buttons.filter((button) => !button.disabled)
  function filterItems(query: string) {
    const terms = normalizeSearchText(query).split(' ').filter(Boolean)
    let hasResults = false
    let separator: HTMLElement | undefined
    for (const row of list.children) {
      if (row instanceof HTMLButtonElement) {
        const text = searchable.get(row) ?? ''
        row.hidden = !terms.every((term) => text.includes(term))
        if (row.hidden) continue
        hasResults = true
        if (separator) separator.hidden = false
        separator = undefined
      } else if (row instanceof HTMLElement) {
        row.hidden = true
        if (hasResults) separator = row
      }
    }
    if (empty) empty.hidden = hasResults
    if (clear) clear.hidden = !query
    enabledButtons = buttons.filter((button) => !button.hidden && !button.disabled)
    list.scrollTop = 0
    if (anchor) placeMenu()
    preview(null)
  }
  function clearSearch() {
    if (!search || composing) return
    search.value = ''
    search.focus({ preventScroll: true })
    filterItems('')
  }
  clear?.addEventListener('click', clearSearch)
  search?.addEventListener('compositionstart', () => {
    composing = true
  })
  search?.addEventListener('compositionend', () => {
    composing = false
    filterItems(search?.value ?? '')
  })
  search?.addEventListener('input', (event) => {
    if (!composing && !(event as InputEvent).isComposing) filterItems(search?.value ?? '')
  })
  let previewed: string | null = null
  function preview(target: EventTarget | null): void {
    const button = (target as Element | null)?.closest<HTMLButtonElement>('button')
    const id =
      button && menu.contains(button) && !button.disabled && !button.hidden
        ? (button.dataset.menuItemId ?? null)
        : null
    if (id === previewed) return
    previewed = id
    opts.onPreviewItem?.(id)
  }
  if (opts.onPreviewItem) {
    menu.addEventListener('focusin', (event) => preview(event.target))
    menu.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch') preview(event.target)
    })
    menu.addEventListener('pointerleave', () => preview(doc.activeElement))
  }
  const current = opts.focusCurrentItem
    ? enabledButtons.find((button) => button.hasAttribute('aria-current'))
    : undefined
  const initial = current ?? enabledButtons[0] ?? menu
  if (anchor) initial.focus({ preventScroll: true })
  else initial.focus()

  let closed = false
  let pressingAnchor = false

  function owns(target: EventTarget | null): boolean {
    const node = target as Node | null
    return menu.contains(node) || !!anchor?.contains(node)
  }

  function onDocClick(e: MouseEvent): void {
    pressingAnchor = false
    if (!owns(e.target)) close(!anchor)
  }

  function onPointer(e: PointerEvent): void {
    pressingAnchor =
      e.type === 'pointerdown' &&
      e.isPrimary &&
      e.button === 0 &&
      !!anchor?.contains(e.target as Node | null)
  }

  function onFocus(e: FocusEvent): void {
    // A tap on the trigger can briefly move focus outside before its click toggles the menu.
    if (!pressingAnchor && !owns(e.target)) close(false)
  }

  function onScroll(e: Event): void {
    if (!menu.contains(e.target as Node)) placeMenu()
  }

  function onKey(e: KeyboardEvent): void {
    pressingAnchor = false
    if (anchor && !owns(e.target)) return
    if (search && (composing || e.isComposing || e.keyCode === 229)) return
    if (search && owns(e.target)) {
      if (e.key === 'Escape' && search.value) {
        e.preventDefault()
        e.stopPropagation()
        clearSearch()
        return
      }
      if (clear && !clear.hidden && e.key === 'Tab') {
        const next =
          e.target === search && !e.shiftKey
            ? clear
            : e.target === clear && e.shiftKey
              ? search
              : undefined
        if (next) {
          e.preventDefault()
          e.stopPropagation()
          next.focus({ preventScroll: true })
          return
        }
      }
      if (e.target === search) {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
          if (enabledButtons.length === 1 && normalizeSearchText(search.value))
            enabledButtons[0]?.click()
          else enabledButtons[0]?.focus()
          return
        }
        if (e.key !== 'Escape' && e.key !== 'Tab' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp')
          return
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        ((e.key === 'ArrowUp' && enabledButtons[0] === doc.activeElement) ||
          (e.key.length === 1 && e.key !== ' '))
      ) {
        e.preventDefault()
        e.stopPropagation()
        search.focus({ preventScroll: true })
        if (e.key.length === 1 && e.key !== '/') {
          search.value += e.key
          filterItems(search.value)
        }
        return
      }
    }
    const back = owns(e.target) ? opts.onBack : undefined
    if (e.key === 'Escape' || (e.key === 'ArrowLeft' && back)) {
      e.preventDefault()
      if (anchor) e.stopPropagation()
      close()
      back?.()
      return
    }
    if ((anchor || opts.onPreviewItem) && e.key === 'Tab') {
      close()
      return
    }

    if (!enabledButtons.length) return
    const current = enabledButtons.indexOf(doc.activeElement as HTMLButtonElement)
    if (
      e.key === 'ArrowRight' &&
      enabledButtons[current]?.getAttribute('aria-haspopup') === 'menu'
    ) {
      e.preventDefault()
      enabledButtons[current]?.click()
      return
    }
    let next: number
    if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % enabledButtons.length
    else if (e.key === 'ArrowUp') {
      next =
        current < 0
          ? enabledButtons.length - 1
          : (current - 1 + enabledButtons.length) % enabledButtons.length
    } else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = enabledButtons.length - 1
    else return

    e.preventDefault()
    enabledButtons[next]?.focus()
  }

  doc.addEventListener('click', onDocClick, true)
  doc.addEventListener('keydown', onKey, !!anchor)
  if (anchor || opts.onPreviewItem) doc.addEventListener('focusin', onFocus)
  if (anchor) {
    doc.addEventListener('pointerdown', onPointer, true)
    doc.addEventListener('pointercancel', onPointer, true)
    doc.addEventListener('scroll', onScroll, true)
    win.addEventListener('resize', placeMenu)
  }
  viewport?.addEventListener('resize', placeMenu)
  viewport?.addEventListener('scroll', placeMenu)

  function close(restoreFocus = true): void {
    if (closed) return
    closed = true
    doc.removeEventListener('click', onDocClick, true)
    doc.removeEventListener('keydown', onKey, !!anchor)
    if (anchor || opts.onPreviewItem) doc.removeEventListener('focusin', onFocus)
    if (anchor) {
      doc.removeEventListener('pointerdown', onPointer, true)
      doc.removeEventListener('pointercancel', onPointer, true)
      doc.removeEventListener('scroll', onScroll, true)
      win.removeEventListener('resize', placeMenu)
    }
    viewport?.removeEventListener('resize', placeMenu)
    viewport?.removeEventListener('scroll', placeMenu)
    menu.remove()
    style.remove()
    if (opts.onPreviewItem) preview(null)
    if (
      restoreFocus &&
      previousFocus instanceof HTMLElement &&
      previousFocus.isConnected &&
      !previousFocus.closest('[hidden],[inert]')
    ) {
      if (anchor) previousFocus.focus({ preventScroll: true })
      else previousFocus.focus()
    }
    opts.onClose?.()
  }

  return close
}
