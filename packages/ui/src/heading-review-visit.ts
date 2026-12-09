import { findNode, type Engine, type I18n, type ResponsiveDevice } from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { subscribeLocale, uiText } from './i18n.js'

export function createHeadingReviewVisit(options: {
  mount: HTMLElement
  engine: Engine
  canvas: Required<Pick<CanvasHandle, 'getDevice' | 'setDevice' | 'revealSelectedHeading'>>
  i18n: I18n
  canVisit(): boolean
  prepareReturn(): boolean
  beforeVisit?(): void
}) {
  const { mount, engine, canvas, i18n } = options
  const button = mount.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-return-heading-review'
  button.hidden = true
  button.setAttribute('aria-haspopup', 'dialog')
  mount.prepend(button)

  interface Visit {
    id: string
    rootId: string
    reopen(): void
  }
  let current: Visit | undefined

  function clear() {
    current = undefined
    button.hidden = true
  }

  function valid(visit: Visit) {
    const tree = engine.getTree()
    return (
      tree.id === visit.rootId && engine.getSelection() === visit.id && !!findNode(tree, visit.id)
    )
  }

  function visit(id: string, device: ResponsiveDevice, reopen: () => void) {
    const tree = engine.getTree()
    if (!options.canVisit() || !findNode(tree, id)) return
    clear()
    options.beforeVisit?.()
    if (device !== canvas.getDevice()) canvas.setDevice(device)
    engine.select(id)
    const destination = { id, rootId: tree.id, reopen }
    if (!valid(destination) || !options.canVisit()) return
    current = destination
    button.hidden = false
    canvas.revealSelectedHeading(id, true)
  }

  function resume() {
    const visit = current
    if (!visit || !valid(visit) || !options.prepareReturn()) return
    if (current !== visit || !valid(visit) || !options.canVisit()) return
    clear()
    visit.reopen()
  }

  function translate() {
    button.textContent = uiText(i18n, 'heading_review.return', '回到標題檢查')
  }
  translate()
  const unsubscribeLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe((event) => {
    if (current && event.type !== 'history' && !valid(current)) clear()
  })
  button.addEventListener('click', resume)
  return {
    visit,
    clear,
    destroy() {
      clear()
      button.removeEventListener('click', resume)
      button.remove()
      unsubscribe()
      unsubscribeLocale()
    },
  }
}
