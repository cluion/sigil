import { createId, type I18n } from '@cluion/sigil-core'
import { compactBlockLibraryMedia } from './block-placement-control.js'
import { uiText } from './i18n.js'
import { galleryImageFilename } from './page-images.js'
import { contentSearchExcerpt, highlightSearchText, normalizeSearchText } from './search-excerpt.js'
import type { TemplateCardSummary } from './template-card-summary.js'
import { templateCategoryFilterStyles } from './template-category-filter.js'
import type { createGalleryPhotos } from './template-gallery-photos.js'

export const galleryStyles = `
${templateCategoryFilterStyles}
.sigil-gallery-controls:not([hidden]) {
  display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 8px;margin-block-end:4px;
}
.sigil-gallery-controls > label:not([hidden]) {grid-column:1/-1;grid-template-columns:subgrid;}
@media ${compactBlockLibraryMedia} {
  .sigil-gallery-controls:not([hidden]) {grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);}
  .sigil-gallery-controls > label:not([hidden]) {grid-column:auto;grid-template-columns:minmax(0,1fr);}
  .sigil-gallery-controls > label > span {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);}
}
.sigil-blocks-panel .sigil-blocks-list[data-gallery] {
  --gallery-border:var(--library-line,var(--sigil-color-border,#cbd5e1));
  --gallery-muted:var(--library-muted,var(--sigil-color-muted,#475569));
  --gallery-paper:var(--library-paper,var(--sigil-color-surface,#fff));
  --gallery-bg:var(--library-card,var(--sigil-color-surface-2,#f1f5f9));
  display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,208px),1fr));
  align-content:start;align-items:start;gap:10px;min-width:0;
}
.sigil-blocks-panel [data-gallery] .sigil-block-row {
  display:flex;flex-wrap:wrap;align-items:stretch;min-width:0;margin:0;
  border:1px solid var(--gallery-border);border-radius:7px;background:var(--gallery-paper);
}
.sigil-blocks-panel [data-gallery] .sigil-block-item {
  flex:0 0 100%;display:flex;flex-direction:column;align-items:stretch;box-sizing:border-box;
  gap:8px;width:100%;min-height:44px;margin:0;padding:8px;border:0;
  border-radius:6px 6px 0 0;color:inherit;text-align:start;
}
.sigil-blocks-panel [data-gallery] .sigil-block-row > button:not(.sigil-block-item) {
  flex:1 1 0;min-width:min(44px,100%);min-height:44px;
  border:0;border-top:1px solid var(--gallery-border);border-radius:0;
}
.sigil-blocks-panel [data-gallery] .sigil-block-row > button + button:not(:nth-child(2)) {border-inline-start:1px solid var(--gallery-border);}
.sigil-blocks-panel [data-gallery] .sigil-block-label {
  display:flex;align-items:baseline;justify-content:space-between;gap:6px;
  font-size:14px;line-height:1.4;font-weight:650;overflow-wrap:anywhere;
}
.sigil-gallery-insert-mark {flex:none;color:var(--gallery-muted);font-weight:500;}
.sigil-gallery-images {display:flex;gap:4px;min-width:0;}
.sigil-gallery-variant {display:grid;flex:1 1 0;min-width:0;align-content:start;gap:3px;}
.sigil-gallery-photo {
  display:grid;place-items:center;position:relative;overflow:hidden;
  height:76px;min-width:0;border:1px solid var(--gallery-border);border-radius:4px;
  background:var(--gallery-bg);color:var(--gallery-muted);font:inherit;font-size:12px;text-align:center;
}
.sigil-gallery-photo > canvas {display:block;width:100%;height:100%;object-fit:cover;pointer-events:none;}
.sigil-gallery-photo[data-ready] > .sigil-gallery-photo-fallback {display:none;}
.sigil-gallery-photo-fallback {display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;padding-inline:4px;}
.sigil-gallery-device {color:var(--gallery-muted);font:inherit;font-size:12px;line-height:1.35;}
.sigil-gallery-description {display:grid;gap:3px;min-width:0;overflow-wrap:anywhere;}
.sigil-gallery-description > span {display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;-webkit-line-clamp:2;}
.sigil-gallery-description .sigil-gallery-title {font:inherit;font-weight:550;}
.sigil-gallery-description > .sigil-gallery-identity {display:block;font-weight:600;}
.sigil-gallery-description .sigil-gallery-detail,.sigil-gallery-description .sigil-gallery-category {
  color:var(--gallery-muted);font:inherit;font-size:12px;line-height:1.5;
}
.sigil-gallery-description :is(.sigil-gallery-match,.sigil-gallery-note) {font-size:12px;line-height:1.5;}
:is(.sigil-gallery-match,.sigil-gallery-note) mark {
  background:var(--library-active,var(--sigil-color-accent-soft,#eef2ff));color:inherit;font-weight:650;
}
.sigil-gallery-description > .sigil-gallery-accessible {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}
.sigil-gallery-more,.sigil-blocks-panel [data-gallery] > .sigil-muted {grid-column:1/-1;}
.sigil-blocks-panel button.sigil-gallery-more {min-height:44px;border:1px solid var(--gallery-border);border-radius:5px;color:inherit;background:var(--gallery-paper);font:inherit;cursor:pointer;}
.sigil-blocks-panel button.sigil-gallery-reset {
  display:block;min-height:44px;margin-block-start:6px;padding-inline:8px;
  border:1px solid var(--gallery-border,var(--sigil-color-border,#cbd5e1));border-radius:5px;
  color:var(--library-accent,var(--sigil-color-accent,currentColor));
  background:var(--gallery-paper,var(--sigil-color-surface,#fff));font:inherit;cursor:pointer;
}
`

