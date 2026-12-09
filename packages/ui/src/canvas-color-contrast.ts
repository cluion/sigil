import type { ComponentNode, I18n, ResponsiveDevice, SigilDoc } from '@cluion/sigil-core'
import type { AppearancePreviewFeedback } from './canvas-appearance-controls.js'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { uiText } from './i18n.js'
import {
  createTextContrastReader,
  formatTextContrastRatio,
  isolatedTextContrast,
  type TextContrastMeasurement,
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
  projectedColor(): Pick<ComponentNode, 'style' | 'responsiveStyles'> | undefined
}

type Measured = Extract<TextContrastMeasurement, { kind: 'measured' }>
type Summary = { weakest?: Measured; manual?: TextContrastReason }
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

async function measure(target: Element, win: Window, signal: AbortSignal): Promise<Summary> {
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
  const summary: Summary = {}
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    signal.throwIfAborted()
    const result = isolatedTextContrast(text as Text, reader.measure(text as Text))
    if (result.kind === 'manual') summary.manual ??= result.reason
    if (
      result.kind === 'measured' &&
      (!summary.weakest ||
        result.ratio / result.threshold < summary.weakest.ratio / summary.weakest.threshold)
    )
      summary.weakest = result
    if (win.performance.now() >= deadline) {
      await nextFrame(win, signal)
      deadline = win.performance.now() + 5
    }
  }
  return summary
}

export function createCanvasColorContrast(
  options: CanvasColorContrastOptions,
): AppearancePreviewFeedback {
  const { mount, iframe, id, device } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const element = doc.createElement('p')
  element.className = 'sigil-appearance-contrast'
  element.setAttribute('role', 'status')
  element.setAttribute('aria-atomic', 'true')
  const source = doc.createElement('div')
  source.className = 'sigil-appearance-contrast-source'
  source.setAttribute('aria-hidden', 'true')
  source.inert = true
  const frameMount = doc.createElement('div')
  source.append(frameMount)

  const events = new AbortController()
  let state: State | undefined
  let viewport = { width: 0, height: 0 }
  let preview: ReturnType<typeof createDeviceCompareFrame> | undefined
  let work: AbortController | undefined
  let timer: number | undefined
  let report: Summary | 'unavailable' | undefined
  let observedDocument: Document | undefined

  function t(key: keyof typeof labels) {
    return uiText(
      options.i18n,
      'canvas.text_color_contrast_' + key,
      labels[key][state?.language ?? 0],
    )
  }

  function render() {
    if (!state) return
    let message: string
    if (!report) message = t('measuring')
    else if (report === 'unavailable') message = t('unavailable')
    else if (report.weakest) {
      const { ratio, threshold } = report.weakest
      const outcome = ratio < threshold ? 'fail' : report.manual ? 'partial' : 'pass'
      const minimum = t('target').replace('{ratio}', () => formatTextContrastRatio(threshold))
      message = `${t(state.variant)} ${formatTextContrastRatio(ratio)} · ${minimum} · ${t(outcome)}`
      if (report.manual && outcome === 'fail') message += ' · ' + t('partial')
    } else if (report.manual) message = `${t('manual')} · ${t(report.manual)}`
    else message = t('hidden')
    if (element.textContent !== message) element.textContent = message
  }

  function canvasSize() {
    return {
      width: iframe.contentWindow?.innerWidth || iframe.clientWidth,
      height: iframe.contentWindow?.innerHeight || iframe.clientHeight,
    }
  }

  function ensurePreview(size: typeof viewport) {
    const resized = size.width !== viewport.width || size.height !== viewport.height
    viewport = size
    frameMount.style.width = size.width + 'px'
    frameMount.style.height = size.height + 'px'
    if (preview) {
      if (resized) {
        preview.setDevice(device, t('original'), size.width)
        preview.resizeForLayout(preview.capturePosition())
      }
      return preview
    }
    mount.append(source)
    preview = createDeviceCompareFrame(frameMount, {
      canvasFrame: iframe,
      device,
      root: options.root,
      viewportWidth: size.width,
      stylesheets: options.stylesheets,
      title: t('original'),
      onReady() {
        const inner = preview?.frame.contentDocument
        if (inner && inner !== observedDocument) {
          observedDocument = inner
          const refreshLayout = () => schedule(false)
          inner.addEventListener('load', refreshLayout, { capture: true, signal: events.signal })
          inner.fonts?.addEventListener('loadingdone', refreshLayout, { signal: events.signal })
        }
        if (!work || report === 'unavailable') schedule()
      },
    })
    return preview
  }

  async function read(controller: AbortController) {
    const { signal } = controller
    try {
      const size = canvasSize()
      if (!size.width || !size.height) {
        report = 'unavailable'
        return
      }
      const sample = ensurePreview(size)
      sample.setComparedStyles(id, options.projectedColor())
      await nextFrame(win, signal)
      signal.throwIfAborted()
      const inner = sample.frame.contentDocument
      const target = inner?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
      if (!inner || !target) {
        report = 'unavailable'
        return
      }
      // The isolated frame uses the settled style without finishing animations on the canvas.
      for (const animation of inner.getAnimations?.() ?? []) {
        if ('transitionProperty' in animation) animation.finish()
      }
      const summary = await measure(target, win, signal)
      signal.throwIfAborted()
      report = summary
    } catch {
      if (!signal.aborted) report = 'unavailable'
    } finally {
      if (work === controller) work = undefined
      if (!signal.aborted) render()
    }
  }

  function schedule(clearPrevious = true) {
    if (!state || events.signal.aborted) return
    win.clearTimeout(timer)
    work?.abort()
    if (clearPrevious) report = undefined
    render()
    const controller = new AbortController()
    work = controller
    timer = win.setTimeout(() => void read(controller), 140)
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
      const changed = state?.value !== next.value || state?.variant !== next.variant
      state = next
      if (changed) schedule()
      else render()
    },
    destroy() {
      events.abort()
      observer?.disconnect()
      win.clearTimeout(timer)
      work?.abort()
      preview?.destroy()
      source.remove()
    },
  }
}
