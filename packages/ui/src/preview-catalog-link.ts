import {
  createId,
  type I18n,
  type LinkPage,
  type PageLinkCatalog,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { previewWebDestination } from './link-destination.js'
import { isPageLinkUrl } from './page-link-catalog.js'
import {
  createPageLinkDestinationPreview,
  pageLinkDestinationStyles,
  type PageLinkDestination,
} from './page-link-destination-preview.js'

type CatalogLink = {
  destination: PageLinkDestination
  load: NonNullable<LinkPage['loadPreview']>
  edit?: LinkPage['openEditor']
}

function catalogAddress(href: string, publicPageUrl?: string) {
  if (!isPageLinkUrl(href)) return
  const resolved = previewWebDestination(href, publicPageUrl)
  const url = new URL(resolved ?? href, 'https://catalog.invalid')
  const address = resolved ? url.href : url.href.slice(url.origin.length)
  return { key: address.split('#', 1)[0]!, address, fragment: url.hash }
}

export async function findCatalogLink(
  catalog: PageLinkCatalog,
  href: string,
  publicPageUrl: string | undefined,
  signal: AbortSignal,
): Promise<CatalogLink | undefined> {
  const address = catalogAddress(href, publicPageUrl)
  if (!address || signal.aborted) return
  const pages = await catalog.list(signal)
  if (signal.aborted || !Array.isArray(pages)) return
  let match: LinkPage | undefined
  for (const page of pages as readonly LinkPage[]) {
    if (typeof page?.url !== 'string' || page.url.includes('#')) continue
    if (catalogAddress(page.url.trim(), publicPageUrl)?.key !== address.key) continue
    if (match) return
    match = page
  }
  if (typeof match?.loadPreview !== 'function') return
  return {
    destination: {
      href: address.address,
      label: (typeof match.title === 'string' && match.title.trim()) || address.key,
      fragment: address.fragment,
    },
    load: match.loadPreview.bind(match),
    edit: typeof match.openEditor === 'function' ? match.openEditor.bind(match) : undefined,
  }
}

export function openCatalogLinkPreview(
  mount: HTMLElement,
  link: CatalogLink,
  options: { i18n?: I18n; device: ResponsiveDevice; onClose(returnFocus: boolean): void },
) {
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-catalog-link-preview'
  const sheet = doc.createElement('style')
  sheet.textContent =
    formSettingsStyles +
    pageLinkDestinationStyles +
    `
.sigil-catalog-link-preview {inline-size:min(52rem,calc(100% - 24px));}
.sigil-catalog-link-preview h2 {margin-block-end:10px;}
.sigil-catalog-link-preview [data-picker-url] {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-catalog-link-preview footer button {cursor:pointer;touch-action:manipulation;}
`
  const title = doc.createElement('h2')
  title.id = 'sigil-catalog-link-preview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.append(sheet, title)
  const { i18n } = options
  const { edit } = link
  function refresh() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    title.textContent = uiText(
      i18n,
      'canvas.preview_link_catalog_preview',
      /^en(?:-|$)/i.test(locale) ? 'Preview linked page' : '預覽連結頁面',
    )
  }
  mount.append(dialog)
  refresh()
  dialog.showModal()
  const preview = createPageLinkDestinationPreview(dialog, link.destination, link.load, {
    i18n,
    initialDevice: options.device,
    back: () => close(),
    edit: edit
      ? async (request) => {
          const result = await edit(request)
          if (result === true && !request.signal.aborted) close(false)
          return result
        }
      : undefined,
  })
  const stopLocale = subscribeLocale(i18n, () => {
    refresh()
    preview.refresh()
  })
  let closed = false
  function close(returnFocus = true) {
    if (closed) return
    closed = true
    stopLocale()
    preview.destroy()
    dialog.close()
    dialog.remove()
    options.onClose(returnFocus)
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  return { close }
}
