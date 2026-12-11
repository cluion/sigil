import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import { starterLayouts } from './starter-layouts.js'
import { deviceLabel } from './style-device.js'

const devices = ['desktop', 'tablet', 'mobile'] as const
const captions = {
  title: ['從起始版型開始', 'Start with a layout'],
  layouts: ['起始版型', 'Starting layouts'],
  device: ['預覽裝置', 'Preview device'],
  customize: ['自訂版型', 'Customize layout'],
  headline: ['主標題', 'Main heading'],
  introduction: ['開場文字', 'Introduction'],
  sections: ['保留區段', 'Sections to include'],
  reset: ['還原版型內容', 'Reset layout content'],
  missing_headline: ['請輸入主標題。', 'Enter a main heading.'],
  apply: ['插入版型', 'Insert layout'],
  close: ['取消', 'Cancel'],
  outdated: [
    '頁面已變更，請關閉後重新開啟版型。',
    'The page changed. Close and reopen the layouts.',
  ],
  unavailable: ['無法顯示這個版型的預覽。', 'The preview for this layout is unavailable.'],
  insert_failed: [
    '無法插入版型。請重新開啟後再試。',
    'Could not insert the layout. Reopen the chooser to try again.',
  ],
} as const

const styles = `
.sigil-starter-layout {
  box-sizing:border-box; inline-size:min(48rem,calc(100% - 24px)); max-block-size:calc(100dvh - 24px);
  padding:clamp(12px,3vw,22px); overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#172033);
  box-shadow:0 16px 56px #0f172a40; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-starter-layout::backdrop { background:#0f172a70; }
.sigil-starter-layout h2 { margin:0 0 12px; font-size:1.2rem; }
.sigil-starter-layout fieldset { padding:0; border:0; margin:0 0 8px; min-inline-size:0; }
.sigil-starter-layout legend { padding:0; margin-block-end:4px; font-weight:600; }
.sigil-starter-options { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-starter-options label {
  display:flex; align-items:center; gap:6px; min-inline-size:0; min-block-size:44px; padding-inline:10px;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; cursor:pointer;
}
.sigil-starter-options label:has(input:checked) {
  background:var(--sigil-color-accent-soft,#eef2ff); border-color:var(--sigil-color-focus,#6366f1);
}
.sigil-starter-options input { margin:0; accent-color:var(--sigil-color-accent,#4338ca); }
.sigil-starter-device { display:flex; align-items:center; flex-wrap:wrap; gap:6px 8px; margin-block-end:8px; }
.sigil-starter-body { display:grid; gap:8px; min-inline-size:0; }
.sigil-starter-customize {
  min-inline-size:0; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:8px;
}
.sigil-starter-customize > summary { box-sizing:border-box; min-block-size:44px; padding:11px 10px; font-weight:600; cursor:pointer; }
.sigil-starter-fields { display:grid; gap:10px; margin:0; padding:0 10px 10px; }
.sigil-starter-copy { display:grid; gap:4px; min-inline-size:0; font-weight:600; }
.sigil-starter-copy :is(input,textarea) {
  box-sizing:border-box; inline-size:100%; min-inline-size:0; min-block-size:44px; padding:6px 9px;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
  color:inherit; background:var(--sigil-color-surface,#fff); font:inherit; font-weight:400;
}
.sigil-starter-copy textarea { resize:vertical; }
.sigil-starter-copy [aria-invalid=true] { border-color:var(--sigil-color-danger,#dc2626); }
.sigil-starter-copy-issue { margin:-4px 0 0; color:var(--sigil-color-danger,#dc2626); }
.sigil-starter-fields > .sigil-starter-sections { margin:0; }
.sigil-starter-fields > button { justify-self:start; }
@media(min-width:700px) {
  .sigil-starter-body:has(.sigil-starter-customize[open]) {
    align-items:start; grid-template-columns:minmax(13rem,.7fr) minmax(0,1fr);
  }
}
@media(max-width:520px) {
  .sigil-starter-copy :is(input,textarea) { font-size:16px; }
}
.sigil-starter-layout :is(button,select) {
  min-block-size:44px; max-inline-size:100%; padding:4px 10px; border-radius:6px;
  border:1px solid var(--sigil-color-border-strong,#64748b); font:inherit; color:inherit;
  background:var(--sigil-color-surface,#fff); cursor:pointer;
}
.sigil-starter-layout :is(button,select,input,textarea,summary,[role=region]):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:2px;
}
.sigil-starter-layout :disabled { opacity:.55; cursor:default; }
.sigil-starter-preview { --sigil-block-preview-height:clamp(138px,48dvh,480px); }
.sigil-starter-layout footer {
  position:sticky; inset-block-end:0; z-index:1; display:flex; flex-wrap:wrap; justify-content:flex-end;
  gap:8px; margin-block-start:10px; padding-block:4px; background:var(--sigil-color-surface,#fff);
}
.sigil-starter-layout .sigil-starter-apply {
  background:var(--sigil-color-accent,#4338ca); border-color:transparent;
  color:var(--sigil-color-on-accent,#fff); font-weight:600;
}
.sigil-starter-status { margin:8px 0 0; overflow-wrap:anywhere; }
.sigil-starter-status:empty { display:none; }
`

