import type { Engine, I18n, ReactiveI18n, ResponsiveDevice } from '@cluion/sigil-core'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { uiText } from './i18n.js'
import {
  previewLinkRepairRoot,
  type LinkRepairGroup,
  type LinkRepairTarget,
} from './link-repair.js'

type SourceLocation = Pick<LinkRepairGroup['sources'][number], 'id' | 'devices'> & {
  mode: 'source'
}
export type SectionLocation = { mode: 'section'; id: string; devices: readonly ResponsiveDevice[] }
type PreviewSurface =
  | { kind: 'section'; element: HTMLDetailsElement }
  | { kind?: 'section'; close(): void; focus(): void }

const copy = {
  title: ['預覽新目的地', 'Preview destination'],
  original: ['預覽原目的地', 'Preview original destination'],
  source: ['預覽連結來源', 'Preview link source'],
  section: ['預覽頁內區段', 'Preview page section'],
  device: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  locate: ['定位目的地', 'Locate destination'],
  locateSource: ['定位來源', 'Locate source'],
  loading: ['正在開啟目的地預覽…', 'Opening destination preview…'],
  unavailable: ['目前無法開啟目的地預覽。', 'The destination preview is unavailable.'],
  sourceLoading: ['正在開啟來源預覽…', 'Opening source preview…'],
  sourceUnavailable: ['目前無法開啟來源預覽。', 'The source preview is unavailable.'],
  sourceConcealed: [
    '在這個裝置的預覽中無法定位來源。',
    'The source could not be located on this device.',
  ],
  sourceChanged: [
    '頁面已變更。請返回清單並重新開啟來源預覽。',
    'The page changed. Return to the list and reopen the source preview.',
  ],
  concealed: [
    '在這個裝置的預覽中無法定位目的地。',
    'The destination could not be located on this device.',
  ],
  changed: [
    '頁面已變更。請收合並重新開啟預覽。',
    'The page changed. Close and reopen the preview.',
  ],
} as const

