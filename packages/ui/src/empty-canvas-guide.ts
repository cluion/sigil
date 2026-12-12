import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openStarterLayoutDialog } from './starter-layout-dialog.js'

const styles = `
.sigil-empty-canvas:not([hidden]) {
  position:absolute; inset:0; z-index:5; display:grid; place-items:center; padding:12px;
  box-sizing:border-box; pointer-events:none;
}
.sigil-empty-canvas-panel {
  box-sizing:border-box; inline-size:min(100%,27rem); min-width:0;
  display:grid; justify-items:center; gap:14px; padding:clamp(14px,4%,30px);
  border:1px dashed var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  border-radius:12px; background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  text-align:center; font:14px/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-empty-canvas-title { margin:0; font:inherit; font-size:clamp(17px,4vw,21px); font-weight:650; }
.sigil-empty-canvas-actions { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; }
.sigil-empty-canvas-actions:has([data-empty-paste-text]) {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); inline-size:100%;
}
.sigil-empty-canvas .sigil-btn {
  box-sizing:border-box; pointer-events:auto; min-block-size:44px; max-inline-size:100%;
  padding:7px 12px; border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  border-radius:7px; background:transparent; color:inherit; font:inherit; font-weight:550;
  white-space:normal; overflow-wrap:anywhere; cursor:pointer;
}
.sigil-empty-canvas .sigil-btn:hover { background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff)); }
.sigil-empty-canvas .sigil-btn--primary {
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff)); border-color:transparent;
}
.sigil-empty-canvas .sigil-btn--primary:hover {
  background:var(--sigil-color-accent-hover,var(--sigil-color-accent,var(--chrome-accent,#4338ca)));
}
.sigil-empty-canvas .sigil-btn:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4338ca)); outline-offset:2px;
}
`

export function createEmptyCanvasGuide(
  mount: HTMLElement,
  engine: Engine,
  options: {
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    addBlock?: (trigger: HTMLButtonElement) => void
    addImage?: (trigger: HTMLButtonElement) => void
    pasteText?: (trigger: HTMLButtonElement) => void
    starter?: {
      canvasFrame: HTMLIFrameElement
      getDevice(): ResponsiveDevice
      getViewportWidth(): number | null
      onInserted(id: string): void
    }
  },
) {
  const doc = mount.ownerDocument
  const guide = doc.createElement('section')
  guide.className = 'sigil-empty-canvas'
  guide.hidden = true
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const panel = doc.createElement('div')
  panel.className = 'sigil-empty-canvas-panel'
  const title = doc.createElement('h2')
  title.className = 'sigil-empty-canvas-title'
  title.id = 'sigil-empty-canvas-' + createId()
  guide.setAttribute('aria-labelledby', title.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-empty-canvas-actions'
  let editing = true
  let starterDialog: ReturnType<typeof openStarterLayoutDialog> | undefined
  const starter = options.starter

  function available() {
    const root = engine.getTree()
    return (
      editing &&
      !root.children?.length &&
      !root.content?.trim() &&
      acceptsFlowComponents(root, options.richText)
    )
  }

  function button(run?: (trigger: HTMLButtonElement) => void) {
    if (!run) return
    const action = doc.createElement('button')
    action.type = 'button'
    action.className = 'sigil-btn'
    action.addEventListener('click', () => {
      if (!available() || action.closest('[hidden],[inert]')) return
      action.focus({ preventScroll: true })
      run(action)
    })
    actions.append(action)
    return action
  }

  const layout =
    starter &&
    engine.insertChildren &&
    button((trigger) => {
      if (starterDialog) return
      starterDialog = openStarterLayoutDialog({
        mount,
        trigger,
        engine,
        i18n: options.i18n,
        canvasFrame: starter.canvasFrame,
        device: starter.getDevice(),
        width: starter.getViewportWidth(),
        apply(root, nodes) {
          if (!available() || engine.getTree() !== root) return
          const target = nodes[0]?.children?.find((node) => node.tagName === 'h1') ?? nodes[0]
          if (!target || !engine.insertChildren?.(root.id, nodes, 0)) return
          engine.select(target.id)
          return target.id
        },
        onClose(insertedId) {
          starterDialog = undefined
          if (insertedId && engine.getSelection() === insertedId) starter.onInserted(insertedId)
        },
      })
    })
  layout?.setAttribute('aria-haspopup', 'dialog')
  const blocks = button(options.addBlock)
  const paste = engine.insertChildren ? button(options.pasteText) : undefined
  if (paste) {
    paste.dataset.emptyPasteText = ''
    paste.setAttribute('aria-haspopup', 'dialog')
  }
  const image = button(options.addImage)
  ;(layout ?? blocks ?? paste ?? image)?.classList.add('sigil-btn--primary')
  panel.append(title)
  if (actions.childElementCount) panel.append(actions)
  guide.append(panel)
  mount.append(sheet, guide)

  function translate() {
    const locale =
      (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    title.textContent = uiText(
      options.i18n,
      'canvas.empty_title',
      english ? 'Start your page' : '開始編排頁面',
    )
    if (blocks)
      blocks.textContent = uiText(
        options.i18n,
        'canvas.empty_add_block',
        english ? 'Add the first block' : '加入第一個區塊',
      )
    if (layout)
      layout.textContent = uiText(
        options.i18n,
        'canvas.empty_start_layout',
        english ? 'Start with a layout' : '從起始版型開始',
      )
    if (paste)
      paste.textContent = uiText(
        options.i18n,
        'canvas.empty_paste_text',
        english ? 'Paste text' : '貼上文字',
      )
    if (image)
      image.textContent = uiText(
        options.i18n,
        'canvas.empty_add_image',
        english ? 'Add the first image' : '加入第一張圖片',
      )
  }

  function refresh() {
    guide.hidden = !available()
  }

  const stopLocale = subscribeLocale(options.i18n, translate)
  const stop = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'patch') refresh()
  })
  translate()
  refresh()
  return {
    setEditing(value: boolean) {
      editing = value
      if (!editing) starterDialog?.close(false)
      refresh()
    },
    destroy() {
      starterDialog?.close(false)
      stop()
      stopLocale()
      sheet.remove()
      guide.remove()
    },
  }
}
