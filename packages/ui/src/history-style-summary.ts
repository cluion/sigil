import type { ComponentNode, PageChange, PageChangeField } from '@cluion/sigil-core'
import { normalizeSearchText } from './search-excerpt.js'

export const historyStyleCaptions = {
  style_base: ['基礎樣式', 'Base styles'],
  style_tablet: ['平板', 'Tablet'],
  style_mobile: ['手機', 'Mobile'],
  styles_order: ['宣告順序', 'Declaration order'],
  style_unset: ['未設定', 'Unset'],
  style_inherited: ['未覆寫', 'No override'],
  style_classes: ['CSS 類別', 'CSS classes'],
  style_sheet_added: ['新增樣式表「{name}」', 'Added stylesheet “{name}”'],
  style_sheet_removed: ['移除樣式表「{name}」', 'Removed stylesheet “{name}”'],
  style_sheet_edited: ['修改樣式表「{name}」', 'Edited stylesheet “{name}”'],
  style_sheet_order: ['調整樣式表順序', 'Changed stylesheet order'],
  style_more: ['另有 {count} 項樣式變更', '{count} more style changes'],
  style_one_more: ['另有 1 項樣式變更', '1 more style change'],
} as const
type Caption = keyof typeof historyStyleCaptions
type Text = (key: Caption) => string

function describeField({ field, key, before, after }: PageChangeField, text: Text) {
  switch (field) {
    case 'stylesheets': {
      const action =
        before === undefined
          ? 'style_sheet_added'
          : after === undefined
            ? 'style_sheet_removed'
            : 'style_sheet_edited'
      return text(action).replace('{name}', () => key ?? '')
    }
    case 'stylesheets-order':
      return text('style_sheet_order')
    case 'className': {
      const unset = text('style_unset')
      return `${text('style_classes')} · ${before || unset} → ${after || unset}`
    }
    case 'style':
    case 'tablet':
    case 'mobile':
    case 'style-order':
    case 'tablet-order':
    case 'mobile-order': {
      const scope = field.startsWith('style')
        ? 'style_base'
        : field.startsWith('tablet')
          ? 'style_tablet'
          : 'style_mobile'
      const unset = text(scope === 'style_base' ? 'style_unset' : 'style_inherited')
      const property = key ?? text('styles_order')
      return `${text(scope)} · ${property} · ${before ?? unset} → ${after ?? unset}`
    }
  }
}

export function describeHistoryStyleChanges(
  changes: readonly PageChange[],
  text: Text,
  nodeLabel: (node: ComponentNode) => string,
  includeTarget = false,
): string[] {
  const summaries = []
  for (const { after, fields } of changes) {
    const node = includeTarget || changes.length > 1 ? after?.node : undefined
    const target = node && nodeLabel(node)
    for (const field of fields) {
      const item = describeField(field, text)
      if (item) summaries.push(target ? `${target} · ${item}` : item)
    }
  }
  return summaries
}

export function historyStyleHighlights(summaries: readonly string[], terms: readonly string[]) {
  if (!terms.length || summaries.length <= 1) return summaries.slice(0, 2)
  return summaries
    .map((summary) => {
      const folded = normalizeSearchText(summary)
      return { summary, count: terms.filter((term) => folded.includes(term)).length }
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 2)
    .map(({ summary }) => summary)
}
