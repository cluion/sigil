import {
  createId,
  findComponentPath,
  mobileImageFallback,
  resolveComponentStructure,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TemplateDef,
} from '@cluion/sigil-core'
import { createGroupWrapper, getSelectedGroup, type GroupLayout } from './group-components.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { LayerSelection } from './layer-batch.js'
import { attribute } from './link-destination.js'
import type { SiblingBatch } from './sibling-transfer.js'
import { createTemplateComparison } from './template-comparison.js'
import type { TemplateLibraryController, TemplateSaveResult } from './template-library.js'
import { createTemplateUsageNoteField, isTemplateUsageNote } from './template-usage-note.js'

export interface SaveTemplateDialogOptions {
  mount: HTMLElement
  engine: Engine
  library: Required<Pick<TemplateLibraryController, 'saveWithResult' | 'reloadSaved'>> &
    Pick<TemplateLibraryController, 'listForUpdate' | 'updateWithResult'>
  canvasFrame?: HTMLIFrameElement
  device?: ResponsiveDevice
  layerSelection?: Pick<LayerSelection, 'selectedBatch' | 'subscribe'>
  richText?: Pick<RichTextResolver, 'supports'>
  i18n?: I18n
  trigger?: HTMLElement
  onClose?(): void
  /** Receives the saved template ID after the dialog closes and restores focus. */
  onReveal?(templateId: string): void
}

const labels = {
  title: ['存為範本', 'Save as template'],
  group_title: ['將所選圖層存為範本', 'Save selected layers as template'],
  source: ['來源元件', 'Source component'],
  group_source: ['所選圖層', 'Selected layers'],
  group_count: ['已選 {count} 個圖層', 'Selected layers: {count}'],
  group_more: ['及另外 {count} 個', 'and {count} more'],
  layout: ['範本排列', 'Template layout'],
  layout_flow: ['依文件順序', 'Natural flow'],
  layout_row: ['並排，可換行', 'Side by side, with wrapping'],
  layout_column: ['垂直排列', 'Stacked vertically'],
  picture: ['含預設圖片與手機圖片', 'Includes default and mobile images'],
  linked_picture: [
    '含預設圖片、手機圖片與圖片連結',
    'Includes default image, mobile image, and image link',
  ],
  count: ['{count} 個元件', '{count} components'],
  one: ['1 個元件', '1 component'],
  name: ['範本名稱', 'Template name'],
  category: ['分類（選填）', 'Category (optional)'],
  usage_note: ['使用備註（選填）', 'Usage note (optional)'],
  invalid_usage_note: [
    '請縮短備註或移除特殊控制字元。',
    'Shorten the note or remove control characters.',
  ],
  save: ['儲存範本', 'Save template'],
  mode: ['儲存方式', 'Save mode'],
  create_mode: ['新增範本', 'New template'],
  update_mode: ['更新現有範本', 'Update existing template'],
  target: ['要更新的範本', 'Template to update'],
  choose: ['請選擇範本', 'Choose a template'],
  filter: ['搜尋範本名稱或分類', 'Find by name or category'],
  scope: [
    '更新後，從區塊庫插入時會使用新版。頁面上的既有副本會保留原樣。',
    'Future inserts will use the updated template. Existing copies on pages keep their content.',
  ],
  update: ['更新範本', 'Update template'],
  updating: ['正在更新範本…', 'Updating template…'],
  updated: ['已更新「{name}」。', 'Updated “{name}”.'],
  updated_needs_reload: [
    '已更新「{name}」。請重新載入區塊庫以查看範本。',
    'Updated “{name}”. Reload the block library to see it.',
  ],
  update_failed: ['範本更新失敗，請再試一次。', 'Could not update the template. Try again.'],
  targets_loading: ['正在載入可更新的範本…', 'Loading saved templates…'],
  targets_empty: [
    '目前沒有已儲存的範本。可切換到「新增範本」。',
    'No saved templates yet. Choose New template to create one.',
  ],
  targets_filtered: ['找不到符合的範本。', 'No matching templates.'],
  targets_failed: ['無法載入已儲存的範本。', 'Could not load saved templates.'],
  target_stale: [
    '所選範本已變更或移除。請重新載入並選擇範本。',
    'The selected template changed or was removed. Reload and choose a template again.',
  ],
  retry_targets: ['重新載入範本', 'Reload templates'],
  cancel: ['取消', 'Cancel'],
  close: ['關閉', 'Close'],
  done: ['完成', 'Done'],
  reveal: ['在區塊庫查看', 'Show in block library'],
  reload: ['重新載入區塊庫', 'Reload block library'],
  saving: ['正在儲存範本…', 'Saving template…'],
  loading: ['正在重新載入區塊庫…', 'Reloading the block library…'],
  saved: ['已儲存「{name}」。', 'Saved “{name}”.'],
  needs_reload: [
    '已儲存「{name}」。請重新載入區塊庫以查看範本。',
    'Saved “{name}”. Reload the block library to see it.',
  ],
  failed: [
    '範本儲存失敗。已輸入的資料會保留，請再試一次。',
    'Could not save the template. Your input is still here. Try again.',
  ],
  required: ['請輸入範本名稱。', 'Enter a template name.'],
  stale: [
    '來源元件或選取已變更。請關閉視窗，重新選取要儲存的元件。',
    'The source component or selection changed. Close this dialog and select the component to save.',
  ],
} as const