export function renderGalleryCard(
  item: HTMLButtonElement,
  label: HTMLElement,
  category: string | undefined,
  summary: TemplateCardSummary,
  photos: ReturnType<typeof createGalleryPhotos>,
  i18n?: I18n,
  options?: {
    identity?: { parts: readonly string[]; text: string }
    queryTerms: readonly string[]
    content: readonly string[]
    usageNote?: string
  },
): string | undefined {
  const doc = item.ownerDocument
  function span(className: string, text?: string) {
    const element = doc.createElement('span')
    element.className = className
    if (text) element.textContent = text
    return element
  }
  const { image, title, detail } = summary
  if (image) {
    const images = span('sigil-gallery-images')
    images.setAttribute('aria-hidden', 'true')
    const hasVariants = image.tablet || image.mobile
    function addPhoto(url: string, device?: string) {
      const variant = span('sigil-gallery-variant')
      const slot = span('sigil-gallery-photo')
      slot.append(
        span(
          'sigil-gallery-photo-fallback',
          galleryImageFilename(url) || uiText(i18n, 'blocks.no_thumbnail', '無縮圖'),
        ),
      )
      variant.append(slot)
      if (device) variant.append(span('sigil-gallery-device', device))
      images.append(variant)
      photos.observe(slot, url)
    }
    addPhoto(
      image.desktop,
      hasVariants ? uiText(i18n, 'blocks.gallery_desktop', '桌面') : undefined,
    )
    if (image.tablet) addPhoto(image.tablet, uiText(i18n, 'device.tablet', '平板'))
    if (image.mobile) addPhoto(image.mobile, uiText(i18n, 'blocks.gallery_mobile', '手機'))
    item.append(images)
  }
  const name = label.textContent
  const mark = span('sigil-gallery-insert-mark', '+')
  mark.setAttribute('aria-hidden', 'true')
  label.append(mark)
  item.append(label)
  const description = span('sigil-gallery-description')
  const identity = options?.identity
  const shown = new Set([name])
  function add(className: string, value?: string) {
    if (!value || shown.has(value)) return
    shown.add(value)
    description.append(span(className, value))
  }
  const fullPhotoTitle =
    title.endsWith('…') && image?.alt.startsWith(title.slice(0, -1)) ? image.alt : title
  if (identity) {
    add('sigil-gallery-identity', identity.text)
    for (const part of identity.parts) shown.add(part)
  }
  add('sigil-gallery-title', fullPhotoTitle)
  add('sigil-gallery-detail', detail)
  add('sigil-gallery-detail', image?.alt)
  const usageNote = options?.usageNote?.trim()
  if (usageNote) {
    const terms = options?.queryTerms ?? []
    const match = terms.length ? contentSearchExcerpt([usageNote], terms) : undefined
    if (match) {
      const line = span('sigil-gallery-note')
      highlightSearchText(line, match.text, [...terms])
      description.append(line)
      shown.add(usageNote)
    } else add('sigil-gallery-note', usageNote)
  }
  add('sigil-gallery-category', category)
  if (options?.queryTerms.length) {
    const visible = normalizeSearchText([...shown].join(' '))
    const missing = options.queryTerms.filter((term) => !visible.includes(term))
    const match = contentSearchExcerpt(options.content, missing)
    if (match) {
      const line = span('sigil-gallery-match')
      highlightSearchText(line, match.text, missing)
      description.append(line)
      shown.add(match.text)
    }
  }
  if (image?.mobile && !image.tablet) {
    add('sigil-gallery-accessible', uiText(i18n, 'blocks.gallery_pair', '含桌面與手機圖片'))
  }
  if (image) {
    add('sigil-gallery-accessible', galleryImageFilename(image.desktop))
    add('sigil-gallery-accessible', galleryImageFilename(image.tablet))
    add('sigil-gallery-accessible', galleryImageFilename(image.mobile))
  }
  if (!description.childElementCount) return
  description.id = 'sigil-gallery-description-' + createId()
  item.append(description)
  return description.id
}
