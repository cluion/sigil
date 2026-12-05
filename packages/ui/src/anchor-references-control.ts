import type { ReactiveI18n, ResponsiveDevice } from '@cluion/sigil-core'
import {
  openAnchorReferencesDialog,
  type AnchorReferencesDialogOptions,
  type AnchorReferencesResume,
} from './anchor-references-dialog.js'
import { canInspectAnchorReferences } from './anchor-references.js'
import { subscribeLocale, uiText } from './i18n.js'

export interface AnchorReferencesControlOptions extends Pick<
  AnchorReferencesDialogOptions,
  'mount' | 'engine' | 'i18n' | 'richText' | 'registry'
> {
  getDevice(): ResponsiveDevice
  prepare(): boolean
  onReveal(id: string, device?: ResponsiveDevice): void
  onOpen(handle: { close(): void }): void
  onClose(): void
  onError(): void
}

/** Keep the author's place while they inspect or edit a single reference source. */
export function createAnchorReferencesControl(opts: AnchorReferencesControlOptions) {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-return-anchor-references'
  button.dataset.anchorRefsReturn = ''
  button.setAttribute('aria-haspopup', 'dialog')
  button.hidden = true
  let state: AnchorReferencesResume | undefined
  let active: ReturnType<typeof openAnchorReferencesDialog> | undefined
  let destroyed = false

  function clear() {
    state = undefined
    button.hidden = true
  }
  function open(nodeId: string, trigger: HTMLElement, resume?: AnchorReferencesResume) {
    if (active || destroyed || mount.closest('[hidden],[inert]') || !opts.prepare()) return
    if (destroyed || !mount.isConnected || mount.closest('[hidden],[inert]')) return
    if (resume ? state !== resume : nodeId !== engine.getSelection()) return
    if (!resume && !canInspectAnchorReferences(engine.getTree(), nodeId)) return
    if (!resume) clear()
    active = openAnchorReferencesDialog({
      ...opts,
      nodeId,
      trigger,
      resume,
      device: opts.getDevice(),
      onReveal(id, device, next) {
        if (destroyed) return
        // Give the canvas its final height before scrolling the source into view.
        state = next
        button.hidden = false
        try {
          opts.onReveal(id, device)
        } finally {
          if (destroyed || engine.getSelection() !== id) clear()
        }
      },
      onClose() {
        active = undefined
        opts.onClose()
      },
    })
    opts.onOpen(active)
  }
  function resume() {
    if (!state || button.hidden || button.closest('[inert],[hidden]')) return
    try {
      open(state.targetId, button, state)
    } catch {
      opts.onError()
    }
  }
  function translate() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    button.textContent = uiText(
      i18n,
      'anchor.return_references',
      /^en(?:-|$)/i.test(locale) ? 'Return to anchor references' : '返回錨點參照',
    )
  }
  translate()
  const unsubLocale = subscribeLocale(i18n, translate)
  const unsub = engine.subscribe((event) => {
    if (state && event.type === 'selection' && event.id !== state.sourceId) clear()
  })
  button.addEventListener('click', resume)
  return {
    returnButton: button,
    open(nodeId: string, trigger: HTMLElement) {
      open(nodeId, trigger)
    },
    clear,
    destroy() {
      destroyed = true
      clear()
      unsub()
      unsubLocale()
      active?.close()
      button.removeEventListener('click', resume)
      button.remove()
    },
  }
}
