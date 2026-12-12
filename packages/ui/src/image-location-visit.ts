import type { ComponentNode, ReactiveI18n, ResponsiveDevice } from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  collectPageImages,
  type PageImageLocation,
  type PageImageLocationResume,
} from './page-images.js'
import { createPageReviewVisit } from './page-review-visit.js'

const styles = `
.sigil-image-location-visit {
  --image-visit-text:var(--sigil-color-text,#172033);
  --image-visit-surface:var(--sigil-color-surface,#fff);
  --image-visit-border:var(--sigil-color-border-strong,#cbd5e1);
}
.sigil-theme-dark .sigil-image-location-visit {
  --image-visit-text:var(--sigil-color-text,#f1f5f9);
  --image-visit-surface:var(--sigil-color-surface,#1e293b);
  --image-visit-border:var(--sigil-color-border-strong,#475569);
}
.sigil-image-location-visit:not([hidden]) {display:grid;gap:4px 8px;padding:4px 8px 8px;
  min-inline-size:0;border-block-end:1px solid var(--image-visit-border);
  color:var(--image-visit-text);font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-image-location-visit:not([data-navigation]):not([hidden]) {display:contents;}
.sigil-image-location-visit p {margin:0;overflow-wrap:anywhere;}
.sigil-image-location-visit-actions {display:flex;align-items:center;flex-wrap:wrap;gap:4px;}
.sigil-image-location-visit:not([data-navigation]) .sigil-image-location-visit-actions {display:contents;}
.sigil-image-location-visit[data-navigation] .sigil-return-image-locations {margin:0;margin-inline-start:auto;}
.sigil-image-location-visit button {min-block-size:44px;min-inline-size:44px;}
.sigil-image-location-visit button:not(.sigil-return-image-locations) {
  background:var(--image-visit-surface);color:var(--image-visit-text);
  border:1px solid var(--image-visit-border);border-radius:6px;font:inherit;
  font-size:1.125rem;line-height:1;
}
.sigil-image-location-visit button[aria-disabled=true] {opacity:.5;cursor:default;}
.sigil-image-location-visit button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
@media (min-width:720px) {
  .sigil-image-location-visit[data-navigation]:not([hidden]) {grid-template-columns:minmax(0,1fr) auto;align-items:center;}
}
`

const labels = {
  previous: ['上一處圖片位置', 'Previous image location'],
  next: ['下一處圖片位置', 'Next image location'],
  position: ['第 {position}／{total} 處', '{position} of {total} locations'],
  unavailable: ['此處已無法定位這張圖片。', 'The image can no longer be located here.'],
} as const

