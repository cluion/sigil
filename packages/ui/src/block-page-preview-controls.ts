import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export type BlockPagePreviewPhase = 'before' | 'after'
export type BlockPagePreviewMode = 'sample' | BlockPagePreviewPhase

export const blockPagePreviewControlsStyles = `
.sigil-block-page-controls, .sigil-block-page-phases {display:flex;flex-wrap:wrap;gap:4px;}
`

export function createBlockPagePreviewControls(
  doc: Document,
  i18n: I18n | undefined,
  onMode: (mode: BlockPagePreviewMode) => void,
) {
  const element = doc.createElement('div')
  element.className = 'sigil-block-page-controls'
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  const phases = doc.createElement('div')
  phases.className = 'sigil-block-page-phases'
  phases.setAttribute('role', 'group')
  element.append(toggle, phases)
  let mode: BlockPagePreviewMode = 'sample'
  toggle.addEventListener('click', () => onMode(mode === 'sample' ? 'after' : 'sample'))
  const buttons = (['before', 'after'] as const).map((phase) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.addEventListener('click', () => {
      if (mode !== phase) onMode(phase)
    })
    phases.append(button)
    return { phase, button }
  })
  const labels = {
    phase: ['插入前後', 'Before and after insertion'],
    before: ['插入前', 'Before insertion'],
    after: ['插入後', 'After insertion'],
  } as const
  const replacementLabels = {
    phase: ['替換前後', 'Before and after replacement'],
    before: ['替換前', 'Before replacement'],
    after: ['替換後', 'After replacement'],
  } as const

  return {
    element,
    toggle,
    render(next: BlockPagePreviewMode, caption: string, enabled = true, replacement = false) {
      mode = next
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
      const text = (key: keyof typeof labels) =>
        uiText(
          i18n,
          'block_preview.' + (replacement ? 'replacement_' : 'page_') + key,
          (replacement ? replacementLabels : labels)[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
        )
      const hadPhaseFocus = phases.contains(doc.activeElement)
      phases.setAttribute('aria-label', text('phase'))
      phases.hidden = mode === 'sample'
      toggle.textContent = caption
      toggle.disabled = !enabled
      toggle.setAttribute('aria-pressed', String(mode !== 'sample'))
      for (const { phase, button } of buttons) {
        button.textContent = text(phase)
        button.disabled = !enabled
        button.setAttribute('aria-pressed', String(mode === phase))
      }
      if (hadPhaseFocus && phases.hidden && enabled) toggle.focus({ preventScroll: true })
    },
  }
}
