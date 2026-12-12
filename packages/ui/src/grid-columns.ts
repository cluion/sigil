import {
  createId,
  findNode,
  getEffectiveStyle,
  type ComponentNode,
  type Engine,
  type I18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { deviceLabel, getDeviceStyleValue } from './style-device.js'

export const gridColumnsProperty = 'grid-template-columns'
export const gridRowsProperty = 'grid-template-rows'
const property = gridColumnsProperty

export function equalGridTracks(count: number): string {
  return `repeat(${count}, minmax(0, 1fr))`
}

export type AdjustableGridTrack = { value: number; unit: 'px' | 'fr'; css: string }

export function adjustableGridTracks(value: string): AdjustableGridTrack[] | undefined {
  const repeat = /^\s*repeat\(\s*([2-6])\s*,([\s\S]+)\)\s*$/i.exec(value)
  const list = repeat?.[2] ?? value
  const repeats = repeat ? Number(repeat[1]) : 1
  const tracks: AdjustableGridTrack[] = []
  let end = 0
  for (const match of list.matchAll(
    /minmax\(\s*0(?:px)?\s*,\s*(\d*\.?\d+)fr\s*\)|(\d*\.?\d+)px/gi,
  )) {
    const [css, weight, length] = match
    const gap = list.slice(end, match.index)
    const size = Number(weight ?? length)
    if (gap.trim() || (tracks.length && !gap) || !Number.isFinite(size) || size <= 0) return
    tracks.push({ value: size, unit: weight === undefined ? 'px' : 'fr', css })
    end = match.index + css.length
  }
  const count = tracks.length * repeats
  if (count < 2 || count > 6 || list.slice(end).trim()) return
  return Array.from({ length: repeats }, () => tracks).flat()
}

export function resizedGridTracks(
  tracks: readonly AdjustableGridTrack[],
  widths: readonly number[],
  divider: number,
  firstWidth: number,
): string | undefined {
  const first = tracks[divider]
  const second = tracks[divider + 1]
  const firstBefore = widths[divider] ?? 0
  const secondBefore = widths[divider + 1] ?? 0
  const combined = firstBefore + secondBefore
  const secondWidth = combined - firstWidth
  if (
    !first ||
    !second ||
    firstBefore <= 0 ||
    secondBefore <= 0 ||
    !Number.isFinite(combined) ||
    !Number.isFinite(firstWidth) ||
    firstWidth <= 0 ||
    secondWidth <= 0
  )
    return

  const round = (value: number) => Number(value.toFixed(6))
  const css = tracks.map((track) => track.css)
  if (first.unit === second.unit) {
    const width = first.unit === 'px'
    const total = width ? combined : first.value + second.value
    const start = round((firstWidth / combined) * total)
    const end = round(total - start)
    if (!(start > 0 && end > 0) || !Number.isFinite(total)) return
    css[divider] = width ? `${start}px` : `minmax(0, ${start}fr)`
    css[divider + 1] = width ? `${end}px` : `minmax(0, ${end}fr)`
  } else {
    const fixedFirst = first.unit === 'px'
    const flexible = fixedFirst ? second : first
    const flexibleIndex = fixedFirst ? divider + 1 : divider
    const otherWeight = tracks.reduce(
      (sum, track, index) =>
        sum + (track.unit === 'fr' && index !== flexibleIndex ? track.value : 0),
      0,
    )
    css[fixedFirst ? divider : divider + 1] = `${round(fixedFirst ? firstWidth : secondWidth)}px`
    if (otherWeight) {
      // Keep the pixel size of one fr steady for the other flexible tracks.
      const previous = fixedFirst ? secondBefore : firstBefore
      const requested = fixedFirst ? secondWidth : firstWidth
      const weight = round((flexible.value * requested) / previous)
      if (!(weight > 0) || !Number.isFinite(weight) || otherWeight + weight < 1) return
      css[flexibleIndex] = `minmax(0, ${weight}fr)`
    }
  }
  return css.join(' ')
}

const gridRatios = [
  [2, 1],
  [1, 2],
  [2, 1, 1],
  [1, 2, 1],
  [1, 1, 2],
] as const

export function matchesGridRatio(value: string, preset: string): boolean {
  return (
    value
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/minmax\(0px,/g, 'minmax(0,') === preset.replace(/\s+/g, '')
  )
}

export function createGridRatioPresets(
  doc: Document,
  i18n: I18n | undefined,
  choose: (value: string) => void,
) {
  if (!doc.head.querySelector('style[data-sigil-grid-ratios]')) {
    const style = doc.createElement('style')
    style.dataset.sigilGridRatios = ''
    style.textContent = `
.sigil-grid-ratios { display:grid; gap:4px; min-inline-size:0; }
.sigil-grid-ratio-options { display:grid; grid-template-columns:repeat(auto-fit,minmax(46px,1fr)); gap:4px; }
.sigil-grid-ratio-options .sigil-btn { display:grid; gap:4px; justify-items:center; min-inline-size:0; padding:4px 2px; font-variant-numeric:tabular-nums; }
.sigil-grid-ratio-options [aria-pressed=true] {
  color:var(--sigil-color-accent,#4f46e5); border-color:currentColor;
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-grid-ratio-swatch { display:flex; width:100%; max-width:2.4em; gap:2px; }
.sigil-grid-ratio-swatch > span { height:8px; flex-basis:0; min-width:0; border-radius:1px; background:currentColor; }
.sigil-grid-ratios[hidden] { display:none; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-grid-ratio-options .sigil-btn { min-height:44px; }
}
`
    doc.head.append(style)
  }
  const el = doc.createElement('div')
  el.className = 'sigil-grid-ratios'
  el.setAttribute('role', 'group')
  const label = doc.createElement('span')
  label.className = 'sigil-field-label'
  label.id = 'sigil-grid-ratios-' + createId()
  el.setAttribute('aria-labelledby', label.id)
  const options = doc.createElement('div')
  options.className = 'sigil-grid-ratio-options'
  el.append(label, options)
  const buttons = gridRatios.map((ratio) => {
    const value = ratio.map((weight) => `minmax(0, ${weight}fr)`).join(' ')
    const caption = ratio.join(':')
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    const swatch = doc.createElement('span')
    swatch.className = 'sigil-grid-ratio-swatch'
    swatch.setAttribute('aria-hidden', 'true')
    for (const weight of ratio) {
      const track = doc.createElement('span')
      track.style.flexGrow = String(weight)
      swatch.append(track)
    }
    button.append(swatch, doc.createTextNode(caption))
    button.addEventListener('click', () => choose(value))
    options.append(button)
    return { button, caption, value }
  })
  function translate() {
    const title = uiText(i18n, 'grid.ratios', '欄寬比例')
    label.textContent = title
    for (const { button, caption } of buttons) {
      const name = `${title} ${caption}`
      button.setAttribute('aria-label', name)
      button.title = name
    }
  }
  translate()
  return {
    el,
    translate,
    sync(value: string | undefined, disabled: boolean) {
      for (const preset of buttons) {
        preset.button.setAttribute(
          'aria-pressed',
          String(!!value && matchesGridRatio(value, preset.value)),
        )
        preset.button.disabled = disabled
      }
    },
    activeButton: () =>
      buttons.find(({ button }) => button.getAttribute('aria-pressed') === 'true')?.button,
  }
}

export const automaticGridUnits = ['px', 'rem', 'em'] as const
type AutomaticGridUnit = (typeof automaticGridUnits)[number]
export const automaticGridModes = ['auto-fit', 'auto-fill'] as const
type AutomaticGridMode = (typeof automaticGridModes)[number]

export function automaticGridMinimum(
  value: string,
): { amount: number; unit: AutomaticGridUnit; mode: AutomaticGridMode } | undefined {
  const normalized = value.toLowerCase().replace(/\s+/g, '')
  const tracks = /^repeat\((auto-fit|auto-fill),minmax\((.+),1fr\)\)$/.exec(normalized)
  if (!tracks) return
  const mode = tracks[1] as AutomaticGridMode
  const minimum = tracks[2]!
  const capped = /^min\(100%,([^,]+)\)$/.exec(minimum) ?? /^min\(([^,]+),100%\)$/.exec(minimum)
  const length = /^(\+?\d*\.?\d+(?:e[+-]?\d+)?)(px|rem|em)$/.exec(capped?.[1] ?? minimum)
  const amount = Number(length?.[1])
  if (length && Number.isFinite(amount) && amount > 0)
    return { amount, unit: length[2] as AutomaticGridUnit, mode }
}

function resolvedGridTrackWidths(value: string): { index: number; width: number }[] {
  const tracks = value.replace(/\[(?:\\.|[^\]\\])*\]/g, ' ').trim()
  if (!tracks) return []
  const widths: { index: number; width: number }[] = []
  for (const [index, track] of tracks.split(/\s+/).entries()) {
    if (!/^\d*\.?\d+(?:e[+-]?\d+)?px$/i.test(track)) return []
    const width = Number.parseFloat(track)
    if (!Number.isFinite(width)) return []
    widths.push({ index: index + 1, width })
  }
  return widths
}

