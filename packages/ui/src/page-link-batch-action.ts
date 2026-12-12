import type {
  ComponentNode,
  Engine,
  I18n,
  ResponsiveDevice,
  RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { openPageLinkBatchDialog } from './page-link-batch-dialog.js'
import { collectPageLinkBatches } from './page-link-batches.js'

export function createPageLinkBatchAction(options: {
  owner: HTMLElement
  address: HTMLInputElement
  engine: Engine
  selectionId: string
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  canvasFrame?: HTMLIFrameElement
  getDevice?(): ResponsiveDevice
  readSource(root: ComponentNode): ComponentNode | null | undefined
}) {
  const { owner, address, engine, selectionId, i18n, richText, readSource } = options
  if (!engine.updateLinkDestinations) return

  const doc = owner.ownerDocument
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-link-replace-same'
  button.setAttribute('aria-haspopup', 'dialog')
  address.dataset.linkBatchAddress = selectionId
  let batch: ReturnType<typeof openPageLinkBatchDialog> | undefined
  let cached: { root: ComponentNode; source: ComponentNode; href?: string } | undefined
  let disposed = false

  function matchingHref() {
    if (disposed || address.disabled || engine.getSelection() !== selectionId) return
    const root = engine.getTree()
    const source = readSource(root)
    const href = attribute(source ?? undefined, 'href')
    if (!source || !href?.trim()) return
    if (cached?.root !== root || cached.source !== source) {
      const match = collectPageLinkBatches(root, richText).find((group) => group.href === href)
      const shared =
        match &&
        match.locations.length > 1 &&
        match.locations.some((row) => row.id === source.id && row.target)
      cached = { root, source, href: shared ? href : undefined }
    }
    return cached.href
  }

  function refresh() {
    button.hidden = !matchingHref()
  }

  function refreshLocale() {
    button.textContent = uiText(i18n, 'link.replace_same_address', '更換相同網址')
  }

  function restoreAddress(panel: HTMLElement, href: string, draft: string | undefined) {
    if (button.isConnected && !button.hidden && (draft === undefined || address.value === draft))
      return
    const previous = doc.activeElement
    doc.defaultView?.requestAnimationFrame(() => {
      const focused = doc.activeElement
      if (
        engine.getSelection() !== selectionId ||
        !panel.isConnected ||
        panel.closest('[hidden],[inert]') ||
        (focused !== previous &&
          focused !== doc.body &&
          focused !== doc.documentElement &&
          !panel.contains(focused))
      )
        return
      const field = Array.from(
        panel.querySelectorAll<HTMLInputElement>('input[data-link-batch-address]:enabled'),
      ).find((input) => input.dataset.linkBatchAddress === selectionId)
      if (!field) return
      if (
        draft !== undefined &&
        field.value === href &&
        attribute(readSource(engine.getTree()) ?? undefined, 'href') === href
      ) {
        field.value = draft
        field.dispatchEvent(new Event('input', { bubbles: true }))
      }
      field.focus({ preventScroll: true })
    })
  }

  button.addEventListener('click', () => {
    const panel = owner.parentElement
    if (batch || !panel?.isConnected || panel.closest('[hidden],[inert]')) return
    const href = matchingHref()
    if (!href) return
    const mount = panel.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
    if (mount.querySelector('.sigil-page-link-batch[open]')) return
    const draft = address.value.trim() === href ? undefined : address.value
    batch = openPageLinkBatchDialog({
      mount,
      engine,
      trigger: button,
      i18n,
      richText,
      canvasFrame: options.canvasFrame,
      getDevice: options.getDevice,
      fromLink: { href, draft },
      onClose() {
        batch = undefined
        restoreAddress(panel, href, draft)
      },
    })
  })

  refreshLocale()
  refresh()
  return {
    el: button,
    refresh,
    refreshLocale,
    destroy() {
      disposed = true
      const panel = owner.parentElement
      const active = batch
      // A batch patch can rebuild the settings panel without changing its selection.
      if (active)
        queueMicrotask(() => {
          if (!panel?.isConnected || engine.getSelection() !== selectionId) active.close()
        })
    },
  }
}
