import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
  type Style,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'
import {
  presetLabels,
  presets,
  sameTypography,
  typographyInheritanceChanges,
  typographyValues,
  validTypography,
  type AcceptsTypographyValue,
  type TypographyProperty,
} from './typography.js'

const styles = `
.sigil-layer-type-dialog {
  box-sizing:border-box;inline-size:min(28rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);overflow:auto;
  margin:auto;padding:16px;border:1px solid var(--sigil-color-border,var(--type-line,#cbd5e1));border-radius:12px;
  background:var(--sigil-color-surface,var(--type-bg,#fff));color:var(--sigil-color-text,var(--type-text,#172033));
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a45;
}
.sigil-layer-type-dialog.sigil-theme-dark {color-scheme:dark;--type-bg:#1e293b;--type-text:#f1f5f9;--type-line:#475569;--type-accent:#a5b4fc;--type-on-accent:#0f172a;}
.sigil-layer-type-dialog::backdrop {background:#0f172a70;}
.sigil-layer-type-dialog [hidden] {display:none;}
.sigil-layer-type-dialog :is(form,label) {display:grid;gap:6px;min-inline-size:0;}
.sigil-layer-type-dialog :is(form,header,.sigil-layer-type-settings):not([hidden]) {display:grid;gap:10px;}
.sigil-layer-type-dialog :is(h2,p,ul,dl,dd) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-type-dialog h2 {font-size:1.125rem;}
.sigil-layer-type-dialog details {padding:4px 8px;border:1px solid var(--sigil-color-border,var(--type-line,#cbd5e1));border-radius:6px;}
.sigil-layer-type-dialog summary {min-block-size:44px;align-content:center;cursor:pointer;}
.sigil-layer-type-dialog ul {max-block-size:9em;overflow:auto;padding-inline-start:1.4rem;}
.sigil-layer-type-dialog li small {display:inline-block;margin-inline-start:6px;color:var(--sigil-color-muted,#475569);}
.sigil-layer-type-dialog.sigil-theme-dark li small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-layer-type-dialog dl {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:4px 12px;}
.sigil-layer-type-dialog dd {font-variant-numeric:tabular-nums;}
.sigil-layer-type-dialog .sigil-layer-type-fields:not([hidden]) {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;border:0;padding:0;margin:0;min-inline-size:0;}
.sigil-layer-type-dialog .sigil-layer-type-fields p {grid-column:1 / -1;}
.sigil-layer-type-dialog :is(select,button,input) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;padding:5px 8px;border:1px solid var(--sigil-color-border,var(--type-line,#cbd5e1));border-radius:6px;background:transparent;color:inherit;font:inherit;}
.sigil-layer-type-dialog input[type=text] {inline-size:100%;font-size:16px;}
.sigil-layer-type-dialog .sigil-layer-type-fields label:has(input[type=checkbox]) {display:flex;align-items:center;gap:8px;min-block-size:44px;padding-inline:8px;border-radius:6px;background:var(--sigil-color-surface-2,#e2e8f02e);cursor:pointer;}
.sigil-layer-type-dialog input[type=checkbox] {flex:none;inline-size:18px;block-size:18px;min-block-size:0;margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-layer-type-dialog input[aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-layer-type-dialog :is(button,select,summary,input):focus-visible {outline:2px solid var(--sigil-color-focus,var(--type-accent,#6366f1));outline-offset:1px;}
.sigil-layer-type-dialog footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;}
.sigil-layer-type-dialog button[type=submit]:not(:disabled) {background:var(--sigil-color-accent,var(--type-accent,#4338ca));color:var(--type-on-accent,#fff);border-color:transparent;}
.sigil-layer-type-dialog button:disabled {opacity:.55;}
${styleChangesPreviewStyles}
.sigil-layer-type-dialog[data-preview] {inline-size:min(68rem,calc(100% - 16px));block-size:min(46rem,calc(100dvh - 24px));}
.sigil-layer-type-dialog[data-preview] > form {display:flex;flex-direction:column;height:100%;}
.sigil-layer-type-preview {
  --st-bg:var(--sigil-color-surface,var(--type-bg,#fff));--st-text:var(--sigil-color-text,var(--type-text,#172033));
  --st-line:var(--sigil-color-border,var(--type-line,#cbd5e1));--st-accent:var(--sigil-color-accent,var(--type-accent,#4338ca));
  --st-muted:var(--sigil-color-muted,var(--type-text,#475569));--st-soft:var(--sigil-color-surface-2,#64748b1a);
}
.sigil-layer-type-dialog .sigil-layer-type-preview:not([hidden]) {flex:1 1 0;min-block-size:8rem;}
.sigil-layer-type-preview input[type=search] {inline-size:100%;font-size:16px;}
.sigil-layer-type-dialog footer [data-type-back] {margin-inline-end:auto;}
@media (max-width:520px) {
  .sigil-layer-type-dialog[data-preview] {padding:8px;}
  .sigil-layer-type-dialog[data-preview] :is(form,header) {gap:6px;}
}
`