export function renderedGridColumnWidths(value: string): { index: number; width: number }[] {
  return resolvedGridTrackWidths(value).filter(({ width }) => width > 0)
}

export const minGridTrackSize = 24
export type GridTrackAxis = 'column' | 'row'

export function measureGridAxis(
  element: HTMLElement,
  style: CSSStyleDeclaration,
  axis: GridTrackAxis,
) {
  const rows = axis === 'row'
  const resolved = resolvedGridTrackWidths(
    rows ? style.gridTemplateRows : style.gridTemplateColumns,
  )
  const sizes = resolved.filter(({ width }) => width > 0).map(({ width }) => width)
  const spacing = rows ? style.rowGap : style.columnGap
  const gap = spacing === 'normal' ? 0 : Number(spacing.replace(/px$/, ''))
  if (!Number.isFinite(gap) || (spacing !== 'normal' && !spacing.endsWith('px'))) return
  const paddingStart = parseFloat(rows ? style.paddingTop : style.paddingLeft) || 0
  const paddingEnd = parseFloat(rows ? style.paddingBottom : style.paddingRight) || 0
  const contentSize =
    (rows ? element.clientHeight : element.clientWidth) - paddingStart - paddingEnd
  const inset =
    paddingStart +
    (rows ? element.clientTop - element.scrollTop : element.clientLeft - element.scrollLeft)
  const slack = contentSize - sizes.reduce((sum, size) => sum + size, 0) - gap * (sizes.length - 1)
  return {
    trackCount: resolved.length,
    sizes,
    gap,
    inset,
    contentSize,
    slack,
    direction: !rows && style.direction === 'rtl' ? -1 : 1,
    alignment: rows ? style.alignContent : style.justifyContent,
  }
}

