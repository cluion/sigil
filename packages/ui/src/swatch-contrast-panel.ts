import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { describeColorPin, type ColorPin, type ColorPins } from './color-pins.js'
import { uiText } from './i18n.js'
import type { ColorPair, SavedColorPair } from './saved-color-pairs.js'
import type { SwatchPair } from './swatch-application.js'
import {
  formatTextContrastRatio,
  measureSolidTextContrast,
  suggestBackgroundContrastColor,
  suggestTextContrastColors,
} from './text-contrast.js'

const copy = {
  title: ['檢查配色對比', 'Check color contrast'],
  back: ['返回色票', 'Back to swatches'],
  text: ['文字色', 'Text color'],
  background: ['底色', 'Background color'],
  custom: ['自訂 CSS 色值', 'Custom CSS color'],
  textValue: ['自訂文字色', 'Custom text color'],
  backgroundValue: ['自訂底色', 'Custom background color'],
  swap: ['交換兩色', 'Swap colors'],
  backdrop: ['底層背景', 'Backdrop'],
  white: ['白色', 'White'],
  black: ['黑色', 'Black'],
  sampleTitle: ['文字預覽', 'Text preview'],
  sample: ['以這組配色顯示內文。', 'Body text in this color pair.'],
  missing: ['請輸入有效的固定 CSS 色值。', 'Enter two valid fixed CSS colors.'],
  unsupported: ['目前可量測 sRGB 色彩。', 'Contrast measurement supports sRGB colors.'],
  regularPass: ['一般文字達標（最低 4.5:1）', 'Body text passes (minimum 4.5:1)'],
  regularFail: ['一般文字未達 4.5:1', 'Body text falls short of 4.5:1'],
  largePass: ['大字達標（最低 3:1）', 'Large text passes (minimum 3:1)'],
  largeFail: ['大字未達 3:1', 'Large text falls short of 3:1'],
  suggest: ['試用文字色 {color}', 'Try text color {color}'],
  suggestBackground: ['試用底色 {color}', 'Try background color {color}'],
  suggestSolidBackground: ['試用不透明底色 {color}', 'Try opaque background color {color}'],
  restorePair: ['還原試用前的配色', 'Restore colors before trial'],
  pin: ['釘選文字色', 'Pin text color'],
  pinned: ['文字色已釘選', 'Text color pinned'],
  saved: ['已釘選文字色 {color}。', 'Pinned text color {color}.'],
  full: ['工作區色票已滿。', 'The workspace palette is full.'],
  storage: ['無法儲存釘選色彩。', 'Could not save the pinned color.'],
  pairs: ['配色組合', 'Color pairs'],
  pairLoaded: ['已開啟配色「{color}」。', 'Opened color pair {color}.'],
  apply: ['預覽套用至所選元件', 'Preview on selected component'],
  applicationUnavailable: [
    '無法開啟所選元件的預覽。請重新選取後再試。',
    'Could not open the component preview. Select the component again and retry.',
  ],
} as const

export const swatchContrastStyles = `
.sigil-swatch-contrast:not([hidden]) {display:grid;gap:12px;min-inline-size:0;}
.sigil-swatch-contrast > button {justify-self:start;}
.sigil-swatch-contrast-controls {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:8px;}
.sigil-swatch-contrast-field {display:grid;align-content:start;gap:4px;min-inline-size:0;}
.sigil-swatch-contrast-field input,.sigil-swatch-contrast select {width:100%;min-inline-size:0;font-size:16px;}
.sigil-swatch-contrast-actions {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.sigil-swatch-contrast-suggestions:not([hidden]) {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-swatch-contrast-suggestions button {min-inline-size:0;max-inline-size:100%;overflow-wrap:anywhere;text-align:start;}
.sigil-swatch-contrast-preview {border:1px solid var(--swatch-line);overflow:hidden;border-radius:8px;forced-color-adjust:none;}
.sigil-swatch-contrast-sample {padding:12px 14px;overflow-wrap:anywhere;}
.sigil-swatch-contrast-sample strong {display:block;font-size:24px;line-height:1.25;}
.sigil-swatch-contrast p {margin:0;overflow-wrap:anywhere;}
.sigil-swatch-contrast-ratio {display:block;font-size:1.35rem;font-variant-numeric:tabular-nums;}
.sigil-swatch-contrast [aria-disabled=true] {opacity:.64;cursor:default;}
`

