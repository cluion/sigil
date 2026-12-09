import {
  findNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { LinkNameReviewResume } from './link-name-dialog.js'
import type { ControlNameKind } from './link-name-review.js'
import type { PageIdReferenceResume } from './page-id-reference-dialog.js'
import type { PageTextContrastReviewResume } from './page-text-contrast-dialog.js'
import type { PageTextResumePoint } from './page-text-dialog.js'

interface VisitOptions {
  mount: HTMLElement
  engine: Engine
  i18n: I18n
  canReturn(): boolean
  prepareReturn(): boolean
  beforeVisit?(): void
}

interface VisitLabel {
  key: string
  fallback: string
}

export function createPageReviewVisit<Review>(
  options: VisitOptions,
  cue: VisitLabel & { className: string; labelFor?(review: Review): VisitLabel | undefined },
) {
  const { mount, engine, i18n } = options
  const button = mount.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = `sigil-btn ${cue.className}`
  button.setAttribute('aria-haspopup', 'dialog')
  mount.prepend(button)
  let editing = true
  let current: { rootId: string; review: Review; reopen(review: Review): void } | undefined

  function update() {
    button.hidden = !current || !editing
    translate()
  }
  function take(matches?: (review: Review) => boolean) {
    const visit = current
    if (visit && matches && !matches(visit.review)) return
    current = undefined
    update()
    if (visit?.rootId === engine.getTree().id) return visit.review
  }
  function visit(id: string, review: Review, reopen: (review: Review) => void, reveal: () => void) {
    const tree = engine.getTree()
    if (!options.canReturn() || !findNode(tree, id)) return
    current = { rootId: tree.id, review, reopen }
    update()
    options.beforeVisit?.()
    reveal()
  }
  function resume() {
    const visit = current
    if (!visit || !options.canReturn() || !options.prepareReturn() || current !== visit) return
    const review = take()
    if (review !== undefined) visit.reopen(review)
  }
  function translate() {
    const label = (current && cue.labelFor?.(current.review)) ?? cue
    button.textContent = uiText(i18n, label.key, label.fallback)
  }
  update()
  const stopLocale = subscribeLocale(i18n, translate)
  const stopEngine = engine.subscribe((event) => {
    if (event.type === 'tree' && current && current.rootId !== event.tree.id) take()
  })
  button.addEventListener('click', resume)
  return {
    visit,
    take,
    setEditing(value: boolean) {
      editing = value
      update()
    },
    destroy() {
      current = undefined
      button.removeEventListener('click', resume)
      button.remove()
      stopLocale()
      stopEngine()
    },
  }
}

export function createContrastReviewVisit(options: VisitOptions) {
  return createPageReviewVisit<PageTextContrastReviewResume>(options, {
    className: 'sigil-return-contrast-review',
    key: 'page_text_contrast.return',
    fallback: '返回文字對比檢查',
  })
}

export function createIdReferenceReviewVisit(options: VisitOptions) {
  return createPageReviewVisit<PageIdReferenceResume>(options, {
    className: 'sigil-return-id-reference-review',
    key: 'page_id_references.return',
    fallback: '返回參照檢查',
  })
}

export function createPageTextReviewVisit(options: VisitOptions) {
  return createPageReviewVisit<PageTextResumePoint>(options, {
    className: 'sigil-return-page-text',
    key: 'page_text.return',
    fallback: '返回文字搜尋',
    labelFor(review) {
      if (review.review) {
        const locale =
          (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
          options.mount.ownerDocument.documentElement.lang
        return {
          key: 'page_text.return_review',
          fallback: /^en(?:-|$)/i.test(locale) ? 'Return to replacement preview' : '返回取代預覽',
        }
      }
    },
  })
}

export function createLinkNameReviewVisit(
  options: VisitOptions & {
    canvas: Pick<
      CanvasHandle,
      'getDevice' | 'getViewportWidth' | 'setDevice' | 'setViewportWidth' | 'revealSelection'
    >
  },
) {
  const { canvas, engine } = options
  const control = createPageReviewVisit<LinkNameReviewResume>(options, {
    className: 'sigil-return-link-name-review',
    key: 'link_name.return',
    fallback: '返回連結名稱檢查',
    labelFor(review) {
      if (!review.kind) return
      const locale =
        (options.i18n as Partial<ReactiveI18n>).getLocale?.() ??
        options.mount.ownerDocument.documentElement.lang
      const english = /^en(?:-|$)/i.test(locale)
      if (review.kind === 'field')
        return {
          key: 'field_name.return',
          fallback: english ? 'Return to form field label review' : '返回表單欄位標籤檢查',
        }
      return {
        key: 'button_name.return',
        fallback: english ? 'Return to button name review' : '返回按鈕名稱檢查',
      }
    },
  })
  return {
    ...control,
    take(kind?: ControlNameKind) {
      return control.take(kind ? (point) => (point.kind ?? 'link') === kind : undefined)
    },
    visit(
      id: string,
      device: ResponsiveDevice,
      review: LinkNameReviewResume,
      reopen: (review: LinkNameReviewResume) => void,
    ) {
      const sourceDevice = canvas.getDevice()
      const sourceWidth = canvas.getViewportWidth?.() ?? null
      control.visit(id, review, restoreReview, revealLink)

      function restoreReview(point: LinkNameReviewResume) {
        if (
          canvas.getDevice() !== sourceDevice ||
          (canvas.getViewportWidth?.() ?? null) !== sourceWidth
        ) {
          if (sourceWidth === null) canvas.setDevice(sourceDevice)
          else canvas.setViewportWidth?.(sourceWidth)
        }
        if (engine.getTree().id === point.rootId && options.canReturn()) reopen(point)
      }

      function revealLink() {
        if (engine.getTree().id !== review.rootId || !options.canReturn()) return
        const switching = device !== canvas.getDevice()
        if (switching) canvas.setDevice(device)
        engine.select(id)
        if (engine.getSelection() !== id) return
        canvas.revealSelection?.({
          focusToolbar: true,
          openDisclosures: true,
          afterLayout: switching,
        })
      }
    },
  }
}
