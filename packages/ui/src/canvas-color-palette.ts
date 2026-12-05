import { createId, type I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { reusableColorKey } from './page-colors.js'

export function createCanvasColorPalette(
  doc: Document,
  caption: HTMLLabelElement,
  row: HTMLElement,
  options: {
    i18n?: I18n
    pageColors(): readonly string[]
    onChoose(value: string): void
  },
) {
  const field = doc.createElement('div')
  field.className = 'sigil-appearance-color-field'
  const heading = doc.createElement('div')
  heading.className = 'sigil-appearance-color-heading'
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-appearance-palette-toggle'
  trigger.setAttribute('aria-expanded', 'false')
  const palette = doc.createElement('div')
  palette.className = 'sigil-appearance-palette'
  palette.id = 'sigil-appearance-palette-' + createId()
  palette.setAttribute('role', 'group')
  palette.hidden = true
  trigger.setAttribute('aria-controls', palette.id)
  const empty = doc.createElement('span')
  empty.setAttribute('role', 'status')
  heading.append(caption, trigger)
  field.append(heading, row, palette)

  let currentValue = ''
  let chips: { button: HTMLButtonElement; key: string }[] = []

  function setOpen(open: boolean) {
    palette.hidden = !open
    trigger.setAttribute('aria-expanded', String(open))
  }

  function showSelected() {
    const currentKey = reusableColorKey(currentValue)
    for (const { button, key } of chips)
      button.setAttribute('aria-pressed', String(key === currentKey))
  }

  trigger.addEventListener('click', () => {
    if (!palette.hidden) {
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
      button.addEventListener('click', () => {
        options.onChoose(value)
        setOpen(false)
        trigger.focus()
      })
      return { button, key: reusableColorKey(value) ?? value }
    })
    palette.replaceChildren(...(chips.length ? chips.map(({ button }) => button) : [empty]))
    setOpen(true)
    palette.scrollLeft = 0
    showSelected()
  })

  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || palette.hidden) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    trigger.focus()
  })

  return {
    element: field,
    refresh(value: string, disabled: boolean, language: 0 | 1) {
      const label = uiText(options.i18n, 'color.palette', language ? 'Page colors' : '頁面色票')
      trigger.textContent = label
      palette.setAttribute('aria-label', label)
      empty.textContent = uiText(
        options.i18n,
        'color.empty',
        language ? 'No reusable colors on this page.' : '此頁尚無可重用的顏色',
      )
      trigger.disabled = disabled
      if (disabled) setOpen(false)
      currentValue = value
      if (!palette.hidden) showSelected()
    },
  }
}
