import type { I18n, LinkPage, ReactiveI18n, ResponsiveDevice, SigilDoc } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { sectionHref } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { indexPageLinks } from './page-links.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { createReadOnlyPagePreview } from './read-only-page-preview.js'
import { indexSectionAnchors } from './section-link.js'
import { deviceLabel } from './style-device.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

export interface PageLinkDestination {
  href: string
  label: string
  anchor?: string
  fragment?: string
}

export const pageLinkDestinationStyles = `
.sigil-page-link-destination [data-picker-url] {overflow-wrap:anywhere;}
.sigil-page-link-destination-stage {
  --sigil-block-preview-height:clamp(130px,40dvh,340px);
  min-inline-size:0;overflow:hidden;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));border-radius:6px;
}
.sigil-page-link-destination [data-picker-confirm]:enabled {
  color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff));
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca));border-color:transparent;
}
.sigil-page-link-destination [data-picker-confirm][aria-disabled="true"] {
  opacity:0.65;cursor:wait;
}
`

const copy = {
  device: ['預覽裝置', 'Preview device'],
  back: ['返回搜尋結果', 'Back to results'],
  close: ['返回連結網址', 'Back to link address'],
  choose: ['使用這個目的地', 'Use this destination'],
  edit: ['開啟草稿編輯', 'Open draft for editing'],
  opening: ['正在開啟草稿…', 'Opening draft…'],
  edit_failed: ['無法開啟草稿。請再試一次。', 'Could not open the draft. Try again.'],
  loading: ['正在載入頁面預覽…', 'Loading page preview…'],
  unavailable: ['無法載入此頁面的預覽。', 'This page preview is unavailable.'],
  missing: [
    '此章節在目前的頁面快照中已移除或無法唯一辨認。',
    'This section is missing or ambiguous in the current page snapshot.',
  ],
  hidden: ['目前裝置看不到此章節。', 'This section is hidden on this device.'],
} as const
type Notice = 'loading' | 'unavailable' | 'missing' | 'hidden'

function sectionId(doc: SigilDoc, anchor: string, fragment?: string) {
  const index = indexSectionAnchors(doc.root, {})
  if (index.ids.get(anchor) !== 1 || sectionHref(anchor, index.has) !== fragment) return
  return index.firstIds.get(anchor)
}

function linkedSectionId(doc: SigilDoc, fragment: string) {
  const { findTarget } = indexPageLinks(doc.root, undefined)
  const anchor = resolveLinkFragment(fragment, (id) => !!findTarget(id))
  const target = findTarget(anchor)
  if (target) return target.count === 1 ? target.componentId : null
  if ((anchor && anchor.toLowerCase() !== 'top') || fragment.includes(':~:')) return null
}

