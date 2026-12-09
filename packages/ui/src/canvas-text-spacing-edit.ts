import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview, keepLayoutPreviewInFrame } from './canvas-layout-preview.js'
import { measurePreviewHeading } from './preview-sections.js'
import { validTypography } from './typography.js'

const scopes = {
  'line-height': ['行高', 'Line height'],
  'letter-spacing': ['字距', 'Letter spacing'],
} as const
type Scope = keyof typeof scopes
type Values = Partial<Record<Scope, string>>
const scopesInOrder = Object.keys(scopes) as Scope[]
const bareNumber = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/

export function createCanvasTextSpacingDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { 'line-height': ['1', '2.7'], 'letter-spacing': ['0px', '4px'] },
    undefined,
    { 'line-height': ['line-height'], 'letter-spacing': ['letter-spacing'] },
  )
  if (!preview) return
  const initial = {
    'line-height': element.style.lineHeight || preview.initial['line-height'],
    'letter-spacing': element.style.letterSpacing || preview.initial['letter-spacing'],
  }
  const pending: Values = {}
  let inheriting: Scope | undefined
  const controlled = (scope: Scope) => preview.protectedProperties.has(scope)
  function allowed(scope: Scope, value: string) {
    try {
      return acceptsStyleDeclaration?.(scope, value) !== false
    } catch {
      return false
    }
  }
  function remaining(scope: Scope): Values {
    const changes = { ...pending }
    delete changes[scope]
    return changes
  }
  return {
    kind: 'text-spacing' as const,
    value: (scope: Scope) => pending[scope] ?? initial[scope],
    changed: () => Object.keys(pending).length > 0,
    protected: controlled,
    canInherit: (scope: Scope) => preview.canInheritScope(scope),
    comparison: preview.comparison,
    measurement() {
      const style = element.ownerDocument.defaultView!.getComputedStyle(element)
      return {
        height: style.lineHeight,
        spacing: style.letterSpacing,
        lines: measurePreviewHeading(element, true).lines,
      }
    },
    set(scope: Scope, raw: string): AppearanceResult {
      if (!preview.valid() || controlled(scope) || preview.comparison.showingOriginal)
        return 'unchanged'
      inheriting = undefined
      const text = raw.trim()
      const value =
        scope === 'letter-spacing' && bareNumber.test(text) && Number.isFinite(Number(text))
          ? `${Number(text)}px`
          : text
      const valid = validTypography(scope, value)
      const unsupported = valid && !allowed(scope, value)
      delete pending[scope]
      if (valid && !unsupported && value !== initial[scope]) pending[scope] = value
      preview.show(pending)
      keepLayoutPreviewInFrame(element)
      return !valid
        ? 'invalid'
        : unsupported
          ? 'unsupported'
          : pending[scope]
            ? 'changed'
            : 'unchanged'
    },
    inherit(scope: Scope) {
      const accepted = preview.previewInheritance(scope, remaining(scope))
      inheriting = accepted ? scope : undefined
      if (!accepted) preview.show(pending)
      keepLayoutPreviewInFrame(element)
      return accepted
    },
    resume() {
      inheriting = undefined
      preview.show(pending)
      keepLayoutPreviewInFrame(element)
    },
    apply() {
      const changes = inheriting ? remaining(inheriting) : pending
      if (scopesInOrder.some((scope) => changes[scope] && !allowed(scope, changes[scope]!)))
        return false
      const result = inheriting
        ? preview.applyInheritance(inheriting, changes)
        : preview.apply(changes)
      return result === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const labels = {
  title: ['調整文字間距', 'Adjust text spacing'],
  scope: ['調整項目', 'Spacing property'],
  value: ['間距值', 'Spacing value'],
  hint: ['行高如 1.45，字距如 0.02em', 'Line height e.g. 1.45, letter spacing e.g. 0.02em'],
  presets: ['常用間距', 'Common spacing values'],
  original: ['查看原排版', 'Show original typography'],
  originalShown: ['畫布目前顯示原排版。', 'The canvas is showing the original typography.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽移除這項覆寫', 'Preview without this override'],
  inherited: ['套用時會移除這項裝置覆寫。', 'Applying removes this device override.'],
  edit: ['繼續編輯間距', 'Back to spacing edits'],
  apply: ['套用文字間距', 'Apply text spacing'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '這項間距由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls this spacing.',
  ],
  invalid: ['請輸入有效的 CSS 間距。', 'Enter a valid CSS spacing value.'],
  unsupported: ['這個間距值無法儲存。', 'This spacing value cannot be saved.'],
  failed: ['未能套用文字間距。', 'Could not apply the text spacing.'],
  inheritFailed: ['目前無法預覽移除覆寫。', 'Could not preview removing the override.'],
} as const

export function createCanvasTextSpacingControls(
  options: AppearanceControlsOptions<Scope> & {
    draft: Pick<NonNullable<ReturnType<typeof createCanvasTextSpacingDraft>>, 'measurement'>
  },
) {
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: 'text-spacing',
    primary: 'line-height',
    scopes,
    labels,
    presets: [
      { scope: 'line-height', value: '1.2' },
      { scope: 'line-height', value: '1.5' },
      { scope: 'line-height', value: '1.8' },
      { scope: 'letter-spacing', value: '-0.5px' },
      { scope: 'letter-spacing', value: 'normal', label: ['自動', 'Normal'] },
      { scope: 'letter-spacing', value: '0.5px' },
      { scope: 'letter-spacing', value: '1px' },
    ],
    compactInheritance: true,
    announceDetail: true,
    detail() {
      const { height, spacing, lines } = options.draft.measurement()
      return [
        [
          `行高 ${height} · 字距 ${spacing === 'normal' ? '自動' : spacing}`,
          lines && `約 ${lines} 行`,
        ]
          .filter(Boolean)
          .join(' · '),
        [
          `Line height ${height} · Letter spacing ${spacing}`,
          lines && `About ${lines} ${lines === 1 ? 'line' : 'lines'}`,
        ]
          .filter(Boolean)
          .join(' · '),
      ]
    },
  })
}
