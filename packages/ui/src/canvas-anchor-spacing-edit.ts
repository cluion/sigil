import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'
import { inspectPreviewFragment } from './preview-focus-obstruction.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const property = 'scroll-margin-top'
type InspectFragment = () => ReturnType<typeof inspectPreviewFragment>

export function hasCanvasAnchor(element: Element): boolean {
  return (
    !!element.getAttribute('id') || (element.localName === 'a' && !!element.getAttribute('name'))
  )
}

export function createCanvasAnchorSpacingDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
  reveal?: (beforeScroll: (scroller: Element | Window) => void) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: ['0px', '40px', '80px'] },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const initial = Number.parseFloat(preview.initial[property]) || 0
  const controlled = preview.protectedProperties.has(property)
  const scroll = new Map<Element | Window, ScrollToOptions>()
  let trial = false
  let pending = ''
  let inheriting = false

  function allowed(value: string) {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  function jump() {
    if (!preview?.valid()) return false
    trial = !!reveal?.((scroller) => {
      if (scroll.has(scroller)) return
      const [left, top] =
        'scrollX' in scroller
          ? [scroller.scrollX, scroller.scrollY]
          : [scroller.scrollLeft, scroller.scrollTop]
      scroll.set(scroller, { left, top, behavior: 'instant' })
    })
    return trial
  }

  function suggest(inspect: InspectFragment): number | 'clear' | 'unavailable' {
    if (!preview?.valid() || controlled || inheriting || preview.comparison.showingOriginal)
      return 'unavailable'
    if (!jump()) return 'unavailable'
    let current = inspect()
    if (current?.clear) return 'clear'
    let amount = pending ? Number.parseFloat(pending) : initial
    let probed = false
    let suggestion: number | undefined
    try {
      // A second docked layer can become visible after clearing the first one.
      for (let attempts = 0; attempts < 3 && current?.cover; attempts++) {
        const minimumTop = current.cover.getBoundingClientRect().bottom + 8
        const next = Math.ceil(amount + minimumTop - current.top)
        const value = `${next}px`
        if (!Number.isFinite(next) || next <= amount || !allowed(value) || !preview.valid()) break
        probed = true
        preview.show({ [property]: value })
        if (!jump()) break
        const measured = inspect()
        if (measured?.clear && measured.top >= minimumTop - 1) {
          suggestion = next
          return next
        }
        if (!measured || measured.top <= current.top) break
        amount = next
        current = measured
      }
      return 'unavailable'
    } finally {
      if (probed) {
        preview.show({ [property]: pending })
        if (suggestion === undefined) jump()
      }
    }
  }

  return {
    kind: 'anchor-spacing' as const,
    value: () => pending || `${initial}px`,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: {
      available: preview.comparison.available,
      get showingOriginal() {
        return preview.comparison.showingOriginal
      },
      toggle() {
        if (!preview.comparison.toggle()) return false
        if (trial) jump()
        return true
      },
    },
    jump,
    suggest,
    set(_scope: typeof property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const amount = Number(raw)
      const value = raw.trim() && Number.isFinite(amount) ? `${amount}px` : ''
      const unsupported = !!value && !allowed(value)
      pending = unsupported || amount === initial ? '' : value
      preview.show({ [property]: pending })
      if (trial) jump()
      return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = !controlled && preview.previewInheritance()
      if (!inheriting) preview.show({ [property]: pending })
      if (trial) jump()
      return inheriting
    },
    resume() {
      inheriting = false
      preview.show({ [property]: pending })
      if (trial) jump()
    },
    apply() {
      if (inheriting) return preview.applyInheritance() === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [property]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy() {
      preview.destroy()
      for (const [scroller, position] of scroll)
        if ('scrollX' in scroller || scroller.isConnected) scroller.scrollTo(position)
    },
  }
}

const labels = {
  title: ['調整跳轉留白', 'Adjust anchor spacing'],
  value: ['頂端留白（px）', 'Top spacing (px)'],
  hint: ['', ''],
  presets: ['', ''],
  original: ['查看原留白', 'Show original spacing'],
  originalShown: ['畫布目前顯示原來的留白。', 'The canvas is showing the original spacing.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited spacing'],
  inherited: [
    '套用後會移除此裝置的頂端留白覆寫。',
    'Applying removes the top spacing override for this device.',
  ],
  edit: ['返回留白設定', 'Back to spacing settings'],
  apply: ['套用留白', 'Apply spacing'],
  cancel: ['取消', 'Cancel'],
  protected: ['留白由較高優先順序的 CSS 控制。', 'Higher-priority CSS controls the spacing.'],
  invalid: ['請輸入有效的像素距離。', 'Enter a valid distance in pixels.'],
  unsupported: ['這個留白值無法儲存。', 'This spacing value cannot be saved.'],
  failed: [
    '未能套用留白。請檢查頁面樣式，或取消調整。',
    'Could not apply the spacing. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited spacing could not be previewed.'],
} as const

export function createCanvasAnchorSpacingControls(
  options: AppearanceControlsOptions<typeof property> & {
    target: Element
    iframe: HTMLIFrameElement
    draft: Pick<NonNullable<ReturnType<typeof createCanvasAnchorSpacingDraft>>, 'jump' | 'suggest'>
  },
) {
  const { i18n, target, container, iframe, draft } = options
  const inspect = () => inspectPreviewFragment(container, iframe, target)
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: 'anchor-spacing',
    primary: property,
    labels,
    presets: [],
    valueField(doc, onInput) {
      const field = doc.createElement('label')
      const caption = doc.createElement('span')
      const input = doc.createElement('input')
      input.type = 'number'
      input.inputMode = 'decimal'
      input.step = 'any'
      input.addEventListener('input', onInput)
      field.append(caption, input)
      return {
        element: field,
        focusTarget: input,
        read: () => input.value,
        write: (value) => (input.value = value.replace(/px$/, '')),
        refresh(state) {
          caption.textContent = state.label
          input.disabled = state.disabled
          input.setAttribute('aria-describedby', state.statusId)
          input.setAttribute('aria-invalid', String(state.invalid))
        },
      }
    },
    feedback(choose) {
      const doc = options.mount.ownerDocument
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-anchor-spacing-trial'
      const jump = doc.createElement('button')
      jump.type = 'button'
      const suggest = doc.createElement('button')
      suggest.type = 'button'
      activatePreviewButtonOnTap(jump)
      activatePreviewButtonOnTap(suggest)
      const status = doc.createElement('p')
      status.setAttribute('role', 'status')
      element.append(jump, suggest, status)
      let language: 0 | 1 = 0
      let offered = !!options.applyAndRetest
      let previousValue = ''
      let previousVariant = ''
      const clearStatus = () => {
        status.textContent = ''
        status.removeAttribute('data-result')
      }
      function showStatus(message: string, visible: boolean) {
        status.toggleAttribute('data-result', visible)
        status.textContent = message
      }
      jump.addEventListener('click', () => {
        const located = draft.jump()
        if (located && inspect()?.cover) {
          offered = true
          suggest.hidden = false
        }
        showStatus(
          located
            ? uiText(
                i18n,
                'canvas.anchor_jump_done',
                language ? 'Jumped to the anchor.' : '已試跳至錨點。',
              )
            : uiText(
                i18n,
                'canvas.anchor_jump_failed',
                language ? 'Could not reach the anchor.' : '目前無法跳至錨點。',
              ),
          !located,
        )
      })
      suggest.addEventListener('click', () => {
        const result = draft.suggest(inspect)
        if (typeof result === 'number') {
          choose(String(result), { keepFocus: true })
          showStatus(
            uiText(
              i18n,
              'canvas.anchor_suggestion_previewing',
              language ? 'Previewing {value} px of spacing.' : '正在預覽 {value} px 的留白。',
            ).replace('{value}', String(result)),
            true,
          )
        } else {
          showStatus(
            result === 'clear'
              ? uiText(
                  i18n,
                  'canvas.anchor_suggestion_clear',
                  language ? 'The destination is already visible.' : '目前的留白已能顯示目的地。',
                )
              : uiText(
                  i18n,
                  'canvas.anchor_suggestion_unavailable',
                  language
                    ? 'Could not verify spacing that clears the obstruction.'
                    : '找不到能確認露出目的地的留白。',
                ),
            true,
          )
        }
      })
      return {
        element,
        refresh(state) {
          language = state.language
          if (!state.editable || state.value !== previousValue || state.variant !== previousVariant)
            clearStatus()
          previousValue = state.value
          previousVariant = state.variant
          jump.textContent = uiText(
            i18n,
            'canvas.anchor_jump',
            language ? 'Test anchor jump' : '試跳至錨點',
          )
          suggest.textContent = uiText(
            i18n,
            'canvas.anchor_suggest_spacing',
            language ? 'Suggest spacing' : '試用建議留白',
          )
          suggest.hidden = !offered
          suggest.disabled = !state.editable
        },
        destroy: () => element.remove(),
      }
    },
  })
}
