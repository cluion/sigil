import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  alignmentContainer,
  planLayerAlignment,
  type AlignmentProperty,
} from './layer-alignment.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'

const copy = {
  title: ['對齊所選圖層', 'Align selected layers'],
  flex_axis: ['交叉軸對齊', 'Cross-axis alignment'],
  block_axis: ['區塊軸對齊', 'Block-axis alignment'],
  inline_axis: ['行內軸對齊', 'Inline-axis alignment'],
  keep: ['維持目前對齊', 'Keep current alignment'],
  auto: ['沿用容器對齊', 'Use container alignment'],
  start: ['起點', 'Start'],
  center: ['置中', 'Center'],
  end: ['終點', 'End'],
  stretch: ['拉伸', 'Stretch'],
  count: ['{device} · {kind} · {parent}', '{device} · {kind} · {parent}'],
  review: ['核對 {count} 個所選圖層', 'Review {count} selected layers'],
  summary: ['將更新 {count} 個圖層', '{count} layers will change'],
  summary_one: ['將更新 1 個圖層', '1 layer will change'],
  skipped: ['略過 {count} 個圖層', '{count} skipped'],
  'no-box': ['目前沒有可對齊的版面外框', 'No layout box available for alignment'],
  protected: ['對齊由其他 CSS 宣告控制', 'Other CSS declarations control alignment'],
  target: ['將更新', 'Will change'],
  same: ['目前已符合', 'Already aligned'],
  stale: [
    '容器、畫布尺寸或選取已變更。請重新開啟以核對目前版面。',
    'The layout, canvas width, or selection changed. Reopen to review the current layout.',
  ],
  unsupported: ['目前的樣式設定不支援這個對齊值。', 'These alignment values are unavailable.'],
  failed: ['無法套用對齊，請重新核對。', 'Could not apply alignment. Review the layout.'],
  preview_failed: ['無法載入對齊預覽。', 'Could not load the alignment preview.'],
  preview: ['預覽對齊', 'Preview alignment'],
  back: ['返回對齊設定', 'Back to alignment settings'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用對齊', 'Apply alignment'],
} as const

const styles = `
.sigil-layer-alignment {
  box-sizing:border-box;inline-size:min(32rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:auto;padding:14px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-bg);
  color:var(--st-text);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
  --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#172033);
  --st-line:var(--sigil-color-border,#cbd5e1);--st-accent:var(--sigil-color-accent,#4338ca);
  --st-muted:var(--sigil-color-muted,#475569);--st-soft:var(--sigil-color-surface-2,#eef2ff);
  --alignment-on:#fff;
}
.sigil-layer-alignment.sigil-theme-dark {
  color-scheme:dark;--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);
  --st-line:var(--sigil-color-border,#64748b);--st-accent:var(--sigil-color-accent,#a5b4fc);
  --st-muted:var(--sigil-color-muted,#cbd5e1);--st-soft:var(--sigil-color-surface-2,#343d61);
  --alignment-on:#101827;
}
.sigil-layer-alignment::backdrop {background:#0f172a70;}
.sigil-layer-alignment :is(form,section,label) {display:grid;gap:8px;min-inline-size:0;}
.sigil-layer-alignment section {grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));}
.sigil-layer-alignment section > :not(label) {grid-column:1/-1;}
.sigil-layer-alignment [hidden] {display:none;}
.sigil-layer-alignment :is(h2,p,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-alignment h2 {font-size:1.125rem;}
.sigil-layer-alignment :is(button,select,input) {
  min-inline-size:0;min-block-size:44px;padding:4px 8px;border:1px solid var(--st-line);
  border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;
}
.sigil-layer-alignment :is(button,summary) {cursor:pointer;}
.sigil-layer-alignment summary {min-block-size:44px;align-content:center;}
.sigil-layer-alignment li small {display:block;}
.sigil-layer-alignment small,.sigil-layer-alignment header p {color:var(--st-muted);}
.sigil-layer-alignment ul {max-block-size:10rem;overflow:auto;padding-inline-start:24px;}
.sigil-layer-alignment :is(button,select,input,summary):focus-visible {
  outline:2px solid var(--st-accent);outline-offset:-2px;
}
.sigil-layer-alignment footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;}
.sigil-layer-alignment button[type=submit] {
  background:var(--st-accent);color:var(--alignment-on);border-color:transparent;font-weight:650;
}
.sigil-layer-alignment button:disabled {opacity:.55;cursor:default;}
.sigil-layer-alignment[data-preview] {
  inline-size:min(68rem,calc(100% - 16px));block-size:min(46rem,calc(100dvh - 24px));
}
.sigil-layer-alignment[data-preview] > form {display:flex;flex-direction:column;block-size:100%;}
.sigil-layer-alignment .sigil-style-target-preview:not([hidden]) {flex:1 1 0;min-block-size:6rem;}
@media (max-width:420px) {
  .sigil-layer-alignment footer {display:grid;grid-template-columns:auto minmax(0,1fr);}
  .sigil-layer-alignment footer > button[type=submit] {grid-column:1/-1;}
}
${styleChangesPreviewStyles}
`

export function openLayerAlignmentDialog(options: {
  engine: Engine
  trigger: HTMLElement
  parent: ComponentNode
  members: readonly ComponentNode[]
  device: ResponsiveDevice
  canvasFrame: HTMLIFrameElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  accepts?: (property: string, value: string) => boolean
  isCurrent(): boolean
  onClose(count: number): void
}) {
  const { engine, trigger, parent, members, device, canvasFrame, i18n, richText } = options
  const document = canvasFrame.contentDocument
  const layout = document && alignmentContainer(document, parent.id)
  if (!document || !layout) return
  const frame = document
  const container = layout
  const expected = engine.getTree()
  const initial = engine.toJSON()
  const width = canvasFrame.contentWindow?.innerWidth
  const doc = trigger.ownerDocument
  const events = new AbortController()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-alignment'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-alignment-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const header = doc.createElement('header')
  header.append(title, context)
  const form = doc.createElement('form')
  const settings = doc.createElement('section')
  const fields =
    container.kind === 'flex'
      ? ([['align-self', 'flex_axis']] as const)
      : ([
          ['align-self', 'block_axis'],
          ['justify-self', 'inline_axis'],
        ] as const)
  const controls = fields.map(([property, key]) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    const start = container.kind === 'flex' ? 'flex-start' : 'start'
    const end = container.kind === 'flex' ? 'flex-end' : 'end'
    const choices = [
      ['', 'keep'],
      ['auto', 'auto'],
      [start, 'start'],
      ['center', 'center'],
      [end, 'end'],
      ['stretch', 'stretch'],
    ] as const
    const entries = choices.map(([value, title]) => {
      const option = doc.createElement('option')
      option.value = value
      select.append(option)
      return { option, title }
    })
    label.append(caption, select)
    settings.append(label)
    return { property, key, select, caption, entries }
  })
  const changes = doc.createElement('p')
  changes.setAttribute('role', 'status')
  changes.setAttribute('aria-atomic', 'true')
  const details = doc.createElement('details')
  const review = doc.createElement('summary')
  const list = doc.createElement('ul')
  details.append(review, list)
  details.addEventListener('toggle', () => {
    if (details.open) renderReview()
  })
  settings.append(changes, details)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview'
  previewMount.hidden = true
  const footer = doc.createElement('footer')
  const cancel = button(() => close())
  const showPreview = button(openPreview)
  const back = button(leavePreview)
  back.hidden = true
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(cancel, showPreview, back, apply)
  form.append(header, settings, previewMount, status, footer)
  dialog.append(style, form)

  let closed = false
  let applying = false
  let savedPreview: StylePreviewView | undefined
  let failure: 'failed' | 'preview_failed' | undefined
  let plan = planLayerAlignment(container, members, device, {})
  let preview:
    | {
        panel: ReturnType<typeof createStyleChangesPreviewPanel>
        signature: string
        nodes: readonly ComponentNode[]
      }
    | undefined

  function english() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }
  function t(key: keyof typeof copy) {
    return uiText(i18n, 'layers.alignment_' + key, copy[key][english() ? 1 : 0])
  }
  function button(action: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', action)
    return element
  }
  function name(node: ComponentNode) {
    return componentDisplayName(node, { i18n, richText })
  }
  function renderReview() {
    list.replaceChildren(
      ...members.map((node) => {
        const item = doc.createElement('li')
        const state = doc.createElement('small')
        const guarded = plan.guarded.get(node.id)
        item.textContent = name(node)
        if (guarded || controls.some(({ select }) => select.value)) {
          state.textContent = t(guarded ?? (plan.changes.has(node.id) ? 'target' : 'same'))
          item.append(state)
        }
        return item
      }),
    )
  }
  function current() {
    if (
      closed ||
      expected !== engine.getTree() ||
      !options.isCurrent() ||
      trigger.closest('[hidden],[inert]') ||
      canvasFrame.contentDocument !== frame ||
      canvasFrame.contentWindow?.innerWidth !== width
    )
      return false
    const document = engine.toJSON()
    const live = alignmentContainer(frame, parent.id)
    return (
      live?.element === container.element &&
      live.kind === container.kind &&
      document.meta === initial.meta &&
      document.stylesheets === initial.stylesheets
    )
  }
  function allowed(property: AlignmentProperty, value: string) {
    try {
      return options.accepts?.(property, value) !== false
    } catch {
      return false
    }
  }
  function signature() {
    return JSON.stringify([...plan.changes])
  }
  function refresh() {
    const selected = controls.filter(({ select }) => select.value)
    const supported = selected.every(({ property, select }) => allowed(property, select.value))
    const fresh = current()
    plan = planLayerAlignment(
      container,
      members,
      device,
      fresh && supported
        ? Object.fromEntries(selected.map(({ property, select }) => [property, select.value]))
        : {},
    )
    const stale = !fresh || (!!preview && preview.signature !== signature())
    apply.disabled = stale || !supported || !plan.changes.size
    showPreview.disabled = apply.disabled
    changes.textContent =
      t(plan.changes.size === 1 ? 'summary_one' : 'summary').replace(
        '{count}',
        String(plan.changes.size),
      ) +
      (plan.guarded.size ? ' · ' + t('skipped').replace('{count}', String(plan.guarded.size)) : '')
    if (details.open) renderReview()
    status.textContent = stale
      ? t('stale')
      : !supported
        ? t('unsupported')
        : failure
          ? t(failure)
          : ''
    status.hidden = !status.textContent
  }
  function previewTargets(nodes: readonly ComponentNode[]) {
    return nodes.map((node) => ({ id: node.id, path: name(node) }))
  }
  function openPreview() {
    refresh()
    if (apply.disabled || preview) return
    settings.hidden = showPreview.hidden = true
    back.hidden = previewMount.hidden = false
    dialog.setAttribute('data-preview', '')
    try {
      const nodes = members.filter(({ id }) => plan.changes.has(id))
      const panel = createStyleChangesPreviewPanel(previewMount, {
        root: expected,
        canvasFrame,
        device,
        stylesheets: initial.stylesheets,
        changes: plan.changes,
        previewDeviceLabel: (target) => deviceLabel(target, i18n),
        initialView: savedPreview,
        comparisonProperties: ['align-self', 'justify-self'],
        widthControl: { mount: dialog, i18n },
        targets: previewTargets(nodes),
        text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][english() ? 1 : 0]),
        onEscape: leavePreview,
      })
      preview = { panel, signature: signature(), nodes }
      panel.focus()
    } catch {
      previewMount.replaceChildren()
      failure = 'preview_failed'
      leavePreview()
    }
  }
  function leavePreview() {
    if (preview) savedPreview = preview.panel.captureView()
    preview?.panel.destroy()
    preview = undefined
    settings.hidden = showPreview.hidden = false
    back.hidden = previewMount.hidden = true
    dialog.removeAttribute('data-preview')
    refresh()
    const target = showPreview.disabled ? cancel : showPreview
    target.focus()
  }
  function close(count = 0) {
    if (closed) return
    closed = true
    events.abort()
    unsubscribe()
    stopLocale()
    preview?.panel.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }

  form.addEventListener('change', () => {
    failure = undefined
    refresh()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (applying) return
    refresh()
    if (apply.disabled || !current()) return
    applying = true
    try {
      const count = engine.updateStyles?.(plan.changes, device) ?? 0
      if (count) close(count)
      else failure = 'failed'
    } catch {
      failure = 'failed'
    } finally {
      applying = false
      if (!closed) refresh()
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) leavePreview()
    else close()
  })
  dialog.addEventListener('close', () => close())
  function translate() {
    title.textContent = t('title')
    context.textContent = t('count')
      .replace('{device}', deviceLabel(device, i18n))
      .replace('{kind}', container.kind === 'flex' ? 'Flex' : 'Grid')
      .replace('{parent}', () => name(parent))
    for (const { caption, entries, key } of controls) {
      caption.textContent = t(key)
      for (const { option, title } of entries) option.textContent = t(title)
    }
    review.textContent = t('review').replace('{count}', String(members.length))
    cancel.textContent = t('cancel')
    showPreview.textContent = t('preview')
    back.textContent = t('back')
    apply.textContent = t('apply')
    if (preview) preview.panel.translate(previewTargets(preview.nodes))
    refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe(() => {
    if (!applying) refresh()
  })
  doc.defaultView?.addEventListener('resize', refresh, { signal: events.signal })
  canvasFrame.addEventListener('load', refresh, { signal: events.signal })
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  mount.append(dialog)
  translate()
  try {
    dialog.showModal()
    controls[0]?.select.focus()
  } catch {
    close()
    return
  }
  return () => close()
}