export function measureAdjustableGrid(
  element: HTMLElement,
  value: string,
  axis: GridTrackAxis = 'column',
) {
  const tracks = adjustableGridTracks(value)
  const style = tracks && element.ownerDocument.defaultView?.getComputedStyle(element)
  if (!tracks || !style?.writingMode.startsWith('horizontal')) return
  if (axis === 'row' && tracks.some((track) => track.unit === 'fr')) {
    // Auto-height grids can grow when the distribution of their flexible rows changes.
    const declaredHeight = element.style.blockSize || element.style.height
    const renderedHeight = parseFloat(style.blockSize)
    if (
      !/^\d*\.?\d+px$/.test(declaredHeight) ||
      !Number.isFinite(renderedHeight) ||
      Math.abs(parseFloat(declaredHeight) - renderedHeight) > 1
    )
      return
  }
  const grid = measureGridAxis(element, style, axis)
  if (
    !grid ||
    grid.sizes.length !== tracks.length ||
    grid.slack < -1 ||
    tracks.some(
      (track, index) => track.unit === 'px' && Math.abs(track.value - grid.sizes[index]!) > 1,
    )
  )
    return
  return { tracks, ...grid }
}

export function gridTrackAlignment(
  alignment: string,
  count: number,
  slack: number,
  direction: number,
) {
  switch (alignment.replace(/^(?:safe|unsafe) /, '')) {
    case 'center':
      return { offset: slack / 2, extraGap: 0 }
    case 'end':
    case 'flex-end':
      return { offset: slack, extraGap: 0 }
    case 'left':
      return { offset: direction < 0 ? slack : 0, extraGap: 0 }
    case 'right':
      return { offset: direction > 0 ? slack : 0, extraGap: 0 }
    case 'space-between':
      return { offset: 0, extraGap: count > 1 ? slack / (count - 1) : 0 }
    case 'space-around':
      return { offset: slack / count / 2, extraGap: slack / count }
    case 'space-evenly':
      return { offset: slack / (count + 1), extraGap: slack / (count + 1) }
    default:
      return { offset: 0, extraGap: 0 }
  }
}