const fields = [
  { property: 'font-size', zh: '字級', en: 'Font size', example: '1.25rem' },
  { property: 'line-height', zh: '行高', en: 'Line height', example: '1.45' },
  { property: 'font-weight', zh: '字重', en: 'Font weight', example: '600' },
  { property: 'letter-spacing', zh: '字距', en: 'Letter spacing', example: '-0.02em' },
] as const

export function openLayerTypographyDialog(options: {
  engine: Engine
  trigger: HTMLElement
  members: readonly ComponentNode[]
  device: ResponsiveDevice
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  accepts?: AcceptsTypographyValue
  isCurrent(): boolean
  onClose(changed: number): void
}): () => void {
  const { engine, trigger, members, device, canvasFrame, i18n, richText, accepts } = options
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-type-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-type-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const header = doc.createElement('header')
  header.append(title, context)
  const settings = doc.createElement('div')
  settings.className = 'sigil-layer-type-settings'
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-layer-type-preview sigil-style-target-preview'
  previewMount.hidden = true
  const details = doc.createElement('details')
  const summary = doc.createElement('summary')
  const list = doc.createElement('ul')
  const rows = members.map((node) => {
    const name = doc.createElement('li')
    name.textContent = componentDisplayName(node, { richText, i18n })
    const result = doc.createElement('small')
    result.hidden = true
    name.append(' ', result)
    list.append(name)
    return { node, result }
  })
  details.append(summary, list)
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const preset = doc.createElement('select')
  const empty = doc.createElement('option')
  empty.value = ''
  preset.append(empty)
  const names = Object.keys(presets) as (keyof typeof presets)[]
  const choices = names.map((key) => {
    const choice = doc.createElement('option')
    choice.value = key
    preset.append(choice)
    return { key, choice }
  })
  const customChoice = doc.createElement('option')
  customChoice.value = 'custom'
  preset.append(customChoice)
  const inheritChoice = doc.createElement('option')
  inheritChoice.value = 'inherit'
  if (device !== 'desktop') preset.append(inheritChoice)
  label.append(caption, preset)
  const custom = doc.createElement('fieldset')
  custom.className = 'sigil-layer-type-fields'
  const hint = doc.createElement('p')
  hint.id = title.id + '-custom-hint'
  custom.append(hint)
  const inputs = fields.map((field) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.placeholder = field.example
    input.spellcheck = false
    input.autocomplete = 'off'
    input.setAttribute('aria-describedby', hint.id)
    label.append(caption, input)
    custom.append(label)
    return { ...field, caption, input }
  })
  const inheritance = doc.createElement('fieldset')
  inheritance.className = 'sigil-layer-type-fields'
  const inheritHint = doc.createElement('p')
  inheritHint.id = title.id + '-inherit-hint'
  inheritance.setAttribute('aria-describedby', inheritHint.id)
  inheritance.append(inheritHint)
  const checks = fields.map((field) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    label.append(input, caption)
    inheritance.append(label)
    return { ...field, caption, input }
  })
  const preserved = doc.createElement('p')
  preserved.setAttribute('aria-live', 'polite')
  inheritance.append(preserved)
  const values = doc.createElement('dl')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const showPreview = doc.createElement('button')
  showPreview.type = 'button'
  showPreview.hidden = !canvasFrame
  const back = doc.createElement('button')
  back.type = 'button'
  back.dataset.typeBack = ''
  back.hidden = true
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(back, cancel, showPreview, apply)
  settings.append(details, label, custom, inheritance, values)
  form.append(header, settings, previewMount, status, footer)
  dialog.append(style, form)

  let failed = false
  let closed = false
  let previewNotice: 'failed' | 'changed' | undefined
  let preview:
    | {
        panel: ReturnType<typeof createStyleChangesPreviewPanel>
        updates: ReadonlyMap<string, Style>
        source: Document
        width: number
        metadata: SigilDoc['meta']
        stylesheets: SigilDoc['stylesheets']
      }
    | undefined
  let settingsScroll = 0
  let savedPreview: StylePreviewView | undefined
  type Edit = [TypographyProperty, string]
  let readings: ReturnType<typeof typographyValues>[] | undefined
  function customEdits(): Edit[] | undefined {
    const edits: Edit[] = []
    let valid = true
    for (const { property, input } of inputs) {
      const value = input.value.trim()
      const invalid =
        !!value && (!validTypography(property, value) || accepts?.(property, value) === false)
      input.setAttribute('aria-invalid', String(invalid))
      if (invalid) valid = false
      else if (value) edits.push([property, value])
    }
    return valid ? edits : undefined
  }

  function updatePlan(edits: readonly Edit[]) {
    const updates = new Map<string, Style>()
    readings ??= members.map((node) => typographyValues(node, device))
    for (const [index, node] of members.entries()) {
      const current = readings[index]!
      const patch: Style = {}
      for (const [property, value] of edits)
        if (!sameTypography(property, current[property].effective, value)) patch[property] = value
      if (Object.keys(patch).length) updates.set(node.id, patch)
    }
    return updates
  }

  function inheritPlan(device: ResponsiveBreakpoint, requested: readonly TypographyProperty[]) {
    const updates = new Map<string, Style>()
    const skipped = new Map<string, TypographyProperty[]>()
    for (const node of members) {
      const { patch, shorthand } = typographyInheritanceChanges(node, device, requested)
      if (Object.keys(patch).length) updates.set(node.id, patch)
      if (shorthand.length) skipped.set(node.id, shorthand)
    }
    return { updates, skipped }
  }

  function english() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }

  function fittingWidth() {
    return canvasFrame?.contentWindow?.innerWidth || canvasFrame?.clientWidth || 0
  }

  function previewTargets(updates: ReadonlyMap<string, Style>) {
    return members
      .filter(({ id }) => updates.has(id))
      .map((node) => ({ id: node.id, path: componentDisplayName(node, { richText, i18n }) }))
  }

  function setPreviewLayout(active: boolean) {
    dialog.toggleAttribute('data-preview', active)
    previewMount.hidden = !active
    back.hidden = !active
    settings.hidden = active
    showPreview.hidden = active || !canvasFrame
  }

  function leavePreview() {
    if (preview) savedPreview = preview.panel.captureView()
    preview?.panel.destroy()
    preview = undefined
    setPreviewLayout(false)
    dialog.scrollTop = settingsScroll
    ;(showPreview.disabled ? cancel : showPreview).focus({ preventScroll: true })
  }

  function openPreview() {
    const source = canvasFrame?.contentDocument
    if (closed || preview || !canvasFrame?.isConnected || !source) return
    previewNotice = undefined
    const updates = render()
    if (!updates?.size) return
    const { meta, stylesheets } = engine.toJSON()
    const width = fittingWidth()
    settingsScroll = dialog.scrollTop
    setPreviewLayout(true)
    dialog.scrollTop = 0
    try {
      const panel = createStyleChangesPreviewPanel(previewMount, {
        root: expected,
        device,
        canvasFrame,
        stylesheets,
        changes: updates,
        previewDeviceLabel: (target) => deviceLabel(target, i18n),
        initialView: savedPreview,
        comparisonProperties: fields.map(({ property }) => property),
        widthControl: { mount: dialog, i18n },
        targets: previewTargets(updates),
        text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][english() ? 1 : 0]),
        onEscape: leavePreview,
      })
      preview = { panel, updates, source, width, metadata: meta, stylesheets }
      panel.focus()
    } catch {
      previewMount.replaceChildren()
      leavePreview()
      previewNotice = 'failed'
      render()
    }
  }

  function previewIsCurrent(updates?: ReadonlyMap<string, Style>): boolean {
    if (!preview) return true
    if (!updates || updates.size !== preview.updates.size || !canvasFrame?.isConnected) return false
    if (canvasFrame.contentDocument !== preview.source || fittingWidth() !== preview.width)
      return false
    const { meta, stylesheets } = engine.toJSON()
    if (meta !== preview.metadata || stylesheets !== preview.stylesheets) return false
    for (const [id, before] of preview.updates) {
      const after = updates.get(id)
      if (!after || Object.keys(after).length !== Object.keys(before).length) return false
      if (Object.entries(before).some(([property, value]) => after[property] !== value))
        return false
    }
    return true
  }

  function render() {
    const inEnglish = english()
    const t = (key: string, zh: string, en: string) =>
      uiText(i18n, 'typography.batch_' + key, inEnglish ? en : zh)
    title.textContent = t('title', '批次套用文字排版', 'Apply typography preset')
    context.textContent =
      `${deviceLabel(device, i18n)} · ` +
      t('count', '已選 {count} 個圖層', '{count} layers selected').replace(
        '{count}',
        String(members.length),
      )
    summary.textContent = t('review', '查看所選圖層', 'Review selected layers')
    caption.textContent = uiText(
      i18n,
      'typography.preset',
      inEnglish ? 'Typography preset' : '文字排版預設',
    )
    empty.textContent = t('choose', '選擇預設', 'Choose a preset')
    customChoice.textContent = t('custom', '自訂欄位', 'Custom values')
    inheritChoice.textContent = uiText(
      i18n,
      'style.use_inheritance',
      inEnglish ? 'Use inherited' : '使用繼承',
    )
    hint.textContent = t(
      'unchanged_fields',
      '留空的欄位會保留原值。',
      'Leave fields blank to keep their current values.',
    )
    cancel.textContent = t('cancel', '取消', 'Cancel')
    apply.textContent = t('apply', '套用排版', 'Apply typography')
    showPreview.textContent = t('preview', '預覽排版', 'Preview typography')
    back.textContent = t('back_to_options', '返回排版設定', 'Back to typography')
    const fieldName = ({ property, zh, en }: (typeof fields)[number]) =>
      uiText(i18n, 'style.property.' + property, inEnglish ? en : zh)
    for (const field of inputs) field.caption.textContent = fieldName(field)
    for (const field of checks) field.caption.textContent = fieldName(field)
    for (const { key, choice } of choices) {
      choice.textContent = uiText(i18n, 'typography.' + key, presetLabels[key][inEnglish ? 1 : 0])
      choice.disabled = Object.entries(presets[key]).some(
        ([property, value]) => accepts?.(property as TypographyProperty, value) === false,
      )
    }
    const selected = choices.find(({ key, choice }) => key === preset.value && !choice.disabled)
    const customSelected = preset.value === customChoice.value
    const inheritSelected = device !== 'desktop' && preset.value === inheritChoice.value
    custom.hidden = !customSelected
    inheritance.hidden = !inheritSelected
    if (inheritSelected)
      inheritHint.textContent =
        device === 'mobile'
          ? t(
              'inherit_mobile',
              '勾選要清除的覆寫，改用平板或桌面樣式。',
              'Choose which overrides to remove. Those fields will use tablet or desktop styles.',
            )
          : t(
              'inherit_tablet',
              '勾選要清除的覆寫，改用桌面樣式。',
              'Choose which overrides to remove. Those fields will use desktop styles.',
            )
    const edits = customSelected
      ? customEdits()
      : selected
        ? fields.map(({ property }): Edit => [property, presets[selected.key][property]])
        : []
    values.replaceChildren()
    if (selected) {
      for (const field of fields) {
        const term = doc.createElement('dt')
        term.textContent = fieldName(field)
        const amount = doc.createElement('dd')
        amount.textContent = presets[selected.key][field.property]
        values.append(term, amount)
      }
    }
    values.hidden = !selected
    const stale = engine.getTree() !== expected || !options.isCurrent()
    const disabled = failed || stale
    const requested = inheritSelected
      ? checks.filter(({ input }) => input.checked).map(({ property }) => property)
      : []
    const restore =
      inheritSelected && !disabled && requested.length ? inheritPlan(device, requested) : undefined
    const updates = restore?.updates ?? (!disabled && edits?.length ? updatePlan(edits) : undefined)
    const count = updates?.size ?? 0
    custom.disabled = inheritance.disabled = preset.disabled = disabled
    showPreview.disabled = apply.disabled = preset.disabled || count === 0
    if (preview && !previewIsCurrent(updates)) {
      leavePreview()
      previewNotice = 'changed'
    }
    const willChange = t('will_change', '將更新', 'Will change')
    const matches = inheritSelected
      ? t('inherited', '已沿用上層', 'Already inherited')
      : t('matches', '已符合', 'Already matches')
    const skippedCount = restore?.skipped.size ?? 0
    preserved.hidden = skippedCount === 0
    const preservedMessage =
      skippedCount === 1
        ? t(
            'preserved_one',
            '1 個圖層含有相關簡寫，會保留這些欄位。',
            'One layer has a shorthand declaration. Those fields will be kept.',
          )
        : skippedCount
          ? t(
              'preserved',
              '{count} 個圖層含有相關簡寫，會保留這些欄位。',
              '{count} layers have shorthand declarations. Those fields will be kept.',
            ).replace('{count}', String(skippedCount))
          : ''
    if (preserved.textContent !== preservedMessage) preserved.textContent = preservedMessage
    for (const { node, result } of rows) {
      result.hidden = !updates
      const shorthand = restore?.skipped.get(node.id)
      const change = updates?.has(node.id)
      const kept =
        shorthand &&
        t('shorthand', '保留 {fields}（簡寫）', 'Keep {fields} (shorthand)').replace(
          '{fields}',
          fields
            .filter(({ property }) => shorthand.includes(property))
            .map(fieldName)
            .join(inEnglish ? ', ' : '、'),
        )
      const label = kept
        ? change
          ? willChange + ' · ' + kept
          : kept
        : change
          ? willChange
          : matches
      if (result.textContent !== label) result.textContent = label
    }
    let message = ''
    if (failed)
      message = t(
        'failed',
        '無法套用排版，請關閉後重試。',
        'Unable to apply typography. Close this dialog and try again.',
      )
    else if (stale)
      message = t(
        'stale',
        '頁面、裝置或選取已變更，請重新開啟。',
        'The page, device, or selection changed. Reopen this dialog.',
      )
    else if (!edits)
      message = t('invalid', '請修正標示的排版欄位。', 'Check the marked typography fields.')
    else if (previewNotice === 'failed')
      message = t('preview_failed', '無法載入排版預覽。', 'Could not load the typography preview.')
    else if (previewNotice === 'changed')
      message = t(
        'preview_changed',
        '畫布或可套用的設定已變更，請重新預覽。',
        'The canvas or available settings changed. Preview again.',
      )
    else if (count === 1) message = t('change_one', '將更新 1 個圖層', '1 layer will change')
    else if (count)
      message = t('changes', '將更新 {count} 個圖層', '{count} layers will change').replace(
        '{count}',
        String(count),
      )
    else if (restore)
      message = t(
        'nothing_to_inherit',
        '所選欄位沒有可清除的覆寫。',
        'No eligible overrides to remove.',
      )
    else if (edits.length)
      message = t(
        'unchanged',
        '所選圖層已符合這些排版值。',
        'The selected layers already match these values.',
      )
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
    return updates
  }

  const unsubscribe = engine.subscribe(render)
  const stopLocale = subscribeLocale(i18n, () => {
    render()
    if (preview) preview.panel.translate(previewTargets(preview.updates))
  })
  function close(count = 0) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    preview?.panel.destroy()
    dialog.close()
    dialog.remove()
    options.onClose(count)
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  function updateDraft() {
    previewNotice = undefined
    render()
  }
  preset.addEventListener('change', updateDraft)
  custom.addEventListener('input', updateDraft)
  inheritance.addEventListener('change', updateDraft)
  showPreview.addEventListener('click', openPreview)
  back.addEventListener('click', leavePreview)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const reviewed = preview
    const updates = render()
    if (!updates?.size || (reviewed && !preview)) return
    try {
      const count = engine.updateStyles?.(updates, device) ?? 0
      if (count) return close(count)
    } catch {
      // Report a host write failure and keep the reviewed selection available.
    }
    failed = true
    render()
  })
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('close', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) leavePreview()
    else close()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation()
  })
  render()
  doc.body.append(dialog)
  dialog.showModal()
  preset.focus({ preventScroll: true })
  return close
}
