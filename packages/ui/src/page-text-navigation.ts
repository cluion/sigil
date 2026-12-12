import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import type { createPageTextReviewVisit } from './page-review-visit.js'
import type {
  PageTextDialogOptions,
  PageTextResumePoint,
  ReturnToPageTextResults,
} from './page-text-dialog.js'
import { pageTextMatchDevice, type PageTextMatch } from './page-text-search.js'

export function createPageTextNavigation(options: {
  canvas: Pick<
    CanvasHandle,
    | 'getDevice'
    | 'getViewportWidth'
    | 'setDevice'
    | 'setViewportWidth'
    | 'canEditTextMatch'
    | 'editTextMatch'
    | 'revealSelection'
  >
  engine: Engine
  reviewVisit?: Pick<ReturnType<typeof createPageTextReviewVisit>, 'visit'>
  canResume(): boolean
  reopen(point: PageTextResumePoint): void
}): Pick<
  PageTextDialogOptions,
  'canEditMatch' | 'onEditMatch' | 'onResume' | 'onReveal' | 'onVisitMatch'
> {
  const { canvas, engine, canResume, reopen, reviewVisit } = options
  const sourceRoot = engine.getTree().id
  const sourceDevice = canvas.getDevice()
  const sourceWidth = canvas.getViewportWidth?.() ?? null
  let visitedAnotherDevice = false
  function resume(point: PageTextResumePoint, restoreViewport: boolean) {
    if (!canResume() || engine.getTree().id !== sourceRoot) return
    if (
      (restoreViewport || visitedAnotherDevice || point.review) &&
      (canvas.getDevice() !== sourceDevice || (canvas.getViewportWidth?.() ?? null) !== sourceWidth)
    ) {
      if (sourceWidth !== null && canvas.setViewportWidth) canvas.setViewportWidth(sourceWidth)
      else canvas.setDevice(sourceDevice)
    }
    if (engine.getTree().id === sourceRoot && canResume()) reopen(point)
  }
  const onResume: NonNullable<PageTextDialogOptions['onResume']> = (point) => resume(point, false)
  const onReveal = (
    id: string,
    device?: ResponsiveDevice,
    textMatch?: PageTextMatch,
    focusToolbar = true,
    width?: number,
  ) => {
    const switching = !!device && device !== canvas.getDevice()
    if (switching) {
      canvas.setDevice(device)
      if (canvas.getDevice() !== sourceDevice) visitedAnotherDevice = true
    }
    const restoreWidth = width !== undefined && canvas.getViewportWidth?.() !== width
    if (restoreWidth) canvas.setViewportWidth?.(width)
    engine.select(id)
    if (engine.getSelection() === id)
      canvas.revealSelection?.({
        focusToolbar,
        openDisclosures: switching || !!textMatch,
        afterLayout: switching || restoreWidth,
        textMatch,
      })
  }
  return {
    canEditMatch: canvas.canEditTextMatch,
    onEditMatch: canvas.editTextMatch
      ? (match, back) => {
          const started = canvas.editTextMatch?.(match, back) ?? false
          if (started && canvas.getDevice() !== sourceDevice) visitedAnotherDevice = true
          return started
        }
      : undefined,
    onResume,
    onReveal,
    onVisitMatch: reviewVisit
      ? (match, point, deviceHint, scan) => {
          if (engine.getTree().id !== sourceRoot) return
          const widths = new Map<ResponsiveDevice, number>()
          if (sourceWidth !== null) widths.set(sourceDevice, sourceWidth)
          function reveal(target: PageTextMatch, focusToolbar: boolean) {
            const current = canvas.getDevice()
            const width = canvas.getViewportWidth?.()
            if (width != null) widths.set(current, width)
            const device = target.visibleOn
              ? pageTextMatchDevice(target, deviceHint ?? current)
              : sourceDevice
            onReveal(target.nodeId, device, target, focusToolbar, widths.get(device))
          }
          function edit(
            target: PageTextMatch,
            selected: () => PageTextResumePoint,
            handlers: Pick<ReturnToPageTextResults, 'onCommit' | 'onExit'>,
          ) {
            const back: ReturnToPageTextResults = (editedNodeId) =>
              resume({ ...selected(), editedNodeId }, true)
            back.replacementPreview = !!selected().review
            if (back.replacementPreview) back.onCommit = handlers.onCommit
            back.onExit = handlers.onExit
            return canvas.editTextMatch?.(target, back) ?? false
          }
          reviewVisit.visit(
            match.nodeId,
            point,
            (selected) => resume(selected, true),
            (focusToolbar) => reveal(match, focusToolbar ?? true),
            scan && {
              scan,
              reveal: (target) => reveal(target, false),
              canEdit: (target) =>
                !!canvas.editTextMatch &&
                engine.getSelection() === target.nodeId &&
                (canvas.canEditTextMatch?.(target) ?? !target.locked),
              edit,
            },
          )
        }
      : undefined,
  }
}
