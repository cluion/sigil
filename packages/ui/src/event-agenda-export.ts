import type { ComponentNode, RichTextResolver } from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { readEventAgendaItem } from './event-agenda-fields.js'

export function readEventAgendaSpreadsheet(
  list: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const rows: [time: string, title: string, description: string][] = []
  let skipped = 0
  for (const item of list.children ?? []) {
    const parts = readEventAgendaItem(item)
    if (
      !parts?.time.content?.trim() ||
      !parts.title.content?.trim() ||
      [item, parts.details, parts.time, parts.title, parts.description].some(
        (node) => node && isOpaqueComponent(node, { richText }),
      )
    ) {
      skipped++
      continue
    }
    rows.push([parts.time.content, parts.title.content, parts.description?.content ?? ''])
  }
  return { rows, skipped }
}
