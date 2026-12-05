import type { Engine, I18n, ReactiveI18n, ResponsiveDevice } from '@cluion/sigil-core'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { uiText } from './i18n.js'
import { previewLinkRepairRoot, type LinkRepairTarget } from './link-repair.js'

const copy = {
  title: ['預覽新目的地', 'Preview destination'],
  original: ['預覽原目的地', 'Preview original destination'],
  device: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  locate: ['定位目的地', 'Locate destination'],
  loading: ['正在開啟目的地預覽…', 'Opening destination preview…'],
  unavailable: ['目前無法開啟目的地預覽。', 'The destination preview is unavailable.'],
  concealed: [
    '在這個裝置的預覽中無法定位目的地。',
    'The destination could not be located on this device.',
  ],
  changed: [
    '頁面已變更。請收合並重新開啟預覽。',
    'The page changed. Close and reopen the preview.',
  ],
} as const

export function createLinkRepairDestinationPreview(
  canvasFrame: HTMLIFrameElement,
  engine: Engine,
  i18n?: I18n,
  getDevice?: () => ResponsiveDevice,
) {
  const doc = canvasFrame.ownerDocument
  const win = doc.defaultView
  const el = doc.createElement('details')
  el.dataset.repairDestinationPreview = ''
  el.hidden = true
  const summary = doc.createElement('summary')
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
  el.append(summary, controls, stage, status)

  let target: LinkRepairTarget | undefined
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
    setNotice(visible ? undefined : 'concealed')
    if (!visible) return
    const preview = frame?.frame.contentDocument
    const destination = preview?.querySelector('[data-sigil-id="' + CSS.escape(id) + '"]')
    if (!preview || !destination) return
    if (!preview.head.querySelector('[data-repair-destination-marker]')) {
      const style = preview.createElement('style')
      style.dataset.repairDestinationMarker = ''
      style.textContent =
        '[data-repair-destination]{outline:3px solid #4f46e5!important;outline-offset:-3px!important}'
      preview.head.append(style)
    }
    destination.setAttribute('data-repair-destination', '')
  }
  function position(recheck = false) {
    cancelPosition()
    cancelRetry?.()
    cancelRetry = undefined
    if (!frame || !target) return
    const id = target.id
    if (frame.reveal(id)) return finishPosition(id, true)
    cancelRetry = frame.retryAfterImageLayout(
      id,
      () => frame?.reveal(id) === true,
      (visible) => {
        cancelRetry = undefined
        finishPosition(id, visible)
      },
    )
    setNotice(cancelRetry || recheck ? 'loading' : 'concealed')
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
      setNotice('unavailable')
      return
    }
    setNotice('loading')
    try {
      frame = createDeviceCompareFrame(stage, {
        canvasFrame,
        root: previewLinkRepairRoot(snapshot, target),
        stylesheets: engine.toJSON().stylesheets,
        device,
        title: title(device),
        unavailableLabel: t('unavailable'),
        onEscape: collapse,
        onReady() {
          if (!el.open || !frame || !target) return
          select.disabled = target.devices.length < 2
          locate.disabled = false
          positionAfterLayout()
        },
      })
    } catch {
      stop()
      setNotice('unavailable')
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
    show(next?: LinkRepairTarget, affected?: readonly ResponsiveDevice[]) {
      if (target !== next) {
        el.open = false
        stop()
        target = next
        const preferred = getDevice?.()
        const candidates = affected?.length ? affected : next?.devices
        device = candidates?.find((candidate) => candidate === preferred) ?? candidates?.[0]
      }
      el.hidden = !target
      if (!target || !device) return
      summary.textContent = disclosureTitle()
      caption.textContent = t('device')
      locate.textContent = t('locate')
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
      setNotice(notice)
    },
    refresh() {
      if (!frame || snapshot === engine.getTree()) return
      if (
        stage.contains(doc.activeElement) ||
        doc.activeElement === select ||
        doc.activeElement === locate
      )
        summary.focus({ preventScroll: true })
      stop()
      setNotice('changed')
    },
    destroy() {
      target = undefined
      el.open = false
      stop()
    },
  }
}