export type MeasuredGridTracks = NonNullable<ReturnType<typeof measureAdjustableGrid>>

export function adjustableGridPair(grid: MeasuredGridTracks, index: number) {
  const leading = grid.sizes[index]
  const following = grid.sizes[index + 1]
  if (leading === undefined || following === undefined) return
  if (grid.slack > 1 && grid.tracks[index]?.unit !== grid.tracks[index + 1]?.unit) return
  const total = leading + following
  if (total <= minGridTrackSize * 2) return
  return { leading, following, total }
}

const containerTags = new Set([
  'div',
  'section',
  'article',
  'main',
  'aside',
  'header',
  'footer',
  'nav',
  'blockquote',
  'ul',
  'ol',
  'li',
  'figure',
  'form',
  'fieldset',
])
const leafTypes = new Set(['text', 'button', 'image', 'rich-text', 'shortcode'])

export function supportsGridColumns(node: ComponentNode): boolean {
  if (node.shortcode || leafTypes.has(node.type)) return false
  return node.tagName
    ? containerTags.has(node.tagName.toLowerCase())
    : node.type === 'section' || node.type === 'column' || node.type === 'root'
}

export function equalColumns(value = ''): number | undefined {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/\s*,\s*/g, ',')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
  const repeat = /^repeat\(([1-6]),minmax\(0,1fr\)\)$/.exec(normalized)
  if (repeat) return Number(repeat[1])
  const tracks = normalized.split(/\s+/)
  if (tracks.every((item) => item === 'minmax(0,1fr)')) return tracks.length
}

export function isGrid(display = ''): boolean {
  return /^(?:(?:inline|block)\s+grid|inline-grid|grid)$/i.test(display.trim())
}

export function validTracks(
  value: string,
  template: typeof gridColumnsProperty | typeof gridRowsProperty = property,
): boolean {
  if (/[;<>{}\\]/.test(value)) return false
  // CSS.supports 會自動補部分結尾括號，先確認輸入的軌道定義完整。
  const expected: string[] = []
  for (const part of value.match(/[()[\]]/g) ?? []) {
    if (part === '(') expected.push(')')
    else if (part === '[') expected.push(']')
    else if (expected.pop() !== part) return false
  }
  return expected.length === 0 && CSS.supports(template, value)
}

