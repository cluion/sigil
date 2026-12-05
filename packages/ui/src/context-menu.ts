export interface MenuActionItem {
  id: string
  label: string
  run: () => void
  disabled?: boolean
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
  onClose?: () => void
}

interface AnchoredMenuOptions extends Omit<ContextMenuOptions, 'x' | 'y'> {
  anchor: HTMLElement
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
  const previousFocus = anchor ?? doc.activeElement
  const menu = doc.createElement('div')
  menu.className = 'sigil-context-menu'
  menu.classList.toggle('sigil-context-menu--anchored', !!anchor)
  menu.classList.toggle('sigil-theme-dark', opts.theme === 'dark')
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', opts.ariaLabel ?? 'Context menu')
  menu.tabIndex = -1
  const buttons: HTMLButtonElement[] = []

  for (const item of opts.items) {
    if (item.separator) {
      const sep = doc.createElement('div')
      sep.className = 'sigil-context-menu-sep'
      sep.setAttribute('role', 'separator')
      menu.appendChild(sep)
      continue
    }
    const btn = doc.createElement('button')
    btn.type = 'button'
    btn.className = 'sigil-context-menu-item'
    btn.setAttribute('role', 'menuitem')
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
    menu.appendChild(btn)
    buttons.push(btn)
  }

  // 先放到畫面外量寬高
  menu.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:10001'
  doc.body.appendChild(menu)
  placeMenu()

  function placeMenu(): void {
    const w = menu.offsetWidth || 160
    const h = menu.offsetHeight || 100
    const vw = win.innerWidth
    const vh = win.innerHeight
    let preferredLeft: number
    let preferredTop: number
    if ('anchor' in opts) {
      const rect = opts.anchor.getBoundingClientRect()
      preferredLeft = rect.left
      preferredTop = rect.bottom + 4
      if (preferredTop + h > vh - 4 && rect.top - h >= 8) preferredTop = rect.top - h - 4
    } else {
      preferredLeft = opts.x + w > vw - 4 ? opts.x - w : opts.x
      preferredTop = opts.y + h > vh - 4 ? opts.y - h : opts.y
    }
    const left = Math.min(Math.max(4, vw - w - 4), Math.max(4, preferredLeft))
    const top = Math.min(Math.max(4, vh - h - 4), Math.max(4, preferredTop))
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
  }

  const enabledButtons = buttons.filter((button) => !button.disabled)
  const first = enabledButtons[0] ?? menu
  if (anchor) first.focus({ preventScroll: true })
  else first.focus()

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
    if (e.key === 'Escape') {
      e.preventDefault()
      if (anchor) e.stopPropagation()
      close()
      return
    }
    if (anchor && e.key === 'Tab') {
      close()
      return
    }

    if (!enabledButtons.length) return
    const current = enabledButtons.indexOf(doc.activeElement as HTMLButtonElement)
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
  if (anchor) {
    doc.addEventListener('pointerdown', onPointer, true)
    doc.addEventListener('pointercancel', onPointer, true)
    doc.addEventListener('focusin', onFocus)
    doc.addEventListener('scroll', onScroll, true)
    win.addEventListener('resize', placeMenu)
  }

  function close(restoreFocus = true): void {
    if (closed) return
    closed = true
    doc.removeEventListener('click', onDocClick, true)
    doc.removeEventListener('keydown', onKey, !!anchor)
    if (anchor) {
      doc.removeEventListener('pointerdown', onPointer, true)
      doc.removeEventListener('pointercancel', onPointer, true)
      doc.removeEventListener('focusin', onFocus)
      doc.removeEventListener('scroll', onScroll, true)
      win.removeEventListener('resize', placeMenu)
    }
    menu.remove()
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
