import type {
  Engine,
  I18n,
  ReactiveI18n,
  ResponsiveDevice,
  RichTextResolver,
  StyleSheet,
} from '@cluion/sigil-core'
import type { CanvasMode, createCanvas } from './canvas.js'
import type {
  openDeviceCompareDialog,
  DeviceCompareDialogOptions,
  DeviceComparePausedView,
  DeviceCompareReturnState,
} from './device-compare-dialog.js'
import { createCompareWidthPairs } from './device-compare-width-pairs.js'
import { createWorkspaceLayoutIssueMarks } from './device-compare-issue-marks.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { ViewportSizeShortcutStore } from './viewport-size-shortcuts.js'

const returnText = {
  return: ['返回裝置比較', 'Return to device comparison'],
  return_overflow: ['返回溢出檢查', 'Return to overflow check'],
  return_clipping: ['返回裁切檢查', 'Return to clipping check'],
  return_touch: ['返回觸控尺寸檢查', 'Return to touch target check'],
  return_spacing: ['返回觸控間距檢查', 'Return to touch spacing check'],
  return_overlap: ['返回格線重疊檢查', 'Return to grid overlap check'],
  return_crop: ['返回圖片裁切檢查', 'Return to image crop check'],
} as const

interface LayoutReviewOrigin {
  rootId: string
  widths: readonly [number, number]
  check: 'overflow' | 'touch'
  done(): void
  unavailable(): void
}

export interface DeviceCompareControlOptions {
  mount: HTMLElement
  engine: Engine
  canvas: Pick<
    ReturnType<typeof createCanvas>,
    | 'iframe'
    | 'commitEditing'
    | 'editComparedComponent'
    | 'getPinnedWidths'
    | 'getPinnedWidthName'
    | 'adjustGridSpan'
    | 'adjustTextWrap'
    | 'cancelTextWrapPreview'
  > &
    Partial<
      Pick<
        ReturnType<typeof createCanvas>,
        | 'getDevice'
        | 'getViewportWidth'
        | 'setDevice'
        | 'setViewportWidth'
        | 'previewSize'
        | 'viewportSizeShortcuts'
        | 'adjustRadius'
        | 'adjustOpacity'
        | 'adjustTouchGap'
        | 'adjustOverflow'
        | 'tryMaxWidth'
        | 'cancelLayoutPreview'
      >
    >
  getPinnedWidths?: () => readonly number[]
  getPinnedWidthName?: (width: number) => string | undefined
  viewportSizeShortcuts?: ViewportSizeShortcutStore
  componentBookmarks?: DeviceCompareDialogOptions['componentBookmarks']
  widthPairStorageKey?: string | false
  workspaceSessionStorageKey?: string | false
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  /** Release any editing drawer that currently makes the canvas inert. */
  beforeEdit?: () => void
  onEdit: (id: string, styleProperty?: string, intent?: 'visibility') => void
  onEditImageSource?: (id: string, device: ResponsiveDevice) => void
  onEditImageFraming?: (id: string, device: ResponsiveDevice) => void
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  acceptsDocumentStylesheets?: (sheets: readonly StyleSheet[]) => boolean
  onError: (reason: 'editing' | 'comparison') => void
}

