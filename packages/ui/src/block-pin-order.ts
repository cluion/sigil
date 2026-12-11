import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

const captions = {
  title: ['排列已釘選區塊', 'Arrange pinned blocks'],
  templates_title: ['排列已釘選範本', 'Arrange pinned templates'],
  done: ['完成', 'Done'],
  earlier: ['上移「{name}」', 'Move {name} earlier'],
  later: ['下移「{name}」', 'Move {name} later'],
  moved: ['「{name}」已移至第 {position} 項。', 'Moved {name} to position {position}.'],
  empty: ['至少釘選兩個區塊即可排序。', 'Pin at least two blocks to change their order.'],
  templates_empty: [
    '至少釘選兩份範本即可排序。',
    'Pin at least two templates to change their order.',
  ],
} as const

export function blockPinOrderTitle(
  i18n: I18n | undefined,
  doc: Document,
  templates = false,
): string {
  return caption(i18n, doc, templates ? 'templates_title' : 'title')
}

function caption(i18n: I18n | undefined, doc: Document, key: keyof typeof captions): string {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'blocks.pin_order_' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

const styles = `
.sigil-block-pin-order {
  box-sizing:border-box;inline-size:min(28rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  color:var(--sigil-color-text,#0f172a);background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-block-pin-order[open] {display:flex;flex-direction:column;}
.sigil-block-pin-order.sigil-theme-dark {
  color-scheme:dark;color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);
}
.sigil-block-pin-order::backdrop {background:#0f172a70;}
.sigil-block-pin-order header {
  display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;
  border-block-end:1px solid var(--sigil-color-border,#94a3b8);
}
.sigil-block-pin-order :is(h2,p,ol) {margin:0;overflow-wrap:anywhere;}
.sigil-block-pin-order h2 {font-size:1.1rem;}
.sigil-block-pin-order ol {min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:8px 12px;list-style:none;}
.sigil-block-pin-order li {display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:6px;padding-block:4px;}
.sigil-block-pin-order li + li {border-block-start:1px solid var(--sigil-color-border,#94a3b8);}
.sigil-block-pin-order small {display:block;color:var(--sigil-color-muted,#475569);}
.sigil-block-pin-order.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-block-pin-order p:not(:empty) {padding:8px 12px;}
.sigil-block-pin-order button {
  box-sizing:border-box;min-inline-size:44px;min-block-size:44px;padding:6px 8px;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
  background:transparent;color:inherit;font:inherit;cursor:pointer;
}
.sigil-block-pin-order button:disabled {opacity:.5;cursor:default;}
.sigil-block-pin-order button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
`

interface PinOrderEntry {
  id: string
  name: string
  detail: string
}

export function openBlockPinOrder(options: {
  mount: HTMLElement
  trigger: HTMLButtonElement
  i18n?: I18n
  templates?: boolean
  read(): readonly PinOrderEntry[]
  move(id: string, direction: -1 | 1): { position: number } | undefined
  onMove(): void
  onClose(): void
  restoreFocus(): void
}) {
  const { mount, trigger, i18n, templates } = options
  const doc = mount.ownerDocument
  const t = (key: keyof typeof captions) => caption(i18n, doc, key)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-block-pin-order'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-block-pin-order-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const done = doc.createElement('button')
  done.type = 'button'
  header.append(title, done)
  const list = doc.createElement('ol')
  list.setAttribute('role', 'list')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  dialog.append(style, header, list, status)

  let lastMove: { id: string; name: string; position: number } | undefined
  let closed = false
  let buttons = new Map<string, HTMLButtonElement[]>()
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus) options.restoreFocus()
  }
  function refresh() {
    if (closed) return
    const active = doc.activeElement as HTMLElement | null
    const activeId = active?.dataset.pinOrderId
    const activeDirection = active?.dataset.direction
    const entries = options.read()
    title.textContent = blockPinOrderTitle(i18n, doc, templates)
    done.textContent = t('done')
    buttons = new Map()
    list.replaceChildren(
      ...entries.map((entry, index) => {
        const row = doc.createElement('li')
        const label = doc.createElement('span')
        label.textContent = entry.name
        const detail = doc.createElement('small')
        detail.id = `${title.id}-detail-${index}`
        detail.textContent = entry.detail
        label.append(detail)
        const controls = ([-1, 1] as const).map((direction) => {
          const button = doc.createElement('button')
          button.type = 'button'
          button.dataset.pinOrderId = entry.id
          button.dataset.direction = String(direction)
          button.textContent = direction === -1 ? '↑' : '↓'
          button.setAttribute(
            'aria-label',
            t(direction === -1 ? 'earlier' : 'later').replace('{name}', () => entry.name),
          )
          button.setAttribute('aria-describedby', detail.id)
          button.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown')
          button.disabled = !entries[index + direction]
          button.addEventListener('click', () => move(entry, direction, button))
          button.addEventListener('keydown', (event) => {
            if (
              !event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              event.isComposing ||
              event.keyCode === 229
            )
              return
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            event.stopPropagation()
            if (!event.repeat) move(entry, event.key === 'ArrowUp' ? -1 : 1, button)
          })
          return button
        })
        buttons.set(entry.id, controls)
        row.append(label, ...controls)
        return row
      }),
    )
    const moved =
      lastMove && entries[lastMove.position - 1]?.id === lastMove.id ? lastMove : undefined
    const message =
      entries.length < 2
        ? t(templates ? 'templates_empty' : 'empty')
        : moved
          ? t('moved')
              .replace('{position}', String(moved.position))
              .replace('{name}', () => moved.name)
          : ''
    if (status.textContent !== message) status.textContent = message
    if (activeId !== undefined) {
      const peers = buttons.get(activeId)?.filter((button) => !button.disabled)
      const next =
        peers?.find((button) => button.dataset.direction === activeDirection) ?? peers?.[0]
      ;(next ?? done).focus()
    }
  }
  function move(entry: PinOrderEntry, direction: -1 | 1, button: HTMLButtonElement) {
    if (closed) return
    const result = options.move(entry.id, direction)
    if (!result) return
    button.focus({ preventScroll: true })
    lastMove = { id: entry.id, name: entry.name, position: result.position }
    options.onMove()
  }

  done.addEventListener('click', () => close())
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  refresh()
  mount.append(dialog)
  dialog.showModal()
  done.focus({ preventScroll: true })
  return { refresh, close }
}
