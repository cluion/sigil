import {
  findComponentPath,
  type Engine,
  type I18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { pageDevices } from './component-path.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import type { LinkTargetVisit } from './link-target-visit.js'
import { deviceLabel } from './style-device.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'

export type LinkTargetViewport = Pick<CanvasHandle, 'getDevice' | 'subscribeDevice'>

function visibleDevice(engine: Engine, id: string, device: ResponsiveDevice) {
  const path = findComponentPath(engine.getTree(), id)
  if (!path.length) return
  let visibility: SummaryVisibility | undefined
  for (const node of path) {
    if (
      (node.tagName?.toLowerCase() === 'dialog' && attribute(node, 'open') === undefined) ||
      attribute(node, 'inert') !== undefined
    )
      return
    visibility = summaryVisibility(node, visibility)
    if (!visibility.devices.length) return
  }
  const devices = visibility?.textDevices ?? []
  const at = pageDevices.indexOf(device)
  return [...devices].sort(
    (a, b) => Math.abs(pageDevices.indexOf(a) - at) - Math.abs(pageDevices.indexOf(b) - at),
  )[0]
}

export function createLinkTargetReveal(options: {
  engine: Engine
  mount: HTMLElement
  i18n?: I18n
  signal: AbortSignal
  viewport?: LinkTargetViewport
  kind: LinkTargetVisit['kind']
  sourceId: string
  query(): string
  canReveal(): boolean
  onReveal?: (visit: LinkTargetVisit) => void
}) {
  const { engine, mount, signal, viewport, i18n } = options
  const doc = mount.ownerDocument
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-btn--ghost sigil-link-reveal'
  const notice = doc.createElement('p')
  notice.className = 'sigil-muted sigil-link-target-unavailable'
  notice.setAttribute('role', 'status')
  mount.append(button, notice)
  let targetId: string | undefined

  function refresh() {
    const current = viewport?.getDevice()
    const destination = current && targetId ? visibleDevice(engine, targetId, current) : undefined
    const unavailable = !!current && !!targetId && !destination
    button.hidden = !targetId
    button.disabled = unavailable || !options.canReveal()
    const text =
      destination && destination !== current
        ? uiText(i18n, 'link.reveal_on_device', '切到{device}並定位區段').replace('{device}', () =>
            deviceLabel(destination, i18n),
          )
        : uiText(i18n, 'link.reveal', '在畫布定位區段')
    if (button.textContent !== text) button.textContent = text
    notice.hidden = !unavailable
    const message = unavailable
      ? uiText(i18n, 'link.hidden_destination', '目前沒有可定位這個目的地的裝置。')
      : ''
    if (notice.textContent !== message) notice.textContent = message
  }
  const unsubscribe = viewport?.subscribeDevice(refresh)
  signal.addEventListener('abort', () => unsubscribe?.(), { once: true })
  button.addEventListener(
    'click',
    () => {
      if (!targetId || button.disabled || !options.canReveal()) return
      const current = viewport?.getDevice()
      const device = current ? visibleDevice(engine, targetId, current) : undefined
      if (current && !device) {
        refresh()
        return
      }
      const visit: LinkTargetVisit = {
        sourceId: options.sourceId,
        targetId,
        query: options.query(),
        kind: options.kind,
        device,
      }
      engine.select(targetId)
      options.onReveal?.(visit)
    },
    { signal },
  )
  refresh()
  return {
    refresh,
    setTarget(id: string | undefined) {
      targetId = id
      refresh()
    },
  }
}
