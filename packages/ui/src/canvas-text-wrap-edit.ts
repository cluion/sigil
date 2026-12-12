import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview, keepLayoutPreviewInFrame } from './canvas-layout-preview.js'
import { readPreviewLineLayout } from './preview-sections.js'

const labelsByProperty = {
  'text-wrap-style': ['換行分布', 'Line balance'],
  'overflow-wrap': ['長字與網址', 'Long words and URLs'],
  'white-space': ['空白與換行', 'Whitespace'],
} as const
export type CanvasTextWrapScope = keyof typeof labelsByProperty
type Scope = CanvasTextWrapScope
type Values = Partial<Record<Scope, string>>
type Choice = readonly [value: string, zh: string, en: string]
const choices: Record<Scope, readonly Choice[]> = {
  'text-wrap-style': [
    ['auto', '自動分行', 'Automatic'],
    ['balance', '平衡各行長度', 'Balance line lengths'],
    ['pretty', '改善段落斷行', 'Improve paragraph wrapping'],
  ],
  'overflow-wrap': [
    ['normal', '一般斷行', 'Normal word breaks'],
    ['anywhere', '允許長字換行', 'Wrap long words'],
  ],
  'white-space': [
    ['normal', '一般換行', 'Wrap normally'],
    ['nowrap', '不換行', 'No wrapping'],
    ['pre-wrap', '保留空格與換行', 'Preserve spaces and breaks'],
  ],
}

export function createCanvasTextWrapDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const view = element.ownerDocument.defaultView!
  const supports = (scope: Scope, value: string) => view.CSS?.supports(scope, value) ?? false
  const available = (Object.keys(choices) as Scope[]).filter((scope) =>
    choices[scope].some(([value]) => supports(scope, value)),
  )
  const primary = available[0]
  if (!primary) return
  const probes = {
    'text-wrap-style': choices['text-wrap-style'].map(([value]) => value),
    'overflow-wrap': choices['overflow-wrap'].map(([value]) => value),
    'white-space': choices['white-space'].map(([value]) => value),
  }
  const scopes: Partial<typeof labelsByProperty> = Object.fromEntries(
    available.map((scope) => [scope, labelsByProperty[scope]]),
  )
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    probes,
    undefined,
    {
      'text-wrap-style': ['text-wrap-style'],
      'overflow-wrap': ['overflow-wrap'],
      'white-space': ['white-space'],
    },
  )
  if (!preview) return
  const pending: Values = {}
  let inheriting: Scope | undefined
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
    kind: 'text-wrap' as const,
    scopes,
    primary,
    presets: available.flatMap((scope) =>
      choices[scope]
        .filter(([value]) => supports(scope, value))
        .map(([value, zh, en]) => ({ scope, value, label: [zh, en] as const })),
    ),
    value: (scope: Scope) => pending[scope] ?? preview.initial[scope],
    changed: () => available.some((scope) => pending[scope] !== undefined),
    protected: (scope: Scope) => preview.protectedProperties.has(scope),
    canInherit: (scope: Scope) => preview.canInheritScope(scope),
    comparison: preview.comparison,
    measurement() {
      const style = view.getComputedStyle(element)
      const layout = readPreviewLineLayout(element)
      const lines = layout?.lines
      const page = element.ownerDocument.scrollingElement
      const excess =
        layout &&
        layout.lines.reduce(
          (max, { start, length }) => Math.max(max, -start, start + length - layout.inlineSize),
          0,
        )
      return {
        lines: lines?.length,
        last: lines?.at(-1)?.length,
        excess,
        pageOverflow: page && Math.max(0, page.scrollWidth - page.clientWidth),
        noWrap:
          style.getPropertyValue('text-wrap-mode') === 'nowrap' ||
          /^(nowrap|pre)$/.test(style.whiteSpace),
      }
    },
    set(scope: Scope, value: string): AppearanceResult {
      if (
        !preview.valid() ||
        preview.protectedProperties.has(scope) ||
        preview.comparison.showingOriginal
      )
        return 'unchanged'
      inheriting = undefined
      const valid = choices[scope].some(([choice]) => choice === value) && supports(scope, value)
      const unsupported = valid && !allowed(scope, value)
      delete pending[scope]
      if (valid && !unsupported && value !== preview.initial[scope]) pending[scope] = value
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
      if (available.some((scope) => changes[scope] && !allowed(scope, changes[scope]!)))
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
  title: ['調整文字換行', 'Adjust text wrapping'],
  scope: ['換行項目', 'Wrapping property'],
  value: ['換行方式', 'Wrapping mode'],
  hint: ['', ''],
  presets: ['換行方式', 'Wrapping modes'],
  original: ['查看原換行', 'View original'],
  originalShown: ['畫布目前顯示原有換行。', 'The canvas is showing the original wrapping.'],
  resume: ['回到試排', 'Back to preview'],
  inherit: ['預覽繼承值', 'Preview inherited value'],
  inherited: ['套用時會移除這項裝置覆寫。', 'Applying removes this device override.'],
  edit: ['繼續編輯換行', 'Back to wrapping edits'],
  apply: ['套用文字換行', 'Apply text wrapping'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '目前有較高優先順序的 CSS 控制這項設定。',
    'A higher-priority CSS declaration controls this setting.',
  ],
  invalid: ['這個瀏覽器無法使用此換行方式。', 'This browser does not support this wrapping mode.'],
  unsupported: ['此網站無法儲存這個換行方式。', 'This site cannot save this wrapping mode.'],
  failed: ['未能套用文字換行。', 'Could not apply text wrapping.'],
  inheritFailed: ['目前無法預覽移除覆寫。', 'Could not preview removing the override.'],
} as const

export function createCanvasTextWrapControls(
  options: AppearanceControlsOptions<Scope> & {
    trialScope?: Scope
    draft: Pick<
      NonNullable<ReturnType<typeof createCanvasTextWrapDraft>>,
      'measurement' | 'primary' | 'scopes' | 'presets'
    >
  },
) {
  const draft = options.draft
  const trialScope = options.trialScope
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: 'text-wrap',
    primary: trialScope && draft.scopes[trialScope] ? trialScope : draft.primary,
    scopes: draft.scopes,
    labels,
    presets: draft.presets,
    valueField: false,
    compactInheritance: true,
    announceDetail: true,
    pinDetail: !!trialScope,
    detail(scope) {
      const { lines, last, excess, noWrap, pageOverflow } = draft.measurement()
      const size = last && Math.round(last)
      const overflow = excess && excess >= 2 && Math.round(excess)
      const showPageWidth = !!trialScope && pageOverflow !== null
      return [
        [
          lines && `約 ${lines} 行`,
          overflow ? `超出文字區 ${overflow} px` : lines && lines > 1 && size && `末行 ${size} px`,
          showPageWidth && (pageOverflow ? `頁面橫向溢出 ${pageOverflow} px` : '頁面符合預覽寬度'),
          noWrap && scope !== 'white-space' && '目前不換行，可在「空白與換行」調整。',
        ]
          .filter(Boolean)
          .join(' · '),
        [
          lines && `About ${lines} ${lines === 1 ? 'line' : 'lines'}`,
          overflow
            ? `${overflow} px beyond the text area`
            : lines && lines > 1 && size && `Last line ${size} px`,
          showPageWidth &&
            (pageOverflow ? `Page overflow ${pageOverflow} px` : 'Page fits the preview width'),
          noWrap && scope !== 'white-space' && 'Wrapping is off. Change this under Whitespace.',
        ]
          .filter(Boolean)
          .join(' · '),
      ]
    },
  })
}
