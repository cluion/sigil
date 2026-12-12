import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { copyPlainText } from './clipboard-text.js'
import { subscribeLocale, uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { deviceLabel } from './style-device.js'

const styles = `
.sigil-preview-link-notice:not([hidden]) {
  display:flex; flex:none; flex-wrap:wrap; align-items:center; gap:6px 12px; padding:6px 8px;
  box-sizing:border-box; border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  border-inline-start:3px solid var(--sigil-color-warning,#b45309); border-radius:6px;
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-preview-link-notice[data-floating] { position:absolute; inset:auto 8px 8px; z-index:9; }
.sigil-preview-link-notice[data-address] { border-inline-start-color:var(--sigil-color-accent,#4338ca); }
.sigil-preview-link-details { flex:1 1 14rem; min-inline-size:0; overflow-wrap:anywhere; }
.sigil-preview-link-details strong { display:block; }
.sigil-preview-link-actions:not([hidden]) { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-preview-link-actions :is(button,a):not([hidden]) {
  display:inline-flex; align-items:center; justify-content:center;
  box-sizing:border-box; min-inline-size:44px; min-block-size:44px; padding:4px 8px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#94a3b8)); border-radius:5px;
  color:inherit; background:transparent; font:inherit; cursor:pointer; touch-action:manipulation;
}
.sigil-preview-link-actions a { text-decoration:underline; text-underline-offset:2px; }
.sigil-preview-link-actions :is(button,a):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4338ca)); outline-offset:-2px;
}
.sigil-preview-link-actions button[aria-expanded=true] { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-theme-dark .sigil-preview-link-actions button[aria-expanded=true] { background:var(--sigil-color-accent-soft,#334155); }
.sigil-preview-link-addresses {
  flex:1 0 100%; min-inline-size:0; max-block-size:min(24dvh,10rem); overflow:auto;
  overscroll-behavior:contain; box-sizing:border-box; padding:6px 8px; overflow-wrap:anywhere;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); border-radius:5px;
}
.sigil-preview-link-address-values { margin:0; }
.sigil-preview-link-address-values dt { font-weight:600; }
.sigil-preview-link-address-values dd { margin:0; }
.sigil-preview-link-address-values dd + dt { margin-block-start:6px; }
.sigil-preview-link-addresses .sigil-preview-link-actions { margin-block-start:4px; }
.sigil-preview-link-addresses:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4338ca)); outline-offset:-2px;
}
.sigil-preview-link-copy-status:not(:empty) { display:block; margin-block-start:4px; }
.sigil-preview-link-announcement {
  position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%);
}
`

const addressPreviewLength = 92

type Notice = { name: string } & (
  | {
      kind: 'missing' | 'unreachable'
      href: string
      editable: boolean
      alternate?: ResponsiveDevice
    }
  | { kind: 'destination'; href: string; device: ResponsiveDevice }
  | { kind: 'covered'; href: string; cover: string; editable: boolean }
  | { kind: 'address'; editable: boolean; address: string; openUrl?: string }
)

export function createPreviewLinkNotice(options: {
  host: HTMLElement
  before?: HTMLElement
  i18n?: I18n
  edit(trigger: HTMLButtonElement): void
  dismiss(): void
  visitDestination(): void
  returnFromDestination(): void
  onAddressLayoutChanged(): void
}) {
  const { host, before, i18n } = options
  const doc = host.ownerDocument
  const group = doc.createElement('div')
  group.className = 'sigil-preview-link-notice'
  group.setAttribute('role', 'group')
  group.toggleAttribute('data-floating', !before)
  group.hidden = true
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const details = doc.createElement('div')
  details.className = 'sigil-preview-link-details'
  const message = doc.createElement('strong')
  const name = doc.createElement('bdi')
  const href = doc.createElement('bdi')
  const copyStatus = doc.createElement('span')
  copyStatus.className = 'sigil-preview-link-copy-status'
  copyStatus.setAttribute('role', 'status')
  details.append(message, name, href, copyStatus)
  const actions = doc.createElement('div')
  actions.className = 'sigil-preview-link-actions'
  const edit = doc.createElement('button')
  const alternate = doc.createElement('button')
  const dismiss = doc.createElement('button')
  const copy = doc.createElement('button')
  const open = doc.createElement('a')
  const previewPage = doc.createElement('button')
  previewPage.hidden = true
  previewPage.setAttribute('aria-haspopup', 'dialog')
  const showAddresses = doc.createElement('button')
  const addresses = doc.createElement('div')
  addresses.className = 'sigil-preview-link-addresses'
  addresses.id = 'sigil-preview-link-addresses-' + createId()
  addresses.tabIndex = 0
  addresses.setAttribute('role', 'region')
  const values = doc.createElement('dl')
  values.className = 'sigil-preview-link-address-values'
  const fullLabel = doc.createElement('dt')
  const fullValue = doc.createElement('dd')
  const fullAddress = doc.createElement('bdi')
  fullValue.append(fullAddress)
  const originalLabel = doc.createElement('dt')
  const originalValue = doc.createElement('dd')
  const originalAddress = doc.createElement('bdi')
  originalValue.append(originalAddress)
  values.append(fullLabel, fullValue, originalLabel, originalValue)
  const originalActions = doc.createElement('div')
  originalActions.className = 'sigil-preview-link-actions'
  const copyOriginal = doc.createElement('button')
  originalActions.append(copyOriginal)
  addresses.append(values, originalActions)
  showAddresses.setAttribute('aria-controls', addresses.id)
  open.target = '_blank'
  open.rel = 'noopener noreferrer'
  edit.type =
    alternate.type =
    dismiss.type =
    copy.type =
    previewPage.type =
    showAddresses.type =
    copyOriginal.type =
      'button'
  edit.setAttribute('aria-keyshortcuts', 'F2')
  activatePreviewButtonOnTap(edit)
  activatePreviewButtonOnTap(alternate)
  activatePreviewButtonOnTap(dismiss)
  activatePreviewButtonOnTap(copy)
  activatePreviewButtonOnTap(open)
  activatePreviewButtonOnTap(previewPage)
  activatePreviewButtonOnTap(showAddresses)
  activatePreviewButtonOnTap(copyOriginal)
  function canEdit() {
    return current && current.kind !== 'destination' && current.editable
  }
  edit.addEventListener('click', () => {
    if (canEdit()) options.edit(edit)
  })
  alternate.addEventListener('click', () => {
    if (current && 'alternate' in current && current.alternate) options.visitDestination()
  })
  dismiss.addEventListener('click', () => {
    if (current?.kind === 'destination') options.returnFromDestination()
    else if (current) options.dismiss()
  })
  async function copyAddress(original: boolean) {
    const notice = current
    if (notice?.kind !== 'address') return
    const destination = notice.openUrl ?? notice.address
    if (original && (!expanded || destination === notice.address)) return
    const request = ++copyRequest
    const copied = await copyPlainText(doc, original ? notice.address : destination)
    if (notice !== current || request !== copyRequest) return
    copyStatus.textContent = copied
      ? original
        ? t('original_copied', '已複製原始路徑', 'Original path copied')
        : t('copied', '已複製網址', 'Address copied')
      : t('copy_failed', '無法複製網址', 'Could not copy the address')
    options.onAddressLayoutChanged()
  }
  copy.addEventListener('click', () => void copyAddress(false))
  copyOriginal.addEventListener('click', () => void copyAddress(true))
  showAddresses.addEventListener('click', () => {
    if (current?.kind !== 'address' || showAddresses.hidden) return
    setExpanded(!expanded)
    options.onAddressLayoutChanged()
  })
  group.addEventListener('keydown', (event) => {
    if (
      (current?.kind !== 'address' && current?.kind !== 'covered') ||
      event.isComposing ||
      event.defaultPrevented
    )
      return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (expanded) {
        setExpanded(false)
        showAddresses.focus({ preventScroll: true })
        options.onAddressLayoutChanged()
      } else options.dismiss()
    } else if (event.key === 'F2' && canEdit() && !event.repeat) {
      event.preventDefault()
      event.stopPropagation()
      options.edit(edit)
    }
  })
  actions.append(alternate, copy, previewPage, open, edit, dismiss, showAddresses)
  group.append(details, actions, addresses)
  const announcement = doc.createElement('span')
  announcement.className = 'sigil-preview-link-announcement'
  announcement.setAttribute('role', 'status')
  if (before) before.before(sheet, group, announcement)
  else host.append(sheet, group, announcement)

  let current: Notice | undefined
  let openCatalogPage: ((trigger: HTMLButtonElement) => void) | undefined
  previewPage.addEventListener('click', () => openCatalogPage?.(previewPage))
  let expanded = false
  let copyRequest = 0
  function setExpanded(next: boolean) {
    expanded = next
    showAddresses.setAttribute('aria-expanded', String(next))
    addresses.hidden = !next
    if (!next) addresses.scrollTop = 0
  }

  function t(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.preview_link_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function render() {
    const notice = current
    group.hidden = !notice
    const address = notice?.kind === 'address' ? notice : undefined
    const destination = address?.openUrl ?? address?.address ?? ''
    const hasOriginal = !!address && destination !== address.address
    const longAddress = destination.length > addressPreviewLength
    group.toggleAttribute('data-address', !!address)
    copy.hidden = !address
    previewPage.hidden = !address || !openCatalogPage
    open.hidden = !address?.openUrl
    showAddresses.hidden = !hasOriginal && !longAddress
    fullLabel.hidden = fullValue.hidden = !longAddress
    originalLabel.hidden = originalValue.hidden = originalActions.hidden = !hasOriginal
    setExpanded(expanded && !showAddresses.hidden)
    if (address?.openUrl) open.href = address.openUrl
    else open.removeAttribute('href')
    if (!notice) {
      announcement.textContent = ''
      return
    }
    const viewing = notice.kind === 'destination'
    group.setAttribute(
      'aria-label',
      address
        ? t('address', '預覽連結網址', 'Preview link address')
        : viewing
          ? t('destination', '頁內連結目的地', 'Preview link destination')
          : t('issue', '預覽連結問題', 'Preview link issue'),
    )
    message.textContent = address
      ? t('review', '連結會前往', 'Link destination')
      : viewing
        ? t('viewing', '正在{device}預覽查看目的地', 'Viewing the destination on {device}').replace(
            '{device}',
            () => deviceLabel(notice.device, i18n),
          )
        : notice.kind === 'missing'
          ? t('missing', '找不到頁內目標', 'Destination not found')
          : notice.kind === 'covered'
            ? t(
                'covered',
                '目的地可能被 {cover} 遮住',
                'Destination may be covered by {cover}',
              ).replace('{cover}', () => notice.cover)
            : t(
                'unreachable',
                '目前的預覽無法顯示目的地',
                'Destination is unavailable in this preview',
              )
    name.textContent = notice.name ? notice.name + ' → ' : ''
    const summary = notice.kind === 'address' ? destination : notice.href
    href.textContent = longAddress ? summary.slice(0, addressPreviewLength - 1) + '…' : summary
    href.title = destination
    edit.hidden = !canEdit()
    edit.textContent =
      notice.kind === 'covered'
        ? t('adjust_anchor_spacing', '調整跳轉留白', 'Adjust anchor spacing')
        : t('edit', '編輯連結', 'Edit link')
    copy.textContent = t('copy', '複製網址', 'Copy address')
    open.textContent = t('open', '在新分頁開啟', 'Open in new tab')
    previewPage.textContent = t('catalog_preview', '預覽連結頁面', 'Preview linked page')
    showAddresses.textContent = t('details', '網址明細', 'Address details')
    addresses.setAttribute('aria-label', showAddresses.textContent)
    fullLabel.textContent = t('full_address', '完整網址', 'Full address')
    fullAddress.textContent = destination
    originalLabel.textContent = t('original_path', '原始路徑', 'Original path')
    originalAddress.textContent = hasOriginal && address ? address.address : ''
    copyOriginal.textContent = t('copy_original', '複製原始路徑', 'Copy original path')
    const destinationDevice = 'alternate' in notice ? notice.alternate : undefined
    alternate.hidden = !destinationDevice
    if (destinationDevice) {
      alternate.textContent = t(
        'visit',
        '在{device}查看目的地',
        'View destination on {device}',
      ).replace('{device}', () => deviceLabel(destinationDevice, i18n))
    }
    dismiss.textContent = address
      ? t('back', '回到連結', 'Return to link')
      : viewing
        ? t('return', '返回原本的預覽', 'Return to the original preview')
        : t('dismiss', '關閉提示', 'Dismiss notice')
    announcement.textContent = [message.textContent, notice.name, href.textContent]
      .filter(Boolean)
      .join(' · ')
    if (address) options.onAddressLayoutChanged()
  }
  const stopLocale = subscribeLocale(i18n, render)
  return {
    show(notice?: Notice) {
      if (!notice && !current) return
      current = notice
      openCatalogPage = undefined
      expanded = false
      copyStatus.textContent = ''
      render()
    },
    offerCatalogPreview(openPage: (trigger: HTMLButtonElement) => void) {
      if (current?.kind !== 'address') return
      openCatalogPage = openPage
      previewPage.hidden = false
      options.onAddressLayoutChanged()
    },
    focusAddress() {
      if (current?.kind === 'address') copy.focus({ preventScroll: true })
    },
    edit() {
      if (canEdit()) edit.click()
    },
    destroy() {
      stopLocale()
      sheet.remove()
      group.remove()
      announcement.remove()
    },
  }
}
