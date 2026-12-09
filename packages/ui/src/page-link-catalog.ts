import { isLinkDestination, type LinkPage } from '@cluion/sigil-core'
import { sectionHref } from './link-destination.js'
import { normalizeSearchText } from './search-excerpt.js'

export function normalizeLinkPages(entries: readonly LinkPage[]) {
  type Section = { title: string; anchor: string; fragment: string; keywords: string }
  const pages = new Map<
    string,
    {
      title: string
      url: string
      keywords: string
      sections: Section[]
    }
  >()
  for (const item of entries) {
    const url = typeof item?.url === 'string' ? item.url.trim() : ''
    if (!/^(?:https?:\/\/|\/(?!\/))/i.test(url) || /[#\\]/.test(url) || !isLinkDestination(url))
      continue
    let page = pages.get(url)
    if (!page) {
      const title = (typeof item.title === 'string' && item.title.trim()) || url
      page = { title, url, keywords: normalizeSearchText(title + ' ' + url), sections: [] }
      pages.set(url, page)
    }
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
        keywords: normalizeSearchText(title + ' ' + section.anchor),
      })
    }
  }
  return Array.from(pages.values())
}
