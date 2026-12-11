import {
  createId,
  type ComponentNode,
  type I18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import type { AppearancePreviewFeedback } from './canvas-appearance-controls.js'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { uiText } from './i18n.js'
import { searchExcerpt } from './search-excerpt.js'
import {
  createTextContrastReader,
  formatTextContrastRatio,
  isolatedTextContrast,
  suggestCanvasBackgroundContrastColors,
  suggestTextContrastColors,
  type TextContrastMeasurement,
  type TextContrastPaint,
  type TextContrastReason,
} from './text-contrast.js'

export interface CanvasColorContrastOptions {
  mount: HTMLElement
  iframe: HTMLIFrameElement
  id: string
  device: ResponsiveDevice
  root: ComponentNode
  i18n?: I18n
  stylesheets?: SigilDoc['stylesheets']
  background?: true
  projectedColor(value?: string): Pick<ComponentNode, 'style' | 'responsiveStyles'> | undefined
}

type Measured = Extract<TextContrastMeasurement, { kind: 'measured' }>
type Summary = {
  measuredCount: number
  weakest?: Measured
  sample?: string
  fill?: string
  manual?: TextContrastReason
}
type State = Parameters<AppearancePreviewFeedback['refresh']>[0]

const labels = {
  original: ['原色對比', 'Original contrast'],
  preview: ['預覽對比', 'Preview contrast'],
  inherited: ['沿用上層的對比', 'Inherited contrast'],
  measuring: ['正在量測文字對比…', 'Measuring text contrast…'],
  target: ['最低 {ratio}', 'Minimum {ratio}'],
  pass: ['達標', 'Meets target'],
  fail: ['需調整', 'Needs adjustment'],
  manual: ['需人工確認', 'Manual review'],
  partial: ['另有文字需人工確認', 'Other text needs manual review'],
  hidden: ['目前沒有可量測的可見文字', 'No visible text to measure'],
  unavailable: ['無法量測目前畫布的文字', 'Text contrast is unavailable in this canvas'],
  background: ['圖片或漸層背景', 'Image or gradient background'],
  coverage: ['文字跨越背景邊界', 'Text crosses a background edge'],
  effects: ['視覺效果會影響對比', 'Visual effects affect contrast'],
  color: ['無法判讀色值', 'Color could not be measured'],
  overlap: ['有重疊內容', 'Overlapping content'],
  previewControl: ['請在實際畫布核對互動元件', 'Verify this control on the live canvas'],
  suggest: ['試用達標色 {color}', 'Preview passing color {color}'],
  suggestBackground: ['試用達標底色 {color}', 'Preview passing background {color}'],
  inspect: ['檢查文字對比', 'Check text contrast'],
  sample: ['文字「{text}」', 'Text “{text}”'],
} as const

function nextFrame(win: Window, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const frame = win.requestAnimationFrame(done)
    signal.addEventListener('abort', done, { once: true })
    function done() {
      win.cancelAnimationFrame(frame)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}

async function measure(
  target: Element,
  win: Window,
  signal: AbortSignal,
  onPaint?: (paint: TextContrastPaint) => void,
): Promise<Summary> {
  const doc = target.ownerDocument
  const reader = createTextContrastReader(doc)
  let deadline = win.performance.now() + 5
  while (!reader.prepare(24)) {
    signal.throwIfAborted()
    if (win.performance.now() >= deadline) {
      await nextFrame(win, signal)
      deadline = win.performance.now() + 5
    }
  }
  const walker = doc.createTreeWalker(target, 4 /* SHOW_TEXT */)
  const summary: Summary = { measuredCount: 0 }
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    signal.throwIfAborted()
    const result = isolatedTextContrast(text as Text, reader.measure(text as Text, onPaint))
    if (result.kind === 'manual') summary.manual ??= result.reason
    if (result.kind === 'measured') summary.measuredCount++
    if (
      result.kind === 'measured' &&
      (!summary.weakest ||
        result.ratio / result.threshold < summary.weakest.ratio / summary.weakest.threshold)
    ) {
      summary.weakest = result
      summary.sample = searchExcerpt(text.textContent ?? '', [])
    }
    if (win.performance.now() >= deadline) {
      await nextFrame(win, signal)
      deadline = win.performance.now() + 5
    }
  }
  return summary
}

export function createCanvasColorContrast(
  options: CanvasColorContrastOptions,
  choose: (value: string) => void,
  accepts?: (value: string) => boolean,
): AppearancePreviewFeedback {
  const { mount, iframe, id, device } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const element = doc.createElement('div')
  element.className = 'sigil-appearance-contrast-panel'
  const toggle = options.background ? doc.createElement('button') : undefined
  const status = doc.createElement('p')
  status.className = 'sigil-appearance-contrast'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const suggest = doc.createElement('button')
  suggest.type = 'button'
  suggest.className = 'sigil-appearance-contrast-suggestion'
  suggest.hidden = true
  const swatch = doc.createElement('span')
  swatch.className = 'sigil-appearance-swatch'
  swatch.setAttribute('aria-hidden', 'true')
  const caption = doc.createElement('span')
  suggest.append(swatch, caption)
  element.append(status, suggest)
  if (toggle) {
    const controlsId = 'sigil-background-contrast-' + createId()
    status.id = controlsId
    suggest.id = controlsId + '-suggestion'
    toggle.type = 'button'
    toggle.setAttribute('aria-controls', `${status.id} ${suggest.id}`)
    element.prepend(toggle)
  }
  const source = doc.createElement('div')
  source.className = 'sigil-appearance-contrast-source'
  source.setAttribute('aria-hidden', 'true')
  source.inert = true

  const events = new AbortController()
  let inspecting = !options.background
  let state: State | undefined
  let viewport = { width: 0, height: 0 }
  let preview: ReturnType<typeof createDeviceCompareFrame> | undefined
  let work: AbortController | undefined
  let timer: number | undefined
  let report: Summary | 'unavailable' | undefined
  let suggestion: string | undefined
  let observedDocument: Document | undefined
  let frameEvents: AbortController | undefined

  function t(key: keyof typeof labels) {
    return uiText(
      options.i18n,
      'canvas.text_color_contrast_' + key,
      labels[key][state?.language ?? 0],
    )
  }

  function render() {
    if (!state) return
    if (toggle) {
      toggle.textContent = t('inspect')
      toggle.setAttribute('aria-expanded', String(inspecting))
      status.hidden = !inspecting
      if (!inspecting) {
        status.textContent = ''
        suggest.hidden = true
        return
      }
    }
    let message: string
    if (!report) message = t('measuring')
    else if (report === 'unavailable') message = t('unavailable')
    else if (report.weakest) {
      const { ratio, threshold } = report.weakest
      const outcome = ratio < threshold ? 'fail' : report.manual ? 'partial' : 'pass'
      const minimum = t('target').replace('{ratio}', () => formatTextContrastRatio(threshold))
      message = `${t(state.variant)} ${formatTextContrastRatio(ratio)} · ${minimum} · ${t(outcome)}`
      const sample = report.sample
      if (options.background && sample)
        message += ' · ' + t('sample').replace('{text}', () => sample)
      if (report.manual && outcome === 'fail') message += ' · ' + t('partial')
    } else if (report.manual) message = `${t('manual')} · ${t(report.manual)}`
    else message = t('hidden')
    if (status.textContent !== message) status.textContent = message
    const color = suggestion
    suggest.hidden = !color
    suggest.disabled = !!work
    if (color) {
      swatch.style.backgroundColor = color
      caption.textContent = t(options.background ? 'suggestBackground' : 'suggest').replace(
        '{color}',
        () => color,
      )
    }
  }

  suggest.addEventListener(
    'click',
    () => {
      if (!work && suggestion) choose(suggestion)
    },
    { signal: events.signal },
  )
  toggle?.addEventListener(
    'click',
    () => {
      inspecting = !inspecting
      if (inspecting) schedule()
      else {
        releasePreview()
        report = suggestion = undefined
        render()
      }
    },
    { signal: events.signal },
  )

  function canvasSize() {
    return {
      width: iframe.contentWindow?.innerWidth || iframe.clientWidth,
      height: iframe.contentWindow?.innerHeight || iframe.clientHeight,
    }
  }

  function ensurePreview(size: typeof viewport) {
    const resized = size.width !== viewport.width || size.height !== viewport.height
    viewport = size
    source.style.width = size.width + 'px'
    source.style.height = size.height + 'px'
    if (preview) {
      if (resized) preview.setDevice(device, t('original'), size.width, undefined, size.height)
      return preview
    }
    if (!source.isConnected) mount.append(source)
    preview = createDeviceCompareFrame(source, {
      canvasFrame: iframe,
      device,
      root: options.root,
      viewportWidth: size.width,
      viewportHeight: size.height,
      stylesheets: options.stylesheets,
      title: t('original'),
      onReady() {
        const inner = preview?.frame.contentDocument
        if (inner && inner !== observedDocument) {
          observedDocument = inner
          frameEvents?.abort()
          frameEvents = new AbortController()
          const { signal } = frameEvents
          const refreshLayout = () => schedule(false)
          inner.addEventListener('load', refreshLayout, { capture: true, signal })
          inner.defaultView?.addEventListener('resize', refreshLayout, { signal })
          inner.fonts?.addEventListener('loadingdone', refreshLayout, { signal })
        }
        if (!work) schedule(false)
      },
    })
    return preview
  }

  async function read(controller: AbortController) {
    const { signal } = controller
    let measured = false
    let verifiedSuggestion: string | undefined
    try {
      const size = canvasSize()
      if (!size.width || !size.height) {
        report = 'unavailable'
        return
      }
      let sample = ensurePreview(size)
      const original = options.projectedColor()
      const editable = state?.editable
      const paints: TextContrastPaint[] = []
      const collectPaint = editable ? (paint: TextContrastPaint) => paints.push(paint) : undefined
      let summary = await measurePreview(original, collectPaint)
      if (!summary) {
        // WebKit can keep the new child document at zero size after its host is laid out.
        sample.destroy()
        preview = undefined
        sample = ensurePreview(size)
        summary = await measurePreview(original, collectPaint)
      }
      signal.throwIfAborted()
      report = summary ?? 'unavailable'
      measured = !!summary
      if (
        !editable ||
        !summary?.weakest ||
        summary.manual ||
        summary.weakest.ratio >= summary.weakest.threshold
      )
        return
      render()

      try {
        const candidates = options.background
          ? suggestCanvasBackgroundContrastColors(paints, summary.fill ?? '')
          : suggestTextContrastColors(paints)
        for (const value of candidates) {
          if (accepts?.(value) === false) continue
          const projected = options.projectedColor(value)
          if (!projected) continue
          const trial = await measurePreview(projected)
          signal.throwIfAborted()
          if (
            trial?.weakest &&
            !trial.manual &&
            trial.weakest.ratio >= trial.weakest.threshold &&
            (!options.background || trial.measuredCount === summary.measuredCount)
          ) {
            verifiedSuggestion = value
            break
          }
        }
      } finally {
        if (!signal.aborted) sample.setComparedStyles(id, original)
      }

      async function measurePreview(
        color: ReturnType<typeof options.projectedColor>,
        onPaint?: (paint: TextContrastPaint) => void,
      ) {
        sample.setComparedStyles(id, color)
        await nextFrame(win, signal)
        signal.throwIfAborted()
        const inner = sample.frame.contentDocument
        const target = inner?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
        const frameView = inner?.defaultView
        if (
          !inner ||
          !target ||
          frameView?.innerWidth !== size.width ||
          frameView.innerHeight !== size.height
        )
          return
        // Read the settled preview style without finishing animations on the live canvas.
        for (const animation of inner.getAnimations?.() ?? []) {
          if ('transitionProperty' in animation) animation.finish()
        }
        const fill = options.background
          ? frameView.getComputedStyle(target).backgroundColor
          : undefined
        const summary = await measure(target, win, signal, onPaint)
        return { ...summary, fill }
      }
    } catch {
      if (!signal.aborted && !measured) report = 'unavailable'
    } finally {
      if (work === controller) work = undefined
      if (!signal.aborted) {
        suggestion = verifiedSuggestion
        render()
      }
    }
  }

  function schedule(clearPrevious = true) {
    if (!state || events.signal.aborted) return
    if (!inspecting) return render()
    win.clearTimeout(timer)
    work?.abort()
    if (clearPrevious) {
      suggestion = undefined
      report = undefined
    }
    const controller = new AbortController()
    work = controller
    render()
    timer = win.setTimeout(() => void read(controller), 140)
  }

  function releasePreview() {
    frameEvents?.abort()
    frameEvents = undefined
    observedDocument = undefined
    win.clearTimeout(timer)
    work?.abort()
    work = undefined
    preview?.destroy()
    preview = undefined
    source.remove()
  }

  const observer =
    win.ResizeObserver &&
    new win.ResizeObserver(() => {
      const size = canvasSize()
      if (size.width !== viewport.width || size.height !== viewport.height) schedule(false)
    })
  observer?.observe(iframe)
  return {
    element,
    refresh(next) {
      const changed =
        state?.value !== next.value ||
        state?.variant !== next.variant ||
        state.editable !== next.editable
      state = next
      if (changed) schedule()
      else render()
    },
    destroy() {
      events.abort()
      observer?.disconnect()
      releasePreview()
    },
  }
}
