import { createId, type ReactiveI18n } from '@cluion/sigil-core'
import { createContentsHealthPanel } from './contents-health-panel.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { TableOfContentsDialogOptions } from './table-of-contents-dialog.js'
import { contentsDialogStyles } from './table-of-contents-dialog-styles.js'
import { openTableOfContentsUpdateDialog } from './table-of-contents-update-dialog.js'

export type ContentsHealthDialogOptions = Omit<TableOfContentsDialogOptions, 'onInserted'>

export function openContentsHealthDialog(opts: ContentsHealthDialogOptions): { close(): void } {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? doc.activeElement
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-toc-dialog sigil-contents-health-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = contentsDialogStyles
  const head = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-review-contents-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  const body = doc.createElement('div')
  body.className = 'sigil-toc-body'
  head.append(title, closeButton)
  dialog.append(style, head, body)

  let root = engine.getTree()
  let child: ReturnType<typeof openTableOfContentsUpdateDialog> | undefined
  let closed = false
  const panel = createContentsHealthPanel(body, {
    ...opts,
    root,
    expanded: true,
    showEmpty: true,
    onReview(nodeId, button) {
      if (closed || child || !dialog.open || mount.closest('[hidden],[inert]')) return
      child = openTableOfContentsUpdateDialog({
        ...opts,
        nodeId,
        trigger: button,
        onClose(reason) {
          child = undefined
          if (closed || reason !== 'done' || mount.closest('[hidden],[inert]')) return
          refresh()
          panel.focusMenu(nodeId)
        },
      })
    },
  })
  function refresh() {
    const current = engine.getTree()
    if (current === root) return
    root = current
    panel.refresh(root)
  }
  const unsub = engine.subscribe((event) => {
    if (!child && (event.type === 'tree' || event.type === 'patch')) refresh()
  })
  function translate() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const en = /^en(?:-|$)/i.test(locale)
    title.textContent = uiText(i18n, 'toc.review', en ? 'Review page contents' : '檢查頁面目錄')
    closeButton.textContent = uiText(i18n, 'app.close', en ? 'Close' : '關閉')
    panel.refreshLocale()
  }
  const unsubLocale = subscribeLocale(i18n, translate)
  function close(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    child?.close()
    panel.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      trigger instanceof HTMLElement &&
      trigger.isConnected &&
      !trigger.closest('[inert],[hidden]')
    ) {
      trigger.focus({ preventScroll: true })
    }
    opts.onClose?.(reason)
  }
  closeButton.addEventListener('click', () => close('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close('done')
  })
  dialog.addEventListener('close', () => close('done'))
  dialog.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229
    )
      return
    event.preventDefault()
    event.stopPropagation()
    close('done')
  })
  translate()
  mount.append(dialog)
  dialog.showModal()
  title.focus()
  return { close: () => close('dismiss') }
}
