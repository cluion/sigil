import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview, keepLayoutPreviewInFrame } from './canvas-layout-preview.js'
import { visibleGridItemBoxes } from './grid-item-geometry.js'

const property = 'grid-auto-flow'
const marker = 'data-sigil-grid-flow-moved'
const modes = {
  row: ['逐列填入', 'Fill by row'],
  column: ['逐欄填入', 'Fill by column'],
  'row dense': ['逐列補空位', 'Fill row gaps'],
  'column dense': ['逐欄補空位', 'Fill column gaps'],
} as const
type GridFlow = keyof typeof modes
const choices = Object.keys(modes) as GridFlow[]

export function createCanvasGridFlowDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: choices },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const doc = element.ownerDocument
  const view = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = `[${marker}] {outline:2px dashed #0f766e !important;outline-offset:-2px !important;}`
  doc.head.append(style)
  const marked = new Set<Element>()
  const initial = modeOf(view.getComputedStyle(element).gridAutoFlow)
  const controlled = preview.protectedProperties.has(property)
  const origin = element.getBoundingClientRect()
  const original = new Map(
    Array.from(visibleGridItemBoxes(element, view), ({ id, rect }) => [
      id,
      { x: rect.left - origin.left, y: rect.top - origin.top },
    ]),
  )
  let pending: GridFlow | undefined
  let inheriting = false

  function modeOf(value: string): GridFlow {
    const words = value.trim().split(/\s+/)
    const direction = words.includes('column') ? 'column' : 'row'
    return words.includes('dense') ? `${direction} dense` : direction
  }
  function allowed(value: GridFlow) {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }
  const show = () => {
    preview.show({ [property]: pending })
    keepLayoutPreviewInFrame(element)
  }
  function mark(items: ReadonlySet<Element>) {
    for (const item of marked) {
      if (items.has(item)) continue
      item.removeAttribute(marker)
      marked.delete(item)
    }
    for (const item of items) {
      if (marked.has(item)) continue
      item.setAttribute('data-sigil-grid-flow-moved', '')
      marked.add(item)
    }
  }

  return {
    kind: 'grid-flow' as const,
    value: () => pending ?? initial,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => preview.canInheritScope(property),
    comparison: preview.comparison,
    measurement() {
      const moved = new Set<Element>()
      if (!preview.comparison.showingOriginal && (pending || inheriting)) {
        const grid = element.getBoundingClientRect()
        for (const { id, rect, element: item } of visibleGridItemBoxes(element, view)) {
          const before = original.get(id)
          if (
            before &&
            (Math.abs(rect.top - grid.top - before.y) > 0.5 ||
              Math.abs(rect.left - grid.left - before.x) > 0.5)
          )
            moved.add(item)
        }
      }
      mark(moved)
      return { mode: modeOf(view.getComputedStyle(element).gridAutoFlow), moved: moved.size }
    },
    set(_scope: typeof property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const value = choices.find((choice) => choice === raw)
      const unsupported = !!value && !allowed(value)
      pending = !unsupported && value !== initial ? value : undefined
      show()
      return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = preview.previewInheritance(property)
      if (inheriting) keepLayoutPreviewInFrame(element)
      else show()
      return inheriting
    },
    resume() {
      inheriting = false
      show()
    },
    apply() {
      if (inheriting) return preview.applyInheritance(property) === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [property]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy() {
      mark(new Set())
      style.remove()
      preview.destroy()
    },
  }
}

const labels = {
  title: ['格線填入順序', 'Grid fill order'],
  value: ['順序', 'Fill order'],
  hint: ['', ''],
  presets: ['填入方式', 'Fill modes'],
  original: ['查看原版面', 'View original'],
  originalShown: ['畫布目前顯示原版面。', 'The canvas is showing the original layout.'],
  resume: ['回到試排', 'Back to preview'],
  inherit: ['預覽繼承順序', 'Preview inherited order'],
  inherited: [
    '套用後會移除此裝置的順序覆寫。',
    'Applying removes this device’s fill order override.',
  ],
  edit: ['返回順序編輯', 'Back to fill order edits'],
  apply: ['套用填入順序', 'Apply fill order'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '填入順序由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the fill order.',
  ],
  invalid: ['請選擇填入方式。', 'Choose a fill mode.'],
  unsupported: ['此網站無法儲存這個填入方式。', 'This site cannot save this fill mode.'],
  failed: ['目前無法套用填入順序。', 'Could not apply the fill order.'],
  inheritFailed: ['目前無法預覽移除覆寫。', 'Could not preview removing the override.'],
} as const

export function createCanvasGridFlowControls(
  options: AppearanceControlsOptions<typeof property> & {
    draft: Pick<NonNullable<ReturnType<typeof createCanvasGridFlowDraft>>, 'measurement'>
  },
) {
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: 'grid-flow',
    primary: property,
    labels,
    presets: choices.map((value) => ({ value, label: modes[value] })),
    valueField: false,
    compactInheritance: true,
    announceDetail: true,
    detail() {
      const { mode, moved } = options.draft.measurement()
      const [zh, en] = modes[mode]
      const dense = mode.endsWith('dense')
      return [
        [zh, moved && `${moved} 個元件換位`, dense && '補空位可能改變視覺順序。']
          .filter(Boolean)
          .join(' · '),
        [
          en,
          moved && `${moved} ${moved === 1 ? 'item moved' : 'items moved'}`,
          dense && 'Filling gaps may change the visual order.',
        ]
          .filter(Boolean)
          .join(' · '),
      ]
    },
  })
}
