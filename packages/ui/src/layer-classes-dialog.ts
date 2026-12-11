import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentClassNames, splitClassNames } from './component-class-names.js'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'
import { deviceLabel } from './style-device.js'

const labels = {
  title: ['批次編輯 CSS 類別', 'Edit CSS classes in bulk'],
  add: ['加入類別', 'Classes to add'],
  remove: ['移除類別', 'Classes to remove'],
  help: [
    '以空格或換行分隔類別名稱，保留大小寫。',
    'Separate class names with spaces or new lines. Names are case-sensitive.',
  ],
  count: [
    '將變更 {count} 個圖層，共選取 {total} 個。',
    '{count} of {total} selected layers will change.',
  ],
  locked: ['略過 {count} 個鎖定的圖層。', 'Skipped {count} locked layers.'],
  lockedOne: ['略過 1 個鎖定的圖層。', 'Skipped 1 locked layer.'],
  empty: [
    '輸入要加入或移除的類別後，即可核對變更。',
    'Enter classes to add or remove to review changes.',
  ],
  noChanges: [
    '所選圖層已符合這組類別設定。',
    'The selected layers already match these class settings.',
  ],
  overlap: [
    '同一個類別只能加入或移除，請檢查兩欄。',
    'Each class can only be added or removed. Check both fields.',
  ],
  stale: [
    '頁面已更新。請重新開啟操作，以核對最新的圖層。',
    'The page changed. Reopen this action to review the latest layers.',
  ],
  failed: [
    '無法套用類別。請重新核對圖層後再試。',
    'Classes could not be applied. Review the layers and try again.',
  ],
  previewFailed: ['無法開啟版面預覽。', 'The layout preview could not be opened.'],
  before: ['原類別', 'Before'],
  after: ['套用後類別', 'After'],
  none: ['無類別', 'No classes'],
  changes: ['將變更的類別', 'Class changes'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  preview: ['預覽版面', 'Preview layout'],
  back: ['返回類別設定', 'Back to class settings'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用類別', 'Apply classes'],
} as const

const styles = `
.sigil-layer-classes-dialog {
  --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#172033);
  --st-line:var(--sigil-color-border,#cbd5e1);--st-accent:var(--sigil-color-accent,#4338ca);
  --st-on-accent:var(--sigil-color-on-accent,#fff);
  --st-muted:var(--sigil-color-muted,#475569);--st-soft:var(--sigil-color-surface-2,#f1f5f9);
  box-sizing:border-box;inline-size:min(36rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:hidden;padding:0;border:1px solid var(--st-line);border-radius:12px;
  color:var(--st-text);background:var(--st-bg);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-layer-classes-dialog[open],.sigil-layer-classes-dialog form {
  display:flex;flex-direction:column;min-block-size:0;
}
.sigil-layer-classes-dialog.sigil-theme-dark {
  --st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);
  --st-line:var(--sigil-color-border,#475569);--st-accent:var(--sigil-color-accent,#a5b4fc);
  --st-muted:var(--sigil-color-muted,#cbd5e1);--st-soft:var(--sigil-color-surface-2,#334155);
  --st-on-accent:var(--sigil-color-on-accent,#172033);color-scheme:dark;
}
.sigil-layer-classes-dialog::backdrop {background:#0f172a70;}
.sigil-layer-classes-dialog [hidden] {display:none;}
.sigil-layer-classes-dialog :is(h2,p,ol,dl,dd) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-classes-dialog h2 {padding:12px;border-block-end:1px solid var(--st-line);font-size:1.125rem;}
.sigil-layer-classes-dialog :is(button,textarea,select,input) {box-sizing:border-box;min-block-size:44px;max-inline-size:100%;font:inherit;}
.sigil-layer-classes-dialog :is(button,select,textarea) {
  min-inline-size:0;padding:4px 8px;border:1px solid var(--st-line);border-radius:6px;color:inherit;background:var(--st-bg);
  white-space:normal;overflow-wrap:anywhere;
}
.sigil-layer-classes-dialog :is(button,textarea,select,input):focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-layer-classes-dialog button:disabled {opacity:.55;}
.sigil-layer-classes-dialog button[type=submit]:enabled {color:var(--st-on-accent);background:var(--st-accent);}
.sigil-layer-classes-body {display:grid;gap:10px;overflow:auto;padding:12px;overscroll-behavior:contain;}
.sigil-layer-classes-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-layer-classes-fields label {display:grid;gap:4px;min-inline-size:0;font-weight:600;}
.sigil-layer-classes-fields textarea {inline-size:100%;resize:vertical;font-size:16px;}
.sigil-layer-classes-dialog [aria-invalid=true] {border-color:var(--sigil-color-danger,#b42318);}
.sigil-layer-classes-muted,.sigil-layer-classes-diff dt {color:var(--st-muted);}
.sigil-layer-classes-list {list-style:none;padding:0;display:grid;gap:6px;}
.sigil-layer-classes-list li {padding:8px;border:1px solid var(--st-line);border-radius:8px;}
.sigil-layer-classes-list small {display:block;color:var(--st-muted);}
.sigil-layer-classes-diff {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-block-start:5px!important;}
.sigil-layer-classes-diff ins {text-decoration:none;background:var(--sigil-color-accent-soft,#64748b25);}
.sigil-layer-classes-diff del {color:var(--st-muted);}
.sigil-layer-classes-pages,.sigil-layer-classes-actions {display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-layer-classes-pages {justify-content:space-between;}
.sigil-layer-classes-actions {justify-content:flex-end;padding:8px 12px;border-block-start:1px solid var(--st-line);}
.sigil-layer-classes-notice {padding:0 12px 6px;}
.sigil-layer-classes-dialog[data-preview] {inline-size:min(68rem,calc(100% - 16px));block-size:min(780px,calc(100dvh - 24px));}
.sigil-layer-classes-dialog[data-preview] form {flex:1;}
.sigil-layer-classes-dialog .sigil-layer-classes-visual:not([hidden]) {
  flex:1;min-block-size:0;overflow:auto;overscroll-behavior:contain;
}
.sigil-layer-classes-visual .sigil-style-preview-viewport {min-block-size:8rem;}
@media(max-width:360px) {
  .sigil-layer-classes-body,.sigil-layer-classes-actions {padding-inline:8px;}
  .sigil-layer-classes-fields {grid-template-columns:minmax(0,1fr);}
}
${styleChangesPreviewStyles}
.sigil-layer-classes-dialog[data-preview] > form:has(> .sigil-layer-classes-visual .sigil-style-preview-panes[data-comparing]:not([data-overlay])) {
  min-block-size:0;
}
`

interface LayerClassesOptions {
  engine: Engine
  members: readonly ComponentNode[]
  paths: ReadonlyMap<string, string>
  lockedCount: number
  trigger: HTMLButtonElement
  canvasFrame?: HTMLIFrameElement
  device: ResponsiveDevice
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  isCurrent(): boolean
  onClose(count: number): void
}

const pageSize = 8

export function openLayerClassesDialog(options: LayerClassesOptions): () => void {
  const { engine, trigger, i18n, canvasFrame } = options
  const expected = engine.toJSON()
  const doc = trigger.ownerDocument
  const english = () =>
    /^en(?:-|$)/i.test(
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
    )
  const t = (key: keyof typeof labels) =>
    uiText(i18n, 'layer_classes.' + key, labels[key][english() ? 1 : 0])
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-classes-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-classes-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  const settings = doc.createElement('div')
  settings.className = 'sigil-layer-classes-body'
  const fields = doc.createElement('div')
  fields.className = 'sigil-layer-classes-fields'
  const help = doc.createElement('p')
  help.id = title.id + '-help'
  help.className = 'sigil-layer-classes-muted'
  function makeField() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('textarea')
    input.rows = 1
    input.spellcheck = false
    input.autocapitalize = 'none'
    input.setAttribute('aria-describedby', help.id)
    label.append(caption, input)
    fields.append(label)
    return { caption, input }
  }
  const add = makeField()
  const remove = makeField()
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  const list = doc.createElement('ol')
  list.className = 'sigil-layer-classes-list'
  list.setAttribute('role', 'list')
  const paging = doc.createElement('div')
  paging.className = 'sigil-layer-classes-pages'
  const button = () => {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const previous = button()
  const next = button()
  const position = doc.createElement('span')
  position.setAttribute('role', 'status')
  paging.append(previous, position, next)
  settings.append(fields, help, summary, list, paging)
  const visual = doc.createElement('div')
  visual.className = 'sigil-style-target-preview sigil-layer-classes-visual'
  visual.hidden = true
  const notice = doc.createElement('p')
  notice.className = 'sigil-layer-classes-notice'
  notice.setAttribute('role', 'status')
  notice.hidden = true
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-classes-actions'
  const cancel = button()
  const showPreview = button()
  const back = button()
  back.hidden = true
  const apply = button()
  apply.type = 'submit'
  actions.append(cancel, showPreview, back, apply)
  form.append(settings, visual, notice, actions)
  dialog.append(style, title, form)

  const members = options.members.map((node) => ({ node, names: componentClassNames(node) }))
  let page = 0
  let closed = false
  let applying = false
  let message: 'failed' | 'previewFailed' | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let previewView: StylePreviewView | undefined
  const current = () => {
    const live = engine.toJSON()
    return (
      expected.root === live.root &&
      expected.meta === live.meta &&
      expected.stylesheets === live.stylesheets &&
      options.isCurrent() &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]')
    )
  }

  function classPlan() {
    const include = splitClassNames(add.input.value)
    const exclude = new Set(splitClassNames(remove.input.value))
    const overlaps = include.some((name) => exclude.has(name))
    const hasInput = !!(include.length || exclude.size)
    const changes =
      overlaps || !hasInput
        ? []
        : members.flatMap(({ node, names }) => {
            const result = [...new Set([...names.filter((name) => !exclude.has(name)), ...include])]
            return result.join(' ') === names.join(' ') ? [] : [{ node, names, result }]
          })
    return { changes, overlaps, hasInput }
  }
  function closePreview(restoreFocus = true) {
    if (!preview) return
    previewView = preview.captureView()
    preview.destroy()
    preview = undefined
    visual.replaceChildren()
    visual.hidden = back.hidden = true
    settings.hidden = false
    dialog.removeAttribute('data-preview')
    if (restoreFocus) {
      render()
      showPreview.focus({ preventScroll: true })
    }
  }

  function render() {
    const valid = current()
    if (!valid) closePreview(false)
    const { changes, overlaps, hasInput } = classPlan()
    add.input.readOnly = remove.input.readOnly = !valid
    for (const { input } of [add, remove]) {
      if (overlaps) input.setAttribute('aria-invalid', 'true')
      else input.removeAttribute('aria-invalid')
    }
    const result = t(hasInput ? (changes.length || overlaps ? 'count' : 'noChanges') : 'empty')
      .replace('{count}', String(changes.length))
      .replace('{total}', String(members.length))
    const locked =
      options.lockedCount === 1
        ? ' ' + t('lockedOne')
        : options.lockedCount
          ? ' ' + t('locked').replace('{count}', String(options.lockedCount))
          : ''
    if (summary.textContent !== result + locked) summary.textContent = result + locked
    const feedback = !valid ? t('stale') : overlaps ? t('overlap') : message ? t(message) : ''
    if (notice.textContent !== feedback) notice.textContent = feedback
    notice.hidden = !feedback
    apply.disabled = !valid || !changes.length
    showPreview.hidden = !!preview || !canvasFrame
    showPreview.disabled = apply.disabled || !canvasFrame?.isConnected
    const last = Math.max(0, Math.ceil(changes.length / pageSize) - 1)
    page = Math.min(page, last)
    paging.hidden = last === 0
    previous.disabled = page === 0
    next.disabled = page === last
    position.textContent = `${page + 1} / ${last + 1}`
    const rows = changes
      .slice(page * pageSize, (page + 1) * pageSize)
      .map(({ node, names, result }) => {
        const row = doc.createElement('li')
        const name = doc.createElement('strong')
        name.textContent = componentDisplayName(node, { i18n, richText: options.richText })
        const path = doc.createElement('small')
        path.textContent = options.paths.get(node.id) ?? ''
        const diff = doc.createElement('dl')
        diff.className = 'sigil-layer-classes-diff'
        for (const [phase, tokens, other] of [
          ['before', names, result],
          ['after', result, names],
        ] as const) {
          const column = doc.createElement('div')
          const caption = doc.createElement('dt')
          caption.textContent = t(phase)
          const value = doc.createElement('dd')
          for (const token of tokens) {
            const code = doc.createElement('code')
            code.textContent = token
            if (other.includes(token)) value.append(code, ' ')
            else {
              const change =
                phase === 'before' ? doc.createElement('del') : doc.createElement('ins')
              change.append(code)
              value.append(change, ' ')
            }
          }
          if (!tokens.length) value.textContent = t('none')
          column.append(caption, value)
          diff.append(column)
        }
        row.append(name)
        if (path.textContent) row.append(path)
        row.append(diff)
        return row
      })
    list.replaceChildren(...rows)
    list.hidden = !rows.length
  }

  function translate() {
    title.textContent = t('title')
    add.caption.textContent = t('add')
    remove.caption.textContent = t('remove')
    help.textContent = t('help')
    list.setAttribute('aria-label', t('changes'))
    previous.textContent = t('previous')
    next.textContent = t('next')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    back.textContent = t('back')
    showPreview.textContent = t('preview')
    render()
  }

  showPreview.addEventListener('click', () => {
    if (!canvasFrame || !current() || showPreview.disabled) return
    const { changes } = classPlan()
    if (!changes.length) return
    message = undefined
    visual.hidden = back.hidden = false
    settings.hidden = true
    dialog.setAttribute('data-preview', '')
    try {
      preview = createStyleChangesPreviewPanel(visual, {
        root: expected.root,
        canvasFrame,
        device: options.device,
        stylesheets: expected.stylesheets,
        draftClasses: new Map(changes.map(({ node, result }) => [node.id, result.join(' ')])),
        targets: changes.map(({ node }) => ({
          id: node.id,
          path: [
            options.paths.get(node.id),
            componentDisplayName(node, { i18n, richText: options.richText }),
          ]
            .filter(Boolean)
            .join(' › '),
        })),
        initialView: previewView ?? {
          index: 0,
          device: options.device,
          after: false,
          actualSize: false,
        },
        previewDeviceLabel: (device) => deviceLabel(device, i18n),
        widthControl: { mount: dialog, i18n },
        text: (key) => (key === 'editing_device' ? '' : previewCaptions[key][english() ? 1 : 0]),
        onEscape: () => closePreview(),
      })
    } catch {
      visual.replaceChildren()
      visual.hidden = back.hidden = true
      settings.hidden = false
      dialog.removeAttribute('data-preview')
      message = 'previewFailed'
    }
    render()
    preview?.focus()
  })
  back.addEventListener('click', () => closePreview())
  fields.addEventListener('input', (event) => {
    if ((event as InputEvent).isComposing) return
    page = 0
    message = undefined
    render()
  })
  fields.addEventListener('compositionend', render)
  for (const [control, step] of [
    [previous, -1],
    [next, 1],
  ] as const)
    control.addEventListener('click', () => {
      page += step
      render()
      if (control.disabled) (step > 0 ? previous : next).focus({ preventScroll: true })
    })

  const unsubscribe = engine.subscribe(() => {
    if (!applying && !current()) render()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(count = 0) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    preview?.destroy()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || !current()) return
    const { changes } = classPlan()
    if (!changes.length) return
    applying = true
    const components = new Map(
      changes.map(({ node, result }) => [node.id, { className: result.join(' ') }]),
    )
    let applied = false
    try {
      applied = engine.restorePageFields?.(expected, { components }) ?? false
    } catch {
      message = 'failed'
    } finally {
      applying = false
    }
    if (applied) finish(changes.length)
    else {
      message = 'failed'
      render()
    }
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) closePreview()
    else finish()
  })
  dialog.addEventListener('close', () => finish())

  ;(trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body).append(dialog)
  translate()
  try {
    dialog.showModal()
    add.input.focus({ preventScroll: true })
  } catch (error) {
    finish()
    throw error
  }
  return () => finish()
}
