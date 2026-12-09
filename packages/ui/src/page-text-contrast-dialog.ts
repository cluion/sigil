import {
  findComponentPath,
  findNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createPageColorContrastPanel,
  type ContrastReviewState,
  type ContrastRow,
  type ContrastViewport,
} from './page-color-contrast-panel.js'
import { scanPageTextContrast } from './page-color-contrast-scan.js'
import { COMPARE_DEVICE_WIDTHS, isViewportWidth } from './viewport-width.js'

interface Options {
  mount: HTMLElement
  engine: Engine
  canvasFrame: HTMLIFrameElement
  getDevice?(): ResponsiveDevice
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  initialDevice?: ResponsiveDevice
  resume?: PageTextContrastReviewResume
  onReveal: VisitComponent
  onEditColor?: VisitComponent
  onClose(reason: 'done' | 'reveal'): void
}

type VisitComponent = (
  id: string,
  device: ResponsiveDevice,
  width: number | undefined,
  resume: PageTextContrastReviewResume,
) => void

type ReviewView = 'canvas' | 'all' | ResponsiveDevice
const presetDevices = ['desktop', 'tablet', 'mobile'] as const

export interface PageTextContrastReviewResume {
  view: ReviewView
  viewport: ContrastViewport
  state: ContrastReviewState
}