export function createGridColumns(
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  i18n?: I18n,
  acceptsCustomGridTracks?: (value: string) => boolean,
) {
  const events = new AbortController()
  const { signal } = events
  const el = document.createElement('div')
  el.className = 'sigil-grid-columns'
  el.setAttribute('role', 'group')
  const heading = document.createElement('h4')
  heading.id = 'sigil-grid-' + createId()
  heading.className = 'sigil-grid-title'
  el.setAttribute('aria-labelledby', heading.id)
  const presets = document.createElement('div')
  presets.className = 'sigil-grid-presets'
  const buttons = Array.from({ length: 6 }, (_, index) => {
    const count = index + 1
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.dataset.gridColumns = String(count)
    const swatch = document.createElement('span')
    swatch.className = 'sigil-grid-swatch'
    swatch.setAttribute('aria-hidden', 'true')
    for (let i = 0; i < count; i++) swatch.append(document.createElement('span'))
    const number = document.createElement('span')
    number.textContent = String(count)
    button.append(swatch, number)
    presets.append(button)
    button.addEventListener(
      'click',
      () => {
        draft = false
        apply(equalGridTracks(count), count)
      },
      { signal },
    )
    return button
  })
  const label = document.createElement('label')
  label.className = 'sigil-field'
  const caption = document.createElement('span')
  caption.className = 'sigil-field-label'
  const custom = document.createElement('input')
  custom.type = 'text'
  custom.className = 'sigil-input'
  custom.dataset.gridCustom = ''
  custom.placeholder = '1fr 2fr'
  custom.spellcheck = false
  const ratios = createGridRatioPresets(el.ownerDocument, i18n, (value) => {
    custom.value = lastValue && matchesGridRatio(lastValue, value) ? lastValue : value
    commit()
  })
  const error = document.createElement('small')
  error.id = heading.id + '-error'
  error.className = 'sigil-grid-error'
  error.setAttribute('role', 'alert')
  error.hidden = true
  const inheritance = document.createElement('div')
  inheritance.className = 'sigil-grid-inheritance'
  const source = document.createElement('small')
  source.className = 'sigil-style-source'
  source.id = heading.id + '-source'
  const reset = document.createElement('button')
  reset.type = 'button'
  reset.className = 'sigil-btn sigil-btn--ghost'
  reset.dataset.gridInherit = ''
  custom.setAttribute(
    'aria-describedby',
    [device !== 'desktop' && source.id, error.id].filter(Boolean).join(' '),
  )
  label.append(caption, custom)
  el.append(heading, presets, ratios.el, label, error)
  if (device !== 'desktop') {
    inheritance.append(source, reset)
    el.append(inheritance)
  }
  let draft = false
  let composing = false
  let lastValue: string | undefined
  let errorKind: 'invalid' | 'unsupported' | undefined

  function selected(): ComponentNode | undefined {
    if (signal.aborted || engine.getSelection() !== node.id) return
    const current = findNode(engine.getTree(), node.id)
    return current && supportsGridColumns(current) ? current : undefined
  }

  function showError(kind?: 'invalid' | 'unsupported'): void {
    errorKind = kind
    error.hidden = !kind
    const message =
      kind === 'unsupported'
        ? uiText(i18n, 'grid.unsupported', '此網站不支援這種欄寬設定。')
        : kind === 'invalid'
          ? uiText(i18n, 'grid.invalid', '請輸入有效的 CSS 欄寬。')
          : ''
    if (error.textContent !== message) error.textContent = message
    if (kind) custom.setAttribute('aria-invalid', 'true')
    else custom.removeAttribute('aria-invalid')
  }

  function sync(): void {
    const current = selected()
    const value = current && getDeviceStyleValue(current, device, property)
    const disabled = !current || !!current.locked
    const grid = current && isGrid(getEffectiveStyle(current, device).display)
    const count = grid ? equalColumns(value?.effective) : undefined
    buttons.forEach((button, i) => {
      button.disabled = disabled
      button.setAttribute('aria-pressed', String(count === i + 1))
    })
    ratios.sync(grid ? value?.effective : undefined, disabled)
    custom.disabled = disabled
    reset.disabled = disabled || value?.override === undefined
    if (disabled || value?.effective !== lastValue) draft = false
    lastValue = value?.effective
    if (!draft) {
      if (custom.value !== (lastValue ?? '')) custom.value = lastValue ?? ''
      showError()
    }
    if (value?.override !== undefined) source.textContent = uiText(i18n, 'style.override', '覆寫')
    else if (value?.source) {
      source.textContent =
        uiText(i18n, 'style.inherit', '繼承') + ' ' + deviceLabel(value.source, i18n)
    } else source.textContent = uiText(i18n, 'style.unset', '未設定')
  }

  function apply(next: string, count?: number): void {
    const current = selected()
    if (!current || current.locked) return
    const style = getEffectiveStyle(current, device)
    const changes: Style = {}
    if (next) {
      if (!isGrid(style.display)) changes.display = 'grid'
      if (
        count === undefined ? style[property] !== next : equalColumns(style[property]) !== count
      ) {
        changes[property] = next
      }
    } else if (getDeviceStyleValue(current, device, property).override !== undefined) {
      changes[property] = ''
    }
    if (Object.keys(changes).length) {
      engine.update(
        node.id,
        device === 'desktop' ? { style: changes } : { responsiveStyles: { [device]: changes } },
      )
    }
    sync()
  }

  function commit(): boolean {
    if (custom.disabled || composing || signal.aborted) return false
    const value = custom.value.trim()
    if (value === (lastValue ?? '')) {
      draft = false
      sync()
      return true
    }
    if (value) {
      if (!validTracks(value)) {
        draft = true
        showError('invalid')
        return false
      }
      if (acceptsCustomGridTracks && !acceptsCustomGridTracks(value)) {
        draft = true
        showError('unsupported')
        return false
      }
    }
    draft = false
    apply(value)
    return true
  }
  custom.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  custom.addEventListener(
    'compositionend',
    () => {
      composing = false
    },
    { signal },
  )
  custom.addEventListener(
    'input',
    () => {
      draft = true
      showError()
    },
    { signal },
  )
  custom.addEventListener('change', commit, { signal })
  custom.addEventListener('blur', commit, { signal })
  custom.addEventListener(
    'keydown',
    (event) => {
      const save =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 's'
      if (save) {
        if (event.isComposing || event.keyCode === 229 || !commit()) {
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }
      if (event.isComposing || event.keyCode === 229 || composing) return
      if (event.key !== 'Enter' && event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Enter') commit()
      else {
        draft = false
        sync()
      }
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (!(event.target instanceof HTMLButtonElement)) return
      if (
        event.key === 'Delete' ||
        event.key === 'Backspace' ||
        ((event.ctrlKey || event.metaKey) && ['c', 'x', 'v'].includes(event.key.toLowerCase()))
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
    { signal },
  )
  reset.addEventListener(
    'click',
    () => {
      const hadFocus = document.activeElement === reset
      draft = false
      apply('')
      if (hadFocus && reset.disabled) {
        const activePreset = buttons.find(
          (button) => button.getAttribute('aria-pressed') === 'true',
        )
        ;(activePreset ?? ratios.activeButton() ?? custom).focus({ preventScroll: true })
      }
    },
    { signal },
  )

  function refreshLocale(): void {
    heading.textContent = uiText(i18n, 'grid.title', '格線欄數')
    caption.textContent = uiText(i18n, 'grid.custom', '自訂欄寬')
    reset.textContent = uiText(i18n, 'grid.inherit', '沿用上層欄寬')
    ratios.translate()
    for (const button of buttons) {
      const count = button.dataset.gridColumns!
      const caption =
        count === '1'
          ? uiText(i18n, 'grid.one', '1 欄')
          : uiText(i18n, 'grid.count', '{count} 欄').replace('{count}', count)
      button.setAttribute('aria-label', caption)
      button.title = caption
    }
    if (errorKind) showError(errorKind)
    sync()
  }
  refreshLocale()
  const unsubscribeLocale = subscribeLocale(i18n, refreshLocale)
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'selection') {
      draft = false
      sync()
    } else if (
      event.type === 'patch' &&
      event.patch.type === 'update' &&
      event.patch.id === node.id
    ) {
      if (event.patch.style || event.patch.responsiveStyles || event.patch.locked !== undefined)
        sync()
    } else if (
      event.type === 'patch' &&
      (event.patch.type === 'remove' || event.patch.type === 'replace')
    )
      sync()
  })
  return {
    el,
    destroy() {
      events.abort()
      unsubscribeLocale()
      unsubscribe()
    },
  }
}
