import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export interface BlockBatchVisibilityIssue {
  index: number
  name: string
  previews: readonly { name: string; status: 'hidden' | 'unknown' }[]
}

const labels = {
  title: ['區塊可見性', 'Block visibility'],
  hidden: ['{preview}：未顯示', '{preview}: hidden'],
  unknown: ['{preview}：無法確認', '{preview}: unable to verify'],
  empty: ['目前預覽沒有需要核對的區塊。', 'No blocks need review in the current preview.'],
  close: ['關閉', 'Close'],
} as const

const styles = `
.sigil-block-batch-visibility {
  box-sizing:border-box;inline-size:min(29rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:auto;overscroll-behavior:contain;padding:14px;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:inherit;
}
.sigil-theme-dark .sigil-block-batch-visibility {
  background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);
}
.sigil-block-batch-visibility::backdrop {background:#0f172a70;}
.sigil-block-batch-visibility h2 {margin:0 0 10px;font-size:1.125rem;}
.sigil-block-batch-visibility :is(ol,p) {margin-block:0 10px;}
.sigil-block-batch-visibility button[data-block-index] {
  display:grid;inline-size:100%;gap:2px;text-align:start;justify-items:start;
  padding:8px;overflow-wrap:anywhere;
}
.sigil-block-batch-visibility footer:not([hidden]) {justify-content:flex-end;}
`

export function openBlockBatchVisibility(options: {
  mount: HTMLElement
  trigger: HTMLButtonElement
  i18n?: I18n
  issues: readonly BlockBatchVisibilityIssue[]
  choose(index: number): void
  fallbackFocus(): HTMLElement | undefined
  onClose(): void
}) {
  const { mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const text = (key: keyof typeof labels) =>
    uiText(i18n, 'blocks.batch_visibility_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-block-batch-visibility'
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-block-visibility-' + createId()
  title.textContent = text('title')
  dialog.setAttribute('aria-labelledby', title.id)
  const list = doc.createElement('ol')
  list.setAttribute('role', 'list')
  const empty = doc.createElement('p')
  empty.setAttribute('role', 'status')
  empty.textContent = text('empty')
  const footer = doc.createElement('footer')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.textContent = text('close')
  footer.append(dismiss)
  dialog.append(style, title, list, empty, footer)
  let closed = false

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected)
      (trigger.hidden ? options.fallbackFocus() : trigger)?.focus()
  }

  function render(issues: readonly BlockBatchVisibilityIssue[]) {
    const focused = doc.activeElement as HTMLElement | null
    const focusedIndex = list.contains(focused) ? focused?.dataset.blockIndex : undefined
    const top = list.scrollTop
    const buttons: HTMLButtonElement[] = []
    const rows = issues.map(({ index, name, previews }) => {
      const row = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      button.dataset.blockIndex = String(index)
      const heading = doc.createElement('strong')
      heading.textContent = name
      button.append(heading)
      for (const { name: preview, status } of previews) {
        const note = doc.createElement('small')
        note.textContent = text(status).replace('{preview}', () => preview)
        button.append(note)
      }
      button.addEventListener('click', () => {
        close(false)
        options.choose(index)
      })
      row.append(button)
      buttons.push(button)
      return row
    })
    list.replaceChildren(...rows)
    list.scrollTop = top
    empty.hidden = !!rows.length
    list.hidden = !rows.length
    if (focusedIndex !== undefined) {
      const next = buttons.find((button) => button.dataset.blockIndex === focusedIndex)
      ;(next ?? dismiss).focus({ preventScroll: true })
    }
    return buttons[0]
  }

  dismiss.addEventListener('click', () => close())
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
  dialog.addEventListener('close', () => close())
  const first = render(options.issues)
  mount.append(dialog)
  dialog.showModal()
  ;(first ?? dismiss).focus({ preventScroll: true })
  return { render, close }
}