const copy = {
  title: ['檢查文字對比', 'Check text contrast'],
  device: ['檢查裝置', 'Review device'],
  canvas: ['目前畫布', 'Current canvas'],
  all: ['所有裝置預設', 'All device presets'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  changed: [
    '草稿或畫布尺寸已更新。請重新檢查文字對比。',
    'The draft or canvas size changed. Check text contrast again.',
  ],
  retry: ['重新檢查', 'Check again'],
  back: ['返回頁面檢查', 'Back to page review'],
} as const

const styles = `
.sigil-page-text-contrast {--pc-bg:var(--sigil-color-surface,#fff);--pc-text:var(--sigil-color-text,#172033);
  --pc-muted:var(--sigil-color-muted,#475569);--pc-line:var(--sigil-color-border-strong,#94a3b8);
  --pc-tint:var(--sigil-color-accent-soft,#eef2ff);--pc-accent:var(--sigil-color-accent-hover,#4338ca);--pc-error:#a0211e;
  box-sizing:border-box;inline-size:min(48rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;overflow:hidden;border:1px solid var(--pc-line);border-radius:12px;background:var(--pc-bg);
  color:var(--pc-text);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);color-scheme:light; }
.sigil-theme-dark .sigil-page-text-contrast {color-scheme:dark;--pc-bg:var(--sigil-color-surface,#1e293b);
  --pc-text:var(--sigil-color-text,#f1f5f9);--pc-muted:var(--sigil-color-muted,#c5d0df);--pc-error:#ffb4aa;
  --pc-mark-bg:color-mix(in srgb,var(--pc-bg) 84%,var(--pc-text));}
.sigil-page-text-contrast::backdrop {background:#0f172a70;}
.sigil-page-text-contrast [hidden]{display:none!important;}
.sigil-page-text-contrast-body {display:flex;flex-direction:column;min-block-size:min(22rem,calc(100dvh - 26px));
  max-block-size:min(44rem,calc(100dvh - 26px));}
.sigil-page-text-contrast .sigil-pc-contrast-mount:not([hidden]),
.sigil-page-text-contrast .sigil-pc-contrast-scroll{flex:0 1 auto;}
.sigil-page-text-contrast-tools {padding:8px 16px;border-block-end:1px solid var(--pc-line);}
.sigil-page-text-contrast-tools label {display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;}
.sigil-page-text-contrast :is(button,select,input){box-sizing:border-box;min-block-size:44px;min-inline-size:0;
  padding:5px 9px;border:1px solid var(--pc-line);border-radius:6px;color:inherit;background:var(--pc-bg);font:inherit;}
.sigil-page-text-contrast :is(button,select,input):focus-visible{outline:2px solid var(--pc-accent);outline-offset:-2px;}
.sigil-page-text-contrast input[type=search]{font-size:16px;}
.sigil-page-text-contrast input::placeholder{color:var(--pc-muted);opacity:1;}
.sigil-page-text-contrast-switch {display:flex;flex-wrap:wrap;gap:8px;margin-block-start:8px;}
.sigil-page-text-contrast-switch p {inline-size:100%;margin:0;color:var(--pc-muted);}
.sigil-page-text-contrast-source {position:absolute;inset:0 auto auto 0;overflow:hidden;pointer-events:none;opacity:0;}
@media(max-width:480px){.sigil-page-text-contrast-tools{padding-inline:9px;}.sigil-page-text-contrast-tools select{flex:1;}}
`

export function openPageTextContrastDialog(opts: Options): { close(): void } {
  const { mount, engine, canvasFrame, i18n } = opts
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-text-contrast'
  const style = doc.createElement('style')
  style.textContent = styles
  const body = doc.createElement('div')
  body.className = 'sigil-page-text-contrast-body'
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-page-text-contrast-tools'
  const label = doc.createElement('label')
  const labelText = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const views = ['canvas', 'all', ...presetDevices] as const
  const choices = views.map((view) => {
    const option = doc.createElement('option')
    option.value = view
    return option
  })
  deviceSelect.append(...choices)
  deviceSelect.value = opts.resume?.view ?? opts.initialDevice ?? 'canvas'
  label.append(labelText, deviceSelect)
  const staleActions = doc.createElement('div')
  staleActions.className = 'sigil-page-text-contrast-switch'
  staleActions.hidden = true
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const retry = doc.createElement('button')
  retry.type = 'button'
  const back = doc.createElement('button')
  back.type = 'button'
  staleActions.append(status, retry, back)
  toolbar.append(label, staleActions)
  const report = doc.createElement('div')
  body.append(toolbar, report)
  dialog.append(style, body)

  let panel: ReturnType<typeof createPageColorContrastPanel> | undefined
  let snapshot: SigilDoc | undefined
  let measuredCanvas: ReturnType<typeof readViewport> | undefined
  let state = opts.resume?.state
  let closed = false

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, `page_text_contrast.${key}`, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function readViewport() {
    const device = opts.getDevice?.() ?? 'desktop'
    const width = canvasFrame.contentWindow?.innerWidth ?? 0
    const height = canvasFrame.contentWindow?.innerHeight || 640
    return { device, width: isViewportWidth(width) ? width : COMPARE_DEVICE_WIDTHS[device], height }
  }

  function translate() {
    dialog.setAttribute('aria-label', t('title'))
    labelText.textContent = t('device')
    const canvas = readViewport()
    views.forEach((view, index) => {
      if (view === 'all') {
        choices[index]!.textContent = t(view)
        return
      }
      const width = view === 'canvas' ? canvas.width : COMPARE_DEVICE_WIDTHS[view]
      choices[index]!.textContent = `${t(view)} · ${width} px`
    })
    status.textContent = staleActions.hidden ? '' : t('changed')
    retry.textContent = t('retry')
    back.textContent = t('back')
    panel?.translate()
  }

  function isCurrent() {
    const latest = engine.toJSON()
    if (measuredCanvas) {
      const canvas = readViewport()
      if (
        canvas.device !== measuredCanvas.device ||
        canvas.width !== measuredCanvas.width ||
        canvas.height !== measuredCanvas.height
      )
        return false
    }
    return (
      snapshot?.root === latest.root &&
      snapshot.meta === latest.meta &&
      snapshot.stylesheets === latest.stylesheets
    )
  }

  function invalidate() {
    if (closed || !panel || isCurrent()) return
    const restoreFocus = report.contains(doc.activeElement)
    state = { ...state, ...panel.searchState() }
    panel.destroy()
    panel = undefined
    staleActions.hidden = false
    translate()
    if (restoreFocus) retry.focus()
  }

  function start(focusReport = false) {
    if (closed) return
    if (panel) {
      state = { ...state, ...panel.searchState() }
      panel.destroy()
    }
    staleActions.hidden = true
    const current = engine.toJSON()
    snapshot = current
    const view = deviceSelect.value as ReviewView
    const canvas = readViewport()
    measuredCanvas = view === 'canvas' ? canvas : undefined
    const sameScope = opts.resume?.view === view
    const previous = sameScope ? opts.resume?.viewport : undefined
    function preset(device: ResponsiveDevice): ContrastViewport {
      return {
        device,
        width: COMPARE_DEVICE_WIDTHS[device],
        height: previous?.height ?? canvas.height,
      }
    }
    const viewports = view === 'all' ? presetDevices.map(preset) : []
    const viewport = view === 'canvas' || view === 'all' ? canvas : preset(view)
    const comparison =
      view === 'all' ? viewports.find(({ device }) => device === previous?.device) : viewport
    const editableColors = new Map<string, boolean>()
    function canEditColor(id: string): boolean {
      if (!opts.onEditColor) return false
      const cached = editableColors.get(id)
      if (cached !== undefined) return cached
      const path = findComponentPath(current.root, id)
      const node = path.at(-1)
      const editable =
        !!node &&
        !path.some((part) => part.locked) &&
        !isOpaqueComponent(node, { richText: opts.richText })
      editableColors.set(id, editable)
      return editable
    }
    async function scanPresets(
      sizes: readonly ContrastViewport[],
      signal: AbortSignal,
      onProgress: (checked: number, total?: number) => void,
    ) {
      const first = sizes[0]
      if (!first) return []
      const batch = sizes.length > 1
      const scan = {
        root: current.root,
        i18n,
        richText: opts.richText,
        signal,
        onProgress: batch ? () => {} : onProgress,
      }
      const win = doc.defaultView
      if (
        !win ||
        canvasFrame.contentDocument?.body.firstElementChild?.getAttribute('data-sigil-id') !==
          current.root.id
      )
        throw new Error('Page preview is unavailable')
      const source = doc.createElement('div')
      source.className = 'sigil-page-text-contrast-source'
      source.style.width = `${first.width}px`
      source.style.height = `${first.height}px`
      source.setAttribute('aria-hidden', 'true')
      source.inert = true
      body.append(source)
      let preview: ReturnType<typeof createDeviceCompareFrame> | undefined
      try {
        const title = t('title')
        preview = createDeviceCompareFrame(source, {
          canvasFrame,
          root: current.root,
          device: first.device,
          viewportWidth: first.width,
          stylesheets: current.stylesheets,
          title,
        })
        if (batch) onProgress(0, sizes.length)
        const rows: ContrastRow[] = []
        for (const [index, size] of sizes.entries()) {
          signal.throwIfAborted()
          if (index > 0) {
            source.style.width = `${size.width}px`
            source.style.height = `${size.height}px`
            preview.setDevice(size.device, title, size.width)
          }
          await new Promise<void>((resolve) => {
            const done = () => {
              win.cancelAnimationFrame(request)
              signal.removeEventListener('abort', done)
              resolve()
            }
            const request = win.requestAnimationFrame(done)
            signal.addEventListener('abort', done, { once: true })
          })
          signal.throwIfAborted()
          const found = await scanPageTextContrast({
            ...scan,
            frame: preview.frame,
            isolated: true,
          })
          if (!batch) return found
          for (const row of found)
            rows.push({ ...row, id: `${size.device}-${row.id}`, viewport: size })
          onProgress(index + 1, sizes.length)
        }
        return rows
      } finally {
        preview?.destroy()
        source.remove()
      }
    }
    panel = createPageColorContrastPanel(report, {
      mode: 'page',
      i18n,
      resume: !sameScope && state ? { ...state, sample: undefined, comparison: undefined } : state,
      viewports,
      comparePrevious:
        !!comparison &&
        previous?.device === comparison.device &&
        previous.width === comparison.width &&
        previous.height === comparison.height,
      canEditColor: ({ targetId }) => canEditColor(targetId),
      scan: async (signal, onProgress) => {
        if (view === 'canvas')
          return scanPageTextContrast({
            root: current.root,
            frame: canvasFrame,
            i18n,
            richText: opts.richText,
            signal,
            onProgress,
          })
        return scanPresets(view === 'all' ? viewports : [viewport], signal, onProgress)
      },
      onBack: () => close(),
      onReveal(row, selected, action) {
        if (!isCurrent()) return invalidate()
        const { targetId } = row
        const targetViewport = row.viewport ?? viewport
        const visit =
          action === 'color'
            ? canEditColor(targetId)
              ? opts.onEditColor
              : undefined
            : opts.onReveal
        if (!visit || !findNode(current.root, targetId)) return
        close('reveal')
        visit(
          targetId,
          targetViewport.device,
          view === 'canvas' ? undefined : targetViewport.width,
          {
            view,
            viewport: targetViewport,
            state: selected,
          },
        )
      },
    })
    translate()
    if (focusReport) panel.focus()
    else deviceSelect.focus({ preventScroll: true })
  }

  const stop = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'patch' || event.type === 'metadata') invalidate()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  const observer =
    typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(invalidate)
  function close(reason: 'done' | 'reveal' = 'done') {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    observer?.disconnect()
    panel?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (reason === 'done' && opts.trigger.isConnected) opts.trigger.focus({ preventScroll: true })
    opts.onClose(reason)
  }

  back.addEventListener('click', () => close())
  retry.addEventListener('click', () => start(true))
  deviceSelect.addEventListener('change', () => start())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!panel?.closeComparison()) close()
  })
  dialog.addEventListener('close', () => close())
  translate()
  mount.append(dialog)
  dialog.showModal()
  start(true)
  observer?.observe(canvasFrame)
  return { close }
}
