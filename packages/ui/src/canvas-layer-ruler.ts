import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { createCanvasLayoutEdit } from './canvas-layout-edit.js'
import { revealCanvasTarget } from './canvas-visibility.js'
import type { createCanvasSelectionMeasurement } from './canvas-selection-measurement.js'
import { openCommandPalette, type CommandPaletteItem } from './command-palette.js'
import { uiText } from './i18n.js'
import { createLayerReferenceChoices, layerResultLabels } from './layer-reference-choices.js'

const labels = {
  ...layerResultLabels,
  label: ['圖層距離', 'Layer distance'],
  title: ['選擇量測圖層', 'Choose a layer to measure'],
  search: ['搜尋量測圖層', 'Search layers to measure'],
  none: ['沒有其他可量測的圖層', 'No other layers to measure'],
  keys: ['↑ ↓ 選擇 · Enter 量測', '↑ ↓ to select · Enter to measure'],
  choose: ['找圖層', 'Find layer'],
  hint: ['點選另一個元件固定距離', 'Tap another layer to pin the distance'],
  target: ['另一個圖層', 'Other layer'],
  pin: ['點選固定', 'Click to pin'],
  pinned: ['已固定', 'Pinned'],
  margin: ['外距', 'Margin'],
  padding: ['內距', 'Padding'],
  adjust_margin: ['調整「{name}」的外距', 'Adjust margin for “{name}”'],
  adjust_padding: ['調整「{name}」的內距', 'Adjust padding for “{name}”'],
  before: ['原本', 'Before'],
  trial: ['試排', 'Preview'],
  unavailable: ['目前無法調整這個元件的間距。', 'Spacing is unavailable for this layer.'],
  locate: ['在畫布顯示「{name}」', 'Show “{name}” on canvas'],
  done: ['結束', 'Done'],
  exit: ['結束量測', 'End measurement'],
} as const

const styles = `
.sigil-layer-ruler {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;box-sizing:border-box;
  padding:5px 6px;min-inline-size:0;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-inline-start:3px solid #c026d3;border-radius:var(--sigil-radius-sm,6px);
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
  font:13px/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-layer-ruler {background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);border-inline-start-color:#e879f9;}
.sigil-layer-ruler button {
  box-sizing:border-box;min-block-size:34px;padding:4px 8px;cursor:pointer;font:inherit;font-weight:550;
  color:inherit;background:transparent;border:1px solid var(--sigil-color-border,#94a3b8);border-radius:5px;
}
.sigil-layer-ruler button:hover:enabled {background:var(--sigil-color-accent-soft,#818cf830);}
.sigil-layer-ruler button:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-layer-ruler button:disabled {opacity:.72;cursor:default;}
.sigil-layer-ruler .sigil-ruler-pair {display:flex;align-items:center;gap:4px;flex:1 1 10rem;min-inline-size:0;}
.sigil-layer-ruler .sigil-ruler-pair button {
  flex:1;min-inline-size:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:4px;
  border-color:transparent;background:var(--sigil-color-accent-soft,#818cf81a);
}
.sigil-layer-ruler .sigil-ruler-pair button:last-child:enabled {background:#c026d31a;}
.sigil-layer-ruler [hidden],.sigil-layer-ruler[data-adjusting] > :is(button,.sigil-ruler-pair) {display:none;}
.sigil-layer-ruler .sigil-ruler-adjust {border-color:var(--sigil-color-accent,#6366f1);}
.sigil-layer-ruler [role=status] {flex:1 1 12rem;min-inline-size:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;}
.sigil-layer-ruler strong {display:block;font-weight:650;}
.sigil-layer-ruler small {font-size:12px;}
.sigil-layer-ruler[data-adjusting] [role=status] {display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;}
.sigil-layer-ruler[data-adjusting] small {order:-1;}
.sigil-layer-ruler .sigil-ruler-origin {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-inline-size:30%;font-weight:600;}
@media (pointer:coarse), (max-width:480px) {
  .sigil-layer-ruler button {min-block-size:44px;min-inline-size:44px;}
  .sigil-layer-ruler .sigil-ruler-pair {flex-basis:6rem;}
  .sigil-layer-ruler [role=status] {order:1;flex-basis:calc(100% - 6rem);}
  .sigil-layer-ruler .sigil-ruler-adjust {order:2;}
  .sigil-layer-ruler .sigil-ruler-origin {max-inline-size:100%;}
  .sigil-layer-ruler strong {display:inline;margin-inline-end:6px;}
}
`

