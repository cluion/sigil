import {
  escapeHtml,
  isPageDirection,
  isPageLanguageTag,
  isPageMetadataText,
  readPageIcon,
  readPageMetadataUrl,
  type SigilDoc,
} from '@cluion/sigil-core'
import template from './export-page.html?raw'

export function renderExportPage(
  title: string,
  meta: SigilDoc['meta'],
  parts: { html: string; styles: string },
): string {
  const description = meta?.description?.trim()
  const { language, direction, icon, shareImageAlt } = meta ?? {}
  const canonicalUrl = readPageMetadataUrl(meta?.canonicalUrl)
  const shareImageUrl = readPageMetadataUrl(meta?.shareImageUrl)
  const share = !!canonicalUrl && !!shareImageUrl
  const fields: Readonly<Record<string, string | undefined>> = {
    title,
    description,
    language: isPageLanguageTag(language) ? language : undefined,
    direction: isPageDirection(direction) ? direction : undefined,
    icon: readPageIcon(icon) ? icon : undefined,
    canonicalUrl,
    sharePrefix: share ? 'og: https://ogp.me/ns#' : undefined,
    shareTitle: share ? title : undefined,
    shareType: share ? 'website' : undefined,
    shareUrl: share ? canonicalUrl : undefined,
    shareDescription: share ? description : undefined,
    shareImage: share ? shareImageUrl : undefined,
    shareImageAlt:
      share && isPageMetadataText('shareImageAlt', shareImageAlt)
        ? shareImageAlt.trim()
        : undefined,
  }
  return template.replace(
    /<!--sigil-(?:styles|content)-->|{{title}}| (?:lang|dir|prefix)="{{\w+}}"|<(?:meta|link) [^<>\r\n]*{{\w+}}" \/>/g,
    (slot) => {
      if (slot === '<!--sigil-styles-->') return parts.styles
      if (slot === '<!--sigil-content-->') return parts.html
      const token = /{{(\w+)}}/.exec(slot)!
      const value = fields[token[1]!]
      return value ? slot.replace(token[0], () => escapeHtml(value)) : ''
    },
  )
}
