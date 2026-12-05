import type { Engine, I18n, ReactiveI18n, RichTextResolver } from '@cluion/sigil-core'
import type { CanvasMode, createCanvas } from './canvas.js'
import { openDeviceCompareDialog, type DeviceCompareReturnState } from './device-compare-dialog.js'
import { createCompareWidthPairs } from './device-compare-width-pairs.js'
import { subscribeLocale, uiText } from './i18n.js'

export interface DeviceCompareControlOptions {
  mount: HTMLElement
  engine: Engine
  canvas: Pick<
    ReturnType<typeof createCanvas>,
    'iframe' | 'commitEditing' | 'editComparedComponent' | 'getPinnedWidths'
  >
  getPinnedWidths?: () => readonly number[]
  widthPairStorageKey?: string | false
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  /** Release any editing drawer that currently makes the canvas inert. */
  beforeEdit?: () => void
  onEdit: (id: string, styleProperty?: string) => void
  onError: (reason: 'editing' | 'comparison') => void
}

/** Keep the return destination with this editor while its author corrects the draft. */
export function createDeviceCompareControl(options: DeviceCompareControlOptions) {
  const { mount, engine, canvas, i18n } = options
  const widthPairs = createCompareWidthPairs(
    mount.ownerDocument.defaultView,
    options.widthPairStorageKey ?? 'default',
  )
  const button = mount.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-return-device-compare'
  button.setAttribute('aria-haspopup', 'dialog')
  let state: DeviceCompareReturnState | undefined
  let dialog: ReturnType<typeof openDeviceCompareDialog> | undefined
  let mode: CanvasMode = 'edit'
  let destroyed = false

  function refresh() {
    button.hidden = mode !== 'edit' || !state
    const language =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      mount.ownerDocument.documentElement.lang
    const english = /^en(?:-|$)/i.test(language)
    button.textContent = uiText(
      i18n,
      state?.overflowReview ? 'device_compare.return_overflow' : 'device_compare.return',
      state?.overflowReview
        ? english
          ? 'Return to overflow check'
          : '返回溢出檢查'
        : english
          ? 'Return to device comparison'
          : '返回裝置比較',
    )
  }
  function open(trigger: HTMLElement, previous?: DeviceCompareReturnState) {
    if (destroyed || dialog || mount.closest('[hidden],[inert]')) return
    if (previous && previous.rootId !== engine.getTree().id) {
      state = undefined
      refresh()
      return
    }
    if (previous) {
      try {
        canvas.commitEditing({ forSave: true })
      } catch {
        options.onError('editing')
        return
      }
    }
    try {
      dialog = openDeviceCompareDialog({
        mount,
        engine,
        canvasFrame: canvas.iframe,
        getPinnedWidths: options.getPinnedWidths ?? canvas.getPinnedWidths,
        widthPairs,
        trigger,
        i18n,
        richText: options.richText,
        returnState: previous,
        onEditComponent(id, device, destination, styleProperty) {
          if (destroyed) return
          if (previous) options.beforeEdit?.()
          const width = destination.panes[destination.editedPane].viewportWidth
          if (!canvas.editComparedComponent(id, device, width)) return
          state = destination
          refresh()
          if (styleProperty) options.onEdit(id, styleProperty)
          else options.onEdit(id)
        },
        onClose(destination) {
          dialog = undefined
          if (destroyed) return
          if (destination) state = destination
          refresh()
        },
      })
      if (!previous) state = undefined
    } catch {
      options.onError('comparison')
    }
  }
  function resume() {
    if (state && mode === 'edit') open(button, state)
  }
  button.addEventListener('click', resume)
  const unsubscribe = subscribeLocale(i18n, refresh)
  refresh()
  return {
    returnButton: button,
    open(trigger: HTMLElement) {
      if (mode === 'preview') open(trigger)
    },
    setMode(next: CanvasMode) {
      if (mode === next) return
      mode = next
      dialog?.close()
      refresh()
    },
    destroy() {
      destroyed = true
      unsubscribe()
      button.removeEventListener('click', resume)
      dialog?.close()
      state = undefined
      button.remove()
    },
  }
}