export function createLinkRepairPreview(
  canvasFrame: HTMLIFrameElement,
  engine: Engine,
  i18n?: I18n,
  getDevice?: () => ResponsiveDevice,
  surface?: PreviewSurface,
) {
  const doc = canvasFrame.ownerDocument
  const win = doc.defaultView
  const modal = surface && 'close' in surface ? surface : undefined
  const embedded = surface && 'element' in surface ? surface.element : undefined
  const el = embedded ?? doc.createElement('details')
  const isSection = surface?.kind === 'section'
  const sourceDialog = !!modal && !isSection
  if (isSection) el.dataset.linkSectionPreview = ''
  else if (sourceDialog) el.dataset.repairSourcePreview = ''
  else el.dataset.repairDestinationPreview = ''
  if (!embedded) el.hidden = true
  const summary = el.querySelector('summary') ?? doc.createElement('summary')
  summary.hidden = !!modal
  if (!summary.parentNode) el.prepend(summary)
  const controls = doc.createElement('div')
  controls.className = 'sigil-link-repair-preview-controls'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  select.disabled = true
  label.append(caption, select)
  const locate = doc.createElement('button')
  locate.type = 'button'
  locate.disabled = true
  controls.append(label, locate)
  const stage = doc.createElement('div')
  stage.className = 'sigil-link-repair-preview-canvas'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  el.append(controls, stage, status)

  let target: LinkRepairTarget | SourceLocation | SectionLocation | undefined
  let device: ResponsiveDevice | undefined
  let frame: ReturnType<typeof createDeviceCompareFrame> | undefined
  let snapshot: ReturnType<Engine['getTree']> | undefined
  let cancelRetry: (() => void) | undefined
  let pendingPosition: number | undefined
  let notice: keyof typeof copy | undefined

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'link_repair.preview_' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function deviceName(device: ResponsiveDevice) {
    return uiText(i18n, 'device.' + device, t(device))
  }
  function title(device: ResponsiveDevice) {
    return disclosureTitle() + ' · ' + deviceName(device)
  }
  function disclosureTitle() {
    if (isSection) return t('section')
    if (sourceDialog) return t('source')
    return t(target?.mode === 'show-original' ? 'original' : 'title')
  }
  function setNotice(key?: keyof typeof copy) {
    notice = key
    status.hidden = !key
    status.textContent = key ? t(key) : ''
  }
  function stop() {
    cancelPosition()
    cancelRetry?.()
    cancelRetry = undefined
    frame?.destroy()
    frame = undefined
    snapshot = undefined
    select.disabled = true
    locate.disabled = true
    setNotice()
  }
  function cancelPosition() {
    if (pendingPosition !== undefined) win?.cancelAnimationFrame(pendingPosition)
    pendingPosition = undefined
  }
  function positionAfterLayout(recheck = true) {
    cancelPosition()
    cancelRetry?.()
    cancelRetry = undefined
    if (!win) return position()
    pendingPosition = win.requestAnimationFrame(() => {
      pendingPosition = undefined
      position(recheck)
    })
  }
  function finishPosition(id: string, visible: boolean) {
    setNotice(visible ? undefined : sourceDialog ? 'sourceConcealed' : 'concealed')
    if (!visible) return
    const preview = frame?.frame.contentDocument
    const location = preview?.querySelector('[data-sigil-id="' + CSS.escape(id) + '"]')
    if (!preview || !location) return
    if (!preview.head.querySelector('[data-repair-preview-marker]')) {
      const style = preview.createElement('style')
      style.dataset.repairPreviewMarker = ''
      style.textContent = `
[data-repair-destination]{outline:3px solid #4f46e5!important;outline-offset:-3px!important}
[data-repair-source-location]{outline:2px solid #4f46e5!important;outline-offset:2px!important}
[data-link-section-location]{outline:3px solid #4f46e5!important;outline-offset:-3px!important}
`
      preview.head.append(style)
    }
    if (isSection) {
      preview
        .querySelector('[data-link-section-location]')
        ?.removeAttribute('data-link-section-location')
      location.setAttribute('data-link-section-location', '')
    } else if (sourceDialog) location.setAttribute('data-repair-source-location', '')
    else location.setAttribute('data-repair-destination', '')
  }
  function position(recheck = false) {
    cancelPosition()
    cancelRetry?.()
    cancelRetry = undefined
    if (!frame || !target) return
    const id = target.id
    if (isSection)
      frame.frame.contentDocument
        ?.querySelector('[data-link-section-location]')
        ?.removeAttribute('data-link-section-location')
    const reveal = () => (surface ? frame?.revealSearchComponent(id) : frame?.reveal(id)) === true
    if (reveal()) return finishPosition(id, true)
    cancelRetry = frame.retryAfterImageLayout(id, reveal, (visible) => {
      cancelRetry = undefined
      finishPosition(id, visible)
    })
    if (cancelRetry || recheck) setNotice(sourceDialog ? 'sourceLoading' : 'loading')
    else setNotice(sourceDialog ? 'sourceConcealed' : 'concealed')
    // WebKit can report zero width for a preview target during the first layout after resize.
    if (!cancelRetry && recheck) positionAfterLayout(false)
  }
  function collapse() {
    el.open = false
    stop()
    summary.focus()
  }
  function open() {
    if (frame || !target || !device || el.hidden || !el.isConnected) return
    snapshot = engine.getTree()
    const source = canvasFrame.contentDocument?.body?.firstElementChild
    if (source?.getAttribute('data-sigil-id') !== snapshot.id) {
      setNotice(sourceDialog ? 'sourceUnavailable' : 'unavailable')
      return
    }
    setNotice(sourceDialog ? 'sourceLoading' : 'loading')
    try {
      frame = createDeviceCompareFrame(stage, {
        canvasFrame,
        root:
          target.mode === 'source' || target.mode === 'section'
            ? snapshot
            : previewLinkRepairRoot(snapshot, target),
        stylesheets: engine.toJSON().stylesheets,
        device,
        title: title(device),
        unavailableLabel: t(sourceDialog ? 'sourceUnavailable' : 'unavailable'),
        onEscape: modal?.close ?? collapse,
        onReady() {
          if (!el.open || !frame || !target) return
          select.disabled = target.devices.length < 2
          locate.disabled = false
          positionAfterLayout()
        },
      })
    } catch {
      stop()
      setNotice(sourceDialog ? 'sourceUnavailable' : 'unavailable')
    }
  }
  el.addEventListener('toggle', () => (el.open ? open() : stop()))
  select.addEventListener('change', () => {
    const next = target?.devices.find((candidate) => candidate === select.value)
    if (!frame || !next) return
    device = next
    frame.setDevice(next, title(next))
    positionAfterLayout()
  })
  locate.addEventListener('click', () => position())

  return {
    el,
    getDevice: () => device,
    show(
      next?: LinkRepairTarget | SourceLocation | SectionLocation,
      affected?: readonly ResponsiveDevice[],
    ) {
      const reuse =
        !!frame &&
        target?.mode === 'section' &&
        next?.mode === 'section' &&
        snapshot === engine.getTree()
      if (target !== next) {
        if (!reuse) {
          if (!embedded || !next) el.open = false
          stop()
        }
        target = next
        const preferred = reuse && device && next?.devices.includes(device) ? device : getDevice?.()
        const candidates = affected?.length ? affected : next?.devices
        device = candidates?.find((candidate) => candidate === preferred) ?? candidates?.[0]
      }
      el.hidden = !target
      if (!target || !device) return
      summary.textContent = disclosureTitle()
      caption.textContent = t('device')
      locate.textContent = t(sourceDialog ? 'locateSource' : 'locate')
      select.replaceChildren(
        ...target.devices.map((device) => {
          const option = doc.createElement('option')
          option.textContent = deviceName(device)
          option.value = device
          return option
        }),
      )
      select.value = device
      frame?.setDevice(device, title(device))
      if (reuse) {
        select.disabled = locate.disabled || target.devices.length < 2
        positionAfterLayout()
      }
      setNotice(notice)
    },
    expand() {
      el.open = true
      open()
    },
    refresh() {
      if (!frame || snapshot === engine.getTree()) return
      if (
        stage.contains(doc.activeElement) ||
        doc.activeElement === select ||
        doc.activeElement === locate
      ) {
        if (modal) modal.focus()
        else summary.focus({ preventScroll: true })
      }
      stop()
      setNotice(sourceDialog ? 'sourceChanged' : 'changed')
    },
    destroy() {
      target = undefined
      el.open = false
      stop()
    },
  }
}
