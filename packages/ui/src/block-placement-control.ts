import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { BlockPlacementPosition } from './block-placement.js'
import { uiText } from './i18n.js'

const labels = {
  position: ['插入位置', 'Insertion position'],
  position_before: ['同層之前', 'Before selection'],
  position_after: ['同層之後', 'After selection'],
  target_before: ['此圖層之前', 'Before this layer'],
  target_after: ['此圖層之後', 'After this layer'],
  position_first: ['容器內開頭', 'First in container'],
  position_last: ['容器內結尾', 'Last in container'],
  position_section_end: ['章節結尾', 'End of section'],
  position_before_submit: ['送出按鈕之前', 'Before submit button'],
} as const

export function createBlockPlacementControl({
  document: doc,
  i18n,
  onChange,
  relativeToTarget = false,
}: {
  document: Document
  i18n?: I18n
  onChange: (position: BlockPlacementPosition) => void
  relativeToTarget?: boolean
}) {
  const el = doc.createElement('label')
  el.className = 'sigil-block-placement-control'
  const caption = doc.createElement('span')
  caption.style.display = 'block'
  const select = doc.createElement('select')
  select.id = 'sigil-block-placement-' + createId()
  select.className = 'sigil-input sigil-block-placement-select'
  select.style.cssText =
    'box-sizing:border-box;display:block;width:100%;max-width:100%;min-width:0;min-height:44px;font-size:max(1em,16px)'
  el.htmlFor = select.id
  el.append(caption, select)

  let available: readonly BlockPlacementPosition[] = []
  let current: BlockPlacementPosition | undefined
  function t(key: keyof typeof labels): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'blocks.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  select.addEventListener('change', () => {
    const value = select.value as BlockPlacementPosition
    if (
      !el.isConnected ||
      el.closest('[hidden],[inert]') ||
      value === current ||
      !available.includes(value)
    )
      return
    current = value
    onChange(value)
  })
  function refresh(
    positions: readonly BlockPlacementPosition[],
    selected: BlockPlacementPosition,
  ): void {
    const label = t('position')
    if (caption.textContent !== label) caption.textContent = label
    if (
      positions.length !== available.length ||
      positions.some((value, index) => value !== available[index])
    ) {
      available = [...positions]
      select.replaceChildren(
        ...available.map((value) => {
          const option = doc.createElement('option')
          option.value = value
          return option
        }),
      )
    }
    available.forEach((value, index) => {
      const option = select.options[index]!
      const text = t(
        value === 'section-end'
          ? 'position_section_end'
          : value === 'before-submit'
            ? 'position_before_submit'
            : relativeToTarget && (value === 'before' || value === 'after')
              ? `target_${value}`
              : `position_${value}`,
      )
      if (option.textContent !== text) option.textContent = text
    })
    current = available.includes(selected) ? selected : undefined
    select.disabled = !available.length
    if (current === undefined) select.selectedIndex = -1
    else if (select.value !== current) select.value = current
  }
  return { el, select, refresh }
}
