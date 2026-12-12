import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { createRadiusGrips } from './canvas-radius-grips.js'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
} from './canvas-appearance-controls.js'

const borderRadius = 'border-radius'
const radiusScopes = {
  [borderRadius]: ['全部四角', 'All corners'],
  'border-top-left-radius': ['左上角', 'Top left'],
  'border-top-right-radius': ['右上角', 'Top right'],
  'border-bottom-right-radius': ['右下角', 'Bottom right'],
  'border-bottom-left-radius': ['左下角', 'Bottom left'],
} as const
export type RadiusScope = keyof typeof radiusScopes
const radiusProperties = Object.keys(radiusScopes) as RadiusScope[]
const probes = Object.fromEntries(
  radiusProperties.map((property) => [property, ['1px', '2px']]),
) as Record<RadiusScope, string[]>
const cornerProperties = radiusProperties.slice(1)

export function createCanvasRadiusDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    probes,
    { [borderRadius]: cornerProperties },
    {
      [borderRadius]: [
        borderRadius,
        ...cornerProperties,
        'border-start-start-radius',
        'border-start-end-radius',
        'border-end-end-radius',
        'border-end-start-radius',
      ],
    },
  )
  if (!preview) return
  const scratch = element.ownerDocument.createElement('span').style
  let pending: Partial<Record<RadiusScope, string>> = {}
  let usingInherited = false

  function allowed(property: RadiusScope, value: string): boolean {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  const set = (
    property: RadiusScope,
    raw: string,
  ): 'changed' | 'unchanged' | 'invalid' | 'unsupported' => {
    if (
      !preview.valid() ||
      preview.protectedProperties.has(property) ||
      preview.comparison.showingOriginal
    )
      return 'unchanged'
    usingInherited = false
    const value = raw.trim()
    scratch.cssText = ''
    scratch.setProperty(property, /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? value + 'px' : value)
    const next = scratch.getPropertyValue(property)
    const unsupported = !!next && !allowed(property, next)
    if (next && !unsupported && property === borderRadius) pending = {}
    else delete pending[property]
    let baseline = preview.initial[property] || '0px'
    if (property !== borderRadius && pending[borderRadius]) {
      scratch.cssText = ''
      scratch.setProperty(borderRadius, pending[borderRadius])
      baseline = scratch.getPropertyValue(property)
    }
    if (next && !unsupported && next !== baseline) pending[property] = next
    preview.show(pending)
    return !next
      ? 'invalid'
      : unsupported
        ? 'unsupported'
        : pending[property]
          ? 'changed'
          : 'unchanged'
  }

  return {
    kind: 'radius' as const,
    value(property: RadiusScope) {
      return (
        ((property !== borderRadius || !cornerProperties.some((corner) => pending[corner])) &&
          pending[property]) ||
        element.ownerDocument.defaultView!.getComputedStyle(element).getPropertyValue(property) ||
        '0px'
      )
    },
    changed: () => Object.keys(pending).length > 0,
    accepts: allowed,
    checkpoint() {
      // An all-corners drag can replace both the shorthand and several corner overrides.
      const saved = { ...pending }
      return () => {
        if (!preview.valid() || preview.comparison.showingOriginal || usingInherited) return
        pending = { ...saved }
        preview.show(pending)
      }
    },
    protected: (property: RadiusScope) => preview.protectedProperties.has(property),
    canInherit: () => preview.canInheritScope(),
    comparison: preview.comparison,
    set,
    inherit() {
      if (preview.previewInheritance()) {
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
      if (
        !usingInherited &&
        radiusProperties.some((property) => {
          const value = pending[property]
          return !!value && !allowed(property, value)
        })
      )
        return false
      return (usingInherited ? preview.applyInheritance() : preview.apply(pending)) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const labels = {
  title: ['調整圓角', 'Adjust corner radius'],
  value: ['圓角', 'Corner radius'],
  scope: ['範圍', 'Corners'],
  hint: ['例如 12px、50% 或 16px 4px', 'For example 12px, 50%, or 16px 4px'],
  cornerHint: ['例如 12px、50% 或 8px 16px', 'For example 12px, 50%, or 8px 16px'],
  presets: ['圓角預設', 'Corner radius presets'],
  original: ['查看原圓角', 'Show original radius'],
  originalShown: ['畫布目前顯示原圓角。', 'The canvas is showing the original radius.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited radius'],
  inherited: [
    '套用後會移除此裝置的所有圓角覆寫。',
    'Applying removes all radius overrides for this device.',
  ],
  edit: ['返回圓角編輯', 'Back to radius settings'],
  apply: ['套用圓角', 'Apply radius'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '這個範圍的圓角由較高優先順序的 CSS 宣告控制。',
    'Higher-priority CSS controls the radius in this scope.',
  ],
  invalid: [
    '請輸入有效的 CSS 圓角，例如 12px 或 50%。',
    'Enter a valid CSS radius, such as 12px or 50%.',
  ],
  unsupported: ['這個圓角值無法儲存。', 'This radius value cannot be saved.'],
  failed: [
    '未能套用圓角。請檢查頁面樣式，或取消調整。',
    'Could not apply the radius. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited radius could not be previewed.'],
} as const

export function createCanvasRadiusControls(
  options: AppearanceControlsOptions<RadiusScope> & {
    iframe: HTMLIFrameElement
    target: HTMLElement
    draft: NonNullable<ReturnType<typeof createCanvasRadiusDraft>>
  },
) {
  return createCanvasAppearanceControls({
    ...options,
    name: 'radius',
    primary: borderRadius,
    scopes: radiusScopes,
    labels,
    feedback: (choose, selectScope) =>
      createRadiusGrips({
        ...options,
        labels: radiusScopes,
        choose: (value) => choose(value, { keepFocus: true }),
        selectScope,
      }),
    presets: ['0px', '8px', '16px', '24px', '50%'].map((value) => ({ value })),
  })
}
