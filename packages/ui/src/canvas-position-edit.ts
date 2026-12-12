import { createId, type Engine, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { alignmentPoints, positionAxes } from './canvas-position-alignment.js'
import { createCanvasPositionGrip, type PositionMoveAxes } from './canvas-position-grip.js'
import { uiText } from './i18n.js'

const tool = 'position'
const modes = {
  static: ['正常排列', 'In flow'],
  relative: ['相對定位', 'Relative'],
  absolute: ['絕對定位', 'Absolute'],
  fixed: ['固定定位', 'Fixed'],
  sticky: ['黏性定位', 'Sticky'],
} as const
const edges = {
  top: ['上（top）', 'Top'],
  right: ['右（right）', 'Right'],
  bottom: ['下（bottom）', 'Bottom'],
  left: ['左（left）', 'Left'],
} as const
type Mode = keyof typeof modes
type Edge = keyof typeof edges
type Values = Partial<Record<Edge | typeof tool, string>>
const edgeNames = Object.keys(edges) as Edge[]
const modeNames = Object.keys(modes) as Mode[]
const bareNumber = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/
const opposite = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' } as const

function logicalEdges({ writingMode, direction }: CSSStyleDeclaration) {
  const ltr = direction === 'ltr'
  const inlineStart =
    writingMode === 'horizontal-tb'
      ? ltr
        ? 'left'
        : 'right'
      : ltr !== (writingMode === 'sideways-lr')
        ? 'top'
        : 'bottom'
  const blockStart =
    writingMode === 'horizontal-tb' ? 'top' : writingMode.endsWith('-rl') ? 'right' : 'left'
  return {
    'inset-inline-start': inlineStart,
    'inset-inline-end': opposite[inlineStart],
    'inset-block-start': blockStart,
    'inset-block-end': opposite[blockStart],
  } as const
}

function readInlineOffsets(style: CSSStyleDeclaration, aliases: ReturnType<typeof logicalEdges>) {
  const offsets: Partial<Record<Edge, { value: string; important: boolean }>> = {}
  for (const name of Array.from(style)) {
    const edge = Object.hasOwn(edges, name) ? (name as Edge) : aliases[name as keyof typeof aliases]
    if (!edge) continue
    const important = style.getPropertyPriority(name) === 'important'
    if (important || !offsets[edge]?.important)
      offsets[edge] = { value: style.getPropertyValue(name), important }
  }
  return offsets
}

export function createCanvasPositionDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const doc = element.ownerDocument
  const view = doc.defaultView
  if (!view) return
  const root = doc.documentElement
  const alreadyMeasuring = root.hasAttribute('data-sigil-position-trial')
  root.setAttribute('data-sigil-position-trial', '')
  function restoreLayoutHints() {
    if (!alreadyMeasuring) root.removeAttribute('data-sigil-position-trial')
  }
  const aliases = logicalEdges(view.getComputedStyle(element))
  function openPreview() {
    const inheritance = {
      position: ['position'],
      top: ['top', 'inset'],
      right: ['right', 'inset'],
      bottom: ['bottom', 'inset'],
      left: ['left', 'inset'],
    }
    for (const name of Object.keys(aliases) as (keyof typeof aliases)[]) {
      inheritance[aliases[name]].push(
        name,
        name.startsWith('inset-inline') ? 'inset-inline' : 'inset-block',
      )
    }
    return createLayoutStylePreview(
      { engine, element, device, canContinue },
      {
        position: modeNames,
        top: ['auto', '12px', '29px'],
        right: ['auto', '12px', '29px'],
        bottom: ['auto', '12px', '29px'],
        left: ['auto', '12px', '29px'],
      },
      undefined,
      inheritance,
    )
  }
  let stylePreview: ReturnType<typeof openPreview>
  try {
    stylePreview = openPreview()
  } finally {
    if (!stylePreview) restoreLayoutHints()
  }
  if (!stylePreview) return
  const preview = stylePreview
  const position = preview.initial.position
  const originalMode = Object.hasOwn(modes, position) ? position : 'static'
  const inlineOffsets = readInlineOffsets(element.style, aliases)
  let pending: Values = {}
  let inputs = [originalMode, '', '', '', '']
  let inheriting = false
  const invalid = new Set<Edge>()
  const editable = (name: Edge | typeof tool) => !preview.protectedProperties.has(name)

  function allowed(name: Edge | typeof tool, value: string) {
    try {
      return acceptsStyleDeclaration?.(name, value) !== false
    } catch {
      return false
    }
  }

  function normalize(text: string) {
    return bareNumber.test(text) && Number.isFinite(Number(text)) ? `${Number(text)}px` : text
  }

  function moveOffsets() {
    const mode = pending.position ?? originalMode
    if (mode === 'static' || mode === 'sticky' || inheriting || preview.comparison.showingOriginal)
      return
    function axis(start: Edge, end: Edge) {
      const startValue = (pending[start] ?? inlineOffsets[start]?.value)?.trim().toLowerCase()
      const endValue = (pending[end] ?? inlineOffsets[end]?.value)?.trim().toLowerCase()
      const anchored = (value: string | undefined) => !!value && value !== 'auto'
      if (anchored(startValue) === anchored(endValue)) return
      const edge = anchored(startValue) ? start : end
      const value = (edge === start ? startValue : endValue)!
      if (!editable(edge) || !value.endsWith('px') || !bareNumber.test(value.slice(0, -2))) return
      const offset = Number(value.slice(0, -2))
      if (Number.isFinite(offset)) return { edge, offset }
    }
    const x = axis('left', 'right')
    const y = axis('top', 'bottom')
    if (x || y) return { x, y }
  }

  function prepareMove(): PositionMoveAxes | undefined {
    const candidates = moveOffsets()
    if (!candidates || !preview.valid()) return
    const baseline = element.getBoundingClientRect()
    function probe(candidate: NonNullable<typeof candidates>['x'], horizontal: boolean) {
      if (!candidate) return
      const { edge, offset } = candidate
      // An opposite inset supplied by page CSS can turn an offset change into resizing.
      preview.show({ ...pending, [edge]: `${offset + 8}px` })
      const rect = element.getBoundingClientRect()
      const dx = rect.left - baseline.left
      const dy = rect.top - baseline.top
      const parallel = horizontal ? dx : dy
      if (
        sameSize(baseline, rect) &&
        Math.abs(horizontal ? dy : dx) <= 0.125 &&
        Math.abs(parallel) >= 0.25 &&
        Math.sign(parallel) === (edge === 'right' || edge === 'bottom' ? -1 : 1)
      )
        return { index: edgeNames.indexOf(edge) + 1, offset, projection: parallel / 8 }
    }
    try {
      const x = probe(candidates.x, true)
      const y = probe(candidates.y, false)
      if (x || y) return { x, y }
    } finally {
      preview.show(pending)
    }
  }

  function sameSize(before: DOMRect, after: DOMRect) {
    return (
      Math.abs(before.width - after.width) <= 0.125 &&
      Math.abs(before.height - after.height) <= 0.125
    )
  }

  function acceptsMove(value: string) {
    const values = value.split('\n')
    const next = { ...pending }
    for (const [index, edge] of edgeNames.entries()) {
      const input = values[index + 1]!
      if (input === inputs[index + 1]) continue
      if (!input.trim()) {
        delete next[edge]
        continue
      }
      const offset = normalize(input.trim())
      if (!allowed(edge, offset)) return false
      next[edge] = offset
    }
    const before = element.getBoundingClientRect()
    try {
      preview.show(next)
      return sameSize(before, element.getBoundingClientRect())
    } finally {
      preview.show(pending)
    }
  }

  return {
    kind: 'position' as const,
    value: () => inputs.join('\n'),
    editable,
    movable: () => !!moveOffsets(),
    prepareMove,
    acceptsMove,
    invalid: (edge: Edge) => invalid.has(edge),
    placeholder(edge: Edge) {
      if (editable(edge) && inlineOffsets[edge]?.value) return inlineOffsets[edge]!.value
      // Resolved inset pixels can be distances calculated by layout for an authored auto.
      return preview.initial[edge] === 'auto' ? 'auto' : ''
    },
    changed: () => Object.keys(pending).length > 0,
    protected: () =>
      !editable(tool) && (originalMode === 'static' || edgeNames.every((edge) => !editable(edge))),
    canInherit: () => preview.canInheritScope(),
    comparison: preview.comparison,
    set(_scope: typeof tool, raw: string): AppearanceResult {
      if (!preview.valid() || preview.comparison.showingOriginal) return 'unchanged'
      const values = raw.split('\n')
      const [mode, ...offsets] = values
      if (!mode || !Object.hasOwn(modes, mode) || offsets.length !== edgeNames.length)
        return 'invalid'
      inputs = values
      inheriting = false
      invalid.clear()
      pending = {}
      const effectiveMode = editable(tool) ? mode : originalMode
      if (effectiveMode !== originalMode) {
        if (!allowed(tool, effectiveMode)) {
          preview.show({})
          return 'unsupported'
        }
        pending.position = effectiveMode
      }
      let unsupported = false
      if (effectiveMode !== 'static') {
        for (const [index, edge] of edgeNames.entries()) {
          const text = offsets[index]!.trim()
          if (!text || !editable(edge)) continue
          const value = normalize(text)
          if (!view.CSS.supports(edge, value)) invalid.add(edge)
          else if (!allowed(edge, value)) {
            invalid.add(edge)
            unsupported = true
          } else pending[edge] = value
        }
      }
      preview.show(pending)
      if (unsupported) return 'unsupported'
      if (invalid.size) return 'invalid'
      return Object.keys(pending).length ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = preview.previewInheritance()
      if (!inheriting) preview.show(pending)
      return inheriting
    },
    resume() {
      inheriting = false
      preview.show(pending)
    },
    apply() {
      if (inheriting) return preview.applyInheritance() === 'applied'
      const allowedChanges = ([tool, ...edgeNames] as const).every((name) => {
        const value = pending[name]
        return value === undefined || allowed(name, value)
      })
      return allowedChanges && preview.apply(pending) === 'applied'
    },
    valid: preview.valid,
    destroy() {
      try {
        preview.destroy()
      } finally {
        restoreLayoutHints()
      }
    },
  }
}