const css = `
.sigil-save-template-dialog {
  --tpl-paper:var(--sigil-color-surface,#fff);--tpl-ink:var(--sigil-color-text,#172033);
  --tpl-muted:var(--sigil-color-muted,#475569);--tpl-border:var(--sigil-color-border-strong,#94a3b8);
  --tpl-line:var(--sigil-color-border,#dce2e9);--tpl-accent:var(--sigil-color-accent,#4f46e5);
  --tpl-on-accent:#fff;--tpl-soft:var(--sigil-color-surface-2,#f8fafc);color-scheme:light;
  position:fixed;inset:0 auto 0 var(--tpl-center,50%);transform:translateX(-50%);margin:auto 0;
  box-sizing:border-box;inline-size:min(27rem,calc(100% - 20px),var(--tpl-host,100%));block-size:fit-content;
  max-block-size:calc(100dvh - 20px);max-inline-size:100%;overflow:hidden;padding:0;
  border:1px solid var(--tpl-border);border-radius:var(--sigil-radius-md,10px);
  background:var(--tpl-paper);color:var(--tpl-ink);box-shadow:0 16px 48px #0f172a32;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-save-template-dialog {color-scheme:dark;--tpl-paper:var(--sigil-color-surface,#1e293b);
  --tpl-ink:var(--sigil-color-text,#f1f5f9);--tpl-muted:var(--sigil-color-muted,#c2cbd8);
  --tpl-border:var(--sigil-color-border-strong,#64748b);--tpl-line:var(--sigil-color-border,#475569);
  --tpl-accent:var(--sigil-color-accent,#a5b4fc);--tpl-on-accent:#111827;--tpl-soft:var(--sigil-color-surface-2,#334155);}
.sigil-save-template-dialog::backdrop {background:#0f172a70;}
.sigil-save-template-dialog[open],.sigil-save-template-dialog form {display:flex;flex-direction:column;min-block-size:0;}
.sigil-save-template-dialog [hidden] {display:none;}
.sigil-save-template-dialog h2 {margin:0;padding:14px 16px 4px;font-size:1.125rem;line-height:1.3;flex:none;}
.sigil-template-body {display:grid;gap:12px;min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:8px 16px 14px;}
.sigil-template-source {display:grid;gap:2px;overflow-wrap:anywhere;padding:7px 10px;border-inline-start:3px solid var(--tpl-border);background:var(--tpl-soft);}
.sigil-template-source small {color:var(--tpl-muted);font-size:12px;}
.sigil-template-source strong {font-weight:600;}
.sigil-template-fields {display:grid;gap:9px;min-inline-size:0;}
.sigil-template-fields label {display:grid;gap:3px;font-weight:600;}
.sigil-template-mode {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));min-inline-size:0;margin:0;padding:0;border:0;gap:4px;}
.sigil-template-mode label {display:flex;align-items:center;gap:7px;min-block-size:44px;padding:2px 8px;box-sizing:border-box;border:1px solid var(--tpl-line);border-radius:6px;cursor:pointer;}
.sigil-template-mode label:has(:checked) {border-color:var(--tpl-accent);font-weight:600;}
.sigil-template-mode input {flex:none;margin:0;accent-color:var(--tpl-accent);}
.sigil-template-update-note {margin:0;color:var(--tpl-muted);}
.sigil-save-template-dialog :is(input:not([type=radio]),textarea,select,button) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;border:1px solid var(--tpl-border);
  border-radius:6px;background:var(--tpl-paper);color:inherit;font:inherit;font-weight:400;padding:5px 9px;}
.sigil-template-fields :is(input,textarea,select) {width:100%;font-size:1rem;}
.sigil-template-fields textarea {resize:vertical;}
.sigil-template-fields select {block-size:44px;}
.sigil-save-template-dialog :is(input,textarea,select,button):focus-visible {outline:2px solid var(--sigil-color-focus,var(--tpl-accent));outline-offset:1px;}
.sigil-save-template-dialog [role=status] {margin:0;overflow-wrap:anywhere;}
.sigil-save-template-dialog [role=status]:empty {display:none;}
.sigil-save-template-dialog footer {display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:10px 16px;border-top:1px solid var(--tpl-line);}
.sigil-save-template-dialog button {cursor:pointer;max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-save-template-dialog button[data-primary] {color:var(--tpl-on-accent);background:var(--tpl-accent);border-color:transparent;}
.sigil-save-template-dialog button:disabled {opacity:.55;cursor:default;}
`

