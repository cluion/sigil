import { createId } from '@cluion/sigil-core'
import type { ImageSize } from './image-crop-geometry.js'
import {
  isMediaFileSizeLimit,
  maxMediaFileSizeKiB,
  mediaFileSizeLimitLabel,
  type MediaSizeLimits,
} from './media-results.js'

export function createMediaSizeFilter(options: {
  doc: Document
  t(key: string, zh: string, en: string): string
  frameSize?: ImageSize
  scrollViewport: HTMLElement
  resultsId: string
  onChange(limits: MediaSizeLimits): boolean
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
  function numberField() {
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
  const width = numberField()
  const height = numberField()
  const file = numberField()
  file.input.max = String(maxMediaFileSizeKiB)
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
  function unknownOption() {
    const label = doc.createElement('label')
    label.className = 'sigil-media-size-unknown'
    const input = doc.createElement('input')
    input.type = 'checkbox'
    const caption = doc.createElement('span')
    label.append(input, caption)
    return { label, input, caption }
  }
  const unknownDimensions = unknownOption()
  const unknownFiles = unknownOption()
  const fileFields = doc.createElement('div')
  fileFields.className = 'sigil-media-file-size-fields'
  fileFields.hidden = true
  fileFields.append(file.label, unknownFiles.label)
  const issue = doc.createElement('p')
  issue.id = form.id + '-issue'
  issue.setAttribute('role', 'alert')
  issue.hidden = true
  for (const { input } of [width, height, file]) input.setAttribute('aria-describedby', issue.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-media-size-actions'
  const useFrame = button()
  useFrame.dataset.mediaUseFrameSize = ''
  const clear = button()
  const apply = button('submit')
  apply.setAttribute('aria-controls', options.resultsId)
  actions.append(useFrame, clear, apply)
  form.append(fields, coverageField, unknownDimensions.label, fileFields, issue, actions)

  let savedLimits: MediaSizeLimits = {}
  let invalid: 'pixels' | 'file' | undefined
  let previousScroll: number | undefined
  const frameSize = options.frameSize && {
    width: Math.ceil(options.frameSize.width),
    height: Math.ceil(options.frameSize.height),
  }
  const canUseFrame =
    frameSize &&
    [frameSize.width, frameSize.height].every((value) => Number.isSafeInteger(value) && value > 0)

  function translate() {
    const { minimum, maximumFileSize } = savedLimits
    const name = fileFields.hidden
      ? t('minimum_size', '尺寸下限', 'Minimum size')
      : fields.hidden
        ? t('file_size_limit', '檔案大小上限', 'File size limit')
        : t('image_size_limits', '尺寸與檔案大小', 'Image and file size')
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
    if (maximumFileSize) {
      limits.push(mediaFileSizeLimitLabel(maximumFileSize))
      if (maximumFileSize.includeUnknown)
        limits.push(
          t('includes_unknown_file_sizes', '含大小未知檔案', 'Includes unknown file sizes'),
        )
    }
    trigger.textContent = limits.join(' · ')
    trigger.toggleAttribute('data-active', !!minimum || !!maximumFileSize)
    form.setAttribute('aria-label', name)
    width.caption.textContent = t('minimum_width', '最小寬度（px）', 'Min width (px)')
    height.caption.textContent = t('minimum_height', '最小高度（px）', 'Min height (px)')
    coverageCaption.textContent = t(
      'minimum_frame_coverage',
      '填滿畫框時保留原圖至少',
      'Keep at least when filling frame',
    )
    anyCoverage.textContent = t('any_frame_coverage', '不限', 'Any amount')
    unknownDimensions.caption.textContent = t(
      'include_unknown_sizes',
      '包含尺寸未知',
      'Include unknown sizes',
    )
    file.caption.textContent = t('maximum_file_size', '檔案上限（KiB）', 'Max file size (KiB)')
    unknownFiles.caption.textContent = t(
      'include_unknown_file_sizes',
      '包含檔案大小未知的圖片',
      'Include images with unknown file size',
    )
    useFrame.textContent = t('use_canvas_frame_size', '帶入畫框尺寸', 'Use canvas frame size')
    clear.textContent = fileFields.hidden
      ? t('clear_minimum_size', '清除尺寸下限', 'Clear size limits')
      : t('clear_size_limits', '清除尺寸條件', 'Clear size limits')
    apply.textContent = fileFields.hidden
      ? t('apply_minimum_size', '套用尺寸下限', 'Apply size limits')
      : t('apply_size_limits', '套用尺寸條件', 'Apply size limits')
    issue.textContent =
      invalid === 'file'
        ? t(
            'invalid_maximum_file_size',
            '請輸入有效的正整數 KiB，或留白。',
            'Enter a valid positive whole number in KiB, or leave it blank.',
          )
        : invalid === 'pixels'
          ? t(
              'invalid_minimum_size',
              '請輸入大於 0 的整數，或留白。',
              'Enter a positive whole number or leave it blank.',
            )
          : ''
    issue.hidden = !invalid
  }
  function clearIssue() {
    invalid = undefined
    for (const { input } of [width, height, file]) input.removeAttribute('aria-invalid')
    translate()
  }
  function close(restoreFocus = false) {
    if (form.hidden) return false
    form.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (restoreFocus && !trigger.hidden) {
      if (previousScroll !== undefined) options.scrollViewport.scrollTop = previousScroll
      trigger.focus({ preventScroll: true })
    }
    previousScroll = undefined
    return true
  }
  function reset(next: MediaSizeLimits = {}) {
    savedLimits = next
    close()
    const { minimum, maximumFileSize } = next
    width.input.value = minimum?.width === undefined ? '' : String(minimum.width)
    height.input.value = minimum?.height === undefined ? '' : String(minimum.height)
    coverageSelect.value = minimum?.minFrameCoverage
      ? String(Math.round(minimum.minFrameCoverage * 100))
      : ''
    unknownDimensions.input.checked = minimum?.includeUnknown === true
    file.input.value = maximumFileSize === undefined ? '' : String(maximumFileSize.kibibytes)
    unknownFiles.input.checked = maximumFileSize?.includeUnknown === true
    clearIssue()
  }
  function commit(next: MediaSizeLimits) {
    if (!options.onChange(next)) return
    close(true)
    reset(next)
  }

  trigger.addEventListener('click', () => {
    if (trigger.hidden || close(true)) return
    reset(savedLimits)
    form.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    const first = fields.hidden ? file.input : width.input
    first.focus({ preventScroll: true })
    const { scrollViewport } = options
    const bounds = form.getBoundingClientRect()
    const viewport = scrollViewport.getBoundingClientRect()
    if (bounds.bottom > viewport.bottom) {
      previousScroll = scrollViewport.scrollTop
      scrollViewport.scrollTop += Math.max(
        0,
        Math.min(bounds.top - viewport.top - 8, bounds.bottom - viewport.bottom + 8),
      )
    }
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
  clear.addEventListener('click', () => commit({}))
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const inputs = fields.hidden ? [] : [width.input, height.input]
    if (!fileFields.hidden) inputs.push(file.input)
    const bad = inputs.find(
      (input) =>
        input.validity.badInput ||
        (input.value !== '' &&
          (input === file.input
            ? !isMediaFileSizeLimit(input.valueAsNumber)
            : !Number.isSafeInteger(input.valueAsNumber) || input.valueAsNumber < 1)),
    )
    if (bad) {
      invalid = bad === file.input ? 'file' : 'pixels'
      bad.setAttribute('aria-invalid', 'true')
      translate()
      bad.focus()
      return
    }
    const w = fields.hidden ? 0 : width.input.valueAsNumber
    const h = fields.hidden ? 0 : height.input.valueAsNumber
    const minFrameCoverage = coverageField.hidden ? 0 : Number(coverageSelect.value) / 100
    const kibibytes = fileFields.hidden ? 0 : file.input.valueAsNumber
    commit({
      ...(w > 0 || h > 0 || minFrameCoverage > 0
        ? {
            minimum: {
              ...(w > 0 && { width: w }),
              ...(h > 0 && { height: h }),
              ...(minFrameCoverage > 0 && { minFrameCoverage }),
              ...(unknownDimensions.input.checked && { includeUnknown: true }),
            },
          }
        : {}),
      ...(kibibytes > 0 && {
        maximumFileSize: { kibibytes, ...(unknownFiles.input.checked && { includeUnknown: true }) },
      }),
    })
  })
  return {
    trigger,
    form,
    close,
    reset,
    translate,
    setAvailable(dimensions: boolean, fileSizes: boolean) {
      const visible = dimensions || fileSizes
      fields.hidden = unknownDimensions.label.hidden = !dimensions
      fileFields.hidden = !fileSizes
      useFrame.hidden = !dimensions || !canUseFrame
      coverageField.hidden = !dimensions || !frameSize
      trigger.hidden = !visible
      if (!visible) close()
    },
  }
}
