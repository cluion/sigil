import { createId } from '@cluion/sigil-core'
import type { AppearanceValueField } from './canvas-appearance-controls.js'
import { createCanvasColorPalette, type CanvasColorPaletteOptions } from './canvas-color-palette.js'
import {
  formatLinearGradient,
  GRADIENT_STOP_LIMIT,
  parseLinearGradient,
} from './canvas-gradient-value.js'
import { uiText } from './i18n.js'
import { nativeColorHex } from './page-colors.js'

const copy = {
  angle: ['角度（°）', 'Angle (°)'],
  rotate: ['旋轉漸層', 'Rotate gradient'],
  position: ['位置（%）', 'Position (%)'],
  moveStop: ['色標位置滑桿', 'Stop position slider'],
  stops: ['色標', 'Color stops'],
  stop: ['色標 {index}，{position}%', 'Stop {index}, {position}%'],
  add: ['新增色標', 'Add stop'],
  remove: ['移除色標', 'Remove stop'],
  pick: ['選擇色標顏色', 'Pick stop color'],
} as const

export function createGradientFields(
  doc: Document,
  onInput: () => void,
  defaultGradient: string,
  options: CanvasColorPaletteOptions,
): AppearanceValueField {
  const { i18n } = options
  const panel = doc.createElement('div')
  panel.className = 'sigil-appearance-gradient-fields'
  const ramp = doc.createElement('div')
  ramp.className = 'sigil-appearance-gradient-ramp'
  const track = doc.createElement('div')
  track.className = 'sigil-appearance-gradient-track'
  track.setAttribute('aria-hidden', 'true')
  const positionSlider = doc.createElement('input')
  positionSlider.type = 'range'
  positionSlider.min = '0'
  positionSlider.max = '100'
  ramp.append(track, positionSlider)
  const markers = doc.createElement('div')
  markers.className = 'sigil-appearance-gradient-stops'
  markers.setAttribute('role', 'group')
  const stopActions = doc.createElement('div')
  stopActions.className = 'sigil-appearance-actions'
  function button(parent: HTMLElement) {
    const control = doc.createElement('button')
    control.type = 'button'
    parent.append(control)
    return control
  }
  const addStop = button(stopActions)
  const removeStop = button(stopActions)
  const settings = doc.createElement('div')
  settings.className = 'sigil-appearance-value-fields'
  function numberField(max: number) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = 'decimal'
    input.min = '0'
    input.max = String(max)
    input.step = 'any'
    label.append(caption, input)
    settings.append(label)
    return { label, caption, input }
  }
  const angle = numberField(360)
  const angleSlider = doc.createElement('input')
  angleSlider.type = 'range'
  angleSlider.min = '0'
  angleSlider.max = '359'
  const direction = doc.createElement('div')
  direction.className = 'sigil-appearance-gradient-angle'
  angle.label.replaceWith(direction)
  direction.append(angle.label, angleSlider)
  const position = numberField(100)
  const color = doc.createElement('input')
  color.type = 'text'
  color.spellcheck = false
  color.autocomplete = 'off'
  const picker = doc.createElement('input')
  picker.type = 'color'
  const colorCaption = doc.createElement('label')
  colorCaption.htmlFor = color.id = 'sigil-gradient-color-' + createId()
  const colorRow = doc.createElement('span')
  colorRow.className = 'sigil-appearance-color-row'
  colorRow.append(picker, color)
  const palette = createCanvasColorPalette(doc, colorCaption, colorRow, {
    ...options,
    onChoose(value) {
      color.value = value
      changeColor()
    },
  })
  settings.append(palette.element)
  panel.append(ramp, markers, stopActions, settings)

  const scratch = doc.createElement('span').style
  const parse = (value: string) => parseLinearGradient(value, scratch)
  let model = parse(defaultGradient)!
  let selected = model.stops[0]!
  let enabled = false
  const syncPicker = () => (picker.value = nativeColorHex(color.value) ?? '#64748b')
  function selectStop(stop: typeof selected) {
    selected = stop
    position.input.value = String(stop.position)
    color.value = stop.color
    syncPicker()
  }
  const stopButtons = Array.from({ length: GRADIENT_STOP_LIMIT }, (_, index) => {
    const tick = doc.createElement('span')
    track.append(tick)
    const control = button(markers)
    const swatch = doc.createElement('span')
    swatch.className = 'sigil-appearance-swatch'
    swatch.setAttribute('aria-hidden', 'true')
    const caption = doc.createElement('span')
    control.append(swatch, caption)
    control.addEventListener('click', () => {
      const stop = model.stops[index]
      if (!stop) return
      selectStop(stop)
      onInput()
    })
    return { control, swatch, caption, tick }
  })

  function read(): string {
    if (!enabled) return 'none'
    if (
      !angle.input.value ||
      !angle.input.validity.valid ||
      !position.input.value ||
      !position.input.validity.valid
    )
      return ''
    scratch.color = ''
    scratch.color = color.value.trim()
    if (!scratch.color) return ''
    return formatLinearGradient(model)
  }

  function adjust(): void {
    enabled = true
    if (angle.input.value && angle.input.validity.valid)
      model.angle = angle.input.valueAsNumber % 360
    if (position.input.value && position.input.validity.valid) {
      selected.position = position.input.valueAsNumber
      model.stops.sort((left, right) => left.position - right.position)
    }
    scratch.color = ''
    scratch.color = color.value.trim()
    if (scratch.color) selected.color = scratch.color
    onInput()
  }
  angle.input.addEventListener('input', adjust)
  angleSlider.addEventListener('input', () => {
    angle.input.value = angleSlider.value
    adjust()
  })
  positionSlider.addEventListener('input', () => {
    position.input.value = positionSlider.value
    adjust()
  })
  position.input.addEventListener('input', adjust)
  function changeColor() {
    syncPicker()
    adjust()
  }
  color.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) changeColor()
  })
  color.addEventListener('compositionend', changeColor)
  function pickColor() {
    if (color.value === picker.value) return
    color.value = picker.value
    adjust()
  }
  picker.addEventListener('input', pickColor)
  picker.addEventListener('change', pickColor)

  addStop.addEventListener('click', () => {
    let index = 0
    let largest = -1
    for (let left = 0; left < model.stops.length - 1; left++) {
      const gap = model.stops[left + 1]!.position - model.stops[left]!.position
      if (gap > largest) {
        index = left
        largest = gap
      }
    }
    const left = model.stops[index]!
    const stop = { color: left.color, position: Number((left.position + largest / 2).toFixed(4)) }
    model.stops.splice(index + 1, 0, stop)
    selectStop(stop)
    adjust()
    stopButtons[index + 1]!.control.focus({ preventScroll: true })
  })
  removeStop.addEventListener('click', () => {
    const index = model.stops.indexOf(selected)
    model.stops.splice(index, 1)
    const next = Math.min(index, model.stops.length - 1)
    selectStop(model.stops[next]!)
    adjust()
    stopButtons[next]!.control.focus({ preventScroll: true })
  })

  return {
    element: panel,
    destroy: palette.destroy,
    focusTarget: angle.input,
    read,
    write(value) {
      enabled = value !== 'none'
      model = parse(value) ?? parse(defaultGradient)!
      angle.input.value = String(model.angle)
      selectStop(model.stops[0]!)
    },
    refresh(state) {
      const t = (key: keyof typeof copy) =>
        uiText(i18n, 'canvas.gradient_' + key, copy[key][state.language])
      angle.caption.textContent = t('angle')
      angleSlider.setAttribute('aria-label', t('rotate'))
      angleSlider.value = String(Math.min(359, Math.round(model.angle)))
      positionSlider.setAttribute('aria-label', t('moveStop'))
      positionSlider.setAttribute('aria-valuetext', `${selected.position}%`)
      const sliderPosition = Math.round(selected.position)
      if (positionSlider.valueAsNumber !== sliderPosition)
        positionSlider.valueAsNumber = sliderPosition
      positionSlider.style.setProperty('--sigil-gradient-thumb-color', selected.color)
      position.caption.textContent = t('position')
      colorCaption.textContent = state.label
      color.placeholder = state.hint
      palette.refresh(color.value, state.disabled, state.language)
      picker.setAttribute('aria-label', t('pick'))
      for (const control of [
        angle.input,
        angleSlider,
        position.input,
        positionSlider,
        color,
        picker,
      ]) {
        control.disabled = state.disabled
        control.setAttribute('aria-describedby', state.statusId)
      }
      const wrongAngle = !angle.input.value || !angle.input.validity.valid
      const wrongPosition = !position.input.value || !position.input.validity.valid
      angle.input.setAttribute('aria-invalid', String(state.invalid && wrongAngle))
      position.input.setAttribute('aria-invalid', String(state.invalid && wrongPosition))
      color.setAttribute('aria-invalid', String(state.invalid && !wrongAngle && !wrongPosition))
      const value = read()
      track.style.backgroundImage =
        !state.invalid && enabled ? formatLinearGradient({ angle: 90, stops: model.stops }) : 'none'
      ramp.hidden = value === 'none'
      markers.setAttribute('aria-label', t('stops'))
      for (const [index, { control, swatch, caption, tick }] of stopButtons.entries()) {
        const stop = model.stops[index]
        control.hidden = !stop
        tick.hidden = !stop || stop === selected
        if (!stop) continue
        tick.style.left = `${stop.position}%`
        control.disabled = state.disabled
        control.setAttribute('aria-pressed', String(stop === selected))
        caption.textContent = `${stop.position}%`
        swatch.style.backgroundColor = stop.color
        control.setAttribute(
          'aria-label',
          t('stop')
            .replace('{index}', String(index + 1))
            .replace('{position}', String(stop.position)),
        )
      }
      addStop.textContent = t('add')
      removeStop.textContent = t('remove')
      addStop.disabled =
        state.disabled || state.invalid || model.stops.length >= GRADIENT_STOP_LIMIT
      removeStop.disabled = state.disabled || state.invalid || model.stops.length <= 2
    },
  }
}
