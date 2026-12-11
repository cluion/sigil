import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { copyPlainText } from './clipboard-text.js'
import type { ColorPins } from './color-pins.js'
import { uiText } from './i18n.js'
import { readImagePalette } from './image-palette.js'
import {
  createMediaImagePointPicker,
  mediaImagePointPickerStyles,
} from './media-image-point-picker.js'

const captions = {
  title: ['圖片色票', 'Image palette'],
  sample: ['代表色', 'Sampled colors'],
  loading: ['正在載入圖片…', 'Loading image…'],
  unavailable: [
    '無法讀取這張圖片的色彩。可試用本頁或已上傳的圖片。',
    'Could not read colors from this image. Try an image from this site or an upload.',
  ],
  empty: ['圖片沒有可取樣的色彩。', 'No visible colors to sample.'],
  pick: ['從圖片取色', 'Pick from image'],
  cancelPick: ['取消取色', 'Cancel color picking'],
  pickPoint: ['取色點', 'Image color point'],
  pickHint: [
    '點一下圖片取色，或用方向鍵微調位置，按 Enter 確定。按住 Shift 可一次移動 10 像素。',
    'Click or tap the image to pick a color. Use arrow keys to move one pixel, Shift with arrows for ten, and Enter to pick.',
  ],
  picked: ['定點取色', 'Picked color'],
  pickedValue: ['已取色 {hex}。', 'Picked {hex}.'],
  transparentPoint: ['這個位置沒有足夠的不透明色彩。', 'This point is too transparent to sample.'],
  copy: ['複製 {hex}', 'Copy {hex}'],
  copyField: ['色碼', 'Color code'],
  copied: ['已複製 {hex}。', 'Copied {hex}.'],
  copyManually: ['請複製已選取的色碼。', 'Copy the selected color code.'],
  pin: ['釘選', 'Pin'],
  pinColor: ['釘選 {hex}', 'Pin {hex}'],
  pinned: ['已釘選', 'Pinned'],
  pinnedColor: ['已釘選 {hex}', 'Pinned {hex}'],
  pinSaved: ['已將 {hex} 釘選到工作區色票。', 'Pinned {hex} to the workspace palette.'],
  full: ['工作區色票已滿。', 'The workspace palette is full.'],
  pinFailed: ['無法儲存釘選色彩。', 'Could not save the pinned color.'],
} as const

export const mediaImagePaletteStyles =
  `
.sigil-media-image-palette {min-inline-size:0;}
.sigil-media-image-palette[inert] {visibility:hidden;pointer-events:none;}
.sigil-media-image-palette > button[aria-expanded=true] {border-color:var(--mp-accent);background:var(--mp-well);}
.sigil-media-image-palette-panel {display:grid;gap:8px;margin-block-start:8px;padding:8px;border:1px solid var(--mp-rule);border-radius:8px;}
.sigil-media-image-palette-pick {justify-self:start;}
.sigil-media-image-palette-result {display:grid;gap:4px;padding-block-end:8px;border-block-end:1px solid var(--mp-rule);}
.sigil-media-image-palette-result > p {font-weight:600;}
.sigil-media-image-palette-swatches {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:8px;}
.sigil-media-image-palette-swatches:empty,.sigil-media-image-palette [role=status]:empty {display:none;}
.sigil-media-image-palette-row {display:grid;grid-template-columns:minmax(0,1fr) minmax(44px,5.25rem);gap:6px;min-inline-size:0;}
.sigil-media-image-palette-row button:first-child {display:flex;align-items:center;gap:8px;min-inline-size:0;text-align:start;}
.sigil-media-image-palette-row button[aria-disabled=true] {color:var(--mp-muted);cursor:default;}
.sigil-media-image-palette-chip {inline-size:20px;block-size:20px;flex:none;border-radius:4px;border:1px solid var(--mp-edge);}
.sigil-media-image-palette-code {font-variant-numeric:tabular-nums;}
.sigil-media-image-palette [role=status] {color:var(--mp-muted);}
.sigil-media-image-palette-fallback {display:grid;gap:4px;}
.sigil-media-image-palette-fallback input {box-sizing:border-box;inline-size:100%;min-block-size:44px;padding:6px 8px;border:1px solid var(--mp-edge);border-radius:6px;background:var(--mp-paper);color:inherit;font:inherit;font-size:16px;}
@media (forced-colors:active) {.sigil-media-image-palette-chip {forced-color-adjust:none;}}
` + mediaImagePointPickerStyles

