import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
  type AppearanceValueField,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'

const rotate = 'rotate'
const scale = 'scale'
type Property = typeof rotate | typeof scale
type Orientation = { degrees: number; horizontal: boolean; vertical: boolean }
type Availability = Record<Property, boolean>

function wrapAngle(degrees: number): number {
  return degrees >= -180 && degrees < 180
    ? degrees
    : Number((((((degrees + 180) % 360) + 360) % 360) - 180).toFixed(8))
}

function computedRotation(value: string): number | undefined {
  if (value === 'none') return 0
  const match =
    /^(?:z\s+|0\s+0\s+1\s+)?([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)$/i.exec(
      value,
    )
  if (!match) return
  const degreesPerUnit: Record<string, number> = {
    deg: 1,
    grad: 0.9,
    rad: 180 / Math.PI,
    turn: 360,
  }
  const degrees = Number(match[1]) * degreesPerUnit[match[2]!.toLowerCase()]!
  if (Number.isFinite(degrees)) return wrapAngle(degrees)
}

function computedScale(value: string): [number, number] | undefined {
  if (value === 'none') return [1, 1]
  const values = value
    .split(/\s+/)
    .map((entry) => (entry.endsWith('%') ? Number(entry.slice(0, -1)) / 100 : Number(entry)))
  const [x, y = x, z = 1] = values
  if (values.length <= 3 && x && y && Number.isFinite(x) && Number.isFinite(y) && z === 1)
    return [x, y]
}

function readOrientation(raw: string): Orientation | undefined {
  const [angle, horizontal, vertical] = raw.split(' ')
  const degrees = Number(angle)
  if (
    !angle ||
    !Number.isFinite(degrees) ||
    degrees < -180 ||
    degrees > 180 ||
    !/^[01]$/.test(horizontal ?? '') ||
    !/^[01]$/.test(vertical ?? '')
  )
    return
  return { degrees: wrapAngle(degrees), horizontal: horizontal === '1', vertical: vertical === '1' }
}

function writeOrientation(value: Orientation): string {
  return [value.degrees, Number(value.horizontal), Number(value.vertical)].join(' ')
}

export function createCanvasOrientationDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [rotate]: ['17deg', '43deg'], [scale]: ['-1 1', '1 -1'] },
    undefined,
    { [rotate]: [rotate], [scale]: [scale] },
  )
  if (!preview) return
  const angle = computedRotation(preview.initial.rotate)
  const axes = computedScale(preview.initial.scale)
  const editable: Availability = {
    rotate: angle !== undefined && !preview.protectedProperties.has(rotate),
    scale: !!axes && !preview.protectedProperties.has(scale),
  }
  const [x, y] = axes ?? [1, 1]
  const initial = { degrees: angle ?? 0, horizontal: x < 0, vertical: y < 0 }
  const resettable = ([rotate, scale] as const).filter(
    (property) => editable[property] && preview.canInheritScope(property),
  )
  const resetScope = resettable.length === 1 ? resettable[0] : undefined
  let pending: Partial<Record<Property, string>> = {}
  let usingInherited = false

  const changed = () => Object.keys(pending).length > 0
  function allowed(declarations: Partial<Record<Property, string>>): boolean {
    try {
      return Object.entries(declarations).every(
        ([property, value]) => acceptsStyleDeclaration?.(property, value) !== false,
      )
    } catch {
      return false
    }
  }

  return {
    kind: 'orientation' as const,
    editable,
    value: () => writeOrientation(initial),
    changed,
    protected: () => !editable.rotate && !editable.scale,
    canInherit: () => resettable.length > 0,
    comparison: preview.comparison,
    set(_scope: typeof rotate, raw: string): AppearanceResult {
      if (!preview.valid() || preview.comparison.showingOriginal) return 'unchanged'
      usingInherited = false
      const value = readOrientation(raw)
      const changes: Partial<Record<Property, string>> = {}
      if (value) {
        if (editable.rotate && value.degrees !== initial.degrees)
          changes.rotate = `${value.degrees}deg`
        if (
          editable.scale &&
          (value.horizontal !== initial.horizontal || value.vertical !== initial.vertical)
        ) {
          changes.scale = `${value.horizontal ? -Math.abs(x) : Math.abs(x)} ${value.vertical ? -Math.abs(y) : Math.abs(y)}`
        }
      }
      const unsupported = !allowed(changes)
      pending = unsupported ? {} : changes
      preview.show(pending)
      return !value ? 'invalid' : unsupported ? 'unsupported' : changed() ? 'changed' : 'unchanged'
    },
    inherit() {
      if (resettable.length && preview.previewInheritance(resetScope)) {
        usingInherited = true
        return true
      }
      preview.show(pending)
      return false
    },
    resume() {
      usingInherited = false
      preview.show(pending)
    },
    apply() {
      if (usingInherited) return preview.applyInheritance(resetScope) === 'applied'
      return changed() && allowed(pending) && preview.apply(pending) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const labels = {
  title: ['旋轉與翻轉', 'Rotate and flip'],
  value: ['角度（°）', 'Angle (°)'],
  hint: ['', ''],
  presets: ['旋轉預設', 'Rotation presets'],
  original: ['查看原方向', 'Show original orientation'],
  originalShown: ['畫布目前顯示原方向。', 'The canvas is showing the original orientation.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited orientation'],
  inherited: [
    '套用後會移除此裝置可編輯的旋轉與翻轉覆寫。',
    'Applying removes the editable orientation overrides for this device.',
  ],
  edit: ['返回方向編輯', 'Back to orientation settings'],
  apply: ['套用方向', 'Apply orientation'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '目前的 CSS 方向設定無法在這裡調整。',
    'The current CSS orientation cannot be adjusted here.',
  ],
  invalid: ['請輸入 −180 至 180 度的角度。', 'Enter an angle from −180 to 180 degrees.'],
  unsupported: ['這個方向無法儲存。', 'This orientation cannot be saved.'],
  failed: [
    '未能套用方向。請檢查頁面樣式，或取消調整。',
    'Could not apply the orientation. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited orientation could not be previewed.'],
} as const

export function createCanvasOrientationControls(
  options: AppearanceControlsOptions<typeof rotate> & { editable: Availability },
) {
  const { editable, i18n } = options
  return createCanvasAppearanceControls({
    ...options,
    name: 'orientation',
    primary: rotate,
    labels,
    presets: [],
    detail: () =>
      editable.rotate === editable.scale
        ? undefined
        : editable.rotate
          ? ['目前的 CSS 縮放設定無法在這裡翻轉。', 'The current CSS scale cannot be flipped here.']
          : [
              '目前的 CSS 旋轉設定無法在這裡改變角度。',
              'The current CSS rotation cannot be adjusted here.',
            ],
    valueField: (doc, onInput) => {
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-orientation'
      const row = doc.createElement('div')
      row.className = 'sigil-appearance-range-field'
      const field = doc.createElement('label')
      const caption = doc.createElement('span')
      const angle = doc.createElement('input')
      angle.type = 'number'
      angle.required = true
      angle.inputMode = 'decimal'
      angle.step = 'any'
      const slider = doc.createElement('input')
      slider.type = 'range'
      for (const control of [angle, slider]) {
        control.min = '-180'
        control.max = '180'
      }
      field.append(caption, angle)
      row.append(field, slider)
      const actions = doc.createElement('div')
      actions.className = 'sigil-appearance-actions'
      function button() {
        const control = doc.createElement('button')
        control.type = 'button'
        actions.append(control)
        return control
      }
      const left = button()
      const right = button()
      const horizontal = button()
      const vertical = button()
      element.append(row, actions)
      let flipX = false
      let flipY = false
      slider.addEventListener('input', () => {
        angle.value = slider.value
        onInput()
      })
      angle.addEventListener('input', onInput)
      function turn(step: number) {
        angle.value = String(wrapAngle(angle.valueAsNumber + step))
        onInput()
      }
      left.addEventListener('click', () => turn(-90))
      right.addEventListener('click', () => turn(90))
      horizontal.addEventListener('click', () => {
        flipX = !flipX
        onInput()
      })
      vertical.addEventListener('click', () => {
        flipY = !flipY
        onInput()
      })

      return {
        element,
        focusTarget: editable.rotate ? angle : horizontal,
        read: () =>
          angle.validity.valid && angle.value
            ? writeOrientation({ degrees: angle.valueAsNumber, horizontal: flipX, vertical: flipY })
            : '',
        write(raw) {
          const value = readOrientation(raw)!
          angle.value = String(value.degrees)
          flipX = value.horizontal
          flipY = value.vertical
        },
        refresh(state) {
          const t = (key: string, zh: string, en: string) =>
            uiText(i18n, 'canvas.orientation_' + key, state.language ? en : zh)
          caption.textContent = state.label
          slider.setAttribute('aria-label', t('slider', '旋轉角度滑桿', 'Rotation angle slider'))
          left.textContent = t('left', '逆轉 90°', 'Left 90°')
          right.textContent = t('right', '順轉 90°', 'Right 90°')
          horizontal.textContent = t('horizontal', '水平翻轉', 'Flip horizontally')
          vertical.textContent = t('vertical', '垂直翻轉', 'Flip vertically')
          if (angle.validity.valid && angle.value) slider.value = angle.value
          slider.setAttribute('aria-valuetext', slider.value + '°')
          angle.disabled = slider.disabled = state.disabled || !editable.rotate
          left.disabled = right.disabled = angle.disabled || !angle.validity.valid
          horizontal.disabled = vertical.disabled = state.disabled || !editable.scale
          horizontal.setAttribute('aria-pressed', String(flipX))
          vertical.setAttribute('aria-pressed', String(flipY))
          angle.setAttribute('aria-invalid', String(state.invalid && !angle.validity.valid))
          for (const control of [angle, slider, left, right, horizontal, vertical])
            control.setAttribute('aria-describedby', state.statusId)
        },
      } satisfies AppearanceValueField
    },
  })
}