type Phase = 'edit' | 'saving' | 'saved' | 'needs-reload' | 'reloading'
type TargetState = 'idle' | 'loading' | 'ready' | 'failed' | 'stale'
interface TemplateChoice {
  template: TemplateDef
  label: string
}

function sourceName(node: ComponentNode): string {
  const image = mobileImageFallback(node)
  return (
    node.name?.trim() ||
    attribute(node, 'aria-label')?.trim() ||
    (image && sourceName(image)) ||
    attribute(node, 'alt')?.trim() ||
    node.content?.trim().slice(0, 64) ||
    node.shortcode?.name ||
    node.tagName ||
    node.type
  )
}

/** Resolve the reusable component associated with an editor selection. */
export function getTemplateSource(
  root: ComponentNode,
  id: string | null,
  richText?: Pick<RichTextResolver, 'supports'>,
): ComponentNode | null {
  if (!id || id === root.id) return null
  const path = findComponentPath(root, id)
  const source = resolveComponentStructure(path)?.node
  if (!source || source === root || source.tagName?.toLowerCase() === 'source') return null
  if (source.id !== id && path.some((node) => richText?.supports(node))) return null
  return source
}

function getTemplateGroup(
  root: ComponentNode,
  id: string | null,
  batch: SiblingBatch,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  if (batch.anchorId !== id) return
  const group = getSelectedGroup(root, batch.anchorId, batch.ids, richText)
  return group?.parent.id === batch.parentId ? group : undefined
}

export function canSaveTemplateSource(
  root: ComponentNode,
  id: string | null,
  richText?: Pick<RichTextResolver, 'supports'>,
  batch?: SiblingBatch | false,
): boolean {
  if (batch === false) return false
  return batch
    ? !!getTemplateGroup(root, id, batch, richText)
    : !!getTemplateSource(root, id, richText)
}