type Caption = keyof typeof copy
type Choice = { key: string; value: string }

export function createSwatchContrastPanel(
  doc: Document,
  pins: ColorPins,
  i18n: I18n | undefined,
  onBack: () => void,
  onPairs: (pair?: ColorPair) => void,
  application?: { available(): boolean; preview(values: SwatchPair): void },
) {
  const win = doc.defaultView!
  const element = doc.createElement('section')
  element.className = 'sigil-swatch-contrast'
  element.hidden = true
  const back = button()
  const swap = button()
  const suggestion = button()
  const backgroundSuggestion = button()
  const restore = button()
  const pin = button()
  const pairs = button()
  const apply = button()
  const foreground = field('text', 'textValue', { key: '#000000', value: '#000000' })
  const background = field('background', 'backgroundValue', { key: '#ffffff', value: '#ffffff' })
  const controls = doc.createElement('div')
  controls.className = 'sigil-swatch-contrast-controls'
  controls.append(foreground.element, background.element)
  const backdropField = doc.createElement('label')
  backdropField.className = 'sigil-swatch-contrast-field'
  const backdropCaption = doc.createElement('span')
  const backdrop = doc.createElement('select')
  const white = option('white')
  const black = option('black')
  backdrop.append(white, black)
  backdropField.append(backdropCaption, backdrop)
  const preview = doc.createElement('div')
  preview.className = 'sigil-swatch-contrast-preview'
  preview.setAttribute('aria-hidden', 'true')
  const sample = doc.createElement('div')
  sample.className = 'sigil-swatch-contrast-sample'
  const headline = doc.createElement('strong')
  const bodyText = doc.createElement('p')
  sample.append(headline, bodyText)
  preview.append(sample)
  const result = doc.createElement('div')
  result.setAttribute('role', 'status')
  result.setAttribute('aria-atomic', 'true')
  const ratio = doc.createElement('strong')
  ratio.className = 'sigil-swatch-contrast-ratio'
  const regular = doc.createElement('p')
  const large = doc.createElement('p')
  result.append(ratio, regular, large)
  const suggestions = doc.createElement('div')
  suggestions.className = 'sigil-swatch-contrast-suggestions'
  suggestions.append(suggestion, backgroundSuggestion, restore)
  const actions = doc.createElement('div')
  actions.className = 'sigil-swatch-contrast-actions'
  actions.append(pin, pairs)
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  element.append(
    back,
    controls,
    swap,
    backdropField,
    preview,
    result,
    suggestions,
    actions,
    feedback,
    apply,
  )
  let options = new Map<string, ColorPin>()
  let pinnedKeys = new Set<string>()
  let suggested: string | undefined
  let suggestedBackground: ReturnType<typeof suggestBackgroundContrastColor>
  let previousColor: { field: ReturnType<typeof field>; choice: Choice } | undefined
  let proposal: SwatchPair | undefined
  let message: { key: Caption; color?: string } | undefined

  function t(key: Caption, color = '') {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'workspace_swatch.contrast_' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{color}', () => color)
  }

  function button() {
    const el = doc.createElement('button')
    el.type = 'button'
    return el
  }

  function option(value: string, text = '') {
    const el = doc.createElement('option')
    el.value = value
    el.textContent = text
    return el
  }

  function field(label: 'text' | 'background', customLabel: Caption, initial: Choice) {
    const element = doc.createElement('div')
    element.className = 'sigil-swatch-contrast-field'
    const select = doc.createElement('select')
    select.id = 'sigil-contrast-color-' + createId()
    const caption = doc.createElement('label')
    caption.htmlFor = select.id
    const custom = doc.createElement('label')
    const customCaption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.dir = 'ltr'
    input.autocomplete = 'off'
    input.spellcheck = false
    custom.append(customCaption, input)
    custom.className = 'sigil-swatch-contrast-field'
    element.append(caption, select, custom)
    const state = {
      element,
      select,
      caption,
      custom,
      customCaption,
      input,
      choice: initial,
      label,
      customLabel,
    }
    select.addEventListener('change', () => {
      const entry = options.get(select.value)
      state.choice = { key: select.value, value: entry?.value ?? state.choice.value }
      syncField(state)
      changed()
      if (!entry) {
        input.focus()
        input.select()
      }
    })
    input.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) updateCustom()
    })
    input.addEventListener('compositionend', updateCustom)
    function updateCustom() {
      state.choice = { key: '', value: input.value }
      changed()
    }
    return state
  }

  function syncField(item: ReturnType<typeof field>) {
    item.select.value = item.choice.key
    item.custom.hidden = !!item.choice.key
    if (item.input.value !== item.choice.value) item.input.value = item.choice.value
  }

  function render() {
    if (element.hidden) return
    const front = describeColorPin(foreground.choice.value)
    const back = describeColorPin(background.choice.value)
    const base = backdrop.value === 'black' ? 'black' : 'white'
    const valid = !!front && !!back
    preview.hidden = !valid
    preview.style.backgroundColor = base
    sample.style.color = front?.value ?? ''
    sample.style.backgroundColor = back?.value ?? ''
    const paint = valid && win.getComputedStyle(sample)
    proposal =
      front && back && paint
        ? {
            color: { value: front.value, computed: paint.color.trim() },
            'background-color': { value: back.value, computed: paint.backgroundColor.trim() },
          }
        : undefined
    updateApplication()
    const measured = paint
      ? measureSolidTextContrast(paint.color, paint.backgroundColor, base)
      : undefined
    backdropField.hidden = !valid || measured?.usesBackdrop === false
    ratio.textContent = measured ? formatTextContrastRatio(measured.ratio) : ''
    ratio.hidden = !measured
    regular.textContent = measured
      ? t(measured.ratio >= 4.5 ? 'regularPass' : 'regularFail')
      : t(valid ? 'unsupported' : 'missing')
    large.textContent = measured ? t(measured.ratio >= 3 ? 'largePass' : 'largeFail') : ''
    large.hidden = !measured
    suggested = measured && suggestTextContrastColors([{ ...measured, threshold: 4.5 }])[0]
    suggestion.hidden = !suggested
    if (suggested) suggestion.textContent = t('suggest', suggested)
    suggestedBackground =
      paint && measured && measured.ratio < 4.5
        ? suggestBackgroundContrastColor(paint.color, paint.backgroundColor, base, 4.5)
        : undefined
    backgroundSuggestion.hidden = !suggestedBackground
    if (suggestedBackground)
      backgroundSuggestion.textContent = t(
        suggestedBackground.replacesTransparency ? 'suggestSolidBackground' : 'suggestBackground',
        suggestedBackground.value,
      )
    restore.hidden = !previousColor
    suggestions.hidden = suggestion.hidden && backgroundSuggestion.hidden && restore.hidden
    const pinned = front && pinnedKeys.has(front.key)
    pin.setAttribute('aria-disabled', String(!front || !!pinned))
    pin.textContent = t(pinned ? 'pinned' : 'pin')
    feedback.textContent = message ? t(message.key, message.color) : ''
  }

  function changed() {
    message = undefined
    previousColor = undefined
    render()
  }

  function updateApplication() {
    if (element.hidden) return
    apply.hidden = !application?.available()
    apply.disabled = !proposal
  }

  function refresh() {
    if (element.hidden) return
    element.setAttribute('aria-label', t('title'))
    back.textContent = t('back')
    swap.textContent = t('swap')
    restore.textContent = t('restorePair')
    apply.textContent = t('apply')
    pairs.textContent = t('pairs')
    headline.textContent = t('sampleTitle')
    bodyText.textContent = t('sample')
    backdropCaption.textContent = t('backdrop')
    white.textContent = t('white')
    black.textContent = t('black')
    const defaults: ColorPin[] = [
      { key: '#000000', value: '#000000', name: t('black') },
      { key: '#ffffff', value: '#ffffff', name: t('white') },
    ]
    const workspace = pins.list()
    pinnedKeys = new Set(workspace.map(({ key }) => key))
    options = new Map([...defaults, ...workspace].map((entry) => [entry.key, entry]))
    for (const item of [foreground, background]) {
      item.caption.textContent = t(item.label)
      item.customCaption.textContent = t(item.customLabel)
      item.select.replaceChildren(
        ...Array.from(options.values(), ({ key, value, name }) =>
          option(key, name ? `${name} · ${value}` : value),
        ),
        option('', t('custom')),
      )
      const selected = options.get(item.choice.key)
      item.choice = selected
        ? { key: selected.key, value: selected.value }
        : { key: '', value: item.choice.value }
      syncField(item)
    }
    render()
  }

  back.addEventListener('click', onBack)
  backdrop.addEventListener('change', changed)
  swap.addEventListener('click', () => {
    const previous = foreground.choice
    foreground.choice = background.choice
    background.choice = previous
    syncField(foreground)
    syncField(background)
    changed()
  })
  function trial(item: ReturnType<typeof field>, value?: string) {
    if (!value) return
    previousColor = { field: item, choice: item.choice }
    item.choice = { key: options.get(value)?.value === value ? value : '', value }
    syncField(item)
    message = undefined
    render()
    restore.focus()
  }

  suggestion.addEventListener('click', () => trial(foreground, suggested))
  backgroundSuggestion.addEventListener('click', () =>
    trial(background, suggestedBackground?.value),
  )
  restore.addEventListener('click', () => {
    if (!previousColor) return
    const { field: item, choice } = previousColor
    const key = options.get(choice.key)?.value === choice.value ? choice.key : ''
    item.choice = { key, value: choice.value }
    syncField(item)
    changed()
    const control = item === foreground ? suggestion : backgroundSuggestion
    ;(control.hidden ? item.select : control).focus()
  })
  pin.addEventListener('click', () => {
    if (pin.getAttribute('aria-disabled') === 'true') return
    const value = foreground.choice.value
    const outcome = pins.pin(value)
    message = {
      key: outcome === 'saved' ? 'saved' : outcome === 'full' ? 'full' : 'storage',
      color: value,
    }
    render()
  })
  apply.addEventListener('click', () => {
    if (proposal && application?.available()) application.preview(proposal)
  })
  pairs.addEventListener('click', () => {
    onPairs(
      proposal && {
        text: proposal.color.value,
        background: proposal['background-color'].value,
        backdrop: backdrop.value === 'black' ? 'black' : 'white',
      },
    )
  })

  function loadPair(pair: SavedColorPair) {
    function resolve(value: string) {
      const color = describeColorPin(value)
      const entry = color && options.get(color.key)
      return { key: entry?.value === value ? entry.key : '', value }
    }
    foreground.choice = resolve(pair.text)
    background.choice = resolve(pair.background)
    backdrop.value = pair.backdrop
    syncField(foreground)
    syncField(background)
    previousColor = undefined
    message = { key: 'pairLoaded', color: pair.name }
    render()
  }

  const stop = pins.subscribe(refresh)
  return {
    element,
    refresh,
    loadPair,
    updateApplication,
    reportApplicationUnavailable() {
      message = { key: 'applicationUnavailable' }
      render()
    },
    focus: () => foreground.select.focus(),
    focusPairs: () => pairs.focus(),
    focusApplication: () => (apply.hidden || apply.disabled ? foreground.select : apply).focus(),
    destroy: stop,
  }
}
