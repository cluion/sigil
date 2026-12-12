import type { ReactiveI18n } from '@cluion/sigil-core'
import { createCompactPanelExpansion } from './compact-panel-expansion.js'

export function createCompactBlockLibrary({
  panels,
  blocksBox,
  i18n,
  saveTemplate,
  beforeExpand,
}: {
  panels: HTMLElement
  blocksBox: HTMLElement
  i18n: ReactiveI18n
  saveTemplate?: HTMLButtonElement
  beforeExpand?(): void
}) {
  const doc = blocksBox.ownerDocument
  const header = doc.createElement('div')
  header.className = 'sigil-sdk-block-library-header'
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-sdk-block-library-toggle'
  header.append(button)
  if (saveTemplate) header.append(saveTemplate)
  blocksBox.prepend(header)
  const expansion = createCompactPanelExpansion({
    panels,
    panel: blocksBox,
    button,
    i18n,
    attribute: 'data-block-library-expanded',
    labels: { expand: 'blocks.expand_library', collapse: 'blocks.collapse_library' },
    beforeExpand,
  })
  return {
    ...expansion,
    coversCanvas: () =>
      !blocksBox.hidden &&
      panels.hasAttribute('data-block-library-expanded') &&
      !!blocksBox.querySelector('.sigil-blocks-list:is([data-gallery],[data-illustrated])'),
    destroy() {
      expansion.destroy()
      header.remove()
    },
  }
}