type Caption = keyof typeof captions

export function createMediaImagePalette(doc: Document, i18n: I18n | undefined, pins: ColorPins) {
  const element = doc.createElement('div')
  element.className = 'sigil-media-image-palette'
  element.hidden = true
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  toggle.dataset.mediaPreviewAction = 'palette'
  const panel = doc.createElement('section')
  panel.id = 'sigil-image-palette-' + createId()
  panel.className = 'sigil-media-image-palette-panel'
  panel.hidden = true
  toggle.setAttribute('aria-controls', panel.id)
  const pick = doc.createElement('button')
  pick.type = 'button'
  pick.className = 'sigil-media-image-palette-pick'
  const hint = doc.createElement('span')
  hint.className = 'sigil-media-image-point-hint'
  hint.id = panel.id + '-hint'
  hint.hidden = true
  const picked = doc.createElement('div')
  picked.className = 'sigil-media-image-palette-result'
  picked.hidden = true
  const pickedTitle = doc.createElement('p')
  const pickedRow = doc.createElement('div')
  picked.append(pickedTitle, pickedRow)
  const pointPicker = createMediaImagePointPicker(doc, finishPick, cancelPick)
  pointPicker.surface.setAttribute('aria-describedby', hint.id)
  const swatches = doc.createElement('div')
  swatches.className = 'sigil-media-image-palette-swatches'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const manual = doc.createElement('label')
  manual.className = 'sigil-media-image-palette-fallback'
  manual.hidden = true
  const manualCaption = doc.createElement('span')
  const codeField = doc.createElement('input')
  codeField.type = 'text'
  codeField.readOnly = true
  codeField.dir = 'ltr'
  manual.append(manualCaption, codeField)
  panel.append(pick, picked, swatches, status, manual)
  element.append(toggle, panel)

  let image: HTMLImageElement | undefined
  let sampled = false
  let sampledColors: string[] | undefined
  let picking = false
  let expanded = false
  let generation = 0
  let message: { key: Caption; value?: string } | undefined
  let rows: { value: string; copy: HTMLButtonElement; pin: HTMLButtonElement }[] = []

  function t(key: Caption, hex = '') {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'media.palette_' + key,
      captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{hex}', hex)
  }

  function syncPins() {
    if (!expanded || element.hidden || !rows.length) return
    const pinned = new Set(pins.list().map(({ key }) => key))
    for (const { value, pin } of rows) {
      const saved = pinned.has(value)
      pin.setAttribute('aria-disabled', String(saved))
      pin.textContent = t(saved ? 'pinned' : 'pin')
      pin.setAttribute('aria-label', t(saved ? 'pinnedColor' : 'pinColor', value))
    }
  }
  const stopPins = pins.subscribe(syncPins)

  function report(key: Caption, value?: string) {
    message = { key, value }
    reflectStatus()
  }
  function reflectStatus() {
    const text = message ? t(message.key, message.value) : ''
    if (status.textContent !== text) status.textContent = text
  }

  async function copyColor(value: string) {
    if (!expanded || element.inert) return
    const revision = generation
    manual.hidden = true
    const copied = await copyPlainText(doc, value)
    if (revision !== generation || !expanded || element.inert) return
    report(copied ? 'copied' : 'copyManually', value)
    if (!copied) {
      codeField.value = value
      manual.hidden = false
      codeField.focus()
      codeField.select()
    }
  }

  function sample() {
    sampled = true
    sampledColors = image && readImagePalette(image)
    if (!sampledColors?.length) {
      report(sampledColors ? 'empty' : 'unavailable')
      return
    }
    message = undefined
    showRows()
  }

  function createRow(value: string) {
    const row = doc.createElement('div')
    row.className = 'sigil-media-image-palette-row'
    const copy = doc.createElement('button')
    copy.type = 'button'
    const chip = doc.createElement('span')
    chip.className = 'sigil-media-image-palette-chip'
    chip.style.backgroundColor = value
    chip.setAttribute('aria-hidden', 'true')
    const code = doc.createElement('code')
    code.className = 'sigil-media-image-palette-code'
    code.textContent = value
    copy.append(chip, code)
    copy.addEventListener('click', () => void copyColor(value))
    const pin = doc.createElement('button')
    pin.type = 'button'
    pin.addEventListener('click', () => {
      if (!expanded || element.inert || pin.getAttribute('aria-disabled') === 'true') return
      const outcome = pins.pin(value)
      manual.hidden = true
      report(outcome === 'saved' ? 'pinSaved' : outcome === 'full' ? 'full' : 'pinFailed', value)
    })
    rows.push({ value, copy, pin })
    row.append(copy, pin)
    return row
  }

  function showRows(value?: string) {
    rows = []
    picked.hidden = !value
    pickedRow.replaceChildren(...(value ? [createRow(value)] : []))
    swatches.replaceChildren(...(sampledColors ?? []).filter((hex) => hex !== value).map(createRow))
  }

  function stopPicking() {
    picking = false
    hint.hidden = true
    pointPicker.stop()
  }

  function cancelPick() {
    stopPicking()
    render()
    pick.focus()
  }

  function finishPick(value: string | null | undefined) {
    stopPicking()
    if (value) {
      showRows(value)
      report('pickedValue', value)
    } else report(value === null ? 'transparentPoint' : 'unavailable')
    render()
    const destination = value ? rows[0]?.copy : pick
    destination?.focus()
  }

  function render() {
    toggle.textContent = t('title')
    toggle.disabled = !image
    toggle.setAttribute('aria-expanded', String(expanded))
    panel.hidden = !expanded
    panel.setAttribute('aria-label', t('sample'))
    manualCaption.textContent = t('copyField')
    pick.textContent = t(picking ? 'cancelPick' : 'pick')
    hint.textContent = t('pickHint')
    pickedTitle.textContent = t('picked')
    pointPicker.surface.setAttribute('aria-label', t('pickPoint'))
    if (expanded && !element.hidden) {
      if (image && !sampled) sample()
      if (!image) report('loading')
      for (const { value, copy } of rows) copy.setAttribute('aria-label', t('copy', value))
      syncPins()
    }
    pick.hidden = !sampledColors
    reflectStatus()
  }

  function setExpanded(open: boolean) {
    expanded = open
    if (!open) {
      stopPicking()
      generation++
      manual.hidden = true
    }
    render()
  }
  function clearSample() {
    stopPicking()
    generation++
    sampled = false
    sampledColors = undefined
    showRows()
    message = undefined
    manual.hidden = true
  }

  toggle.addEventListener('click', () => {
    setExpanded(!expanded)
    if (expanded) panel.scrollIntoView({ block: 'nearest' })
  })
  pick.addEventListener('click', () => {
    if (picking) return cancelPick()
    if (!image || !sampledColors || !expanded || element.inert) return
    generation++
    manual.hidden = true
    picking = true
    hint.hidden = false
    render()
    pointPicker.start(image)
  })
  element.addEventListener('keydown', (event) => {
    if (event.target === codeField && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.stopPropagation()
      return
    }
    if (event.key !== 'Escape' || event.isComposing || !expanded) return
    event.preventDefault()
    event.stopPropagation()
    if (picking) return cancelPick()
    setExpanded(false)
    toggle.focus({ preventScroll: true })
  })

  return {
    element,
    pointSurface: pointPicker.surface,
    pointHint: hint,
    sync(next: HTMLImageElement | undefined, mode: 'candidate' | 'baseline' | 'hidden') {
      if (image !== next) clearSample()
      image = next
      if (mode !== 'candidate' && !element.inert) {
        stopPicking()
        generation++
      }
      element.inert = mode !== 'candidate'
      element.hidden = mode === 'hidden'
      render()
    },
    reset() {
      expanded = false
      image = undefined
      element.inert = true
      element.hidden = true
      clearSample()
    },
    destroy: stopPins,
  }
}