export function createPageLinkDestinationPreview(
  mount: HTMLElement,
  destination: PageLinkDestination,
  load: NonNullable<LinkPage['loadPreview']>,
  options: {
    i18n?: I18n
    back(): void
    choose?(): void
    edit?: LinkPage['openEditor']
    initialDevice?: ResponsiveDevice
  },
) {
  const { i18n } = options
  const doc = mount.ownerDocument
  const el = doc.createElement('section')
  el.className = 'sigil-page-link-destination'
  const heading = doc.createElement('strong')
  heading.textContent = destination.label
  const address = doc.createElement('bdi')
  address.dataset.pickerUrl = ''
  address.textContent = destination.href
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  const devices = (Object.keys(COMPARE_DEVICE_WIDTHS) as ResponsiveDevice[]).map((device) => {
    const option = doc.createElement('option')
    option.value = device
    select.append(option)
    return { device, option }
  })
  label.append(caption, select)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const stage = doc.createElement('div')
  stage.className = 'sigil-page-link-destination-stage'
  const editStatus = doc.createElement('p')
  editStatus.setAttribute('role', 'status')
  editStatus.hidden = true
  const footer = doc.createElement('footer')
  const back = doc.createElement('button')
  const choose = doc.createElement('button')
  back.type = choose.type = 'button'
  choose.dataset.pickerConfirm = ''
  activatePreviewButtonOnTap(back)
  activatePreviewButtonOnTap(choose)
  footer.append(back)
  if (options.choose || options.edit) footer.append(choose)
  el.append(heading, address, label, status, stage, editStatus, footer)
  mount.append(el)

  const controller = new AbortController()
  let device: ResponsiveDevice = options.initialDevice ?? 'desktop'
  let notice: Notice | undefined = 'loading'
  let preview: ReturnType<typeof createReadOnlyPagePreview> | undefined
  let snapshot: SigilDoc | undefined
  let componentId: string | undefined
  let openingEditor = false
  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'page_link_picker.preview_' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function refresh() {
    caption.textContent = t('device')
    for (const { device, option } of devices)
      option.textContent = `${deviceLabel(device, i18n)} · ${COMPARE_DEVICE_WIDTHS[device]} px`
    select.disabled = !preview || openingEditor
    select.value = device
    back.textContent = t(options.choose ? 'back' : 'close')
    choose.textContent = t(options.edit ? 'edit' : 'choose')
    choose.disabled = !preview
    if (openingEditor) choose.setAttribute('aria-disabled', 'true')
    else choose.removeAttribute('aria-disabled')
    status.textContent = notice ? t(notice) : ''
    stage.hidden = !preview
  }
  function fail(message: Notice) {
    preview?.destroy()
    preview = undefined
    notice = message
    refresh()
  }
  select.addEventListener('change', () => {
    const next = devices.find(({ device }) => device === select.value)?.device
    if (!preview || !next || next === device) return
    device = next
    try {
      preview.setDevice(device, COMPARE_DEVICE_WIDTHS[device])
    } catch {
      fail('unavailable')
      back.focus()
    }
  })
  back.addEventListener('click', options.back)
  choose.addEventListener('click', () => {
    if (!preview || openingEditor || controller.signal.aborted) return
    if (options.edit && snapshot) void edit(snapshot, options.edit)
    else options.choose?.()
  })
  refresh()
  back.focus({ preventScroll: true })
  void open()

  async function open() {
    try {
      const loaded = await load(controller.signal)
      if (controller.signal.aborted) return
      if (!loaded || loaded.version !== 1 || !loaded.root?.id) return fail('unavailable')
      snapshot = loaded
      const focusId = destination.anchor
        ? sectionId(snapshot, destination.anchor, destination.fragment)
        : !options.choose && destination.fragment
          ? linkedSectionId(snapshot, destination.fragment)
          : undefined
      if (destination.anchor && !focusId) return fail('missing')
      notice = focusId === null ? 'missing' : undefined
      componentId = focusId ?? undefined
      // The frame measures its live stage while locating the destination.
      stage.hidden = false
      preview = createReadOnlyPagePreview(stage, snapshot, {
        device,
        i18n,
        embeddedMediaOnly: true,
        keepLocatedComponentInView: true,
        onComponentVisibility(visible) {
          if (controller.signal.aborted || !focusId) return
          notice = visible ? undefined : 'hidden'
          status.textContent = notice ? t(notice) : ''
        },
      })
      preview.setDevice(device, COMPARE_DEVICE_WIDTHS[device])
      if (focusId) preview.locateComponent?.(focusId)
      refresh()
    } catch {
      if (!controller.signal.aborted) fail('unavailable')
    }
  }

  async function edit(current: SigilDoc, openEditor: NonNullable<LinkPage['openEditor']>) {
    openingEditor = true
    editStatus.hidden = false
    editStatus.textContent = t('opening')
    refresh()
    let failure: string | undefined
    try {
      const result = await openEditor({
        snapshot: current,
        componentId,
        device,
        signal: controller.signal,
      })
      if (result !== true)
        failure = typeof result === 'string' && result ? result : t('edit_failed')
    } catch {
      failure = t('edit_failed')
    } finally {
      if (!controller.signal.aborted) {
        openingEditor = false
        editStatus.hidden = !failure
        editStatus.textContent = failure ?? ''
        refresh()
        if (failure && doc.activeElement === doc.body) choose.focus({ preventScroll: true })
      }
    }
  }

  return {
    refresh,
    destroy() {
      controller.abort()
      preview?.destroy()
      preview = undefined
      el.remove()
    },
  }
}
