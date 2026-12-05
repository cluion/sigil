import { createId, type ComponentNode, type I18n, type RichTextResolver } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { createRecentSelectionSection } from './recent-selection-section.js'
import { describeSelectionDestination } from './selection-navigation-label.js'

interface Options {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  root(): ComponentNode
  current(): string | null
  recent(): readonly string[]
  pinned(): readonly string[]
  togglePin(id: string): boolean
  label(node: ComponentNode, root: boolean): string
  pick(id: string): boolean
  onClose(picked: boolean): void
}

const styles = `
.sigil-recent-dialog[open] {
  display: flex;
  flex-direction: column;
  inline-size: min(30rem, calc(100% - 2rem));
  max-block-size: min(34rem, calc(100dvh - 2rem));
  overflow: hidden;
}
.sigil-recent-dialog input {
  box-sizing: border-box;
  flex: none;
  min-inline-size: 0;
  min-block-size: 44px;
  margin: 10px 12px;
  padding: 6px 10px;
  border: 1px solid var(--sigil-color-border-strong, #94a3b8);
  border-radius: 6px;
  color: inherit;
  background: var(--sigil-color-surface, #fff);
  font: inherit;
  font-size: 1rem;
}
.sigil-recent-dialog button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.sigil-recent-dialog :is(button, input):focus-visible {
  outline: 2px solid var(--sigil-color-focus, #4f46e5);
  outline-offset: -2px;
}
.sigil-recent-pin,
.sigil-recent-manage {
  display: grid;
  flex: none;
  align-content: center;
  gap: 2px;
  min-block-size: 44px;
  min-inline-size: 44px;
  margin: 0 12px 10px;
  padding: 6px 10px;
  border: 1px solid var(--sigil-color-border-strong, #94a3b8);
  border-radius: 6px;
  background: var(--sigil-color-surface, #fff);
  text-align: start;
  overflow-wrap: anywhere;
  white-space: normal;
}
.sigil-recent-dialog :is(.sigil-recent-pin, .sigil-recent-manage)[hidden] { display: none; }
.sigil-recent-pin:hover,
.sigil-recent-manage:hover,
.sigil-recent-pin[aria-pressed='true'],
.sigil-recent-manage[data-managing] {
  background: var(--sigil-color-accent-soft, #eef2ff);
}
.sigil-recent-pin[aria-pressed='true'],
.sigil-recent-manage[data-managing] {
  border-color: var(--sigil-color-accent, #4f46e5);
}
.sigil-recent-manage {
  align-self: flex-end;
  max-inline-size: calc(100% - 24px);
}
.sigil-recent-pin small {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.sigil-recent-dialog [role='listbox'] {
  min-block-size: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 8px 8px;
}
.sigil-recent-dialog [role='option'] {
  box-sizing: border-box;
  display: grid;
  align-content: center;
  gap: 2px;
  min-block-size: 44px;
  padding: 7px 10px;
  border-radius: 5px;
  overflow-wrap: anywhere;
  white-space: normal;
  cursor: pointer;
}
.sigil-recent-dialog [role='option']:hover,
.sigil-recent-dialog [aria-selected='true'] {
  background: var(--sigil-color-accent-soft, #eef2ff);
}
.sigil-recent-dialog [aria-selected='true'] {
  box-shadow: inset 3px 0 var(--sigil-color-accent, #4f46e5);
}
.sigil-recent-row-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}
.sigil-recent-dialog small,
.sigil-recent-empty {
  color: var(--sigil-color-muted, #475569);
}
.sigil-recent-notice {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.sigil-recent-empty {
  margin: 0;
  padding: 8px 16px 16px;
  white-space: normal;
}
`

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().trim()
}