const labels = {
  title: ['調整定位', 'Adjust positioning'],
  value: ['定位方式', 'Position'],
  hint: ['', ''],
  presets: ['', ''],
  original: ['查看原位置', 'Show original position'],
  originalShown: ['畫布目前顯示原本的位置。', 'The canvas is showing the original position.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited position'],
  inherited: [
    '套用後會移除此裝置的定位覆寫。',
    'Applying removes the positioning overrides for this device.',
  ],
  edit: ['返回定位設定', 'Back to positioning settings'],
  apply: ['套用定位', 'Apply positioning'],
  cancel: ['取消', 'Cancel'],
  protected: ['定位由較高優先順序的 CSS 控制。', 'Higher-priority CSS controls the position.'],
  invalid: [
    '請輸入有效的距離，例如 12、-8px、10% 或 auto。',
    'Enter a valid offset, such as 12, -8px, 10% or auto.',
  ],
  unsupported: ['這個定位設定無法儲存。', 'This positioning value cannot be saved.'],
  failed: [
    '未能套用定位。請檢查頁面樣式，或取消調整。',
    'Could not apply positioning. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited position could not be previewed.'],
} as const

const alignmentCopy = {
  section: ['對齊與吸附', 'Alignment and snapping'],
  title: ['對齊父層', 'Align to parent'],
  snap: ['拖曳時吸附父層', 'Snap to parent while dragging'],
  snapSiblings: ['拖曳時吸附同層元件', 'Snap to siblings while dragging'],
  x: ['水平對齊', 'Horizontal alignment'],
  y: ['垂直對齊', 'Vertical alignment'],
  left: ['靠左', 'Left edge'],
  centerX: ['水平置中', 'Center horizontally'],
  right: ['靠右', 'Right edge'],
  top: ['靠上', 'Top edge'],
  centerY: ['垂直置中', 'Center vertically'],
  bottom: ['靠下', 'Bottom edge'],
  applied: ['已預覽{alignment}。', 'Previewing {alignment}.'],
  unavailable: ['目前的 CSS 無法套用這個對齊。', 'The current CSS prevents this alignment.'],
} as const
const alignmentLabels = {
  x: ['left', 'centerX', 'right'],
  y: ['top', 'centerY', 'bottom'],
} as const
type AlignmentAction = (typeof alignmentLabels)[keyof typeof alignmentLabels][number]