/** Keep the return destination with this editor while its author corrects the draft. */
export function createDeviceCompareControl(options: DeviceCompareControlOptions) {
  const { mount, engine, canvas, i18n } = options
  const widthPairs = createCompareWidthPairs(
    mount.ownerDocument.defaultView,
    options.widthPairStorageKey ?? 'default',
  )
  const marksForRoot = createWorkspaceLayoutIssueMarks(
    mount.ownerDocument.defaultView,
    options.workspaceSessionStorageKey,
  )
  const button = mount.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-return-device-compare'
  button.setAttribute('aria-haspopup', 'dialog')
  let state: DeviceCompareReturnState | undefined
  let pausedView: DeviceComparePausedView | undefined
  let reviewOrigin: LayoutReviewOrigin | undefined
  let dialog: ReturnType<typeof openDeviceCompareDialog> | undefined
  let openDialog: typeof openDeviceCompareDialog | undefined
  let cancelLoading: (() => void) | undefined
  let mode: CanvasMode = 'edit'
  let destroyed = false

  function refresh() {
    button.hidden = mode !== 'edit' || !state
    const language =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      mount.ownerDocument.documentElement.lang
    const english = /^en(?:-|$)/i.test(language)
    const review = state?.overflowReview
    const key: keyof typeof returnText = review ? `return_${review.check ?? 'overflow'}` : 'return'
    button.textContent = uiText(i18n, 'device_compare.' + key, returnText[key][english ? 1 : 0])
  }
  function open(
    trigger: HTMLElement,
    previous?: DeviceCompareReturnState,
    origin?: LayoutReviewOrigin,
  ): boolean {
    if (destroyed || dialog || cancelLoading || mount.closest('[hidden],[inert]')) return false
    if (openDialog) return showDialog(openDialog, trigger, previous, origin)

    const rootId = engine.getTree().id
    const busy = trigger.getAttribute('aria-busy')
    trigger.setAttribute('aria-busy', 'true')
    function clearLoading() {
      cancelLoading = undefined
      if (busy === null) trigger.removeAttribute('aria-busy')
      else trigger.setAttribute('aria-busy', busy)
    }
    function finishLoading() {
      if (cancelLoading !== clearLoading) return false
      clearLoading()
      return engine.getTree().id === rootId && !mount.closest('[hidden],[inert]')
    }
    cancelLoading = clearLoading
    void import('./device-compare-dialog.js').then(
      ({ openDeviceCompareDialog: open }) => {
        if (!finishLoading()) return
        openDialog = open
        if (!showDialog(open, trigger, previous, origin)) origin?.unavailable()
      },
      () => {
        if (!finishLoading()) return
        options.onError('comparison')
        origin?.unavailable()
      },
    )
    return true
  }
  function showDialog(
    open: typeof openDeviceCompareDialog,
    trigger: HTMLElement,
    previous?: DeviceCompareReturnState,
    origin?: LayoutReviewOrigin,
    stylesheetRefresh?: DeviceCompareReturnState,
  ) {
    const view = stylesheetRefresh ?? previous
    if (view && view.rootId !== engine.getTree().id) {
      state = undefined
      reviewOrigin = undefined
      refresh()
      return false
    }
    if (previous && !stylesheetRefresh) {
      try {
        canvas.commitEditing({ forSave: true })
        if (canvas.cancelLayoutPreview) canvas.cancelLayoutPreview()
        else canvas.cancelTextWrapPreview?.()
      } catch {
        options.onError('editing')
        return false
      }
    }
    function enterEditing(
      id: string,
      device: ResponsiveDevice,
      destination: DeviceCompareReturnState,
      intent?: 'visibility',
    ) {
      if (destroyed) return false
      if (previous || origin) options.beforeEdit?.()
      const { viewportWidth, viewportHeight } = destination.panes[destination.editedPane]
      if (!canvas.editComparedComponent(id, device, viewportWidth, intent, viewportHeight))
        return false
      state = destination
      reviewOrigin = origin
      refresh()
      return true
    }
    try {
      const canPause = !previous && !origin && mode === 'preview'
      dialog = open({
        mount,
        engine,
        canvasFrame: canvas.iframe,
        getCanvasPreviewHeight: () => canvas.previewSize?.readHeight(),
        getPinnedWidths: options.getPinnedWidths ?? canvas.getPinnedWidths,
        getPinnedWidthName:
          options.getPinnedWidthName ??
          (options.getPinnedWidths ? undefined : canvas.getPinnedWidthName),
        viewportSizeShortcuts: options.viewportSizeShortcuts ?? canvas.viewportSizeShortcuts,
        widthPairs,
        componentBookmarks: options.componentBookmarks,
        layoutIssueMarks: marksForRoot(engine.getTree().id),
        trigger,
        i18n,
        richText: options.richText,
        returnState: view,
        ...(canPause && {
          pausedView,
          onPause(view) {
            if (!destroyed && mode === 'preview' && view.rootId === engine.getTree().id)
              pausedView = view
          },
        }),
        ...(origin && {
          initialWidths: origin.widths,
          initialLayoutCheck: origin.check,
          focusTouchTargets: origin.check === 'touch',
          onReturnToPageReview() {
            if (destroyed || mode !== 'edit' || engine.getTree().id !== origin.rootId) return
            state = undefined
            reviewOrigin = undefined
            refresh()
            origin.done()
          },
        }),
        textWrapEditing: { acceptsStyleDeclaration: options.acceptsStyleDeclaration },
        boundsEditing: { acceptsStyleDeclaration: options.acceptsStyleDeclaration },
        appearanceEditing: { acceptsStyleDeclaration: options.acceptsStyleDeclaration },
        spacingEditing: { acceptsStyleDeclaration: options.acceptsStyleDeclaration },
        declarationEditing: { acceptsStyleDeclaration: options.acceptsStyleDeclaration },
        ...(engine.updateStylesheets && {
          stylesheetEditing: {
            accepts: options.acceptsDocumentStylesheets,
            onApplied(view) {
              if (!destroyed && !mount.closest('[hidden],[inert]'))
                showDialog(open, trigger, previous, origin, view)
            },
          },
        }),
        onEditComponent(id, device, destination, styleProperty, intent) {
          if (!enterEditing(id, device, destination, intent)) return
          if (destination.overflowReview?.check === 'overlap' && canvas.adjustGridSpan?.()) return
          const appearance = destination.appearanceProperty
          if (appearance === 'border-radius' && canvas.adjustRadius?.(button, true)) return
          if (appearance === 'opacity' && canvas.adjustOpacity?.(button, true)) return
          if (intent) options.onEdit(id, styleProperty, intent)
          else if (styleProperty) options.onEdit(id, styleProperty)
          else options.onEdit(id)
        },
        ...(canvas.adjustTextWrap && {
          onTryTextWrap(id, device, destination, property) {
            if (!enterEditing(id, device, destination)) return
            if (!canvas.adjustTextWrap?.(button, property)) options.onEdit(id, property)
          },
        }),
        ...(canvas.adjustOverflow && {
          onTryOverflow(id, device, destination) {
            if (!enterEditing(id, device, destination)) return
            if (!canvas.adjustOverflow?.(button, true)) options.onEdit(id, 'overflow-x')
          },
        }),
        ...(canvas.tryMaxWidth && {
          onTryMaxWidth(id, device, destination) {
            if (!enterEditing(id, device, destination)) return
            if (!canvas.tryMaxWidth?.(button)) options.onEdit(id, 'max-width')
          },
        }),
        ...(canvas.adjustTouchGap && {
          onTryTouchGap(trial, device, destination) {
            if (!enterEditing(trial.containerId, device, destination)) return
            const opened = canvas.adjustTouchGap?.(trial, button, () => {
              if (state === destination) resume()
            })
            if (!opened) options.onEdit(trial.containerId)
          },
        }),
        ...(options.onEditImageSource && {
          onEditImageSource(id, device, destination) {
            if (enterEditing(id, device, destination)) options.onEditImageSource?.(id, device)
          },
        }),
        ...(options.onEditImageFraming && {
          imageFocusEditing: { acceptsStyleDeclaration: options.acceptsStyleDeclaration },
          onEditImageFraming(id, device, destination) {
            if (enterEditing(id, device, destination)) options.onEditImageFraming?.(id, device)
          },
        }),
        onClose(destination) {
          dialog = undefined
          if (destroyed) return
          if (destination && (previous || !stylesheetRefresh)) state = destination
          refresh()
        },
      })
      if (canPause) pausedView = undefined
      if (!previous) {
        state = undefined
        reviewOrigin = undefined
        refresh()
      }
      return true
    } catch {
      options.onError('comparison')
      return false
    }
  }
  function resume() {
    if (state && mode === 'edit') open(button, state, reviewOrigin)
  }
  function openLayoutReview(
    trigger: HTMLElement,
    widths: readonly [number, number],
    check: LayoutReviewOrigin['check'],
    onDone: () => void,
  ) {
    if (mode !== 'edit') return false
    const device = canvas.getDevice?.()
    const width = canvas.getViewportWidth?.()
    const height = canvas.previewSize?.readHeight()
    return open(trigger, undefined, {
      rootId: engine.getTree().id,
      widths,
      check,
      unavailable: onDone,
      done() {
        if (width !== undefined && canvas.getViewportWidth?.() !== width) {
          if (width === null && device) canvas.setDevice?.(device)
          else if (width !== null) canvas.setViewportWidth?.(width)
        } else if (device && device !== canvas.getDevice?.()) {
          canvas.setDevice?.(device)
        }
        if (canvas.previewSize?.readHeight() !== height)
          canvas.previewSize?.set(width ?? null, height ?? null)
        onDone()
      },
    })
  }
  button.addEventListener('click', resume)
  const unsubscribe = subscribeLocale(i18n, refresh)
  const stopDocumentWatch = engine.subscribe((event) => {
    if (event.type === 'tree' && pausedView && event.tree.id !== pausedView.rootId)
      pausedView = undefined
  })
  refresh()
  return {
    returnButton: button,
    open(trigger: HTMLElement) {
      if (mode === 'preview') open(trigger)
    },
    openLayoutReview,
    openTouchReview(trigger: HTMLElement, widths: readonly [number, number], onDone: () => void) {
      return openLayoutReview(trigger, widths, 'touch', onDone)
    },
    setMode(next: CanvasMode) {
      if (mode === next) return
      mode = next
      cancelLoading?.()
      dialog?.close()
      refresh()
    },
    destroy() {
      destroyed = true
      unsubscribe()
      stopDocumentWatch()
      button.removeEventListener('click', resume)
      cancelLoading?.()
      dialog?.close()
      state = undefined
      pausedView = undefined
      reviewOrigin = undefined
      button.remove()
    },
  }
}
