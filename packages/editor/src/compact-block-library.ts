import type { ReactiveI18n } from '@cluion/sigil-core'
import { createCompactPanelExpansion } from './compact-panel-expansion.js'

export function createCompactBlockLibrary({
  panels,
  blocksBox,
  i18n,
  beforeExpand,
}: {
  panels: HTMLElement
  blocksBox: HTMLElement
  i18n: ReactiveI18n
  beforeExpand?(): void
}) {
  const button = blocksBox.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = 'sigil-sdk-block-library-toggle'
  blocksBox.prepend(button)
  return createCompactPanelExpansion({
    panels,
    panel: blocksBox,
    button,
    i18n,
    attribute: 'data-block-library-expanded',
    labels: { expand: 'blocks.expand_library', collapse: 'blocks.collapse_library' },
    beforeExpand,
  })
}
