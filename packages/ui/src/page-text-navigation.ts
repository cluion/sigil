import type { Engine } from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import type { createPageTextReviewVisit } from './page-review-visit.js'
import type { PageTextDialogOptions, PageTextResumePoint } from './page-text-dialog.js'
import { pageTextMatchDevice } from './page-text-search.js'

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
  const onResume: NonNullable<PageTextDialogOptions['onResume']> = (point) => {
    if (!canResume() || engine.getTree().id !== sourceRoot) return
    if (
      (visitedAnotherDevice || point.review) &&
      (canvas.getDevice() !== sourceDevice || (canvas.getViewportWidth?.() ?? null) !== sourceWidth)
    ) {
      if (sourceWidth !== null && canvas.setViewportWidth) canvas.setViewportWidth(sourceWidth)
      else canvas.setDevice(sourceDevice)
    }
    if (engine.getTree().id === sourceRoot && canResume()) reopen(point)
  }
  const onReveal: NonNullable<PageTextDialogOptions['onReveal']> = (id, device) => {
    const switching = !!device && device !== canvas.getDevice()
    if (switching) {
      canvas.setDevice(device)
      if (canvas.getDevice() !== sourceDevice) visitedAnotherDevice = true
    }
    engine.select(id)
    if (engine.getSelection() === id)
      canvas.revealSelection?.({
        focusToolbar: true,
        openDisclosures: switching,
        afterLayout: switching,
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
      ? (match, point) => {
          if (engine.getTree().id !== sourceRoot) return
          reviewVisit.visit(match.nodeId, point, onResume, () => {
            const device = match.visibleOn ? pageTextMatchDevice(match, sourceDevice) : undefined
            onReveal(match.nodeId, device)
          })
        }
      : undefined,
  }
}