function templateChoices(templates: TemplateDef[]): TemplateChoice[] {
  const choices = templates.map((template) => ({
    template,
    label: template.category ? template.label + ' · ' + template.category : template.label,
  }))
  // Add identifying detail only to options that would otherwise sound identical.
  function distinguish(detail: (template: TemplateDef) => string) {
    const seen = new Set<string>()
    const repeated = new Set<string>()
    for (const { label } of choices) {
      if (seen.has(label)) repeated.add(label)
      seen.add(label)
    }
    for (const choice of choices) {
      if (repeated.has(choice.label)) choice.label += ' · ' + detail(choice.template)
    }
  }
  distinguish((template) => sourceName(template.node))
  distinguish((template) => template.id)
  return choices
}

function subtreeSize(root: ComponentNode): number {
  const pending = [root]
  let size = 0
  while (pending.length) {
    const node = pending.pop()!
    size++
    for (const child of node.children ?? []) pending.push(child)
  }
  return size
}

/** Captures the selected component. Settles after a successful save (including the first list reload), or on close. */
export function openSaveTemplateDialog(opts: SaveTemplateDialogOptions): {
  close(): void
  settled: Promise<void>
} {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const id = engine.getSelection()
  const root = engine.getTree()
  const batch = opts.layerSelection?.selectedBatch?.()
  const templateGroup = batch ? getTemplateGroup(root, id, batch, opts.richText) : undefined
  const layouts = new Map<GroupLayout, ComponentNode>()
  if (templateGroup) {
    for (const layout of ['flow', 'row', 'column'] as const) {
      const wrapper = createGroupWrapper(templateGroup.members, { layout, richText: opts.richText })
      if (wrapper) layouts.set(layout, { ...wrapper, children: [...templateGroup.members] })
    }
  }
  const node =
    batch === undefined ? getTemplateSource(root, id, opts.richText) : layouts.values().next().value
  if (!node || !mount.isConnected || mount.closest('[inert],[hidden]')) {
    opts.onClose?.()
    return { close: () => {}, settled: Promise.resolve() }
  }
  const original = node
  let templateNode = original
  const image = templateGroup ? undefined : mobileImageFallback(original)
  const templateId = createId()
  let savedId = templateId
  const count = subtreeSize(original)
  const originalName = sourceName(
    templateGroup?.members[0] ?? (image?.id === id ? image : original),
  )
  let finish!: () => void
  const settled = new Promise<void>((resolve) => {
    finish = resolve
  })
  let closed = false
  let phase: Phase = 'edit'
  let updating = false
  let targetState: TargetState = 'idle'
  let targets: TemplateChoice[] = []
  let selected: TemplateDef | undefined
  let listRequest = 0
  let stale = false
  let error: 'failed' | 'required' | 'invalid_usage_note' | 'update_failed' | undefined
  let savedName = ''
  let composing = false
  let imeTimer: number | undefined
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-save-template-dialog'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-save-template-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  form.noValidate = true
  const body = doc.createElement('div')
  body.className = 'sigil-template-body'
  const summary = doc.createElement('div')
  summary.className = 'sigil-template-source'
  const sourceLabel = doc.createElement('small')
  const originalLabel = doc.createElement('strong')
  originalLabel.textContent = originalName
  const components = doc.createElement('small')
  summary.append(sourceLabel, originalLabel, components)
  const included = image && doc.createElement('small')
  if (included) summary.append(included)
  const supportsUpdate = !!(opts.library.listForUpdate && opts.library.updateWithResult)
  const modes = doc.createElement('fieldset')
  modes.className = 'sigil-template-mode'
  function modeOption(value: string) {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'radio'
    input.name = title.id + '-mode'
    input.value = value
    const text = doc.createElement('span')
    label.append(input, text)
    modes.append(label)
    return { input, text }
  }
  const createMode = modeOption('new')
  const updateMode = modeOption('update')
  createMode.input.checked = true
  const fields = doc.createElement('div')
  fields.className = 'sigil-template-fields'
  function field() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.autocomplete = 'off'
    label.append(caption, input)
    fields.append(label)
    return { input, caption }
  }
  const name = field()
  name.input.required = true
  name.input.value = originalName
  const category = field()
  const usageNote = createTemplateUsageNoteField(doc)
  fields.append(usageNote.label)
  const layoutField = doc.createElement('div')
  layoutField.className = 'sigil-template-fields sigil-template-layout'
  const layoutLabel = doc.createElement('label')
  const layoutCaption = doc.createElement('span')
  const layout = doc.createElement('select')
  const layoutOptions = Array.from(layouts.keys(), (value) => {
    const option = doc.createElement('option')
    option.value = value
    layout.append(option)
    return { option, value }
  })
  layoutLabel.append(layoutCaption, layout)
  layoutField.append(layoutLabel)
  const targetFields = doc.createElement('div')
  targetFields.className = 'sigil-template-fields'
  const filterLabel = doc.createElement('label')
  const filterText = doc.createElement('span')
  const filter = doc.createElement('input')
  filter.type = 'search'
  filter.autocomplete = 'off'
  filterLabel.append(filterText, filter)
  const targetLabel = doc.createElement('label')
  const targetText = doc.createElement('span')
  const select = doc.createElement('select')
  const placeholder = doc.createElement('option')
  placeholder.value = ''
  placeholder.disabled = true
  select.append(placeholder)
  targetLabel.append(targetText, select)
  const note = doc.createElement('p')
  note.className = 'sigil-template-update-note'
  note.id = title.id + '-scope'
  select.setAttribute('aria-describedby', note.id)
  const retryTargets = doc.createElement('button')
  retryTargets.type = 'button'
  targetFields.append(filterLabel, targetLabel, note, retryTargets)
  const comparison = createTemplateComparison(original, {
    document: doc,
    i18n,
    canvasFrame: opts.canvasFrame,
    device: opts.device,
    previewGroup: !!templateGroup,
  })
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  status.id = title.id + '-status'
  const footer = doc.createElement('footer')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  const save = doc.createElement('button')
  save.type = 'submit'
  save.dataset.primary = ''
  const next = doc.createElement('button')
  next.type = 'button'
  next.dataset.primary = ''
  footer.append(dismiss, save, next)
  body.append(summary)
  if (supportsUpdate) body.append(modes)
  body.append(fields, targetFields, layoutField, comparison.element, status)
  form.append(body, footer)
  dialog.append(style, title, form)
  mount.append(dialog)
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'save_template.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function render() {
    title.textContent = t(templateGroup ? 'group_title' : 'title')
    name.caption.textContent = t('name')
    category.caption.textContent = t('category')
    usageNote.caption.textContent = t('usage_note')
    sourceLabel.textContent = t(templateGroup ? 'group_source' : 'source')
    if (included)
      included.textContent = t(
        original.tagName?.toLowerCase() === 'a' && attribute(original, 'href')?.trim()
          ? 'linked_picture'
          : 'picture',
      )
    if (templateGroup) {
      const labels = templateGroup.members.slice(0, 3).map(sourceName)
      const more = templateGroup.members.length - labels.length
      if (more) labels.push(t('group_more').replace('{count}', String(more)))
      originalLabel.textContent = labels.join(' · ')
      components.textContent = t('group_count').replace(
        '{count}',
        String(templateGroup.members.length),
      )
    } else {
      components.textContent =
        count === 1 ? t('one') : t('count').replaceAll('{count}', String(count))
    }
    const editing = phase === 'edit'
    const beforeSave = editing || phase === 'saving'
    modes.hidden = !beforeSave
    modes.disabled = !editing || stale
    modes.setAttribute('aria-label', t('mode'))
    createMode.text.textContent = t('create_mode')
    updateMode.text.textContent = t('update_mode')
    fields.hidden = !beforeSave || updating
    targetFields.hidden = !beforeSave || !updating
    layoutField.hidden = !templateGroup || !beforeSave
    layout.disabled = !editing || stale
    layoutCaption.textContent = t('layout')
    for (const { option, value } of layoutOptions) option.textContent = t(`layout_${value}`)
    filterText.textContent = t('filter')
    filterLabel.hidden = targetState !== 'ready' || targets.length <= 12
    filter.disabled = !editing || stale
    targetText.textContent = t('target')
    placeholder.textContent = t('choose')
    select.disabled = !editing || stale || targetState !== 'ready' || select.length <= 1
    note.textContent = t('scope')
    retryTargets.textContent = t('retry_targets')
    retryTargets.hidden = !editing || stale || (targetState !== 'stale' && targetState !== 'failed')
    comparison.setTarget(
      updating && editing && !stale ? selected : undefined,
      !updating && editing && !stale,
    )
    name.input.readOnly = category.input.readOnly = usageNote.input.readOnly = !editing || stale
    const invalid = error === 'required' && editing && !stale
    name.input.setAttribute('aria-invalid', String(invalid))
    if (invalid) name.input.setAttribute('aria-describedby', status.id)
    else name.input.removeAttribute('aria-describedby')
    if (error === 'invalid_usage_note' && editing && !stale) {
      usageNote.input.setAttribute('aria-invalid', 'true')
      usageNote.input.setAttribute('aria-describedby', status.id)
    } else {
      usageNote.input.removeAttribute('aria-invalid')
      usageNote.input.removeAttribute('aria-describedby')
    }
    save.hidden = !beforeSave
    save.disabled = !editing || stale || (updating && !selected)
    save.textContent = t(updating ? 'update' : 'save')
    dismiss.textContent = t(editing ? 'cancel' : beforeSave ? 'close' : 'done')
    next.hidden = beforeSave || (phase === 'saved' && !opts.onReveal)
    next.disabled = phase === 'reloading'
    next.textContent = t(phase === 'saved' ? 'reveal' : 'reload')
    let message = ''
    if (editing && stale) message = t('stale')
    else if (editing && error) message = t(error)
    else if (phase === 'saving') message = t(updating ? 'updating' : 'saving')
    else if (phase === 'reloading') message = t('loading')
    else if (!editing) {
      const saved = updating ? 'updated' : 'saved'
      const needsReload = updating ? 'updated_needs_reload' : 'needs_reload'
      message = t(phase === 'saved' ? saved : needsReload).replaceAll('{name}', () => savedName)
    } else if (updating) {
      if (targetState === 'loading') message = t('targets_loading')
      else if (targetState === 'failed') message = t('targets_failed')
      else if (targetState === 'stale') message = t('target_stale')
      else if (!targets.length) message = t('targets_empty')
      else if (select.length <= 1) message = t('targets_filtered')
    }
    if (message !== status.textContent) status.textContent = message
  }

  function live() {
    return !closed && dialog.isConnected && dialog.open && !mount.closest('[hidden],[inert]')
  }
  function sourceMatches() {
    if (engine.getSelection() !== id) return false
    const currentRoot = engine.getTree()
    const currentBatch = opts.layerSelection?.selectedBatch?.()
    if (!templateGroup)
      return (
        currentBatch === undefined && getTemplateSource(currentRoot, id, opts.richText) === original
      )
    if (!currentBatch || currentRoot.id !== root.id) return false
    const latest = getTemplateGroup(currentRoot, id, currentBatch, opts.richText)
    return (
      latest?.parent.id === templateGroup.parent.id &&
      latest.members.length === templateGroup.members.length &&
      latest.members.every((member, index) => member === templateGroup.members[index])
    )
  }

  layout.addEventListener('change', () => {
    const next = layouts.get(layout.value as GroupLayout)
    if (!next || phase !== 'edit' || stale) return
    templateNode = next
    comparison.setGroupSource(next)
  })
  function checkSource() {
    if ((phase === 'edit' || (updating && phase === 'saving')) && !stale && !sourceMatches()) {
      stale = true
      render()
    }
  }

  function completedFocus(button: HTMLElement) {
    if (live() && (doc.activeElement === doc.body || dialog.contains(doc.activeElement)))
      button.focus({ preventScroll: true })
  }

  function fillTargets() {
    const query = filter.value.trim().toLocaleLowerCase()
    const fragment = doc.createDocumentFragment()
    fragment.append(placeholder)
    for (const { template, label } of targets) {
      if (query && !label.toLocaleLowerCase().includes(query)) continue
      const option = doc.createElement('option')
      option.value = template.id
      option.textContent = label
      fragment.append(option)
    }
    select.replaceChildren(fragment)
    select.value = selected?.id ?? ''
    if (select.selectedIndex < 0) {
      selected = undefined
      select.value = ''
    }
  }

  async function loadTargets() {
    if (!opts.library.listForUpdate || !live() || !updating || stale || phase !== 'edit') return
    const request = ++listRequest
    const fromRetry = doc.activeElement === retryTargets
    targetState = 'loading'
    selected = undefined
    targets = []
    filter.value = ''
    fillTargets()
    render()
    if (fromRetry) updateMode.input.focus({ preventScroll: true })
    try {
      const list = await opts.library.listForUpdate()
      if (request !== listRequest || closed) return
      targets = templateChoices(list)
      targetState = 'ready'
      fillTargets()
    } catch {
      if (request !== listRequest || closed) return
      targetState = 'failed'
    }
    render()
    if (fromRetry && live() && doc.activeElement === updateMode.input && !stale) {
      if (!select.disabled) select.focus({ preventScroll: true })
      else if (!retryTargets.hidden) retryTargets.focus({ preventScroll: true })
    }
  }

  async function persist() {
    if (phase !== 'edit' || !live() || composing || imeTimer !== undefined) return
    checkSource()
    if (stale) return
    const target = updating ? selected : undefined
    if (updating && (!target || targetState !== 'ready' || !opts.library.updateWithResult)) return
    const label = target?.label ?? name.input.value.trim()
    if (!target && !label) {
      error = 'required'
      render()
      name.input.focus()
      return
    }
    const group = category.input.value.trim()
    const note = usageNote.input.value.trim()
    if (!target && !isTemplateUsageNote(note)) {
      error = 'invalid_usage_note'
      render()
      usageNote.input.focus()
      return
    }
    phase = 'saving'
    error = undefined
    savedName = label
    savedId = target?.id ?? templateId
    render()
    let result: TemplateSaveResult | 'stale'
    try {
      const snapshot = structuredClone(
        templateGroup ? { ...templateNode, name: label } : templateNode,
      )
      result = target
        ? await opts.library.updateWithResult!(
            target,
            snapshot,
            () => live() && !stale && sourceMatches(),
          )
        : await opts.library.saveWithResult({
            id: templateId,
            label,
            ...(group ? { category: group } : {}),
            ...(note && { usageNote: note }),
            node: snapshot,
          })
    } catch {
      result = 'failed'
    }
    if (result === 'saved' || result === 'saved-needs-reload') finish()
    if (closed) return
    if (!dialog.isConnected || !dialog.open) {
      close()
      return
    }
    if (result === 'failed' || result === 'stale') {
      phase = 'edit'
      if (result === 'stale') {
        selected = undefined
        targets = []
        targetState = 'stale'
        fillTargets()
      } else error = updating ? 'update_failed' : 'failed'
      checkSource()
      render()
      if (stale) completedFocus(dismiss)
      else completedFocus(result === 'stale' ? retryTargets : save)
      return
    }
    phase = result === 'saved' ? 'saved' : 'needs-reload'
    render()
    completedFocus(phase === 'saved' ? dismiss : next)
  }

  async function reload() {
    if (phase !== 'needs-reload' || !live()) return
    phase = 'reloading'
    render()
    let found = false
    try {
      found = await opts.library.reloadSaved(savedId)
    } catch {
      /* The template was saved; retry only the list. */
    }
    if (closed) return
    if (!dialog.isConnected || !dialog.open) {
      close()
      return
    }
    phase = found ? 'saved' : 'needs-reload'
    render()
    completedFocus(next.hidden ? dismiss : next)
  }

  function close() {
    if (closed) return
    closed = true
    const restoreFocus =
      dialog.isConnected && (doc.activeElement === doc.body || dialog.contains(doc.activeElement))
    events.abort()
    stopEngine()
    stopSelection?.()
    stopLocale()
    comparison.destroy()
    observer?.disconnect()
    win.clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      restoreFocus &&
      trigger?.isConnected &&
      !trigger.closest('[inert],[hidden]') &&
      !trigger.matches(':disabled')
    )
      trigger.focus?.({ preventScroll: true })
    finish()
    opts.onClose?.()
  }

  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      void persist()
    },
    { signal },
  )
  modes.addEventListener(
    'change',
    () => {
      if (!live() || phase !== 'edit' || stale) return
      updating = updateMode.input.checked
      selected = undefined
      targets = []
      targetState = 'idle'
      listRequest++
      error = undefined
      if (updating) void loadTargets()
      else render()
    },
    { signal },
  )
  filter.addEventListener(
    'input',
    () => {
      error = undefined
      fillTargets()
      render()
    },
    { signal },
  )
  select.addEventListener(
    'change',
    () => {
      if (select.disabled || !updating || phase !== 'edit') return
      selected = targets.find(({ template }) => template.id === select.value)?.template
      error = undefined
      render()
    },
    { signal },
  )
  retryTargets.addEventListener(
    'click',
    () => {
      void loadTargets()
    },
    { signal },
  )
  fields.addEventListener(
    'input',
    () => {
      if (error) {
        error = undefined
        render()
      }
    },
    { signal },
  )
  dismiss.addEventListener('click', close, { signal })
  next.addEventListener(
    'click',
    () => {
      if (!live()) return
      if (phase === 'needs-reload') void reload()
      else if (phase === 'saved') {
        close()
        if (mount.isConnected && !mount.closest('[hidden],[inert]')) opts.onReveal?.(savedId)
      }
    },
    { signal },
  )
  form.addEventListener(
    'compositionstart',
    () => {
      composing = true
      win.clearTimeout(imeTimer)
      imeTimer = undefined
    },
    { signal },
  )
  form.addEventListener(
    'compositionend',
    () => {
      composing = false
      imeTimer = win.setTimeout(() => {
        imeTimer = undefined
      }, 0)
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (
        event.isComposing ||
        composing ||
        imeTimer !== undefined ||
        event.keyCode === 229 ||
        event.defaultPrevented
      )
        return
      if (event.key === 'Enter' && event.target === filter) {
        event.preventDefault()
        if (!select.disabled) select.focus({ preventScroll: true })
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
      } else if (event.key === 'Tab') {
        const stops = [
          ...form.querySelectorAll<HTMLElement>(
            'input:not([type=radio]),input[type=radio]:checked,select,button,summary,[tabindex="0"]',
          ),
        ].filter(
          (el) =>
            !el.matches(':disabled') &&
            !el.closest('[hidden],fieldset:disabled') &&
            (!el.closest('details:not([open])') || el.tagName === 'SUMMARY'),
        )
        const from = event.shiftKey ? stops[0] : stops.at(-1)
        if (doc.activeElement === from) {
          event.preventDefault()
          ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
        }
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing && imeTimer === undefined) close()
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  function fit() {
    const rect = mount.getBoundingClientRect()
    const left = Math.max(0, rect.left)
    const right = Math.min(rect.right, doc.documentElement.clientWidth || win.innerWidth)
    if (right > left) {
      dialog.style.setProperty('--tpl-host', Math.max(1, right - left - 16) + 'px')
      dialog.style.setProperty('--tpl-center', (left + right) / 2 + 'px')
    }
  }
  const stopEngine = engine.subscribe(checkSource)
  const stopSelection = opts.layerSelection?.subscribe(checkSource)
  const stopLocale = subscribeLocale(i18n, render)
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
  observer?.observe(mount)
  win.addEventListener('resize', fit, { signal })
  doc.addEventListener(
    'scroll',
    (e) => {
      if (!dialog.contains(e.target as Node)) fit()
    },
    { signal, capture: true, passive: true },
  )
  fit()
  render()
  dialog.showModal()
  name.input.focus({ preventScroll: true })
  name.input.select()
  return { close, settled }
}
