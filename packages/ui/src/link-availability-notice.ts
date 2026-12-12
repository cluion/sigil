import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { destination } from './link-destination.js'
import { indexPageLinks } from './page-links.js'
import { deviceLabel } from './style-device.js'

export function createLinkAvailabilityNotice(
  doc: Document,
  engine: Engine,
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const el = doc.createElement('p')
  el.id = 'sigil-link-availability-' + createId()
  el.className = 'sigil-muted sigil-link-availability'
  el.setAttribute('role', 'status')
  el.hidden = true
  let cached: { root: ComponentNode; links: ReturnType<typeof indexPageLinks> } | undefined

  function availability(sourceId: string, href: string) {
    const root = engine.getTree()
    if (!cached || cached.root !== root) cached = { root, links: indexPageLinks(root, richText) }
    return cached.links.unavailableOn(sourceId, href)
  }

  function refresh(sourceId: string, draft: string, saved: string) {
    const pending = draft.trim() !== saved.trim()
    const href = pending ? destination('url', draft) : saved.trim()
    const devices = href?.startsWith('#') ? availability(sourceId, href) : []
    const message = devices.length
      ? (pending
          ? uiText(i18n, 'link.draft_target_hidden', '新目的地在{devices}隱藏。')
          : uiText(i18n, 'link.saved_target_hidden', '這個頁內目標在{devices}隱藏。')
        ).replace('{devices}', () =>
          devices
            .map((device) => deviceLabel(device, i18n))
            .join(uiText(i18n, 'layers.device_separator', '、')),
        )
      : ''
    if (el.textContent !== message) el.textContent = message
    el.hidden = !message
  }

  return { el, refresh }
}