export function openCanvasLayerRuler(options: {
  mount: HTMLElement
  frame: HTMLIFrameElement
  viewport: HTMLElement
  rootId: string
  source: string
  i18n?: I18n
  items(): readonly CommandPaletteItem[]
  element(id: string): Element | null
  measurement: Pick<
    ReturnType<typeof createCanvasSelectionMeasurement>,
    'show' | 'refresh' | 'snapshot'
  >
  layoutEdit: Pick<ReturnType<typeof createCanvasLayoutEdit>, 'canOpen' | 'open' | 'stop'>
  finish(): void
}) {
  const { mount, frame, source, i18n, measurement, layoutEdit } = options
  const doc = mount.ownerDocument
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.ruler_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  const bar = doc.createElement('div')
  bar.className = 'sigil-layer-ruler'
  bar.setAttribute('role', 'group')
  const style = doc.createElement('style')
  style.textContent = styles
  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const pair = doc.createElement('div')
  pair.className = 'sigil-ruler-pair'
  const origin = button()
  const arrow = doc.createElement('span')
  arrow.setAttribute('aria-hidden', 'true')
  arrow.textContent = '↔'
  const reference = button()
  pair.append(origin, arrow, reference)
  const status = doc.createElement('div')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const reading = doc.createElement('strong')
  const hint = doc.createElement('small')
  status.append(reading, hint)
  const trialOrigin = doc.createElement('span')
  trialOrigin.className = 'sigil-ruler-origin'
  trialOrigin.hidden = true
  const adjust = button()
  adjust.className = 'sigil-ruler-adjust'
  adjust.hidden = true
  const search = button()
  search.setAttribute('aria-haspopup', 'dialog')
  const done = button()
  done.setAttribute('aria-keyshortcuts', 'Escape')
  bar.append(style, pair, trialOrigin, status, adjust, search, done)
  mount.append(bar)

  let target: string | undefined
  let pinned = false
  let measurable = false
  let action: 'adjust-margin' | 'adjust-padding' | undefined
  let original: string | undefined
  let value = ''
  let items: readonly CommandPaletteItem[] | undefined
  let layers = new Map<string, CommandPaletteItem>()
  let picker: ReturnType<typeof openCommandPalette> | undefined
  let query = ''

  function label(control: HTMLButtonElement, item?: CommandPaletteItem, prefix = '') {
    const name = item ? prefix + item.label : t('target')
    control.textContent = name
    control.disabled = !item
    control.title = item
      ? t('locate').replace('{name}', () => name) +
        (item.description ? ' · ' + item.description : '')
      : t('hint')
    control.setAttribute('aria-label', control.title)
  }

  function containerNames(first: Element | null, second: Element | null) {
    const parent = (el: Element | null) =>
      el?.parentElement?.closest<HTMLElement>('[data-sigil-id]') ?? null
    let a = parent(first)
    let b = parent(second)
    while (a && b && a !== b) {
      const left = layers.get(a.dataset.sigilId!)?.label
      const right = layers.get(b.dataset.sigilId!)?.label
      if (left && right && left !== right) return [left + ' › ', right + ' › '] as const
      a = parent(a)
      b = parent(b)
    }
    return ['1 · ', '2 · '] as const
  }

  function updateReading() {
    const current = original === undefined ? value : t('trial') + ' · ' + value
    if (reading.textContent !== current) reading.textContent = current
    adjust.hidden = !action || !measurable
  }

  function show(next?: string, pin = false, reveal = false) {
    target = next
    pinned = pin
    const a = layers.get(source)
    const b = target ? layers.get(target) : undefined
    const first = options.element(source)
    const second = target ? options.element(target) : null
    const names = a && a.label === b?.label ? containerNames(first, second) : undefined
    label(origin, a, names?.[0])
    label(reference, b, names?.[1])
    if (original !== undefined) {
      hint.textContent = t('before') + ' · ' + original
      trialOrigin.textContent = origin.textContent
    } else {
      hint.textContent = t(!target ? 'hint' : pinned ? 'pinned' : 'pin')
      const padding = !!second && first?.contains(second)
      const tool = padding ? 'adjust-padding' : 'adjust-margin'
      action = pinned && a && b && layoutEdit.canOpen(tool) ? tool : undefined
      if (action) {
        adjust.textContent = t(padding ? 'padding' : 'margin')
        adjust.title = t(padding ? 'adjust_padding' : 'adjust_margin').replace(
          '{name}',
          () => origin.textContent ?? '',
        )
        adjust.setAttribute('aria-label', adjust.title)
      }
    }
    measurement.show(target ? [first, second] : undefined, {
      highlightBounds: 'ruler',
      reveal,
    })
    updateReading()
  }

  function point(id: string | null, select = false) {
    if (original !== undefined || (pinned && !select)) return
    const next = id && id !== source && layers.has(id) ? id : undefined
    if (select && pinned && next === target) show()
    else if (next !== target || select) show(next, !!next && select)
  }

  function refresh() {
    const catalog = options.items()
    if (catalog !== items) {
      items = catalog
      layers = new Map(items.map((item) => [item.id, item]))
    }
    bar.setAttribute('aria-label', t('label'))
    search.textContent = t('choose')
    search.title = t('search')
    done.textContent = t('done')
    done.title = t('exit')
    done.setAttribute('aria-label', done.title)
    if (target && !layers.has(target)) {
      if (original !== undefined) layoutEdit.stop()
      show()
    } else show(target, pinned)
    picker?.refresh()
  }

  function locate(id: string) {
    const element = options.element(id)
    if (element) revealCanvasTarget(options.viewport, frame, element, 'reveal-entire')
  }
  function endAdjustment() {
    original = undefined
    bar.removeAttribute('data-adjusting')
    trialOrigin.hidden = true
    measurement.refresh()
  }
  function cancelAdjustment() {
    if (original === undefined) return
    layoutEdit.stop()
    refresh()
    if (!adjust.hidden) adjust.focus({ preventScroll: true })
    else search.focus({ preventScroll: true })
  }
  adjust.addEventListener('click', () => {
    if (!action || !target || !pinned || original !== undefined || adjust.hidden) return
    const before = measurement.snapshot()
    if (!before.measurable) return
    original = before.value
    bar.setAttribute('data-adjusting', '')
    trialOrigin.hidden = false
    show(target, true)
    if (
      !layoutEdit.open(action, adjust, {
        side: before.side,
        onSpacingPreview: measurement.refresh,
        onStop: endAdjustment,
      })
    ) {
      endAdjustment()
      refresh()
      hint.textContent = t('unavailable')
      return
    }
    locate(source)
    measurement.refresh()
  })
  origin.addEventListener('click', () => locate(source))
  reference.addEventListener('click', () => target && locate(target))
  done.addEventListener('click', options.finish)
  bar.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    options.finish()
  })
  search.addEventListener('click', () => {
    if (picker) return
    picker = openCommandPalette({
      mount: mount.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body,
      i18n,
      trigger: search,
      initialQuery: query,
      initialResultId: target,
      label(key) {
        if (Object.hasOwn(labels, key)) return t(key as keyof typeof labels)
      },
      getCommands: createLayerReferenceChoices(frame, options.items, source),
      run(id) {
        if (bar.isConnected && layers.has(id)) show(id, true, true)
      },
      onClose(value) {
        query = value
        picker = undefined
      },
    })
  })

  return {
    rootId: options.rootId,
    source,
    adjusting: () => original !== undefined,
    cancelAdjustment,
    refresh,
    point,
    focus: () => search.focus({ preventScroll: true }),
    report(next: string, available: boolean) {
      value = next
      measurable = available
      updateReading()
    },
    destroy() {
      if (original !== undefined) layoutEdit.stop()
      picker?.close()
      bar.remove()
    },
  }
}
