import { findNode, type Engine, type I18n, type ResponsiveDevice } from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { subscribeLocale, uiText } from './i18n.js'

export interface LinkTargetVisit {
  sourceId: string
  targetId: string
  query: string
  reachableOnly?: boolean
  kind: 'link' | 'image'
  device?: ResponsiveDevice
}

export function restoreLinkTargetField(container: HTMLElement, visit: LinkTargetVisit) {
  const fields = container.querySelector(
    visit.kind === 'image'
      ? '.sigil-image-link-field'
      : '.sigil-link-fields:not(.sigil-image-link-field)',
  )
  if (!fields) return
  const reachable = fields.querySelector<HTMLInputElement>('[data-link-target-reachable]')
  if (reachable && !reachable.disabled && reachable.checked !== !!visit.reachableOnly) {
    reachable.checked = !!visit.reachableOnly
    reachable.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const search = fields.querySelector<HTMLInputElement>('[data-link-target-query]')
  if (search && !search.disabled) {
    search.value = visit.query
    search.dispatchEvent(new Event('input', { bubbles: true }))
    if (visit.query) return search
  }
  return (
    fields.querySelector<HTMLElement>('.sigil-link-reveal:not([hidden]):enabled') ??
    fields.querySelector<HTMLElement>(
      '.sigil-link-address input:enabled, [data-image-link-address]:enabled',
    ) ??
    undefined
  )
}

export function createLinkTargetVisitControl(options: {
  mount: HTMLElement
  engine: Engine
  canvas: Pick<
    CanvasHandle,
    'getDevice' | 'getViewportWidth' | 'setDevice' | 'setViewportWidth' | 'revealSelection'
  >
  i18n?: I18n
  prepareReturn(): boolean
  beforeReveal?(): void
  onReturn(visit: LinkTargetVisit, trigger: HTMLElement): void
}) {
  const { mount, engine, canvas, i18n } = options
  const button = mount.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-return-link-source'
  button.hidden = true
  mount.prepend(button)
  let state:
    | { visit: LinkTargetVisit; rootId: string; device: ResponsiveDevice; width: number | null }
    | undefined

  function clear() {
    state = undefined
    button.hidden = true
  }

  function valid(visit: LinkTargetVisit, rootId: string) {
    const tree = engine.getTree()
    if (tree.id !== rootId || engine.getSelection() !== visit.targetId) return false
    const source = findNode(tree, visit.sourceId)
    return !!(
      source &&
      findNode(tree, visit.targetId) &&
      (visit.kind === 'image' ? source.type === 'image' : source.tagName?.toLowerCase() === 'a')
    )
  }

  function visit(target: LinkTargetVisit) {
    const rootId = engine.getTree().id
    if (!valid(target, rootId)) return
    state = {
      visit: target,
      rootId,
      device: canvas.getDevice(),
      width: canvas.getViewportWidth?.() ?? null,
    }
    button.hidden = false
    options.beforeReveal?.()
    if (!state || !valid(target, rootId)) return
    const destination = target.device
    const switching = destination !== undefined && destination !== canvas.getDevice()
    if (switching) canvas.setDevice(destination)
    if (!state || !valid(target, rootId)) return
    canvas.revealSelection?.({
      focusToolbar: true,
      openDisclosures: true,
      ...(switching ? { afterLayout: true } : {}),
    })
  }

  function resume() {
    const current = state
    if (!current || !valid(current.visit, current.rootId) || !options.prepareReturn()) return
    if (state !== current || !valid(current.visit, current.rootId)) return
    clear()
    if (
      canvas.getDevice() !== current.device ||
      (canvas.getViewportWidth?.() ?? null) !== current.width
    ) {
      if (current.width === null) canvas.setDevice(current.device)
      else canvas.setViewportWidth?.(current.width)
    }
    if (!valid(current.visit, current.rootId)) return
    engine.select(current.visit.sourceId)
    if (engine.getTree().id !== current.rootId || engine.getSelection() !== current.visit.sourceId)
      return
    canvas.revealSelection?.({ openDisclosures: true })
    options.onReturn(current.visit, button)
  }

  function translate() {
    button.textContent = uiText(i18n, 'link.return_source', '返回連結來源')
  }
  translate()
  const unsubscribeLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe((event) => {
    if (state && event.type !== 'history' && !valid(state.visit, state.rootId)) clear()
  })
  button.addEventListener('click', resume)
  return {
    visit,
    clear,
    destroy() {
      clear()
      button.removeEventListener('click', resume)
      unsubscribe()
      unsubscribeLocale()
      button.remove()
    },
  }
}
