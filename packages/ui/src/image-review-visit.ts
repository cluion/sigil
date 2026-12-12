import type { ResponsiveDevice } from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import type { PageImageAltReviewResume } from './page-image-alt-dialog.js'
import { createPageReviewVisit } from './page-review-visit.js'

export function createImageReviewVisit(
  options: Parameters<typeof createPageReviewVisit<PageImageAltReviewResume>>[0] & {
    revealSource?: (id: string, source: ResponsiveDevice) => void
    canvas: Pick<CanvasHandle, 'revealSelection'> &
      Partial<
        Pick<CanvasHandle, 'getDevice' | 'getViewportWidth' | 'setDevice' | 'setViewportWidth'>
      >
  },
) {
  const { canvas, engine } = options
  const control = createPageReviewVisit<PageImageAltReviewResume>(options, {
    className: 'sigil-return-image-review',
    key: 'page_image_alt.return',
    fallback: '返回圖片檢查',
  })
  return {
    ...control,
    visit(
      id: string,
      review: PageImageAltReviewResume,
      reopen: (review: PageImageAltReviewResume) => void,
      source?: ResponsiveDevice,
    ) {
      const sourceDevice = canvas.getDevice?.()
      const sourceWidth = canvas.getViewportWidth?.() ?? null
      control.visit(id, review, restoreReview, () => {
        const device = review.device
        const switching =
          !!device && !!sourceDevice && device !== sourceDevice && !!canvas.setDevice
        if (switching) canvas.setDevice?.(device)
        engine.select(id)
        if (engine.getSelection() !== id) return
        const revealSource = source && options.revealSource
        canvas.revealSelection?.({
          focusToolbar: !revealSource,
          openDisclosures: true,
          afterLayout: switching,
        })
        if (source && revealSource) revealSource(id, source)
      })
      function restoreReview(point: PageImageAltReviewResume) {
        if (
          point.device &&
          sourceDevice &&
          (canvas.getDevice?.() !== sourceDevice ||
            (canvas.getViewportWidth?.() ?? null) !== sourceWidth)
        ) {
          if (sourceWidth !== null && canvas.setViewportWidth) canvas.setViewportWidth(sourceWidth)
          else canvas.setDevice?.(sourceDevice)
        }
        reopen(point)
      }
    },
  }
}