export function createCanvasPositionControls(
  options: AppearanceControlsOptions<typeof tool> & {
    iframe: HTMLIFrameElement
    target: HTMLElement
    draft: Pick<
      NonNullable<ReturnType<typeof createCanvasPositionDraft>>,
      'editable' | 'invalid' | 'placeholder' | 'movable' | 'prepareMove' | 'acceptsMove' | 'valid'
    >
  },
) {
  const { draft, i18n } = options
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: tool,
    primary: tool,
    labels,
    presets: [],
    compactInheritance: true,
    valueField(doc, onInput) {
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-position-fields'
      const modeField = doc.createElement('label')
      const modeLabel = doc.createElement('span')
      const wrapper = doc.createElement('span')
      wrapper.className = 'sigil-appearance-scope-input'
      const mode = doc.createElement('select')
      const choices = modeNames.map((name) => {
        const choice = doc.createElement('option')
        choice.value = name
        mode.append(choice)
        return { name, choice }
      })
      wrapper.append(mode)
      modeField.append(modeLabel, wrapper)
      const inset = doc.createElement('div')
      inset.className = 'sigil-appearance-position-insets'
      const help = doc.createElement('small')
      help.className = 'sigil-appearance-detail'
      const moveHelp = doc.createElement('small')
      moveHelp.className = 'sigil-appearance-detail'
      moveHelp.id = 'sigil-position-move-help-' + createId()
      moveHelp.hidden = true
      const alignment = doc.createElement('details')
      alignment.className = 'sigil-position-alignment'
      alignment.hidden = true
      const alignmentSummary = doc.createElement('summary')
      const alignmentItems = doc.createElement('div')
      alignmentItems.className = 'sigil-position-alignment-items'
      const alignParent = doc.createElement('small')
      alignParent.className = 'sigil-appearance-detail'
      function createSnapOption(key: 'snap' | 'snapSiblings') {
        const label = doc.createElement('label')
        label.className = 'sigil-position-alignment-snap'
        const input = doc.createElement('input')
        input.type = 'checkbox'
        const caption = doc.createElement('span')
        label.append(input, caption)
        return { key, label, input, caption }
      }
      const snapParent = createSnapOption('snap')
      const snapSiblings = createSnapOption('snapSiblings')
      const alignmentStatus = doc.createElement('small')
      alignmentStatus.setAttribute('role', 'status')
      let lang: 0 | 1 = 0
      let alignmentResult: AlignmentAction | 'unavailable' | undefined
      function alignmentText(key: keyof typeof alignmentCopy) {
        return uiText(i18n, 'canvas.position_alignment_' + key, alignmentCopy[key][lang])
      }
      function showAlignmentResult() {
        const message =
          alignmentResult === undefined
            ? ''
            : alignmentResult === 'unavailable'
              ? alignmentText('unavailable')
              : alignmentText('applied').replace('{alignment}', alignmentText(alignmentResult))
        if (alignmentStatus.textContent !== message) alignmentStatus.textContent = message
      }
      function updatePosition() {
        alignmentResult = undefined
        onInput()
      }
      const alignmentGroups = positionAxes.map((axis) => {
        const row = doc.createElement('div')
        row.className = 'sigil-position-alignment-buttons'
        row.setAttribute('role', 'group')
        const buttons = alignmentPoints.map((point, index) => {
          const label = alignmentLabels[axis][index]!
          const control = doc.createElement('button')
          control.type = 'button'
          control.disabled = true
          control.addEventListener('click', () => {
            alignmentResult = grip.align(axis, point) ? label : 'unavailable'
            showAlignmentResult()
          })
          row.append(control)
          return { label, control }
        })
        return { axis, row, buttons }
      })
      alignmentItems.append(
        snapParent.label,
        snapSiblings.label,
        alignParent,
        ...alignmentGroups.map(({ row }) => row),
        alignmentStatus,
      )
      alignment.append(alignmentSummary, alignmentItems)
      mode.addEventListener('change', updatePosition)
      const fields = edgeNames.map((edge) => {
        const field = doc.createElement('label')
        const caption = doc.createElement('span')
        const input = doc.createElement('input')
        input.type = 'text'
        input.autocomplete = 'off'
        input.spellcheck = false
        input.placeholder = draft.placeholder(edge)
        input.addEventListener('input', (event) => {
          if (!(event as InputEvent).isComposing) updatePosition()
        })
        input.addEventListener('compositionend', updatePosition)
        field.append(caption, input)
        inset.append(field)
        return { edge, caption, input }
      })
      element.append(modeField, inset, help, moveHelp, alignment)
      function read() {
        return [mode.value, ...fields.map(({ input }) => input.value)].join('\n')
      }
      function write(value: string) {
        const [name, ...values] = value.split('\n')
        mode.value = name!
        fields.forEach(({ input }, index) => (input.value = values[index] ?? ''))
      }
      const grip = createCanvasPositionGrip({
        ...options,
        valid: draft.valid,
        prepare: draft.prepareMove,
        read,
        write(value) {
          write(value)
          updatePosition()
        },
        accepts: draft.acceptsMove,
        visibilityChanged(visible) {
          moveHelp.hidden = !visible
        },
        snapToParent: () => snapParent.input.checked,
        snapToSiblings: () => snapSiblings.input.checked,
        alignmentAvailable(plan) {
          alignment.hidden = !plan
          for (const { axis, row, buttons } of alignmentGroups) {
            row.hidden = !plan?.[axis]
            for (const { control } of buttons) control.disabled = row.hidden
          }
        },
        focusOffsets() {
          const plan = draft.prepareMove()
          const axis = plan?.x ?? plan?.y
          if (axis) fields[axis.index - 1]?.input.focus({ preventScroll: true })
        },
      })
      return {
        element,
        focusTarget: draft.editable(tool)
          ? mode
          : (fields.find(({ edge }) => draft.editable(edge))?.input ?? mode),
        read,
        write,
        destroy: grip.destroy,
        refresh(state) {
          lang = state.language
          alignmentSummary.textContent = alignmentText('section')
          alignParent.textContent = alignmentText('title')
          for (const { key, caption } of [snapParent, snapSiblings])
            caption.textContent = alignmentText(key)
          for (const { axis, row, buttons } of alignmentGroups) {
            row.setAttribute('aria-label', alignmentText(axis))
            for (const { label, control } of buttons) control.textContent = alignmentText(label)
          }
          showAlignmentResult()
          modeLabel.textContent = state.label
          mode.disabled = state.disabled || !draft.editable(tool)
          mode.setAttribute('aria-describedby', state.statusId)
          for (const { name, choice } of choices)
            choice.textContent = uiText(
              i18n,
              'canvas.position_mode_' + name,
              modes[name][state.language],
            )
          inset.hidden = mode.value === 'static'
          help.hidden = inset.hidden
          help.textContent = uiText(
            i18n,
            'canvas.position_offset_help',
            state.language
              ? 'Leave a field empty to keep it. Enter auto to reset it.'
              : '留空會保留原值，輸入 auto 可恢復自動。',
          )
          const movable = !state.disabled && !state.invalid && draft.movable()
          moveHelp.textContent = uiText(
            i18n,
            'canvas.position_move_help',
            state.language
              ? 'Drag the handle or use arrow keys to move. Hold Shift to move by 10 px.'
              : '拖曳畫布把手可移動元件。用方向鍵微調，按住 Shift 可移動 10 px。',
          )
          grip.refresh(
            movable,
            uiText(
              i18n,
              'canvas.position_grip',
              state.language ? 'Move positioned component' : '移動已定位元件',
            ),
            uiText(i18n, 'canvas.position_grip_caption', state.language ? 'Move' : '移動'),
            moveHelp.id,
          )
          for (const { edge, caption, input } of fields) {
            caption.textContent = uiText(
              i18n,
              'canvas.position_' + edge,
              edges[edge][state.language],
            )
            input.disabled = state.disabled || inset.hidden || !draft.editable(edge)
            input.setAttribute('aria-describedby', state.statusId)
            input.setAttribute('aria-invalid', String(!input.disabled && draft.invalid(edge)))
          }
        },
      }
    },
  })
}
