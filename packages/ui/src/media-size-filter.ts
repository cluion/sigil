import { createId } from '@cluion/sigil-core'
import type { ImageSize } from './image-crop-geometry.js'
import type { MediaMinimumSize } from './media-results.js'

export function createMediaSizeFilter(options: {
  doc: Document
  t(key: string, zh: string, en: string): string
  frameSize?: ImageSize
  resultsId: string
  onChange(minimum?: MediaMinimumSize): boolean
}) {
  const { doc, t } = options
  function button(type: 'button' | 'submit' = 'button') {
    const control = doc.createElement('button')
    control.type = type
    control.className = 'sigil-btn'
    return control
  }
  const trigger = button()
  trigger.classList.add('sigil-media-size-toggle')
  const form = doc.createElement('form')
  form.id = 'sigil-media-size-' + createId()
  form.className = 'sigil-media-size-filter'
  form.noValidate = true
  form.hidden = true
  trigger.setAttribute('aria-controls', form.id)
  trigger.setAttribute('aria-expanded', 'false')
  function dimension() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'number'
    input.min = '1'
    input.step = '1'
    input.inputMode = 'numeric'
    label.append(caption, input)
    return { label, caption, input }
  }
  const width = dimension()
  const height = dimension()
  const fields = doc.createElement('div')
  fields.className = 'sigil-media-size-fields'
  fields.append(width.label, height.label)
  const coverageField = doc.createElement('label')
  coverageField.className = 'sigil-media-filter sigil-media-coverage-filter'
  coverageField.hidden = !options.frameSize
  const coverageCaption = doc.createElement('span')
  const coverageSelect = doc.createElement('select')
  const anyCoverage = doc.createElement('option')
  anyCoverage.value = ''
  coverageSelect.append(anyCoverage)
  for (const percent of [95, 85, 70]) {
    const option = doc.createElement('option')
    option.value = String(percent)
    option.textContent = option.value + '%'
    coverageSelect.append(option)
  }
  coverageField.append(coverageCaption, coverageSelect)
  const unknown = doc.createElement('label')
  unknown.className = 'sigil-media-size-unknown'
  const includeUnknown = doc.createElement('input')
  includeUnknown.type = 'checkbox'
  const unknownCaption = doc.createElement('span')
  unknown.append(includeUnknown, unknownCaption)
  const issue = doc.createElement('p')
  issue.id = form.id + '-issue'
  issue.setAttribute('role', 'alert')
  issue.hidden = true
  for (const { input } of [width, height]) input.setAttribute('aria-describedby', issue.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-media-size-actions'
  const useFrame = button()
  useFrame.dataset.mediaUseFrameSize = ''
  const clear = button()
  const apply = button('submit')
  apply.setAttribute('aria-controls', options.resultsId)
  actions.append(useFrame, clear, apply)
  form.append(fields, coverageField, unknown, issue, actions)

  let minimum: MediaMinimumSize | undefined
  let invalid = false
  const frameSize = options.frameSize && {
    width: Math.ceil(options.frameSize.width),
    height: Math.ceil(options.frameSize.height),
  }
  useFrame.hidden =
    !frameSize ||
    ![frameSize.width, frameSize.height].every((value) => Number.isSafeInteger(value) && value > 0)

  function translate() {
    const name = t('minimum_size', '尺寸下限', 'Minimum size')
    const limits = [name]
    if (minimum?.width || minimum?.height)
      limits.push([minimum.width ?? '–', minimum.height ?? '–'].join(' × ') + ' px')
    if (minimum?.minFrameCoverage)
      limits.push(
        t('size_coverage_active', '保留至少 {n}%', 'Retain at least {n}%').replace(
          '{n}',
          String(Math.round(minimum.minFrameCoverage * 100)),
        ),
      )
    trigger.textContent = limits.join(' · ')
    trigger.toggleAttribute('data-active', !!minimum)
    width.caption.textContent = t('minimum_width', '最小寬度（px）', 'Min width (px)')
    height.caption.textContent = t('minimum_height', '最小高度（px）', 'Min height (px)')
    coverageCaption.textContent = t(
      'minimum_frame_coverage',
      '填滿畫框時保留原圖至少',
      'Keep at least when filling frame',
    )
    anyCoverage.textContent = t('any_frame_coverage', '不限', 'Any amount')
    unknownCaption.textContent = t('include_unknown_sizes', '包含尺寸未知', 'Include unknown sizes')
    useFrame.textContent = t('use_canvas_frame_size', '帶入畫框尺寸', 'Use canvas frame size')
    clear.textContent = t('clear_minimum_size', '清除尺寸下限', 'Clear size limits')
    apply.textContent = t('apply_minimum_size', '套用尺寸下限', 'Apply size limits')
    issue.textContent = invalid
      ? t(
          'invalid_minimum_size',
          '請輸入大於 0 的整數，或留白。',
          'Enter a positive whole number or leave it blank.',
        )
      : ''
    issue.hidden = !invalid
  }
  function clearIssue() {
    invalid = false
    width.input.removeAttribute('aria-invalid')
    height.input.removeAttribute('aria-invalid')
    translate()
  }
  function close(restoreFocus = false) {
    if (form.hidden) return false
    form.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (restoreFocus && !trigger.hidden) trigger.focus({ preventScroll: true })
    return true
  }
  function reset(next?: MediaMinimumSize) {
    minimum = next
    close()
    width.input.value = next?.width === undefined ? '' : String(next.width)
    height.input.value = next?.height === undefined ? '' : String(next.height)
    coverageSelect.value = next?.minFrameCoverage
      ? String(Math.round(next.minFrameCoverage * 100))
      : ''
    includeUnknown.checked = next?.includeUnknown === true
    clearIssue()
  }
  function commit(next?: MediaMinimumSize) {
    if (!options.onChange(next)) return
    close(true)
    reset(next)
  }

  trigger.addEventListener('click', () => {
    if (trigger.hidden || close(true)) return
    reset(minimum)
    form.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    width.input.focus({ preventScroll: true })
  })
  form.addEventListener('input', () => {
    if (invalid) clearIssue()
  })
  useFrame.addEventListener('click', () => {
    if (useFrame.hidden || !frameSize) return
    width.input.value = String(frameSize.width)
    height.input.value = String(frameSize.height)
    clearIssue()
    width.input.focus({ preventScroll: true })
  })
  clear.addEventListener('click', () => commit())
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const inputs = [width.input, height.input]
    const bad = inputs.find(
      (input) =>
        input.validity.badInput ||
        (input.value !== '' &&
          (!Number.isSafeInteger(input.valueAsNumber) || input.valueAsNumber < 1)),
    )
    if (bad) {
      invalid = true
      bad.setAttribute('aria-invalid', 'true')
      translate()
      bad.focus()
      return
    }
    const w = width.input.valueAsNumber
    const h = height.input.valueAsNumber
    const minFrameCoverage = coverageField.hidden ? 0 : Number(coverageSelect.value) / 100
    commit(
      w > 0 || h > 0 || minFrameCoverage > 0
        ? {
            ...(w > 0 && { width: w }),
            ...(h > 0 && { height: h }),
            ...(minFrameCoverage > 0 && { minFrameCoverage }),
            ...(includeUnknown.checked && { includeUnknown: true }),
          }
        : undefined,
    )
  })
  return {
    trigger,
    form,
    close,
    reset,
    translate,
    setVisible(visible: boolean) {
      trigger.hidden = !visible
      if (!visible) close()
    },
  }
}