export function openRecentSelectionDialog(container: HTMLElement, opts: Options) {
  const doc = container.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-path-dialog sigil-recent-dialog'
  const prefix = 'sigil-recent-' + createId()
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = prefix + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.className = 'sigil-path-close'
  header.append(title, dismiss)
  const input = doc.createElement('input')
  input.type = 'search'
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-expanded', 'true')
  input.setAttribute('aria-autocomplete', 'list')
  input.autocomplete = 'off'
  const pin = doc.createElement('button')
  pin.type = 'button'
  pin.className = 'sigil-recent-pin'
  const pinAction = doc.createElement('span')
  pinAction.id = prefix + '-pin-action'
  const pinTarget = doc.createElement('small')
  pinTarget.id = prefix + '-pin-target'
  pin.setAttribute('aria-labelledby', pinAction.id)
  pin.setAttribute('aria-describedby', pinTarget.id)
  pin.append(pinAction, pinTarget)
  const manage = doc.createElement('button')
  manage.type = 'button'
  manage.className = 'sigil-recent-manage'
  const list = doc.createElement('div')
  list.setAttribute('role', 'listbox')
  list.id = prefix + '-list'
  list.setAttribute('aria-labelledby', title.id)
  input.setAttribute('aria-controls', list.id)
  manage.setAttribute('aria-controls', list.id)
  const empty = doc.createElement('p')
  empty.className = 'sigil-recent-empty'
  empty.setAttribute('role', 'status')
  const notice = doc.createElement('span')
  notice.className = 'sigil-recent-notice'
  notice.setAttribute('role', 'status')
  dialog.append(style, header, input, pin, list, empty, manage, notice)
  container.append(dialog)

  type Destination = ReturnType<typeof describeSelectionDestination>
  type Entry = { destination: Destination; title: string; context: string; pinned: boolean }
  const sectionFor = createRecentSelectionSection(opts.richText)
  let entries = new Map<string, Entry>()
  let results: string[] = []
  let active: string | undefined
  let managingPins = false
  let pinDestination: Destination | undefined
  let composing = false
  let imeTimer: ReturnType<typeof setTimeout> | undefined
  let finished = false

  function contextFor(destination: Destination): string {
    return [destination.context, sectionFor(destination)].filter(Boolean).join(' › ')
  }

  function highlight(id: string | undefined, reveal = false) {
    active = id
    input.removeAttribute('aria-activedescendant')
    for (const row of list.children) {
      const selected = row.getAttribute('data-component-id') === id
      row.setAttribute('aria-selected', String(selected))
      if (selected) {
        input.setAttribute('aria-activedescendant', row.id)
        if (reveal) row.scrollIntoView?.({ block: 'nearest' })
      }
    }
  }

  function filter(initial = false) {
    const query = normalize(input.value).split(/\s+/u).filter(Boolean)
    results = Array.from(entries.keys()).filter((id) => {
      const text = normalize(entries.get(id)!.title)
      return query.every((word) => text.includes(word))
    })
    const rows = results.map((id, index) => {
      const entry = entries.get(id)!
      const row = doc.createElement('div')
      row.id = prefix + '-option-' + index
      row.dataset.componentId = id
      row.setAttribute('role', 'option')
      const heading = doc.createElement('span')
      heading.className = 'sigil-recent-row-title'
      const name = doc.createElement('strong')
      name.textContent = entry.destination.name
      heading.append(name)
      let label = entry.title
      if (managingPins || entry.pinned) {
        const marker = doc.createElement('small')
        marker.textContent = managingPins
          ? entry.pinned
            ? uiText(opts.i18n, 'path.unpin_selection', '取消固定')
            : uiText(opts.i18n, 'path.pin_selection', '固定')
          : uiText(opts.i18n, 'path.pinned_selection', '已固定')
        label += ' · ' + marker.textContent
        heading.append(marker)
      }
      row.setAttribute('aria-label', label)
      row.append(heading)
      if (entry.context) {
        const path = doc.createElement('small')
        path.textContent = entry.context
        row.append(path)
      }
      return row
    })
    list.replaceChildren(...rows)
    empty.hidden = !!results.length
    empty.textContent =
      query.length || entries.size
        ? uiText(opts.i18n, 'path.no_recent_matches', '找不到符合的元件')
        : uiText(opts.i18n, 'path.no_recent_selections', '尚無最近選取的元件')
    highlight(initial ? results[0] : active && results.includes(active) ? active : undefined)
  }

  function refresh(translate = false, modeChanged = false) {
    if (finished) return
    if (translate) {
      title.textContent = uiText(opts.i18n, 'path.recent', '最近選取')
      input.placeholder = uiText(opts.i18n, 'path.search_recent', '搜尋最近選取')
      input.setAttribute('aria-label', input.placeholder)
      dismiss.textContent = uiText(opts.i18n, 'path.close', '關閉')
      pinAction.textContent = uiText(opts.i18n, 'path.pin_current_selection', '固定目前元件')
    }
    const root = opts.root()
    const current = opts.current()
    const pinned = new Set(opts.pinned())
    const pinFocused = doc.activeElement === pin
    pin.hidden = current === null
    if (current === null) {
      pinDestination = undefined
      if (pinFocused) input.focus({ preventScroll: true })
    } else {
      pinDestination = describeSelectionDestination(
        root,
        current,
        opts.label,
        translate ? undefined : pinDestination,
      )
      const label = [contextFor(pinDestination), pinDestination.name].filter(Boolean).join(' › ')
      if (pinTarget.textContent !== label) pinTarget.textContent = label
    }
    pin.setAttribute('aria-pressed', String(current !== null && pinned.has(current)))
    const ids = new Set([...pinned, ...opts.recent()])
    const next = new Map<string, Entry>()
    const order = managingPins ? new Set([...entries.keys(), ...ids]) : ids
    for (const id of order) {
      if (!ids.has(id)) continue
      const item = describeSelectionDestination(
        root,
        id,
        opts.label,
        translate ? undefined : entries.get(id)?.destination,
      )
      if (!item.steps.length) continue
      const context = contextFor(item)
      next.set(id, {
        destination: item,
        context,
        title: [context, item.name].filter(Boolean).join(' › '),
        pinned: pinned.has(id),
      })
    }
    const before = [...entries.keys()]
    const changed =
      before.length !== next.size ||
      [...next].some(([id, item], i) => {
        const previous = entries.get(id)
        return before[i] !== id || previous?.title !== item.title || previous.pinned !== item.pinned
      })
    entries = next
    const manageFocused = doc.activeElement === manage
    manage.hidden = !managingPins && !entries.size
    if (manage.hidden && manageFocused) input.focus({ preventScroll: true })
    if (modeChanged || translate) {
      manage.textContent = managingPins
        ? uiText(opts.i18n, 'path.finish_pins', '完成管理')
        : uiText(opts.i18n, 'path.manage_pins', '管理固定')
      manage.toggleAttribute('data-managing', managingPins)
    }
    if (changed || translate || modeChanged) filter(!dialog.open)
  }

  function setManagingPins(next: boolean, focus: boolean) {
    managingPins = next
    notice.textContent = next
      ? uiText(opts.i18n, 'path.pin_manage_help', '選擇元件可固定或取消固定。')
      : ''
    refresh(false, true)
    if (focus) input.focus({ preventScroll: true })
  }

  function close(picked = false) {
    if (finished) return
    finished = true
    clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    opts.onClose(picked)
  }

  function activate(id: string) {
    if (finished || composing || imeTimer !== undefined) return
    const entry = entries.get(id)
    if (!entry) return
    if (managingPins) {
      const index = results.indexOf(id)
      if (!opts.togglePin(id)) {
        refresh()
        notice.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
        return
      }
      active = id
      refresh()
      if (!active) highlight(results[Math.min(index, results.length - 1)], true)
      notice.textContent = (
        entry.pinned
          ? uiText(opts.i18n, 'path.pin_removed', '已取消固定「{name}」。')
          : uiText(opts.i18n, 'path.pin_added', '已固定「{name}」。')
      ).replace('{name}', () => entry.title)
      return
    }
    if (opts.pick(id)) close(true)
    else if (!finished) {
      empty.hidden = false
      empty.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
      input.focus({ preventScroll: true })
    }
  }

  input.addEventListener('input', () => {
    if (!composing) filter(true)
  })
  input.addEventListener('compositionstart', () => {
    composing = true
    clearTimeout(imeTimer)
    imeTimer = undefined
  })
  input.addEventListener('compositionend', () => {
    composing = false
    filter(true)
    imeTimer = setTimeout(() => {
      imeTimer = undefined
    }, 0)
  })
  list.addEventListener('click', (event) => {
    const row = (event.target as Element | null)?.closest?.<HTMLElement>('[role=option]')
    if (row?.dataset.componentId) activate(row.dataset.componentId)
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || composing || imeTimer !== undefined) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (managingPins) setManagingPins(false, true)
      else close()
    } else if (event.target === input) {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (step) {
        event.preventDefault()
        const start = active ? results.indexOf(active) : step > 0 ? -1 : results.length
        const next = results[start + step]
        if (next) highlight(next, true)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        if (active) activate(active)
      }
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing && imeTimer === undefined) close()
  })
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close()
  })
  dismiss.addEventListener('click', () => close())
  manage.addEventListener('click', (event) => {
    if (!finished && !composing && imeTimer === undefined)
      setManagingPins(!managingPins, event.detail === 0)
  })
  pin.addEventListener('click', () => {
    if (finished || composing || imeTimer !== undefined) return
    const id = pinDestination?.steps.at(-1)?.node.id
    if (id && opts.togglePin(id)) refresh()
  })
  refresh(true)
  dialog.showModal()
  input.focus({ preventScroll: true })
  return { close, refresh }
}
