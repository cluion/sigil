import { isLinkDestination, type LinkPage } from '@cluion/sigil-core'
import { sectionHref } from './link-destination.js'
import { normalizeSearchText } from './search-excerpt.js'

export function isPageLinkUrl(url: string) {
  return /^(?:https?:\/\/|\/(?!\/))/i.test(url) && isLinkDestination(url)
}

export function normalizeLinkPages(entries: readonly LinkPage[]) {
  type Section = { title: string; anchor: string; fragment: string; keywords: string }
  const pages = new Map<
    string,
    {
      title: string
      url: string
      keywords: string
      sections: Section[]
      loadPreview?: LinkPage['loadPreview']
    }
  >()
  for (const item of entries) {
    const url = typeof item?.url === 'string' ? item.url.trim() : ''
    if (url.includes('#') || !isPageLinkUrl(url)) continue
    let page = pages.get(url)
    if (!page) {
      const title = (typeof item.title === 'string' && item.title.trim()) || url
      page = {
        title,
        url,
        keywords: normalizeSearchText(title + ' ' + url),
        sections: [],
        loadPreview:
          typeof item.loadPreview === 'function' ? item.loadPreview.bind(item) : undefined,
      }
      pages.set(url, page)
    } else page.loadPreview = undefined
    const fragments = new Set(page.sections.map((section) => section.fragment))
    for (const section of Array.isArray(item.sections) ? item.sections : []) {
      if (typeof section?.anchor !== 'string' || !section.anchor.trim()) continue
      const fragment = sectionHref(section.anchor, (id) => id === section.anchor)
      if (!fragment || fragments.has(fragment)) continue
      fragments.add(fragment)
      const title = (typeof section.title === 'string' && section.title.trim()) || section.anchor
      page.sections.push({
        title,
        anchor: section.anchor,
        fragment,
        keywords: normalizeSearchText(title + ' #' + section.anchor),
      })
    }
  }
  return Array.from(pages.values())
}
