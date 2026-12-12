import {
  createId,
  type ComponentNode,
  type I18n,
  type PageChangeLocation,
  type ReactiveI18n,
  type SigilDoc,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  openPageChangePreview,
  pageChangePreviewStyles,
  type PageChangePreviewCaption,
  type PageChangePreviewViewport,
} from './page-change-preview.js'

const copy = {
  title: ['取代前後版面', 'Replacement layout'],
  back: ['返回取代清單', 'Back to replacement list'],
  stale: [
    '頁面已更新。請返回清單，重新核對仍可套用的變更。',
    'The page changed. Return to the list to review the remaining changes.',
  ],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  saved: ['取代前', 'Before'],
  current: ['取代後', 'After'],
  preview_device: ['預覽裝置', 'Preview device'],
  previewVersions: ['預覽版本', 'Preview version'],
  previewWidth: ['預覽寬度', 'Preview width'],
  preview_missing: ['這裡無法定位此元件。', 'This component cannot be located here.'],
  preview_failed: ['目前無法載入版面預覽。', 'The layout preview could not be loaded.'],
  previewSync: ['同步捲動', 'Sync scrolling'],
  previewSyncMissing: ['此處沒有對應的元件可同步。', 'No corresponding component to follow here.'],
  previewLayers: ['取代的圖層', 'Changed layers'],
  previewLayerPosition: ['第 {index}／{total} 個圖層', 'Layer {index} of {total}'],
  previewPrevious: ['上一個', 'Previous'],
  previewNext: ['下一個', 'Next'],
  previewPreviousLayer: ['上一個取代圖層', 'Previous changed layer'],
  previewNextLayer: ['下一個取代圖層', 'Next changed layer'],
  previewLayerUnavailable: [
    '這個圖層在目前尺寸未顯示。',
    'This layer is unavailable at this size.',
  ],
  previewBatchMissing: ['這裡無法定位此圖層。', 'This layer cannot be located here.'],
  previewBatchRemoved: ['這裡無法定位此圖層。', 'This layer cannot be located here.'],
  previewJump: ['跳至圖層', 'Jump to layer'],
  previewFindLayer: ['搜尋取代圖層', 'Search changed layers'],
  previewFindHint: ['依名稱或所在區段搜尋', 'Find by name or section'],
  previewCloseSearch: ['關閉搜尋', 'Close search'],
  previewNoLayers: ['找不到相符的圖層。', 'No matching layers.'],
  previewMoreLayers: ['顯示更多圖層', 'Show more layers'],
} as const satisfies Record<
  PageChangePreviewCaption | 'title' | 'back' | 'stale',
  readonly [string, string]
>

const styles = `
.sigil-page-text-layout-dialog[open] {
  display:flex;flex-direction:column;gap:10px;box-sizing:border-box;
  inline-size:min(62rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  margin:auto;padding:12px;overflow:hidden;background:var(--find-bg);color:var(--find-text);
  border:1px solid var(--find-border);border-radius:10px;font:inherit;
  container:sigil-page-change / inline-size;--page-change-muted:var(--find-muted);
}
.sigil-page-text-layout-dialog::backdrop {background:#0f172a70;}
.sigil-page-text-layout-dialog [hidden] {display:none!important;}
.sigil-page-text-layout-dialog :is(h2,h4,p) {margin:0;overflow-wrap:anywhere;}
.sigil-page-text-layout-dialog :is(header,footer) {display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;}
.sigil-page-text-layout-dialog h2 {font-size:1.125rem;flex:1 1 11rem;}
.sigil-page-text-layout-dialog footer {justify-content:flex-end;border-block-start:1px solid var(--find-border);padding-block-start:8px;}
.sigil-page-text-layout-scroll {min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:2px;}
.sigil-page-text-layout-dialog .sigil-page-change-muted {color:var(--find-muted);}
.sigil-page-text-layout-dialog .sigil-page-change-sync-status {margin-block-end:8px;}
.sigil-page-text-layout-dialog :is(button,input) {min-block-size:44px;}
.sigil-page-text-layout-dialog footer button {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-page-text-layout-dialog footer [role=status] {flex-basis:100%;}
${pageChangePreviewStyles}
@container sigil-page-change (max-width:420px) {
  .sigil-page-text-layout-dialog .sigil-page-change-preview-tools {
    display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr);
  }
  .sigil-page-text-layout-dialog .sigil-page-change-preview-size {display:contents;}
  .sigil-page-text-layout-dialog .sigil-page-change-preview-devices {
    display:grid;grid-column:1/-1;grid-template-columns:repeat(3,minmax(0,1fr));
  }
}
`

export interface PageTextLayoutVisit {
  viewport: PageChangePreviewViewport
  target?: { id: string; index: number }
  linkedScroll: boolean
}

export function openPageTextLayoutPreview(options: {
  mount: HTMLElement
  reference: SigilDoc
  updates: ReadonlyMap<string, string>
  context?: Parameters<typeof openPageChangePreview>[0]['context']
  previous?: PageTextLayoutVisit
  i18n?: I18n
  describe(id: string): string | undefined
  applyLabel(): string
  isCurrent(): boolean
  onApply(): void
  onClose(visit: PageTextLayoutVisit, restoreFocus: boolean): void
}) {
  const { mount, reference, updates, i18n } = options
  const doc = mount.ownerDocument
  const layers = new Map<string, PageChangeLocation>()
  function project(node: ComponentNode, position = 0): ComponentNode {
    const content = updates.get(node.id)
    if (content !== undefined) layers.set(node.id, { node, position })
    const children = node.children?.map(project)
    const next = content === undefined ? node : { ...node, content }
    return children?.some((child, index) => child !== node.children?.[index])
      ? { ...next, children }
      : next
  }
  const current = { ...reference, root: project(reference.root) }
  function text(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'page_text.layout_' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-text-layout-dialog'
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-page-text-layout-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const back = doc.createElement('button')
  back.type = 'button'
  header.append(title, back)
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-page-text-layout-scroll'
  const surface = doc.createElement('div')
  scroll.append(surface)
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.className = 'sigil-page-text-primary'
  footer.append(status, apply)
  dialog.append(style, header, scroll, footer)
  mount.append(dialog)
  let preview: ReturnType<typeof openPageChangePreview>
  try {
    dialog.showModal()
    preview = openPageChangePreview({
      mount: surface,
      reference,
      current,
      context: options.context,
      initialViewport: options.previous?.viewport,
      initialTarget: options.previous?.target,
      linkedScroll: options.previous?.linkedScroll ?? true,
      keepFocusInView: true,
      layers,
      describePath: ({ node }) => options.describe(node.id) ?? node.name ?? node.id,
      i18n,
      text,
    })
  } catch (error) {
    dialog.remove()
    throw error
  }
  let closed = false
  function refresh() {
    const available = options.isCurrent()
    apply.disabled = !available
    status.hidden = available
    status.textContent = available ? '' : text('stale')
  }
  function translate() {
    title.textContent = text('title')
    back.textContent = text('back')
    apply.textContent = options.applyLabel()
    preview.translate()
    refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    const visit = {
      viewport: preview.readViewport(),
      target: preview.getTarget(),
      linkedScroll: preview.isScrollLinked(),
    }
    stopLocale()
    preview.destroy()
    dialog.close()
    dialog.remove()
    options.onClose(visit, restoreFocus)
  }
  back.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  apply.addEventListener('click', () => {
    if (!options.isCurrent()) return refresh()
    close(false)
    options.onApply()
  })
  translate()
  back.focus({ preventScroll: true })
  return { close, refresh }
}
