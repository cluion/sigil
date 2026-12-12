import { createId, type AssetItem, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { ColorPins } from './color-pins.js'
import { uiText } from './i18n.js'
import { createMediaImagePalette, mediaImagePaletteStyles } from './media-image-palette.js'
import {
  formatMediaFileSize,
  mediaFileSize,
  mediaFormatName,
  mediaFrameCoverage,
  mediaFrameCoverageLabel,
  type MediaCandidateState,
  type MediaPreviewResult,
} from './media-results.js'
import { createMediaUsageList } from './media-usage-list.js'
import {
  galleryImageFilename,
  wrapPageImageLocation,
  type PageImage,
  type PreparePageImageLocation,
} from './page-images.js'
import {
  openImageSourceReview,
  type PrepareImageSourceReview,
} from './image-source-replacement-dialog.js'

interface MediaPreviewOptions {
  doc: Document
  i18n?: I18n
  colorPins?: ColorPins
  currentUrl?: string
  shortlist?: {
    items: readonly AssetItem[]
    reference?: AssetItem
    onChoose(index: number): void
    onReferenceChange(item?: AssetItem): void
  }
  getFileSize?(url: string): number | undefined
  preparePageImageLocation?: PreparePageImageLocation
  onEditDescriptions?(item: AssetItem, trigger: HTMLButtonElement): void
  prepareSourceReview?: PrepareImageSourceReview
  pinState?: (item: AssetItem) => boolean | undefined
  onTogglePin?: (item: AssetItem) => void
  candidateState?: (item: AssetItem) => MediaCandidateState | undefined
  onToggleCandidate?: (item: AssetItem) => void
  pickLabel?: () => string | undefined
  onStep(delta: -1 | 1): void
  onBack(): void
  onPick(item: AssetItem): void
}

const captions = {
  back: ['返回搜尋結果', 'Back to results'],
  previous: ['上一張', 'Previous image'],
  next: ['下一張', 'Next image'],
  position: ['第 {n} 張，共 {total} 張', 'Image {n} of {total}'],
  shortlist_position: ['候選 {n}／{total}', 'Shortlist {n} of {total}'],
  shortlist_images: ['候選圖片', 'Shortlisted images'],
  shortlist_reference: ['比較基準', 'Comparison reference'],
  shortlist_no_reference: ['未設定基準', 'No reference'],
  shortlist_comparing: ['基準', 'Reference'],
  compare: ['與使用中的圖片比較', 'Compare with current image'],
  set_reference: ['設為比較基準', 'Set as comparison reference'],
  pin_image: ['釘選圖片', 'Pin image'],
  add_candidate: ['加入候選清單', 'Add to shortlist'],
  remove_candidate: ['移出候選清單', 'Remove from shortlist'],
  candidate_limit: ['候選清單已滿', 'Shortlist is full'],
  clear_reference: ['清除比較基準', 'Clear comparison reference'],
  clear_reference_short: ['清除基準', 'Clear reference'],
  reference_photo: ['比較基準 · {name}', 'Comparison reference · {name}'],
  compare_reference: ['與基準圖片比較', 'Compare with reference image'],
  compare_reference_short: ['比較基準圖', 'Compare reference'],
  current_photo: ['使用中的圖片', 'Current image'],
  candidate_photo: ['正在檢視的圖片', 'Preview image'],
  reference_size: ['基準圖', 'Reference image'],
  file_size_compare: ['原圖檔案大小比較', 'Original file size comparison'],
  file_size_unknown: ['大小未知', 'Size unknown'],
  actual_size: ['原始大小', 'Actual size'],
  fit: ['符合視窗', 'Fit to view'],
  zoom: ['預覽倍率', 'Preview zoom'],
  sync_pan: ['同步平移', 'Sync panning'],
  flip_comparison: ['同位置切換', 'Flip view'],
  show_reference: ['顯示基準圖', 'Show reference'],
  show_current: ['顯示現用圖', 'Show current'],
  show_candidate: ['顯示候選圖', 'Show candidate'],
  use_image: ['使用這張圖片', 'Use image'],
  loading_image: ['正在載入圖片…', 'Loading image…'],
  original_failed: ['無法載入原圖。', 'Could not load the full image.'],
  retry_image: ['重新載入原圖', 'Retry full image'],
  page_uses: ['本頁使用 {count} 次', 'Uses on this page: {count}'],
  view_usage: ['查看 {count} 個使用位置', 'View {count} image locations'],
  view_one_usage: ['查看 1 個使用位置', 'View 1 image location'],
  back_to_photo: ['返回大圖', 'Back to image'],
  edit_usage_descriptions: ['編輯各處圖片描述', 'Edit descriptions for this asset'],
  replace_matching: ['批次替換相同圖源', 'Replace matching image sources'],
  review_replacement_crop: ['核對換圖裁切', 'Review replacement crop'],
  review_replacement_layout: ['預覽換圖後的版面', 'Preview replacement layout'],
  rejected_url: [
    '此網站無法儲存這個圖片網址，請更換網址。',
    'This site cannot save that image URL. Use a different address.',
  ],
} as const

const zoomChoices = ['fit', 0.5, 1, 1.5, 2, 3] as const
type PhotoZoom = (typeof zoomChoices)[number]
type Comparison = 'current' | 'reference'
function imageReference(item: AssetItem, filename?: string) {
  const label = item.name || filename || item.id
  const name = filename && filename !== label ? label + ' · ' + filename : label
  return { url: item.url, name, fileSize: mediaFileSize(item) }
}
interface PhotoCenter {
  x: number
  y: number
}
const imageCenter: PhotoCenter = { x: 0.5, y: 0.5 }
const fraction = (value: number) => Math.max(0, Math.min(1, value))

export const mediaPreviewStyles = `
.sigil-media-preview {--mp-fg:var(--sigil-color-text,#172033);--mp-muted:var(--sigil-color-muted,#475569);--mp-edge:var(--sigil-color-border-strong,#94a3b8);--mp-rule:var(--sigil-color-border,#d3dae6);--mp-paper:var(--sigil-color-surface,#fff);--mp-well:var(--sigil-color-surface-2,#f1f4f8);--mp-accent:var(--sigil-color-accent,#4f46e5);--mp-on:#fff;display:grid;gap:10px;min-width:0;color:var(--mp-fg);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-theme-dark .sigil-media-preview {--mp-fg:var(--sigil-color-text,#f1f5f9);--mp-muted:var(--sigil-color-muted,#cbd5e1);--mp-edge:var(--sigil-color-border-strong,#64748b);--mp-rule:var(--sigil-color-border,#475569);--mp-paper:var(--sigil-color-surface,#1e293b);--mp-well:var(--sigil-color-surface-2,#111827);--mp-accent:var(--sigil-color-accent,#a5b4fc);--mp-on:#101827;}
.sigil-media-preview[hidden],.sigil-media-preview [hidden] {display:none;}
.sigil-media-preview header,.sigil-media-preview footer {display:flex;flex-wrap:wrap;align-items:center;gap:6px;}
.sigil-media-preview header {justify-content:space-between;}
.sigil-media-preview .sigil-media-preview-paging {display:flex;align-items:center;gap:4px;}
.sigil-media-preview button {box-sizing:border-box;min-block-size:44px;min-inline-size:44px;max-inline-size:100%;padding:6px 10px;border:1px solid var(--mp-edge);border-radius:6px;background:var(--mp-paper);color:var(--mp-fg);font:inherit;cursor:pointer;}
.sigil-media-preview button:disabled {opacity:.55;cursor:default;}
.sigil-media-preview :is(button,[tabindex]):focus-visible {outline:2px solid var(--sigil-color-focus,var(--mp-accent));outline-offset:-2px;}
.sigil-media-preview :is([data-media-preview-action=next],[data-media-preview-action=previous]) {padding:2px;font-size:1.65rem;line-height:1;}
.sigil-media-preview h4,.sigil-media-preview figure,.sigil-media-preview p {margin:0;}
.sigil-media-preview h4 {font-size:1rem;overflow-wrap:anywhere;}
.sigil-media-preview-overview {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-media-preview-overview > div {flex:1 1 10rem;min-width:0;}
.sigil-media-preview-reference {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-media-preview-reference p {flex:1 1 10rem;min-width:0;overflow-wrap:anywhere;color:var(--mp-muted);}
.sigil-media-shortlist-tools {display:grid;gap:8px;min-width:0;}
.sigil-media-shortlist-items {display:grid;grid-auto-flow:column;grid-auto-columns:minmax(80px,100px);justify-content:start;gap:6px;overflow-x:auto;overscroll-behavior-x:contain;padding-block-end:3px;}
.sigil-media-shortlist-items button {position:relative;display:grid;gap:3px;min-width:0;padding:4px;text-align:start;font-size:.875em;}
.sigil-media-shortlist-items button[aria-current=true] {border-color:var(--mp-accent);background:var(--sigil-color-accent-soft,var(--mp-well));}
.sigil-media-shortlist-items button:focus-visible {outline-offset:-3px;}
.sigil-media-shortlist-items img {display:block;inline-size:100%;block-size:42px;object-fit:cover;border-radius:3px;background:var(--mp-well);}
.sigil-media-shortlist-name {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-media-shortlist-badge {position:absolute;inset-block-start:6px;inset-inline-start:6px;max-inline-size:calc(100% - 12px);padding:1px 4px;border-radius:3px;background:var(--mp-paper);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-media-shortlist-reference:not([hidden]) {display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-media-shortlist-reference select {max-inline-size:100%;min-width:0;min-block-size:44px;padding:5px 8px;border:1px solid var(--mp-edge);border-radius:6px;background:var(--mp-paper);color:var(--mp-fg);font:inherit;font-size:16px;}
.sigil-media-shortlist-reference select:focus-visible {outline:2px solid var(--mp-accent);outline-offset:1px;}
.sigil-media-preview-zoom,.sigil-media-preview-layout {display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;}
.sigil-media-preview-layout [role=status] {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);}
.sigil-media-preview-zoom label:not([hidden]) {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-media-preview-zoom select {box-sizing:border-box;min-height:44px;padding:5px 9px;
  border:1px solid var(--mp-edge);border-radius:6px;background:var(--mp-paper);color:var(--mp-fg);
  font:inherit;font-size:16px;}
.sigil-media-preview-zoom select:focus-visible {outline:2px solid var(--mp-accent);outline-offset:1px;}
.sigil-media-usage {display:grid;gap:8px;min-width:0;}
.sigil-media-usage :is(input,select) {box-sizing:border-box;min-height:44px;width:100%;padding:6px 10px;border:1px solid var(--mp-edge);
  border-radius:6px;background:var(--mp-paper);color:var(--mp-fg);font:inherit;font-size:max(1em,16px);}
.sigil-media-usage input::placeholder {color:var(--mp-muted);opacity:1;}
.sigil-media-usage-device:not([hidden]) {display:grid;gap:4px;min-inline-size:0;}
.sigil-media-usage [role=status] {color:var(--mp-muted);font-variant-numeric:tabular-nums;}
.sigil-media-usage ol {list-style:none;padding:0;margin:0;max-block-size:min(48dvh,360px);overflow:auto;
  overscroll-behavior:contain;border:1px solid var(--mp-rule);border-radius:6px;background:var(--mp-paper);}
.sigil-media-usage li {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,auto);align-items:baseline;gap:2px 8px;padding:8px 10px;overflow-wrap:anywhere;}
.sigil-media-usage li + li {border-block-start:1px solid var(--mp-rule);}
.sigil-media-usage li p {grid-column:1/-1;color:var(--mp-muted);}
.sigil-media-location-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-media-usage li .sigil-media-location-actions {grid-column:1/-1;margin-block-start:5px;}
.sigil-media-replacement-options {min-inline-size:0;}
.sigil-media-replacement-options summary {box-sizing:border-box;min-block-size:44px;align-content:center;padding:4px 8px;cursor:pointer;}
.sigil-media-replacement-options summary:focus-visible {outline:2px solid var(--mp-focus,#6366f1);outline-offset:1px;}
.sigil-media-location-preview:not([hidden]) {display:grid;min-inline-size:0;gap:8px;}
.sigil-media-location-preview [aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-media-location-heading {font-weight:600;overflow-wrap:anywhere;}
.sigil-media-location-detail {color:var(--mp-muted);font-variant-numeric:tabular-nums;}
.sigil-media-location-frame {min-inline-size:0;--sigil-block-preview-height:clamp(145px,42dvh,430px);}
.sigil-media-preview:has(.sigil-media-location-preview:not([hidden])) > header,
.sigil-media-preview:has(.sigil-media-location-preview:not([hidden])) :is([data-media-preview-action=usage],[data-media-preview-action=edit-descriptions]) {display:none;}
.sigil-media-usage-variant {max-inline-size:11em;color:var(--mp-muted);font-size:.875em;text-align:end;}
.sigil-media-usage-pages {display:flex;justify-content:flex-end;gap:8px;}
.sigil-media-preview-info,.sigil-media-preview-count,.sigil-media-preview figcaption {color:var(--mp-muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
.sigil-media-preview-file-sizes:not([hidden]) {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:0;}
.sigil-media-preview-file-sizes > div {border:1px solid var(--mp-edge);border-radius:6px;padding:5px 8px;}
.sigil-media-preview-file-sizes dt {color:var(--mp-muted);overflow-wrap:anywhere;}
.sigil-media-preview-file-sizes dd {margin:0;font-weight:650;font-variant-numeric:tabular-nums;}
.sigil-media-preview-photos {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;}
.sigil-media-preview[data-comparing] .sigil-media-preview-photos {grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-media-preview figure {display:grid;align-content:start;gap:4px;min-width:0;}
.sigil-media-preview .sigil-media-preview-stage {position:relative;display:block;height:clamp(100px,36dvh,330px);overflow:hidden;background:var(--mp-well);border:1px solid var(--mp-rule);border-radius:6px;box-sizing:border-box;}
.sigil-media-preview .sigil-media-preview-feedback:not([hidden]) {position:absolute;inset:0;display:grid;align-content:center;justify-items:center;gap:6px;text-align:center;padding:6px;}
.sigil-media-preview-image {display:grid;grid-template:minmax(0,1fr) / minmax(0,1fr);place-items:center;width:100%;height:100%;}
.sigil-media-preview-image img {display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;}
.sigil-media-preview [data-media-zoomed] {direction:ltr;overflow:auto;overscroll-behavior:contain;}
.sigil-media-preview [data-media-zoomed] .sigil-media-preview-image {
  width:max(100%,var(--mp-image-width));height:max(100%,var(--mp-image-height));
}
.sigil-media-preview [data-media-zoomed] img {width:var(--mp-image-width);height:var(--mp-image-height);max-width:none;max-height:none;}
.sigil-media-preview figcaption {display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;}
.sigil-media-preview figcaption strong {color:var(--mp-fg);}
.sigil-media-preview footer {justify-content:flex-end;}
.sigil-media-shortlist-actions,.sigil-media-shortlist-pick {display:contents;}
.sigil-media-preview button[aria-pressed=true] {border-color:var(--mp-accent);background:var(--sigil-color-accent-soft,var(--mp-well));}
.sigil-media-preview button[data-media-preview-action=pick] {margin-inline-start:auto;color:var(--mp-on);background:var(--mp-accent);border-color:transparent;font-weight:650;}
@media(max-width:480px) {
  .sigil-media-preview header {gap:4px;}
  .sigil-media-preview button[data-media-preview-action=back] {padding-inline:6px;}
  .sigil-media-preview .sigil-media-preview-paging {gap:2px;}
  .sigil-media-preview[data-comparing] .sigil-media-preview-photos {grid-template-columns:minmax(0,1fr);}
  .sigil-media-preview[data-comparing] .sigil-media-preview-stage {height:clamp(88px,21dvh,165px);}
  .sigil-media-preview[data-comparing] .sigil-media-preview-zoom label {flex:1 1 8rem;flex-wrap:nowrap;}
  .sigil-media-preview[data-comparing] .sigil-media-preview-zoom select {flex:1;min-inline-size:0;}
  .sigil-media-preview[data-comparing] footer {display:grid;grid-template-columns:minmax(0,1fr) auto;}
  .sigil-media-preview[data-shortlist] footer {display:contents;}
  .sigil-media-shortlist-actions:has(button:not([hidden])) {display:flex;flex-wrap:wrap;gap:6px;}
  .sigil-media-shortlist-pick {
    display:flex;justify-content:flex-end;padding-block:6px;
    border-block-start:1px solid var(--mp-rule);background:var(--mp-paper);
  }
  .sigil-media-shortlist-pick:not(:has(button[inert])) {
    position:sticky;inset-block-end:0;z-index:1;
  }
}
.sigil-media-preview[data-comparison-flip] .sigil-media-preview-photos {grid-template-columns:minmax(0,1fr);}
.sigil-media-preview[data-comparison-flip] .sigil-media-preview-photos > figure {grid-area:1/1;}
.sigil-media-preview[data-comparison-flip] :is(figure,button)[inert] {visibility:hidden;pointer-events:none;}
.sigil-media-preview[data-comparison-flip] .sigil-media-preview-stage {height:clamp(100px,36dvh,330px);}
`

export function createMediaPreview(opts: MediaPreviewOptions) {
  const { doc, shortlist: shortlisted } = opts
  const events = new AbortController()
  const { signal } = events
  let result: MediaPreviewResult | undefined
  let compare: Comparison | undefined
  let flipLayout = false
  let showBaseline = false
  let reference = shortlisted?.reference && imageReference(shortlisted.reference)
  let zoom: PhotoZoom = 'fit'
  let syncPan = true
  let panSource: 'candidate' | 'current' = 'candidate'
  let rejected = false
  let openedInUsage = false
  let sourceReview: ReturnType<typeof openImageSourceReview> | undefined
  const t = (key: keyof typeof captions) => {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'media.' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const el = doc.createElement('section')
  el.className = 'sigil-media-preview'
  el.dataset.mediaPreview = ''
  el.toggleAttribute('data-shortlist', !!shortlisted)
  el.hidden = true
  const style = doc.createElement('style')
  const palette = opts.colorPins && createMediaImagePalette(doc, opts.i18n, opts.colorPins)
  style.textContent = mediaPreviewStyles + (palette ? mediaImagePaletteStyles : '')
  function button(action: string, click: () => void) {
    const b = doc.createElement('button')
    b.type = 'button'
    b.dataset.mediaPreviewAction = action
    b.addEventListener(
      'click',
      () => {
        if (result) click()
      },
      { signal },
    )
    return b
  }
  const head = doc.createElement('header')
  const back = button('back', opts.onBack)
  const paging = doc.createElement('div')
  paging.className = 'sigil-media-preview-paging'
  const previous = button('previous', () => step(-1))
  const next = button('next', () => step(1))
  previous.textContent = '‹'
  next.textContent = '›'
  const count = doc.createElement('span')
  count.className = 'sigil-media-preview-count'
  paging.append(previous, count, next)
  head.append(back, paging)
  const shortlistTools = doc.createElement('div')
  shortlistTools.className = 'sigil-media-shortlist-tools'
  shortlistTools.hidden = true
  const shortlistItems = doc.createElement('div')
  shortlistItems.className = 'sigil-media-shortlist-items'
  shortlistItems.setAttribute('role', 'group')
  const referenceField = doc.createElement('label')
  referenceField.className = 'sigil-media-shortlist-reference'
  const referenceLabel = doc.createElement('span')
  const referenceSelect = doc.createElement('select')
  const noReference = doc.createElement('option')
  noReference.value = ''
  referenceSelect.append(noReference)
  referenceField.append(referenceLabel, referenceSelect)
  shortlistTools.append(shortlistItems, referenceField)
  const shortlistNames =
    shortlisted?.items.map((item) => item.name || galleryImageFilename(item.url) || item.id) ?? []
  const shortlistButtons =
    shortlisted?.items.map((item, index) => {
      const name = shortlistNames[index]!
      const title =
        shortlistNames.indexOf(name) === shortlistNames.lastIndexOf(name)
          ? name
          : `${name} (${index + 1})`
      const tile = button('shortlist-image', () => {
        if (result?.index !== index) shortlisted.onChoose(index)
      })
      tile.title = title
      tile.setAttribute('aria-label', title)
      const thumb = doc.createElement('img')
      thumb.src = item.thumbUrl ?? item.url
      thumb.alt = ''
      thumb.loading = 'lazy'
      const label = doc.createElement('span')
      label.className = 'sigil-media-shortlist-name'
      label.textContent = name
      const badge = doc.createElement('span')
      badge.className = 'sigil-media-shortlist-badge'
      badge.setAttribute('aria-hidden', 'true')
      badge.hidden = true
      tile.append(thumb, label, badge)
      const choice = doc.createElement('option')
      choice.textContent = title
      choice.value = String(index)
      referenceSelect.append(choice)
      shortlistItems.append(tile)
      return { tile, badge, url: item.url }
    }) ?? []
  referenceSelect.addEventListener(
    'change',
    () => {
      if (!shortlisted || !result) return
      if (!referenceSelect.value) {
        clearReference()
        shortlisted.onReferenceChange()
        return
      }
      const index = Number(referenceSelect.value)
      const source = shortlisted.items[index]
      if (!source) return
      const previousReference = reference?.url
      reference = imageReference(source)
      shortlisted.onReferenceChange(source)
      setComparison('reference')
      if (source.url === result.item.url) {
        const previousIndex = shortlisted.items.findIndex(({ url }) => url === previousReference)
        const counterpart =
          previousIndex >= 0 && previousIndex !== index
            ? previousIndex
            : shortlisted.items.findIndex(({ url }) => url !== source.url)
        if (counterpart >= 0) shortlisted.onChoose(counterpart)
      }
    },
    { signal },
  )
  const summary = doc.createElement('div')
  summary.setAttribute('aria-live', 'polite')
  summary.setAttribute('aria-atomic', 'true')
  const name = doc.createElement('h4')
  const info = doc.createElement('p')
  info.className = 'sigil-media-preview-info'
  summary.append(name, info)
  const usage = createMediaUsageList(doc, opts.i18n, signal, (location, device) => {
    if (!result) return
    const { item, filename } = result
    const destination = opts.preparePageImageLocation?.(location, item.url, device)
    if (destination)
      return wrapPageImageLocation(destination, (open, point) =>
        open(point && { ...point, name: item.name || filename }),
      )
  })
  const usageButton = button('usage', () => {
    showUsage(usage.el.hidden)
    usageButton.focus({ preventScroll: true })
  })
  usageButton.setAttribute('aria-controls', usage.el.id)
  const editDescriptions = button('edit-descriptions', () => {
    if (result && !editDescriptions.hidden)
      opts.onEditDescriptions?.(
        { ...result.item, name: result.item.name || result.filename || result.item.id },
        editDescriptions,
      )
  })
  editDescriptions.setAttribute('aria-haspopup', 'dialog')
  const overview = doc.createElement('div')
  overview.className = 'sigil-media-preview-overview'
  const pin = button('pin', () => {
    if (result && !pin.hidden) opts.onTogglePin?.(result.item)
  })
  const shortlist = button('shortlist', () => {
    if (!result || shortlist.hidden || shortlist.disabled || shortlist.inert) return
    opts.onToggleCandidate?.(result.item)
    refreshLocale()
  })
  const setReference = button('set-reference', () => {
    if (!result || !candidate.ready || reference) return
    reference = imageReference(result.item, result.filename)
    setComparison('reference')
    clearReferenceButton.focus({ preventScroll: true })
  })
  overview.append(summary, usageButton, editDescriptions, setReference, pin, shortlist)
  const referenceTools = doc.createElement('div')
  referenceTools.className = 'sigil-media-preview-reference'
  const referenceName = doc.createElement('p')
  referenceName.setAttribute('role', 'status')
  const compareReference = button('compare-reference', () =>
    setComparison(compare === 'reference' ? undefined : 'reference'),
  )
  const clearReferenceButton = button('clear-reference', () => {
    clearReference()
    ;(setReference.disabled ? back : setReference).focus({ preventScroll: true })
  })
  referenceTools.append(referenceName, compareReference, clearReferenceButton)
  const fileSizes = doc.createElement('dl')
  fileSizes.className = 'sigil-media-preview-file-sizes'
  fileSizes.hidden = true
  fileSizes.setAttribute('aria-live', 'polite')
  fileSizes.setAttribute('aria-atomic', 'true')
  function addFileSize() {
    const row = doc.createElement('div')
    const label = doc.createElement('dt')
    const value = doc.createElement('dd')
    row.append(label, value)
    fileSizes.append(row)
    return { label, value }
  }
  const baselineSize = addFileSize()
  const candidateSize = addFileSize()
  const photos = doc.createElement('div')
  photos.className = 'sigil-media-preview-photos'
  photos.id = 'sigil-media-photos-' + createId()
  function photo(kind: 'candidate' | 'current') {
    const figure = doc.createElement('figure')
    figure.dataset.mediaPreviewPhoto = kind
    const stage = doc.createElement('div')
    stage.className = 'sigil-media-preview-stage'
    const imageBox = doc.createElement('div')
    imageBox.className = 'sigil-media-preview-image'
    const caption = doc.createElement('figcaption')
    const label = doc.createElement('strong')
    const status = doc.createElement('span')
    const feedback = doc.createElement('div')
    feedback.className = 'sigil-media-preview-feedback'
    const message = doc.createElement('span')
    message.setAttribute('role', 'status')
    const retry = button('retry', () => {
      if (!url) return
      back.focus({ preventScroll: true })
      load(url, description)
    })
    feedback.append(message, retry)
    stage.append(imageBox, feedback)
    caption.append(label, status)
    if (kind === 'candidate' && palette) {
      stage.append(palette.pointSurface)
      caption.append(palette.pointHint)
    }
    figure.append(stage, caption)
    let url: string | undefined
    let description = ''
    let state: 'loading' | 'failed' | 'ready' = 'loading'
    let active: HTMLImageElement | undefined
    function clear() {
      if (active) {
        active.onload = active.onerror = null
        active.removeAttribute('src')
        active.remove()
      }
      active = undefined
      url = undefined
      state = 'loading'
      description = ''
      stage.scrollLeft = stage.scrollTop = 0
    }
    function load(src: string, alt: string) {
      clear()
      url = src
      description = alt
      const img = doc.createElement('img')
      img.alt = alt
      img.draggable = false
      active = img
      function finish(loaded: boolean) {
        if (active !== img || !result || signal.aborted) return
        img.onload = img.onerror = null
        state = loaded && img.naturalWidth > 0 && img.naturalHeight > 0 ? 'ready' : 'failed'
        if (state === 'failed') img.remove()
        refreshLocale()
        if (state === 'ready' && zoom !== 'fit') {
          const target = kind === 'current' ? current : candidate
          const other = kind === 'current' ? candidate : current
          moveTo(
            target,
            syncPan && other.ready && !other.figure.hidden ? other.center() : imageCenter,
          )
        }
      }
      img.onload = () => finish(true)
      img.onerror = () => finish(false)
      imageBox.append(img)
      if (src) img.src = src
      else finish(false)
      refreshLocale()
    }
    function update(comparing: boolean) {
      label.textContent = kind === 'candidate' ? t('candidate_photo') : comparisonCaption()
      if (active && kind === 'current') active.alt = label.textContent
      label.hidden = !comparing
      const size = state === 'ready' &&
        active && { width: active.naturalWidth, height: active.naturalHeight }
      status.textContent = size ? `${size.width} × ${size.height} px` : ''
      if (size && result?.frame) {
        const coverage = mediaFrameCoverage(size, result.frame)
        if (coverage !== undefined)
          status.textContent += ' · ' + mediaFrameCoverageLabel(opts.i18n, coverage)
      }
      feedback.hidden = state === 'ready'
      message.textContent = feedback.hidden
        ? ''
        : t(state === 'failed' ? 'original_failed' : 'loading_image')
      retry.textContent = t('retry_image')
      retry.hidden = state !== 'failed'
      stage.setAttribute('aria-busy', String(state === 'loading'))
      const zoomed = zoom !== 'fit' && state === 'ready' && !!active
      stage.toggleAttribute('data-media-zoomed', zoomed)
      if (zoom !== 'fit' && active && zoomed) {
        stage.style.setProperty('--mp-image-width', active.naturalWidth * zoom + 'px')
        stage.style.setProperty('--mp-image-height', active.naturalHeight * zoom + 'px')
        stage.tabIndex = 0
        stage.setAttribute('role', 'region')
        stage.setAttribute('aria-label', label.textContent)
      } else {
        stage.removeAttribute('tabindex')
        stage.removeAttribute('role')
        stage.removeAttribute('aria-label')
      }
    }
    return {
      figure,
      stage,
      clear,
      load,
      update,
      center(): PhotoCenter {
        if (zoom === 'fit' || !active?.offsetWidth || !active.offsetHeight) return imageCenter
        return {
          x: fraction(
            (stage.scrollLeft + stage.clientWidth / 2 - active.offsetLeft) / active.offsetWidth,
          ),
          y: fraction(
            (stage.scrollTop + stage.clientHeight / 2 - active.offsetTop) / active.offsetHeight,
          ),
        }
      },
      panTo(center: PhotoCenter) {
        if (zoom === 'fit' || !active || state !== 'ready') return
        stage.scrollLeft = active.offsetLeft + active.offsetWidth * center.x - stage.clientWidth / 2
        stage.scrollTop = active.offsetTop + active.offsetHeight * center.y - stage.clientHeight / 2
      },
      get url() {
        return url
      },
      get ready() {
        return state === 'ready'
      },
      get loadedImage() {
        return state === 'ready' ? active : undefined
      },
    }
  }
  const current = photo('current')
  const candidate = photo('candidate')
  const programmatic = new WeakMap<HTMLElement, { left: number; top: number }>()
  photos.append(current.figure, candidate.figure)
  const zoomTools = doc.createElement('div')
  zoomTools.className = 'sigil-media-preview-zoom'
  const zoomField = doc.createElement('label')
  const zoomCaption = doc.createElement('span')
  const zoomSelect = doc.createElement('select')
  const zoomOptions = zoomChoices.map((scale) => {
    const option = doc.createElement('option')
    option.value = String(scale)
    zoomSelect.append(option)
    return { scale, option }
  })
  zoomField.append(zoomCaption, zoomSelect)
  zoomSelect.addEventListener(
    'change',
    () => {
      const scale = zoomChoices.find((value) => String(value) === zoomSelect.value)
      if (scale !== undefined && result && !zoomTools.hidden) setZoom(scale)
    },
    { signal },
  )
  const sync = button('sync-pan', () => {
    syncPan = !syncPan
    if (syncPan) {
      const source = panSource === 'current' ? current : candidate
      moveTo(source === current ? candidate : current, source.center())
    }
    refreshLocale()
  })
  const layout = doc.createElement('div')
  layout.className = 'sigil-media-preview-layout'
  const flip = button('flip-comparison', toggleFlipLayout)
  const swap = button('swap-photo', () => {
    if (swap.hidden || layout.hidden) return
    const outgoing = showBaseline ? current : candidate
    const focused = doc.activeElement
    if (
      outgoing.figure.contains(focused) ||
      focused === pick ||
      focused === crop ||
      focused === batch ||
      focused === setReference
    )
      swap.focus({ preventScroll: true })
    showBaseline = !showBaseline
    refreshLocale()
  })
  flip.setAttribute('aria-controls', photos.id)
  swap.setAttribute('aria-controls', photos.id)
  const visiblePhoto = doc.createElement('span')
  visiblePhoto.setAttribute('role', 'status')
  layout.append(flip, swap, visiblePhoto)
  zoomTools.append(zoomField, layout, sync)
  const footer = doc.createElement('footer')
  const comparison = button('compare', () =>
    setComparison(compare === 'current' ? undefined : 'current'),
  )
  const pick = button('pick', () => {
    if (result && candidate.ready && !candidate.figure.inert && !rejected) opts.onPick(result.item)
  })
  function openReview(trigger: HTMLButtonElement, scope?: 'current') {
    if (!result || !candidate.ready || candidate.figure.inert || rejected) return
    const review = opts.prepareSourceReview?.(result.item, scope, candidate.loadedImage)
    if (!review || (scope === 'current' && !review.singleFrame && !review.singleLayout)) return
    sourceReview?.close()
    sourceReview = openImageSourceReview({
      trigger,
      i18n: opts.i18n,
      replacement: result.item,
      review,
    })
  }
  const crop = button('review-replacement-crop', () => openReview(crop, 'current'))
  const batch = button('replace-matching', () => openReview(batch))
  crop.setAttribute('aria-haspopup', 'dialog')
  batch.setAttribute('aria-haspopup', 'dialog')
  const issue = doc.createElement('p')
  issue.setAttribute('role', 'alert')
  if (shortlisted) {
    const actions = doc.createElement('div')
    actions.className = 'sigil-media-shortlist-actions'
    actions.append(comparison, crop, batch)
    const choose = doc.createElement('div')
    choose.className = 'sigil-media-shortlist-pick'
    choose.append(pick)
    footer.append(actions, choose)
  } else footer.append(comparison, crop, batch, pick)
  el.append(style, head, shortlistTools, overview, referenceTools, fileSizes, zoomTools, photos)
  if (palette) el.append(palette.element)
  el.append(usage.el, issue, footer)

  function referenceCaption() {
    const name = reference?.name
    return name === undefined ? '' : t('reference_photo').replace('{name}', () => name)
  }
  function comparisonCaption() {
    return compare === 'reference' ? referenceCaption() : t('current_photo')
  }
  function clearReference() {
    reference = undefined
    if (compare === 'reference') setComparison(undefined)
    else refreshLocale()
  }
  function setComparison(mode: Comparison | undefined) {
    const center = candidate.center()
    compare = mode
    showBaseline = false
    refreshComparison()
    panSource = 'candidate'
    moveTo(candidate, center)
  }

  function moveTo(photo: typeof candidate, center: PhotoCenter) {
    const { stage } = photo
    const { scrollLeft, scrollTop } = stage
    photo.panTo(center)
    if (stage.scrollLeft !== scrollLeft || stage.scrollTop !== scrollTop)
      programmatic.set(stage, { left: stage.scrollLeft, top: stage.scrollTop })
  }

  function toggleFlipLayout() {
    if (layout.hidden) return
    const candidateCenter = candidate.center()
    const currentCenter = current.center()
    const shared = panSource === 'current' ? currentCenter : candidateCenter
    if (doc.activeElement === swap) flip.focus({ preventScroll: true })
    flipLayout = !flipLayout
    showBaseline = false
    refreshLocale()
    moveTo(candidate, syncPan ? shared : candidateCenter)
    moveTo(current, syncPan ? shared : currentCenter)
  }

  function setZoom(scale: PhotoZoom) {
    if (zoom === scale) return
    const candidateCenter = candidate.center()
    const currentCenter = current.center()
    const shared =
      panSource === 'current' && !current.figure.hidden ? currentCenter : candidateCenter
    zoom = scale
    refreshLocale()
    if (!current.figure.hidden && syncPan) {
      moveTo(current, shared)
      moveTo(candidate, shared)
    } else {
      moveTo(current, currentCenter)
      moveTo(candidate, candidateCenter)
    }
  }

  for (const [kind, source, target] of [
    ['candidate', candidate, current],
    ['current', current, candidate],
  ] as const) {
    const { stage } = source
    stage.addEventListener(
      'scroll',
      () => {
        const expected = programmatic.get(stage)
        programmatic.delete(stage)
        if (expected?.left === stage.scrollLeft && expected.top === stage.scrollTop) return
        if (zoom === 'fit' || !result || !usage.el.hidden || !source.ready || source.figure.hidden)
          return
        panSource = kind
        if (syncPan && target.ready && !target.figure.hidden) {
          const center = source.center()
          const retained = target.center()
          moveTo(target, {
            x: stage.scrollWidth > stage.clientWidth ? center.x : retained.x,
            y: stage.scrollHeight > stage.clientHeight ? center.y : retained.y,
          })
        }
      },
      { passive: true, signal },
    )
  }
  function showUsage(open: boolean) {
    if (!open) {
      openedInUsage = false
      usage.closePreview(false)
    }
    usage.el.hidden = !open
    usage.refresh()
    refreshLocale()
  }
  function refreshComparison() {
    const url = compare === 'reference' ? reference?.url : compare && opts.currentUrl
    const baseline = url && result && result.item.url !== url ? url : undefined
    current.figure.hidden = !baseline
    el.toggleAttribute('data-comparing', !!baseline)
    if (baseline && current.url !== baseline) current.load(baseline, comparisonCaption())
    else if (!baseline && current.url) current.clear()
    refreshLocale()
  }
  function refreshLocale() {
    if (!result || signal.aborted) return
    back.textContent = t('back')
    previous.setAttribute('aria-label', t('previous'))
    next.setAttribute('aria-label', t('next'))
    previous.disabled = result.index === 0
    next.disabled = result.index >= result.total - 1
    const position = t(shortlisted ? 'shortlist_position' : 'position')
      .replace('{n}', String(result.index + 1))
      .replace('{total}', String(result.total))
    count.textContent = shortlisted ? position : result.index + 1 + ' / ' + result.total
    count.setAttribute('aria-label', position)
    name.textContent = result.item.name || result.filename || result.item.id
    const meta = []
    if (result.filename && result.filename !== name.textContent) meta.push(result.filename)
    const format = mediaFormatName(result.format)
    if (format) meta.push(format)
    const hasLocations = !!result.locations?.length
    const showingLocations = !usage.el.hidden
    shortlistTools.hidden = showingLocations || shortlistButtons.length < 2
    if (!shortlistTools.hidden) {
      shortlistItems.setAttribute('aria-label', t('shortlist_images'))
      referenceLabel.textContent = t('shortlist_reference')
      noReference.textContent = t('shortlist_no_reference')
      const activeReference = shortlistButtons.findIndex(({ url }) => url === reference?.url)
      referenceSelect.value = activeReference === -1 ? '' : String(activeReference)
      for (const [index, { tile, badge }] of shortlistButtons.entries()) {
        tile.tabIndex = index === result.index ? 0 : -1
        if (index === result.index) tile.setAttribute('aria-current', 'true')
        else tile.removeAttribute('aria-current')
        badge.hidden = index !== activeReference
        badge.textContent = t('shortlist_comparing')
      }
    }
    const comparing = !current.figure.hidden
    const candidateBytes = mediaFileSize(result.item)
    const baselineBytes =
      comparing && current.url
        ? compare === 'reference'
          ? reference?.fileSize
          : opts.getFileSize?.(current.url)
        : undefined
    fileSizes.hidden =
      showingLocations ||
      !comparing ||
      (candidateBytes === undefined && baselineBytes === undefined)
    if (!fileSizes.hidden) {
      fileSizes.setAttribute('aria-label', t('file_size_compare'))
      for (const [row, caption, bytes] of [
        [baselineSize, compare === 'reference' ? 'reference_size' : 'current_photo', baselineBytes],
        [candidateSize, 'candidate_photo', candidateBytes],
      ] as const) {
        const label = t(caption)
        const value = bytes === undefined ? t('file_size_unknown') : formatMediaFileSize(bytes)
        if (row.label.textContent !== label) row.label.textContent = label
        if (row.value.textContent !== value) row.value.textContent = value
      }
    } else if (candidateBytes !== undefined) meta.push(formatMediaFileSize(candidateBytes))
    const pinned = opts.pinState?.(result.item)
    pin.hidden = showingLocations || pinned === undefined
    pin.textContent = t('pin_image')
    pin.setAttribute('aria-pressed', String(pinned === true))
    if (result.uses !== undefined && !hasLocations)
      meta.push(t('page_uses').replace('{count}', String(result.uses)))
    info.textContent = meta.join(' · ')
    info.hidden = !meta.length
    usageButton.hidden = !hasLocations
    usageButton.setAttribute('aria-expanded', String(showingLocations))
    usageButton.textContent = showingLocations ? t('back_to_photo') : viewUsageLabel(result)
    editDescriptions.hidden = !showingLocations || !hasLocations || !opts.onEditDescriptions
    editDescriptions.textContent = t('edit_usage_descriptions')
    photos.hidden = showingLocations
    const flipping = comparing && flipLayout
    const baselineOnly = flipping && showBaseline
    el.toggleAttribute('data-comparison-flip', flipping)
    current.figure.inert = flipping && !showBaseline
    candidate.figure.inert = baselineOnly
    palette?.sync(
      candidate.loadedImage,
      showingLocations ? 'hidden' : baselineOnly ? 'baseline' : 'candidate',
    )
    layout.hidden = showingLocations || !comparing
    flip.textContent = t('flip_comparison')
    flip.setAttribute('aria-pressed', String(flipping))
    swap.hidden = !flipping
    swap.textContent = t(
      baselineOnly ? 'show_candidate' : compare === 'reference' ? 'show_reference' : 'show_current',
    )
    const visibleCaption =
      flipping && !showingLocations
        ? baselineOnly
          ? comparisonCaption()
          : t('candidate_photo')
        : ''
    if (visiblePhoto.textContent !== visibleCaption) visiblePhoto.textContent = visibleCaption
    candidate.update(comparing)
    if (comparing) current.update(true)
    comparison.textContent = t('compare')
    comparison.hidden = showingLocations || !opts.currentUrl || result.item.url === opts.currentUrl
    comparison.setAttribute('aria-pressed', String(comparing && compare === 'current'))
    setReference.hidden = showingLocations || !!shortlisted || !!reference
    setReference.inert = baselineOnly
    setReference.disabled = !candidate.ready || baselineOnly
    setReference.textContent = t('set_reference')
    const shortlistState = opts.candidateState?.(result.item)
    shortlist.hidden = showingLocations || !shortlistState
    shortlist.inert = baselineOnly
    shortlist.disabled = shortlistState === 'full' || !candidate.ready
    shortlist.textContent = t(
      shortlistState === 'included'
        ? 'remove_candidate'
        : shortlistState === 'full'
          ? 'candidate_limit'
          : 'add_candidate',
    )
    referenceTools.hidden = showingLocations || !reference
    const caption = referenceCaption()
    referenceName.hidden = comparing && compare === 'reference'
    if (referenceName.textContent !== caption) referenceName.textContent = caption
    compareReference.hidden = result.item.url === reference?.url
    compareReference.textContent = t('compare_reference_short')
    compareReference.setAttribute('aria-label', t('compare_reference'))
    compareReference.setAttribute('aria-pressed', String(comparing && compare === 'reference'))
    clearReferenceButton.textContent = t('clear_reference_short')
    clearReferenceButton.setAttribute('aria-label', t('clear_reference'))
    clearReferenceButton.hidden = !!shortlisted
    zoomField.hidden = !candidate.ready && !(comparing && current.ready)
    zoomTools.hidden = showingLocations || (zoomField.hidden && !comparing)
    zoomCaption.textContent = t('zoom')
    for (const { scale, option } of zoomOptions) {
      const label =
        scale === 'fit' ? t('fit') : scale === 1 ? `100% · ${t('actual_size')}` : `${scale * 100}%`
      if (option.textContent !== label) option.textContent = label
    }
    zoomSelect.value = String(zoom)
    sync.hidden = !comparing || zoom === 'fit' || !current.ready || !candidate.ready
    sync.textContent = t('sync_pan')
    sync.setAttribute('aria-pressed', String(syncPan))
    issue.textContent = rejected ? t('rejected_url') : ''
    issue.hidden = !rejected
    pick.inert = baselineOnly
    pick.disabled = !candidate.ready || baselineOnly || rejected
    pick.textContent = opts.pickLabel?.() ?? t('use_image')
    crop.inert = baselineOnly
    const single = opts.prepareSourceReview?.(result.item, 'current', candidate.loadedImage)
    crop.hidden = !single?.singleFrame && !single?.singleLayout
    crop.disabled = pick.disabled
    crop.textContent = t(
      single?.singleLayout ? 'review_replacement_layout' : 'review_replacement_crop',
    )
    batch.inert = baselineOnly
    batch.hidden = !opts.prepareSourceReview?.(result.item)
    batch.disabled = pick.disabled
    batch.textContent = t('replace_matching')
  }
  function viewUsageLabel(entry: MediaPreviewResult) {
    const device = usage.getDevice()
    const locations = entry.locations ?? []
    const count = device
      ? locations.filter(({ displayOn }) => displayOn?.includes(device)).length
      : locations.length
    if (!count) return uiText(opts.i18n, 'media.view_locations', '查看位置')
    return count === 1 ? t('view_one_usage') : t('view_usage').replace('{count}', String(count))
  }
  function step(delta: -1 | 1) {
    if (!result || result.index + delta < 0 || result.index + delta >= result.total) return
    opts.onStep(delta)
  }
  el.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return
      if (!usage.el.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (usage.closePreview()) return
          if (openedInUsage) {
            opts.onBack()
            return
          }
          showUsage(false)
          usageButton.focus({ preventScroll: true })
        }
        return
      }
      if (zoom !== 'fit' && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setZoom('fit')
        zoomSelect.focus({ preventScroll: true })
        return
      }
      if (event.target === zoomSelect || event.target === referenceSelect) return
      const stage =
        event.target === current.stage
          ? current.stage
          : event.target === candidate.stage
            ? candidate.stage
            : undefined
      if (zoom !== 'fit' && stage) {
        const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
        if (horizontal || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          event.stopPropagation()
          const sign = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
          if (horizontal) stage.scrollLeft += sign * Math.max(32, stage.clientWidth / 4)
          else stage.scrollTop += sign * Math.max(32, stage.clientHeight / 4)
        }
        return
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        event.stopPropagation()
        step(event.key === 'ArrowLeft' ? -1 : 1)
      }
    },
    { signal },
  )
  function hide() {
    sourceReview?.close()
    sourceReview = undefined
    result = undefined
    compare = undefined
    showBaseline = false
    visiblePhoto.textContent = ''
    rejected = false
    zoom = 'fit'
    syncPan = true
    panSource = 'candidate'
    usage.set(undefined)
    palette?.reset()
    current.clear()
    candidate.clear()
    el.hidden = true
  }
  return {
    el,
    focus() {
      if (usage.el.hidden) back.focus()
      else usage.focus()
    },
    getReferenceCaption: referenceCaption,
    clearReference,
    updateUsage(item: PageImage | undefined) {
      if (!result) return
      result = { ...result, uses: item?.uses, locations: item?.locations }
      if (item?.locations?.length) {
        usage.update(item.locations)
        refreshLocale()
      } else {
        const restoreFocus = doc.activeElement === editDescriptions
        usage.set(undefined)
        showUsage(false)
        if (restoreFocus) back.focus({ preventScroll: true })
      }
    },
    show(entry: MediaPreviewResult, openUsage = false) {
      if (signal.aborted) return
      const focused = doc.activeElement
      const forward = !result || entry.index >= result.index
      const ownedFocus = !!focused && el.contains(focused)
      if (!result && reference) compare = 'reference'
      if (!result || (!shortlisted && compare !== 'reference')) zoom = 'fit'
      sourceReview?.close()
      sourceReview = undefined
      result = entry
      openedInUsage = openUsage
      showBaseline = false
      rejected = false
      panSource = 'candidate'
      usage.set(entry.locations, entry.usageDevice)
      el.hidden = false
      candidate.load(entry.item.url, entry.item.name || entry.filename || entry.item.id)
      if (openUsage) {
        usage.el.hidden = false
        usage.refresh()
      }
      refreshComparison()
      const tile = shortlistButtons[entry.index]?.tile
      if (tile && !shortlistTools.hidden) {
        const visible = shortlistItems.getBoundingClientRect()
        const bounds = tile.getBoundingClientRect()
        if (bounds.left < visible.left) shortlistItems.scrollLeft -= visible.left - bounds.left
        else if (bounds.right > visible.right)
          shortlistItems.scrollLeft += bounds.right - visible.right
        if (shortlistButtons.some(({ tile: control }) => control === focused))
          tile.focus({ preventScroll: true })
      }
      if (
        ownedFocus &&
        (!focused.isConnected ||
          focused === candidate.stage ||
          focused === current.stage ||
          focused.matches(':disabled') ||
          focused.closest('[hidden]'))
      ) {
        const navigation = forward ? next : previous
        ;(navigation.disabled ? back : navigation).focus({ preventScroll: true })
      }
    },
    hide,
    refreshLocale() {
      refreshLocale()
      usage.refresh()
    },
    reject() {
      if (!result) return
      const returnFocus = doc.activeElement === pick
      rejected = true
      refreshLocale()
      if (returnFocus) back.focus()
    },
    destroy() {
      events.abort()
      palette?.destroy()
      reference = undefined
      hide()
    },
  }
}
