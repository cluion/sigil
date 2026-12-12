import { createId, type ComponentNode, type I18n, type ResponsiveDevice } from '@cluion/sigil-core'
import type { ColorPins } from './color-pins.js'
import { createCanvasColorSampler, type CanvasColorSource } from './canvas-color-sampler.js'
import { uiText } from './i18n.js'
import { createPageColorSearchTrigger } from './page-color-search.js'
import { reusableColorKey } from './page-colors.js'
import { createPinnedColorPalette } from './pinned-color-palette.js'

export interface CanvasColorPaletteOptions {
  i18n?: I18n
  colorPins?: ColorPins
  colorSource?: CanvasColorSource
  acceptsColorValue?: (value: string) => boolean
  pageColors(): readonly string[]
  pageColorSearch?: { root(): ComponentNode; device: ResponsiveDevice }
}

export const canvasColorPaletteStyles = `
.sigil-appearance-color-field {display:grid;gap:2px;flex:1 1 10em;min-width:0;}
.sigil-appearance-color-field label {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-appearance-color-heading {display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:2px 6px;}
.sigil-appearance-color-heading label {flex:0 1 auto;}
.sigil-appearance-color-row {display:grid;grid-template-columns:44px minmax(0,1fr);gap:6px;}
.sigil-appearance-color-row:has(.sigil-appearance-sample) {grid-template-columns:44px minmax(0,1fr) 44px;}
.sigil-appearance-color-field:has(.sigil-appearance-sample) {container:sigil-color-field / inline-size;}
.sigil-appearance-color-row .sigil-appearance-sample {display:grid;place-items:center;}
.sigil-appearance-sample span {display:none;}
@container sigil-color-field (min-width:380px) {
  .sigil-appearance-color-row:has(.sigil-appearance-sample) {grid-template-columns:44px minmax(0,1fr) auto;}
  .sigil-appearance-color-row .sigil-appearance-sample {display:flex;align-items:center;gap:6px;}
  .sigil-appearance-sample span {display:block;}
}
.sigil-appearance-sample:enabled:hover {color:var(--sigil-color-accent,#4338ca);border-color:currentColor;}
.sigil-appearance-color-row input[type=color] {padding:3px;}
.sigil-appearance-palette-toggle[aria-expanded=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
 background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));border-color:currentColor;}
.sigil-appearance-palette {display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:thin;
 padding:4px;scroll-padding-inline:4px;}
.sigil-appearance-palette button {display:grid;flex:none;place-items:center;padding:4px;inline-size:44px;}
.sigil-appearance-palette button[aria-pressed=true] {border-color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
 box-shadow:inset 0 0 0 1px var(--sigil-color-accent,var(--chrome-accent,#4338ca));}
.sigil-appearance-palette button span {display:block;inline-size:24px;block-size:20px;pointer-events:none;
 border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));border-radius:3px;
 background:linear-gradient(var(--sigil-appearance-color),var(--sigil-appearance-color)),
 conic-gradient(#d8e1ec 25%,#fff 0 50%,#d8e1ec 0 75%,#fff 0) 0 0 / 8px 8px;}
@media (max-width:600px) {
 .sigil-appearance-color-field:has(> .sigil-appearance-color-heading .sigil-appearance-palette-toggle[aria-expanded=true]) {flex-basis:100%;}
}
.sigil-appearance-color-field .sigil-page-color-search-trigger {min-block-size:44px;margin-block:4px;}
`

export function createCanvasColorPalette(
  doc: Document,
  caption: HTMLLabelElement,
  row: HTMLElement,
  options: CanvasColorPaletteOptions & {
    onChoose(value: string): void
  },
) {
  const field = doc.createElement('div')
  field.className = 'sigil-appearance-color-field'
  const heading = doc.createElement('div')
  heading.className = 'sigil-appearance-color-heading'
  const sampler = options.colorSource && createCanvasColorSampler(options.colorSource, options)
  if (sampler) row.append(sampler.button)
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-appearance-palette-toggle'
  trigger.setAttribute('aria-expanded', 'false')
  const palette = doc.createElement('div')
  palette.className = 'sigil-appearance-palette'
  palette.setAttribute('role', 'group')
  const empty = doc.createElement('span')
  empty.setAttribute('role', 'status')
  const colors = doc.createElement('div')
  colors.id = 'sigil-appearance-palette-' + createId()
  colors.hidden = true
  trigger.setAttribute('aria-controls', colors.id)
  const pinned =
    options.colorPins &&
    createPinnedColorPalette(trigger, options.colorPins, {
      i18n: options.i18n,
      accepts: options.acceptsColorValue,
      choose,
    })
  colors.append(palette)
  const search =
    options.pageColorSearch &&
    createPageColorSearchTrigger({
      ...options.pageColorSearch,
      doc,
      i18n: options.i18n,
      acceptsColorValue: options.acceptsColorValue,
      choose,
    })
  if (search) colors.prepend(search.button)
  if (pinned) colors.insertBefore(pinned.element, palette)
  heading.append(caption, trigger)
  field.append(heading, row, colors)

  let currentValue = ''
  let chips: { button: HTMLButtonElement; key: string }[] = []

  function setOpen(open: boolean) {
    colors.hidden = !open
    trigger.setAttribute('aria-expanded', String(open))
    pinned?.setOpen(open)
    if (!open) search?.close()
  }

  function choose(value: string) {
    options.onChoose(value)
    setOpen(false)
    trigger.focus()
  }

  function showSelected() {
    const currentKey = reusableColorKey(currentValue)
    for (const { button, key } of chips)
      button.setAttribute('aria-pressed', String(key === currentKey))
  }

  trigger.addEventListener('click', () => {
    if (!colors.hidden) {
      setOpen(false)
      return
    }
    chips = options.pageColors().map((value) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.title = value
      button.setAttribute('aria-label', value)
      const sample = doc.createElement('span')
      sample.setAttribute('aria-hidden', 'true')
      sample.style.setProperty('--sigil-appearance-color', value)
      button.append(sample)
      button.addEventListener('click', () => choose(value))
      return { button, key: reusableColorKey(value) ?? value }
    })
    palette.replaceChildren(...(chips.length ? chips.map(({ button }) => button) : [empty]))
    setOpen(true)
    palette.scrollLeft = 0
    showSelected()
  })

  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || colors.hidden) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    trigger.focus()
  })

  return {
    element: field,
    destroy() {
      sampler?.destroy()
      search?.close()
      pinned?.destroy()
    },
    refresh(value: string, disabled: boolean, language: 0 | 1, fieldLabel?: string) {
      sampler?.refresh(disabled, language)
      const label = uiText(options.i18n, 'color.palette', language ? 'Page colors' : '頁面色票')
      trigger.textContent = label
      search?.refresh()
      if (fieldLabel) trigger.setAttribute('aria-label', `${label} · ${fieldLabel}`)
      palette.setAttribute('aria-label', fieldLabel ? `${label} · ${fieldLabel}` : label)
      empty.textContent = uiText(
        options.i18n,
        'color.empty',
        language ? 'No reusable colors on this page.' : '此頁尚無可重用的顏色',
      )
      trigger.disabled = disabled
      if (disabled) setOpen(false)
      currentValue = value
      pinned?.setValue(value)
      if (!colors.hidden) showSelected()
    },
  }
}