type LayoutDraft = { headline?: string; introduction?: string; excluded: Set<number> }

export function openStarterLayoutDialog({
  mount,
  trigger,
  engine,
  i18n,
  canvasFrame,
  device,
  width,
  apply,
  onClose,
}: {
  mount: HTMLElement
  trigger: HTMLElement
  engine: Engine
  i18n?: I18n
  canvasFrame: HTMLIFrameElement
  device: ResponsiveDevice
  width: number | null
  apply(root: ComponentNode, nodes: ComponentNode[]): string | undefined
  onClose(insertedId?: string): void
}) {
  const doc = mount.ownerDocument
  const snapshot = engine.toJSON()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-starter-layout'
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-starter-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const options = doc.createElement('fieldset')
  const legend = doc.createElement('legend')
  const choices = doc.createElement('div')
  choices.className = 'sigil-starter-options'
  const radios = starterLayouts.map((_, index) => {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    const name = doc.createElement('span')
    input.type = 'radio'
    input.name = title.id
    input.checked = index === 0
    input.addEventListener('change', () => {
      if (input.checked && selected !== index) {
        selected = index
        showTemplate()
      }
    })
    label.append(input, name)
    choices.append(label)
    return { input, name }
  })
  options.append(legend, choices)
  const deviceLabelEl = doc.createElement('label')
  deviceLabelEl.className = 'sigil-starter-device'
  const deviceText = doc.createElement('span')
  const deviceControl = doc.createElement('select')
  for (const choice of devices) {
    const option = doc.createElement('option')
    option.value = choice
    deviceControl.append(option)
  }
  deviceControl.value = device
  deviceLabelEl.append(deviceText, deviceControl)
  const body = doc.createElement('div')
  body.className = 'sigil-starter-body'
  const customize = doc.createElement('details')
  customize.className = 'sigil-starter-customize'
  const customizeTitle = doc.createElement('summary')
  const fields = doc.createElement('div')
  fields.className = 'sigil-starter-fields'
  const headline = doc.createElement('input')
  headline.type = 'text'
  headline.required = true
  const headlineIssue = doc.createElement('p')
  headlineIssue.className = 'sigil-starter-copy-issue'
  headlineIssue.id = title.id + '-headline-issue'
  headlineIssue.setAttribute('role', 'status')
  const introduction = doc.createElement('textarea')
  introduction.rows = 2
  const copyFields = (
    [
      { key: 'headline', control: headline },
      { key: 'introduction', control: introduction },
    ] as const
  ).map(({ key, control }) => {
    const label = doc.createElement('label')
    label.className = 'sigil-starter-copy'
    const name = doc.createElement('span')
    label.append(name, control)
    fields.append(label)
    if (key === 'headline') fields.append(headlineIssue)
    control.addEventListener('input', () => {
      if (issue === 'outdated') return
      drafts[selected]![key] = control.value === defaults[key] ? undefined : control.value
      render()
    })
    return { key, control, name }
  })
  const sections = doc.createElement('fieldset')
  sections.className = 'sigil-starter-sections'
  const sectionLegend = doc.createElement('legend')
  const sectionChoices = doc.createElement('div')
  sectionChoices.className = 'sigil-starter-options'
  sections.append(sectionLegend, sectionChoices)
  const reset = doc.createElement('button')
  reset.type = 'button'
  reset.addEventListener('click', () => {
    if (reset.disabled) return
    drafts[selected] = { excluded: new Set() }
    showTemplate()
    headline.focus({ preventScroll: true })
  })
  fields.append(sections, reset)
  customize.append(customizeTitle, fields)
  const preview = doc.createElement('div')
  preview.className = 'sigil-starter-preview'
  body.append(customize, preview)
  const status = doc.createElement('p')
  status.className = 'sigil-starter-status'
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const insert = doc.createElement('button')
  insert.type = 'button'
  insert.className = 'sigil-starter-apply'
  footer.append(cancel, insert)
  dialog.append(sheet, title, options, deviceLabelEl, body, status, footer)

  let selected = 0
  const drafts = starterLayouts.map<LayoutDraft>(() => ({ excluded: new Set() }))
  let template: ComponentNode[] = []
  let defaults = { headline: '', introduction: '' }
  let nodes: ComponentNode[] = []
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  let issue: 'outdated' | 'unavailable' | 'insert_failed' | undefined
  let applying = false
  let closed = false

  function language() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function text(key: keyof typeof captions) {
    return uiText(i18n, 'starter_layout.' + key, captions[key][language()])
  }
  function updateStatus() {
    const missingHeadline = !headline.value.trim()
    status.textContent = issue ? text(issue) : ''
    headlineIssue.hidden = !missingHeadline || !!issue
    headlineIssue.textContent = headlineIssue.hidden ? '' : text('missing_headline')
    headline.setAttribute('aria-invalid', String(missingHeadline))
    if (!headlineIssue.hidden) headline.setAttribute('aria-describedby', headlineIssue.id)
    else headline.removeAttribute('aria-describedby')
    insert.disabled = !!issue || missingHeadline
    deviceControl.disabled = !frame
    const draft = drafts[selected]!
    reset.disabled =
      issue === 'outdated' ||
      (draft.headline === undefined &&
        draft.introduction === undefined &&
        draft.excluded.size === 0)
  }
  function showTemplate() {
    const english = language() === 1
    template = starterLayouts[selected]!.create((zh, en) => (english ? en : zh))
    const opening = template[0]?.children ?? []
    defaults = {
      headline: opening.find(({ tagName }) => tagName === 'h1')?.content ?? '',
      introduction: opening.find(({ tagName }) => tagName === 'p')?.content ?? '',
    }
    const draft = drafts[selected]!
    for (const { key, control } of copyFields) control.value = draft[key] ?? defaults[key]
    const focusIndex = Array.from(sectionChoices.querySelectorAll('input')).findIndex(
      (control) => control === doc.activeElement,
    )
    const checkboxes = template.slice(1).map((node, index) => {
      const label = doc.createElement('label')
      const control = doc.createElement('input')
      const name = doc.createElement('span')
      control.type = 'checkbox'
      control.checked = !draft.excluded.has(index)
      name.textContent = node.name ?? ''
      label.append(control, name)
      control.addEventListener('change', () => {
        if (issue === 'outdated') return
        if (control.checked) draft.excluded.delete(index)
        else draft.excluded.add(index)
        render()
      })
      return { label, control }
    })
    sectionChoices.replaceChildren(...checkboxes.map(({ label }) => label))
    sections.hidden = checkboxes.length === 0
    if (focusIndex !== -1)
      (checkboxes[focusIndex]?.control ?? customizeTitle).focus({ preventScroll: true })
    render()
  }
  function render() {
    if (issue === 'outdated') {
      updateStatus()
      return
    }
    const draft = drafts[selected]!
    const [opening, ...optional] = template
    const children = opening?.children?.flatMap((node) => {
      if (node.tagName === 'h1' && draft.headline !== undefined)
        return [{ ...node, content: draft.headline.trim() }]
      if (node.tagName === 'p' && draft.introduction !== undefined) {
        const content = draft.introduction.trim()
        return content ? [{ ...node, content }] : []
      }
      return [node]
    })
    nodes = opening
      ? [{ ...opening, children }, ...optional.filter((_, index) => !draft.excluded.has(index))]
      : []
    const pageRoot = { ...snapshot.root, children: nodes }
    let failed = false
    try {
      if (frame) frame.setNode(pageRoot)
      else
        frame = createBlockPreviewFrame(preview, pageRoot, {
          device: devices.find((choice) => choice === deviceControl.value) ?? device,
          i18n,
          canvasFrame,
          page: {
            meta: snapshot.meta,
            stylesheets: snapshot.stylesheets,
            viewportDevice: device,
            viewportWidth: width ?? undefined,
          },
        })
    } catch {
      frame?.destroy()
      frame = undefined
      failed = true
    }
    issue = failed ? 'unavailable' : undefined
    updateStatus()
  }
  function translate() {
    title.textContent = text('title')
    legend.textContent = text('layouts')
    deviceText.textContent = text('device')
    customizeTitle.textContent = text('customize')
    sectionLegend.textContent = text('sections')
    reset.textContent = text('reset')
    for (const { key, name } of copyFields) name.textContent = text(key)
    radios.forEach(({ name }, index) => {
      name.textContent = starterLayouts[index]!.label[language()]
    })
    for (const option of deviceControl.options)
      option.textContent = deviceLabel(option.value as ResponsiveDevice, i18n)
    cancel.textContent = text('close')
    insert.textContent = text('apply')
    showTemplate()
  }
  function close(restore = true, insertedId?: string) {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    frame?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose(insertedId)
    if (restore && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }

  deviceControl.addEventListener('change', () => {
    const next = devices.find((choice) => choice === deviceControl.value)
    if (!next || !frame) return
    try {
      frame.setDevice(next)
    } catch {
      frame.destroy()
      frame = undefined
      if (issue !== 'outdated') issue = 'unavailable'
      updateStatus()
    }
  })
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  insert.addEventListener('click', () => {
    if (insert.disabled || applying) return
    applying = true
    let insertedId: string | undefined
    try {
      insertedId = apply(snapshot.root, nodes)
    } catch {
      issue = 'insert_failed'
    }
    applying = false
    if (insertedId) close(false, insertedId)
    else {
      issue = 'insert_failed'
      updateStatus()
      cancel.focus({ preventScroll: true })
    }
  })
  const stop = engine.subscribe((event) => {
    if (applying || (event.type !== 'tree' && event.type !== 'patch' && event.type !== 'metadata'))
      return
    issue = 'outdated'
    updateStatus()
    if (doc.activeElement === insert) cancel.focus({ preventScroll: true })
  })
  const stopLocale = subscribeLocale(i18n, translate)
  mount.append(dialog)
  dialog.showModal()
  translate()
  radios[0]!.input.focus({ preventScroll: true })
  return { close }
}