export function createImageLocationVisit(
  options: Parameters<typeof createPageReviewVisit<PageImageLocationResume>>[0] & {
    canvas: Required<
      Pick<CanvasHandle, 'getDevice' | 'getViewportWidth' | 'setDevice' | 'setViewportWidth'>
    >
    richText?: Parameters<typeof collectPageImages>[1]
    prepareLocation(
      location: PageImageLocation,
      url: string,
      preferredDevice: ResponsiveDevice,
      exactDevice?: boolean,
    ):
      | { device: ResponsiveDevice; locate(focusToolbar: boolean, width?: number | null): boolean }
      | undefined
  },
) {
  const { canvas, engine, i18n, mount, richText } = options
  const doc = mount.ownerDocument
  const bar = doc.createElement('section')
  bar.className = 'sigil-image-location-visit'
  const style = doc.createElement('style')
  style.textContent = styles
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-image-location-visit-actions'
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  previous.type = next.type = 'button'
  previous.textContent = '‹'
  next.textContent = '›'
  previous.className = next.className = 'sigil-btn'
  bar.append(style, status, actions)
  mount.prepend(bar)

  type Session = {
    url: string
    id: string
    point: PageImageLocationResume
    index: number
    preferredDevice: ResponsiveDevice
    widths: Map<ResponsiveDevice, number | null>
    locations?: { root: ComponentNode; byId: Map<string, PageImageLocation> }
  }
  let active: Session | undefined
  let pending = false
  const control = createPageReviewVisit<Session>(
    { ...options, mount: actions },
    {
      className: 'sigil-return-image-locations',
      key: 'media.return_locations',
      fallback: '返回圖片使用位置',
      onUpdate(session, editing) {
        active = editing ? session : undefined
        refresh()
      },
    },
  )
  actions.prepend(previous, next)

  function t(key: keyof typeof labels) {
    const locale = (i18n as Partial<ReactiveI18n>).getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'media.visit_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function liveLocations(session: Session) {
    const root = engine.getTree()
    if (session.locations?.root === root) return session.locations.byId
    const locations = collectPageImages(root, richText).find(({ url }) => url === session.url)
    const byId = new Map<string, PageImageLocation>()
    for (const item of locations?.locations ?? [])
      if (item.componentId) byId.set(item.componentId, item)
    session.locations = { root, byId }
    return byId
  }

  function candidate(session: Session, delta: -1 | 1) {
    const sequence = session.point.sequence
    if (!sequence || session.index < 0) return
    const locations = liveLocations(session)
    for (let index = session.index + delta; index >= 0 && index < sequence.length; index += delta) {
      const entry = sequence[index]!
      const location = locations.get(entry.componentId)
      if (session.point.device && !location?.displayOn?.includes(session.point.device)) continue
      const destination =
        location &&
        options.prepareLocation(
          location,
          session.url,
          session.point.device ?? session.preferredDevice,
          session.point.device !== undefined,
        )
      if (destination) return { index, entry, destination }
    }
  }

  function refresh() {
    const session = active
    const count = session?.point.sequence?.length ?? 0
    const navigable = !!session && session.index >= 0 && count > 1
    bar.hidden = !session
    bar.toggleAttribute('data-navigation', navigable)
    status.hidden = previous.hidden = next.hidden = !navigable
    if (!navigable) return
    previous.setAttribute('aria-label', (previous.title = t('previous')))
    next.setAttribute('aria-label', (next.title = t('next')))
    previous.setAttribute('aria-disabled', String(!candidate(session, -1)))
    next.setAttribute('aria-disabled', String(!candidate(session, 1)))
    const current = liveLocations(session).get(session.id)
    const device = session.point.device
    const available = current && (!device || current.displayOn?.includes(device))
    const position = t('position')
      .replace('{position}', String(session.index + 1))
      .replace('{total}', String(count))
    const message = [position, current?.label || current?.alt, available ? '' : t('unavailable')]
      .filter(Boolean)
      .join(' · ')
    if (status.textContent !== message) status.textContent = message
  }

  function step(delta: -1 | 1) {
    const session = active
    const trigger = delta < 0 ? previous : next
    if (trigger.getAttribute('aria-disabled') === 'true') return
    if (!session || !options.canReturn() || !options.prepareReturn() || session !== active) return
    const match = candidate(session, delta)
    if (match) {
      const { entry, destination } = match
      session.widths.set(canvas.getDevice(), canvas.getViewportWidth())
      if (destination.locate(false, session.widths.get(destination.device)) && session === active) {
        session.id = entry.componentId
        session.index = match.index
        session.point = { ...session.point, offset: entry.offset }
        trigger.focus({ preventScroll: true })
      }
    }
    refresh()
  }

  previous.addEventListener('click', () => step(-1))
  next.addEventListener('click', () => step(1))
  const stopLocale = subscribeLocale(i18n, refresh)
  const stopEngine = engine.subscribe(({ type }) => {
    if (!active || pending || (type !== 'tree' && type !== 'patch')) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (active) refresh()
    })
  })

  return {
    setEditing: control.setEditing,
    visit(
      id: string,
      url: string,
      point: PageImageLocationResume,
      reopen: (point: PageImageLocationResume, id: string) => void,
      locate: (focusToolbar: boolean) => boolean,
    ) {
      const sourceDevice = canvas.getDevice()
      const sourceWidth = canvas.getViewportWidth()
      const index = point.sequence?.findIndex(({ componentId }) => componentId === id) ?? -1
      const session: Session = {
        url,
        id,
        point,
        index,
        preferredDevice: sourceDevice,
        widths: new Map([[sourceDevice, sourceWidth]]),
      }
      control.visit(
        id,
        session,
        (current) => {
          if (canvas.getDevice() !== sourceDevice || canvas.getViewportWidth() !== sourceWidth) {
            if (sourceWidth === null) canvas.setDevice(sourceDevice)
            else canvas.setViewportWidth(sourceWidth)
          }
          if (options.canReturn()) reopen(current.point, current.id)
        },
        () => {
          if (!locate(true)) control.take((current) => current === session)
        },
      )
    },
    destroy() {
      active = undefined
      control.destroy()
      stopLocale()
      stopEngine()
      bar.remove()
    },
  }
}
