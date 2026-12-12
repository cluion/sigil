import { createId, type Engine, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  createTextValueField,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { createCanvasSizeGrip } from './canvas-section-size-grip.js'
import { uiText } from './i18n.js'
import { measurePreviewHeading, readPreviewLineLayout } from './preview-sections.js'
import { validTypography } from './typography.js'

const property = 'font-size'
const bareNumber = /^(?:\d+(?:\.\d+)?|\.\d+)$/
const minimumFitSize = 12

function fitsLines(element: HTMLElement, limit: number) {
  const layout = readPreviewLineLayout(element)
  if (!layout || layout.lines.length > limit) return false
  // Glyphs can extend past a visible line box even when the text fits.
  const style = element.ownerDocument.defaultView!.getComputedStyle(element)
  const vertical = /^(vertical|sideways)-/.test(style.writingMode)
  if (
    (vertical || style.overflowY !== 'visible') &&
    element.clientHeight &&
    element.scrollHeight > element.clientHeight + 1
  )
    return false
  if (
    (!vertical || style.overflowX !== 'visible') &&
    element.clientWidth &&
    element.scrollWidth > element.clientWidth + 1
  )
    return false
  return layout.lines.every(
    ({ start, length }) => start >= -1 && start + length <= layout.inlineSize + 1,
  )
}

export function createCanvasFontSizeDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: ['16px', '32px'] },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const computed = () => element.ownerDocument.defaultView!.getComputedStyle(element).fontSize
  const initial = element.style.getPropertyValue(property) || preview.initial[property]
  const controlled = preview.protectedProperties.has(property)
  let pending = ''
  let inheriting = false

  function allowed(value: string) {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  return {
    kind: property,
    value: () => pending || initial,
    changed: () => !!pending,
    accepts: allowed,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: preview.comparison,
    measurement() {
      return { size: computed(), lines: measurePreviewHeading(element, true).lines }
    },
    fit(limit: number, base: string) {
      if (!preview.valid() || controlled || inheriting || preview.comparison.showingOriginal) return
      // Probes only touch the preview rule. Restore the current draft even on a failed fit.
      try {
        preview.show({ [property]: base === initial ? '' : base })
        if (fitsLines(element, limit)) return { value: base, result: 'already' } as const
        let low = minimumFitSize
        let high = Math.ceil(Number.parseFloat(computed())) - 1
        let best = ''
        while (low <= high) {
          const mid = Math.floor((low + high) / 2)
          const value = mid + 'px'
          preview.show({ [property]: value })
          if (fitsLines(element, limit)) {
            best = value
            low = mid + 1
          } else high = mid - 1
        }
        if (!best) return { result: 'overflow' } as const
        if (!allowed(best)) return { result: 'unsupported' } as const
        return { value: best, result: 'fit' } as const
      } finally {
        preview.show({ [property]: pending })
      }
    },
    step(delta: number) {
      const visibleSize = Number.parseFloat(computed())
      if (!Number.isFinite(visibleSize)) return
      const px = Math.max(0, Math.round((visibleSize + delta) * 100) / 100)
      if (px === visibleSize) return
      const value = px + 'px'
      return allowed(value) ? value : undefined
    },
    set(_scope: typeof property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const text = raw.trim()
      const value =
        bareNumber.test(text) && Number.isFinite(Number(text)) ? Number(text) + 'px' : text
      const valid = value === initial || validTypography(property, value)
      const unsupported = valid && value !== initial && !allowed(value)
      pending = !valid || unsupported || value === initial ? '' : value
      preview.show({ [property]: pending })
      return !valid ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = !controlled && preview.previewInheritance()
      if (!inheriting) preview.show({ [property]: pending })
      return inheriting
    },
    resume() {
      inheriting = false
      preview.show({ [property]: pending })
    },
    apply() {
      if (inheriting) return preview.applyInheritance() === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [property]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  } as const
}

const labels = {
  title: ['調整字級', 'Adjust font size'],
  value: ['字級', 'Font size'],
  hint: ['例如 24px 或 1.5rem', 'For example, 24px or 1.5rem'],
  presets: ['常用字級', 'Common font sizes'],
  original: ['查看原字級', 'Show original font size'],
  originalShown: ['畫布目前顯示原字級。', 'The canvas is showing the original font size.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽移除字級覆寫', 'Preview without font size override'],
  inherited: [
    '套用後會移除此裝置的 font-size 宣告。',
    'Applying removes this device’s font-size declaration.',
  ],
  edit: ['返回字級編輯', 'Back to font size editing'],
  apply: ['套用字級', 'Apply font size'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '字級由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the font size.',
  ],
  invalid: ['請輸入有效的 CSS 字級。', 'Enter a valid CSS font size.'],
  unsupported: ['這個字級無法儲存。', 'This font size cannot be saved.'],
  failed: ['未能套用字級。', 'Could not apply the font size.'],
  inheritFailed: ['目前無法預覽移除覆寫。', 'Could not preview removing the override.'],
} as const

const fitLabels = {
  grip: ['左右拖曳調整字級', 'Drag horizontally to adjust font size'],
  caption: ['縮至', 'Fit to'],
  group: ['依行數縮小字級', 'Shrink text to fit'],
  already: ['原字級已符合行數。', 'The starting size already fits.'],
  overflow: [
    '無法在 12px 以上完整顯示，已保留原值。',
    'Text cannot fit at 12px or larger. Size unchanged.',
  ],
  unsupported: [
    '這個 px 字級無法儲存，已保留原值。',
    'The proposed px size cannot be saved. Your previous value was kept.',
  ],
} as const

const styles = `
.sigil-font-tools {display:flex;align-items:end;flex-wrap:wrap;gap:8px 12px;flex:1 1 31rem;min-width:0;}
.sigil-font-fit {display:flex;gap:6px;align-items:center;flex:1 1 16rem;min-inline-size:0;}
.sigil-font-fit small {color:var(--sigil-color-muted,var(--chrome-muted,#475569));white-space:nowrap;}
.sigil-font-fit button {flex:1;display:flex;align-items:center;justify-content:center;gap:5px;
  white-space:nowrap;padding-inline:3px;font-size:13px;}
.sigil-font-fit button[aria-pressed=true] {color:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));border-color:currentColor;}
.sigil-font-fit i {width:11px;background:repeating-linear-gradient(currentColor 0 1.5px,transparent 1.5px 4px);}
.sigil-font-tools [role=status] {flex:1 1 100%;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-font-tools [role=status]:empty {display:none;}
.sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-detail {flex:1 1 auto;text-align:end;font-variant-numeric:tabular-nums;}
.sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-commit button:first-child {margin-inline-end:auto;}
@media(max-width:760px) {
  .sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-commit {flex-wrap:nowrap;}
  .sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-commit button:nth-child(2) {flex-shrink:0;}
  .sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-commit button {padding-inline:5px;font-size:13px;}
  .sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-presets {flex:1 1 100%;}
  .sigil-appearance-controls[data-appearance-tool=font-size] .sigil-appearance-presets button {flex:1;padding-inline:3px;}
}
`

export function createCanvasFontSizeControls(
  options: AppearanceControlsOptions<typeof property> & {
    iframe: HTMLIFrameElement
    target: HTMLElement
    draft: Pick<
      NonNullable<ReturnType<typeof createCanvasFontSizeDraft>>,
      'measurement' | 'step' | 'fit' | 'valid' | 'accepts'
    >
  },
) {
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: property,
    primary: property,
    labels,
    compactInheritance: true,
    announceDetail: true,
    pinDetail: true,
    pinComparison: true,
    detail() {
      const { size: measured, lines } = options.draft.measurement()
      const size = measured.endsWith('px')
        ? Number(parseFloat(measured).toFixed(2)) + 'px'
        : measured
      return [
        ['實際字級 ' + size, lines && '約 ' + lines + ' 行'].filter(Boolean).join(' · '),
        ['Rendered size ' + size, lines && 'About ' + lines + (lines === 1 ? ' line' : ' lines')]
          .filter(Boolean)
          .join(' · '),
      ]
    },
    presets: [16, 20, 24, 32].map((size) => ({ value: size + 'px' })),
    valueField(doc, onInput, refresh) {
      const element = doc.createElement('div')
      element.className = 'sigil-font-tools'
      const sheet = doc.createElement('style')
      sheet.textContent = styles
      let fit: { limit: number; base: string; raw: string } | undefined
      let note: 'already' | 'overflow' | 'unsupported' | undefined
      function resetFit() {
        fit = undefined
        note = undefined
      }
      const field = createTextValueField(doc, () => {
        resetFit()
        onInput()
      })
      field.focusTarget.id = 'sigil-font-size-' + createId()
      const write = (value: string) => {
        resetFit()
        field.write(value)
      }
      const grip = createCanvasSizeGrip({
        ...options,
        property,
        input: field.focusTarget,
        valid: options.draft.valid,
        accepts: options.draft.accepts,
        onRejected() {
          if (note === 'unsupported') return
          note = 'unsupported'
          refresh()
        },
        read: field.read,
        captureDraft() {
          const previous = { value: field.read(), fit, note }
          return () => {
            fit = previous.fit
            note = previous.note
            field.write(previous.value)
            onInput()
          }
        },
        write(value) {
          write(value)
          onInput()
        },
      })
      const row = doc.createElement('div')
      row.className = 'sigil-appearance-step-field'
      row.append(field.element)
      let disabled = false
      function step(delta: number) {
        if (disabled) return
        const value = options.draft.step(delta)
        if (value === undefined) return
        write(value)
        onInput()
      }
      const adjustments = [-1, 1].map((delta) => {
        const button = doc.createElement('button')
        button.type = 'button'
        button.textContent = delta < 0 ? '−1' : '+1'
        const label =
          delta < 0
            ? ['縮小字級 1 px', 'Decrease font size by 1 px']
            : ['放大字級 1 px', 'Increase font size by 1 px']
        button.addEventListener('click', () => {
          button.focus({ preventScroll: true })
          step(delta)
        })
        row.append(button)
        return { button, delta, label }
      })
      field.focusTarget.addEventListener('keydown', (event: KeyboardEvent) => {
        if (
          event.isComposing ||
          event.keyCode === 229 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return
        const direction = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
        if (!direction) return
        event.preventDefault()
        step(direction * (event.shiftKey ? 4 : 1))
      })
      const group = doc.createElement('div')
      group.className = 'sigil-font-fit'
      group.setAttribute('role', 'group')
      const caption = doc.createElement('small')
      const status = doc.createElement('small')
      status.setAttribute('role', 'status')
      group.append(caption)
      const limits = [1, 2, 3].map((limit) => {
        const button = doc.createElement('button')
        button.type = 'button'
        const lines = doc.createElement('i')
        lines.setAttribute('aria-hidden', 'true')
        lines.style.height = limit * 4 - 2 + 'px'
        const text = doc.createElement('span')
        button.append(lines, text)
        group.append(button)
        button.addEventListener('click', () => {
          button.focus({ preventScroll: true })
          if (fit?.limit === limit) write(fit.raw)
          else {
            const base = fit?.base ?? options.draft.value(property)
            const raw = fit?.raw ?? field.read()
            const result = options.draft.fit(limit, base)
            if (!result) return
            note = result.result === 'fit' ? undefined : result.result
            if (!result.value) {
              refresh()
              return
            }
            fit = { limit, base, raw }
            field.write(result.result === 'already' ? raw : result.value)
          }
          onInput()
          options.revealPreview()
        })
        return { button, text, limit }
      })
      element.append(sheet, row, group, status)
      return {
        ...field,
        element,
        write,
        destroy: grip.destroy,
        refresh(state) {
          field.refresh(state)
          disabled = state.disabled
          const text = (key: keyof typeof fitLabels) =>
            uiText(options.i18n, 'canvas.font_size_' + key, fitLabels[key][state.language])
          const enable = !disabled && !state.invalid
          grip.refresh(enable, text('grip'))
          group.setAttribute('aria-label', text('group'))
          caption.textContent = text('caption')
          status.textContent = note && enable ? text(note) : ''
          for (const item of limits) {
            item.button.disabled = !enable
            item.button.setAttribute('aria-pressed', String(fit?.limit === item.limit))
            item.text.textContent =
              item.limit + (state.language ? (item.limit === 1 ? ' line' : ' lines') : ' 行')
          }
          for (const { button, delta, label } of adjustments) {
            button.setAttribute('aria-label', label[state.language]!)
            button.disabled = disabled || !options.draft.step(delta)
          }
        },
      }
    },
  })
}
